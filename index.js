import { BasaltController, DEFAULT_CONFIG } from './lib/controller.js'
import { HttpBasaltClient } from './lib/upstream.js'

export const name = 'basalt-control'
export const inject = ['webServer']

const MAX_BODY_BYTES = 4096
const ROUTE_PREFIX = '/basalt-control'

function writeJson(res, status, body, extraHeaders = {}) {
  const payload = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': String(payload.length),
    ...extraHeaders,
  })
  res.end(payload)
}

function errorResponse(res, status, code, message, extraHeaders = {}) {
  writeJson(res, status, { error: { code, message } }, extraHeaders)
}

function hostAllowed(req) {
  const host = req.headers.host
  if (typeof host !== 'string' || host.length === 0) return false
  try {
    const hostname = new URL(`http://${host}`).hostname.toLowerCase()
    return (
      hostname === '127.0.0.1' ||
      hostname === 'localhost' ||
      hostname === '[::1]' ||
      hostname === '::1'
    )
  } catch {
    return false
  }
}

function requestOriginAllowed(req) {
  const host = req.headers.host
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin.length > 0) {
    const allowed =
      origin === 'dsh-app://app' ||
      origin === `http://${host}` ||
      origin === `https://${host}`
    if (!allowed) return false
  }
  const site = req.headers['sec-fetch-site']
  if (typeof site === 'string' && site.length > 0) {
    const normalized = site.toLowerCase()
    if (normalized !== 'same-origin' && normalized !== 'none') return false
  }
  return true
}

function readEmptyJsonObject(req) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase()
    if (!contentType.startsWith('application/json')) {
      reject({ status: 415, code: 'invalid_content_type', message: '请求必须使用 application/json' })
      return
    }
    const declared = Number(req.headers['content-length'] || 0)
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      req.resume()
      reject({ status: 413, code: 'body_too_large', message: '请求体过大' })
      return
    }

    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('error', () => {
      reject({ status: 400, code: 'invalid_body', message: '无法读取请求体' })
    })
    req.on('end', () => {
      if (tooLarge) {
        reject({ status: 413, code: 'body_too_large', message: '请求体过大' })
        return
      }
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject({ status: 400, code: 'invalid_body', message: '请求体必须是 JSON 对象' })
          return
        }
        if (Object.keys(parsed).length > 0) {
          reject({ status: 400, code: 'invalid_body', message: '该操作不接受额外参数' })
          return
        }
        resolve(parsed)
      } catch {
        reject({ status: 400, code: 'invalid_body', message: '请求体不是有效 JSON' })
      }
    })
  })
}

function guardRequest(req, res, allowedMethod) {
  if (!hostAllowed(req)) {
    errorResponse(res, 403, 'host_not_allowed', '不允许的 Host')
    return false
  }
  if (!requestOriginAllowed(req)) {
    errorResponse(res, 403, 'origin_not_allowed', '不允许的请求来源')
    return false
  }
  if (req.method !== allowedMethod) {
    errorResponse(res, 405, 'method_not_allowed', '不支持的请求方法', { allow: allowedMethod })
    return false
  }
  return true
}

async function resolveApiKey(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials && typeof credentials.resolve === 'function') {
    const hit = await credentials.resolve('BASALT_API_KEY')
    const value = hit && typeof hit.value === 'string' ? hit.value : ''
    return value.length > 0 ? value : null
  }
  const value = process.env.BASALT_API_KEY
  return typeof value === 'string' && value.length > 0 ? value : null
}

function createController(ctx) {
  const client = new HttpBasaltClient({
    endpoint: DEFAULT_CONFIG.endpoint,
    getApiKey: () => resolveApiKey(ctx),
    healthTimeoutMs: DEFAULT_CONFIG.healthTimeoutMs,
    controlTimeoutMs: DEFAULT_CONFIG.controlTimeoutMs,
    loadTimeoutMs: DEFAULT_CONFIG.loadTimeoutMs,
  })
  return new BasaltController({
    client,
    log: (entry) => {
      try {
        console.info(`[basalt-control] ${JSON.stringify(entry)}`)
      } catch {
        // Never let logging affect the control path.
      }
    },
  })
}

export function apply(ctx) {
  const controller = createController(ctx)

  ctx.effect(
    () => {
      controller.start()
      return () => controller.dispose()
    },
    'basalt-control: polling and state',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/status`,
        handler: async (req, res) => {
          if (!guardRequest(req, res, 'GET')) return
          if (controller.updatedAt === null) {
            await controller.waitReady()
          }
          writeJson(res, 200, controller.getSnapshot())
        },
      }),
    'basalt-control: status route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/start`,
        handler: async (req, res) => {
          if (!guardRequest(req, res, 'POST')) return
          try {
            await readEmptyJsonObject(req)
          } catch (error) {
            errorResponse(res, error.status || 400, error.code || 'invalid_body', error.message || '无效请求')
            return
          }
          const result = await controller.startModel()
          writeJson(res, result.status, result.body)
        },
      }),
    'basalt-control: start route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${ROUTE_PREFIX}/stop`,
        handler: async (req, res) => {
          if (!guardRequest(req, res, 'POST')) return
          try {
            await readEmptyJsonObject(req)
          } catch (error) {
            errorResponse(res, error.status || 400, error.code || 'invalid_body', error.message || '无效请求')
            return
          }
          const result = await controller.stopModel()
          writeJson(res, result.status, result.body)
        },
      }),
    'basalt-control: stop route',
  )
}