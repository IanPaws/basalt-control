/**
 * Fixed-endpoint HTTP client for the Basalt 0.10.0 control API.
 * The API key is resolved per operation by the caller and never logged.
 */

export class UpstreamError extends Error {
  constructor(kind, message, { status = null, code = null } = {}) {
    super(message)
    this.name = 'UpstreamError'
    this.kind = kind
    this.status = status
    this.code = code
  }
}

export class HttpBasaltClient {
  constructor({
    endpoint,
    getApiKey,
    fetchImpl = globalThis.fetch,
    healthTimeoutMs = 2500,
    controlTimeoutMs = 20000,
    loadTimeoutMs = 180000,
  }) {
    this.endpoint = endpoint
    this.getApiKey = getApiKey
    this.fetchImpl = fetchImpl
    this.healthTimeoutMs = healthTimeoutMs
    this.controlTimeoutMs = controlTimeoutMs
    this.loadTimeoutMs = loadTimeoutMs
  }

  async request(method, path, { body, timeoutMs, signal } = {}) {
    let apiKey = null
    try {
      apiKey = await this.getApiKey()
    } catch {
      throw new UpstreamError('credentials', 'credential store unavailable')
    }

    if (signal?.aborted) throw new UpstreamError('aborted', 'request aborted')

    const headers = { accept: 'application/json' }
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (apiKey) headers.authorization = `Bearer ${apiKey}`

    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })

    try {
      const response = await this.fetchImpl(new URL(path, this.endpoint), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      })
      const text = await response.text()
      let parsed = null
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text)
        } catch {
          if (response.ok) {
            throw new UpstreamError('protocol', 'upstream returned invalid JSON', { status: response.status })
          }
        }
      }
      return { status: response.status, body: parsed }
    } catch (error) {
      if (error instanceof UpstreamError) throw error
      if (timedOut) throw new UpstreamError('timeout', 'upstream request timed out')
      if (signal?.aborted) throw new UpstreamError('aborted', 'request aborted')
      throw new UpstreamError('network', 'upstream unreachable')
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  async statusBundle({ signal } = {}) {
    const [healthResult, statusResult] = await Promise.allSettled([
      this.request('GET', '/health', { timeoutMs: this.healthTimeoutMs, signal }),
      this.request('GET', '/v1/status', { timeoutMs: this.healthTimeoutMs, signal }),
    ])

    const errors = []
    const inspectAuth = (result) => {
      if (result.status === 'fulfilled' && (result.value.status === 401 || result.value.status === 403)) {
        throw new UpstreamError('auth', 'basalt authentication failed', { status: result.value.status })
      }
      if (result.status === 'rejected' && result.reason?.kind === 'auth') throw result.reason
    }
    inspectAuth(healthResult)
    inspectAuth(statusResult)

    if (healthResult.status === 'rejected') errors.push(healthResult.reason)
    if (statusResult.status === 'rejected') errors.push(statusResult.reason)
    if (errors.length > 0) {
      const aborted = errors.find((error) => error?.kind === 'aborted')
      if (aborted) throw aborted
      const timeout = errors.find((error) => error?.kind === 'timeout')
      if (timeout) throw timeout
      throw errors[0]
    }

    const healthRes = healthResult.value
    const statusRes = statusResult.value

    const healthAccepted =
      healthRes.status === 200 ||
      (healthRes.status === 503 &&
        healthRes.body &&
        typeof healthRes.body === 'object' &&
        (healthRes.body.status === 'loading' ||
          healthRes.body.status === 'starting' ||
          healthRes.body.loading === true))
    if (!healthAccepted) {
      throw new UpstreamError('http', 'basalt health returned an unexpected status', { status: healthRes.status })
    }
    if (statusRes.status !== 200) {
      throw new UpstreamError('http', 'basalt status returned an unexpected status', { status: statusRes.status })
    }
    if (!healthRes.body || typeof healthRes.body !== 'object' || Array.isArray(healthRes.body)) {
      throw new UpstreamError('protocol', 'basalt health returned an invalid body', { status: healthRes.status })
    }
    if (!statusRes.body || typeof statusRes.body !== 'object' || Array.isArray(statusRes.body)) {
      throw new UpstreamError('protocol', 'basalt status returned an invalid body', { status: statusRes.status })
    }

    return { health: healthRes.body, status: statusRes.body }
  }

  async props({ signal } = {}) {
    return this.request('GET', '/props', { timeoutMs: this.healthTimeoutMs, signal })
  }

  async wake({ signal } = {}) {
    return this.request('POST', '/wake', { body: {}, timeoutMs: this.controlTimeoutMs, signal })
  }

  async load(model, { signal } = {}) {
    return this.request('POST', '/v1/load', {
      body: { model },
      timeoutMs: this.loadTimeoutMs,
      signal,
    })
  }

  async pause(unload, { signal } = {}) {
    return this.request('POST', '/pause', {
      body: { unload: Boolean(unload) },
      timeoutMs: this.controlTimeoutMs,
      signal,
    })
  }
}