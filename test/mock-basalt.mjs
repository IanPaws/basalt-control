import http from 'node:http'

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      try {
        resolve(text ? JSON.parse(text) : {})
      } catch {
        resolve(null)
      }
    })
  })
}

function sendJson(res, status, body) {
  if (res.writableEnded || res.destroyed) return
  const payload = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': String(payload.length),
  })
  res.end(payload)
}

export async function startMockBasalt(options = {}) {
  const state = {
    paused: false,
    loaded: false,
    loading: false,
    percent: null,
    busy: false,
    running: 0,
    queued: 0,
    swap: null,
    loadDelayMs: 60,
    loadProgressMs: 10,
    loadStall: false,
    loadFail: false,
    pauseDelayMs: 0,
    requireAuth: true,
    apiKey: 'test-key',
    healthStatusDuringLoad: 200,
    loadedBeforeStop: null,
    wakeCalls: 0,
    loadCalls: 0,
    pauseCalls: [],
    loadBodies: [],
    healthCalls: 0,
    statusCalls: 0,
    propsCalls: 0,
    modelPath: 'E:\\models\\Basalt\\unbound-basalt-1.4\\Qwen4-35B-A3B-Unbound-NVFP4.basalt',
    activeLoads: new Set(),
    ...options,
  }

  function currentLoad() {
    if (!state.loading) return null
    return {
      kind: 'weights',
      ...(state.percent !== null ? { percent: state.percent } : {}),
      gib: 12.5,
    }
  }

  function startLoad() {
    state.loading = true
    state.percent = 0
    let loadTimer = null
    let progressTimer = null
    let finish = null

    finish = () => {
      if (loadTimer) clearTimeout(loadTimer)
      if (progressTimer) clearInterval(progressTimer)
      loadTimer = null
      progressTimer = null
      state.activeLoads.delete(finish)
      if (state.loadFail) {
        state.loading = false
        state.loaded = false
        state.percent = null
        return 'failed'
      }
      state.loading = false
      state.loaded = true
      state.percent = null
      return 'loaded'
    }

    state.activeLoads.add(finish)
    if (state.loadStall) {
      progressTimer = setInterval(() => {
        if (state.loading) state.percent = Math.min(99, (state.percent ?? 0) + 1)
      }, state.loadProgressMs)
      progressTimer.unref?.()
      return
    }

    const started = Date.now()
    progressTimer = setInterval(() => {
      if (!state.loading) return
      const ratio = Math.min(0.95, (Date.now() - started) / Math.max(1, state.loadDelayMs))
      state.percent = Math.round(ratio * 100)
    }, state.loadProgressMs)
    progressTimer.unref?.()

    loadTimer = setTimeout(() => {
      finish()
    }, state.loadDelayMs)
    loadTimer.unref?.()
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const path = url.pathname

    if (req.method === 'GET' && path === '/health') {
      state.healthCalls += 1
      const body = {
        status: state.healthStatusDuringLoad === 503 && state.loading ? 'loading' : 'ok',
        model: 'unbound',
        loaded: state.loaded,
        loading: state.loading,
        percent: state.loading ? state.percent : null,
        max_context: 262144,
        swap: state.swap,
        service: 'basalt',
        ...(state.paused ? { paused: true } : {}),
      }
      if (state.loading && state.healthStatusDuringLoad === 503) {
        body.status = 'loading'
        sendJson(res, 503, body)
      } else {
        sendJson(res, 200, body)
      }
      return
    }

    if (state.requireAuth) {
      const auth = req.headers.authorization || ''
      if (auth !== `Bearer ${state.apiKey}`) {
        sendJson(res, 401, { error: { message: 'invalid api key' } })
        return
      }
    }

    if (req.method === 'GET' && path === '/v1/status') {
      state.statusCalls += 1
      sendJson(res, 200, {
        service: 'basalt',
        model: 'unbound',
        loaded: state.loaded,
        loading: state.loading,
        load: currentLoad(),
        ...(state.paused ? { paused: true } : {}),
        cache_max_tokens: 262144,
        concurrency: {
          running: state.running,
          queued: state.queued,
          preempted: 0,
          serving: 8,
        },
        activity: { in_flight: state.running + state.queued },
        swap: state.swap,
      })
      return
    }

    if (req.method === 'GET' && path === '/props') {
      state.propsCalls += 1
      sendJson(res, 200, {
        model_alias: 'unbound',
        model_path: state.modelPath,
        build_info: 'basalt 0.10.0',
        total_slots: 8,
      })
      return
    }

    if (req.method === 'POST' && path === '/wake') {
      state.wakeCalls += 1
      await readBody(req)
      if (state.running > 0 || state.queued > 0) {
        sendJson(res, 409, { status: 'busy' })
        return
      }
      state.paused = false
      sendJson(res, 200, { status: 'awake' })
      return
    }

    if (req.method === 'POST' && path === '/pause') {
      const body = await readBody(req)
      state.pauseCalls.push(body)
      state.paused = true
      let response
      if (body?.unload === true) {
        if (state.busy || state.running > 0 || state.queued > 0) {
          response = { status: 'paused', unload: 'busy' }
        } else if (state.loaded) {
          state.loaded = false
          state.loading = false
          state.percent = null
          response = { status: 'paused', unload: 'unloaded' }
        } else {
          response = { status: 'paused', unload: 'not loaded' }
        }
      } else {
        // unload:false only pauses admission; the model stays loaded.
        response = { status: 'paused' }
      }
      if (state.pauseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, state.pauseDelayMs))
      }
      sendJson(res, 200, response)
      return
    }

    if (req.method === 'POST' && path === '/v1/load') {
      state.loadCalls += 1
      const body = await readBody(req)
      state.loadBodies.push(body)
      if (state.paused) {
        sendJson(res, 503, { error: { message: 'the server is paused' } })
        return
      }
      if (state.loaded) {
        sendJson(res, 200, { status: 'loaded', loaded: true, loading: false })
        return
      }
      if (state.busy || state.running > 0 || state.queued > 0) {
        sendJson(res, 409, { error: { message: 'a request is running or queued' } })
        return
      }
      if (!state.loading) startLoad()

      const startedAt = Date.now()
      const wait = () =>
        new Promise((resolve) => {
          const tick = () => {
            if (!state.loading || Date.now() - startedAt > 5000) {
              resolve()
              return
            }
            setTimeout(tick, 5)
          }
          tick()
        })
      await wait()
      if (state.loadFail) {
        sendJson(res, 500, { error: { message: 'load failed' } })
      } else {
        sendJson(res, 200, { status: 'loaded', loaded: state.loaded, loading: state.loading })
      }
      return
    }

    sendJson(res, 404, { error: { message: 'not found' } })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', resolve)
  })
  const host = server.address().port ? `http://127.0.0.1:${server.address().port}` : ''
  return {
    url: host,
    port: server.address().port,
    state,
    close: () =>
      new Promise((resolve) => {
        for (const finish of state.activeLoads) finish()
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}