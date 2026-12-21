/** Pure normalization and UI state projection helpers for Basalt 0.10.0. */

function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function nonNegativeNumber(value, fallback = 0) {
  const n = numberOrNull(value)
  return n === null ? fallback : Math.max(0, n)
}

/** Human-readable model name from Basalt `/props`; falls back to alias when unavailable. */
export function deriveModelDisplay(props, fallback = null) {
  if (!props || typeof props !== 'object') return fallback
  const modelPath = typeof props.model_path === 'string' ? props.model_path.trim() : ''
  if (modelPath) {
    const parts = modelPath.split(/[\\/]+/).filter(Boolean)
    const base = parts.length > 0 ? parts[parts.length - 1] : ''
    const name = base.replace(/\.(basalt|gguf|safetensors|bin)$/i, '').trim()
    if (name) return name
  }
  const alias = typeof props.model_alias === 'string' ? props.model_alias.trim() : ''
  return alias || fallback
}

export function normalizeUpstream(health, status, config) {
  const h = health && typeof health === 'object' ? health : {}
  const s = status && typeof status === 'object' ? status : {}

  const loading =
    h.loading === true ||
    h.status === 'loading' ||
    h.status === 'starting' ||
    s.loading === true
  const loaded = h.loaded === true || s.loaded === true
  const paused = s.paused === true || h.paused === true

  const concurrency = s.concurrency && typeof s.concurrency === 'object' ? s.concurrency : {}
  const activity = s.activity && typeof s.activity === 'object' ? s.activity : {}
  const queueLimits = s.queue_limits && typeof s.queue_limits === 'object' ? s.queue_limits : {}

  const queued = nonNegativeNumber(concurrency.queued ?? queueLimits.waiting, 0)
  const inFlight = numberOrNull(activity.in_flight)
  const running =
    numberOrNull(concurrency.running) ??
    (inFlight === null ? 0 : Math.max(0, inFlight - queued))
  const preempted = nonNegativeNumber(concurrency.preempted, 0)
  const busy = running > 0 || queued > 0 || preempted > 0
  const swapActive = Boolean(s.swap || h.swap)

  const rawPercent = numberOrNull(h.percent)
  const percent =
    loading && rawPercent !== null ? Math.min(100, Math.max(0, rawPercent)) : null
  const loadObj = s.load && typeof s.load === 'object' ? s.load : {}

  const rawContext =
    numberOrNull(h.max_context) ??
    numberOrNull(s.cache_max_tokens) ??
    numberOrNull(s.context?.native) ??
    null
  const context = rawContext !== null && rawContext > 0 ? rawContext : null

  return {
    model: config.model,
    loaded,
    loading,
    paused,
    busy,
    running,
    queued,
    preempted,
    swapActive,
    percent,
    load_gib: loading ? numberOrNull(loadObj.gib) : null,
    context,
  }
}

export function projectState({ connection, operation, loadFailed, protocolError }, facts) {
  if (connection === 'offline') return 'offline'
  if (connection === 'auth_error' || protocolError) return 'error'
  if (operation === 'stopping') return 'stopping'
  if (loadFailed && !facts.loading && !facts.loaded) return 'error'

  if (facts.loaded && !facts.loading && !facts.paused) {
    return facts.busy ? 'busy' : 'ready'
  }
  if (operation === 'starting' || facts.loading) return 'loading'
  if (facts.paused && facts.loaded) return 'paused_loaded'
  if (facts.paused) return 'paused_unloaded'
  return 'unloaded'
}

export function isPausedAndFullyUnloaded(facts) {
  return (
    facts.paused === true &&
    facts.loaded === false &&
    facts.loading === false &&
    facts.busy === false &&
    facts.swapActive === false
  )
}