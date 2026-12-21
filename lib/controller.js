import {
  deriveModelDisplay,
  isPausedAndFullyUnloaded,
  normalizeUpstream,
  projectState,
} from './state.js'

export function endpointForPlatform(platform = process.platform) {
  // Windows DSH talks to the local Basalt service directly; Mac DSH uses the
  // existing local forward 18090 -> desktop 8090. Both endpoints are fixed
  // loopback addresses chosen by the Host, never by the Client.
  return platform === 'win32' ? 'http://127.0.0.1:8090' : 'http://127.0.0.1:18090'
}

export const DEFAULT_CONFIG = {
  endpoint: endpointForPlatform(),
  model: 'unbound',
  healthTimeoutMs: 2500,
  controlTimeoutMs: 20000,
  loadTimeoutMs: 180000,
  pollActiveMs: 700,
  pollStoppingMs: 1000,
  pollIdleMs: 4000,
  pollOfflineMinMs: 1000,
  pollOfflineMaxMs: 12000,
  wakeTimeoutMs: 120000,
  stopBackoffMs: [1000, 1500, 2000, 3000, 4000, 5000],
}

const EMPTY_FACTS = {
  model: 'unbound',
  loaded: false,
  loading: false,
  paused: false,
  busy: false,
  running: 0,
  queued: 0,
  preempted: 0,
  swapActive: false,
  percent: null,
  load_gib: null,
  context: null,
}

/**
 * Host-side Basalt state machine. Basalt is the source of truth: the cached
 * facts are only ever replaced by a fresh, successful `/health` + `/v1/status`
 * read. Operations are in-memory single-flight guards; after a Host restart
 * the state is reconstructed from Basalt, including `paused_loaded`.
 */
export class BasaltController {
  constructor({ client, config = {}, log = null, clock = () => Date.now() }) {
    this.client = client
    this.config = { ...DEFAULT_CONFIG, ...config }
    this.log = log
    this.now = clock
    this.abort = new AbortController()
    this.disposed = false
    this.started = false

    this.facts = { ...EMPTY_FACTS, model: this.config.model }
    this.modelDisplay = null
    this.nextModelDisplayAttemptAt = 0
    this.connection = 'offline'
    this.operation = 'idle'
    this.stale = true
    this.protocolError = false
    this.transientError = null
    this.loadFailed = false
    this.loadError = null
    this.stopError = null

    this.updatedAt = null
    this.lastCheckedAt = null
    this.lastAttemptAt = 0
    this.offlineAttempts = 0
    this.currentState = 'offline'

    this.inflightRefresh = null
    this.ready = null
    this.loopPromise = null
    this.tasks = new Set()
    this.sleeps = new Set()
    this.operationStartedAt = null
    this.snapshot = null
    this.publish()
  }

  start() {
    if (this.started) return this.ready
    this.started = true
    this.ready = this.refreshNow()
    this.loopPromise = this.pollLoop()
    return this.ready
  }

  async waitReady() {
    if (!this.ready) return this.start()
    return this.ready
  }

  async refreshNow() {
    if (this.inflightRefresh) return this.inflightRefresh
    return this.startRefresh()
  }

  async refreshFresh() {
    while (this.inflightRefresh) {
      try {
        await this.inflightRefresh
      } catch {
        // performRefresh contains its own failures
      }
    }
    return this.startRefresh()
  }

  startRefresh() {
    let promise
    promise = this.performRefresh().finally(() => {
      if (this.inflightRefresh === promise) this.inflightRefresh = null
    })
    this.inflightRefresh = promise
    return promise
  }

  async performRefresh() {
    if (this.disposed) return this.snapshot
    const attemptAt = this.now()
    this.lastAttemptAt = attemptAt

    try {
      const { health, status } = await this.client.statusBundle({ signal: this.abort.signal })
      if (this.disposed) return this.snapshot
      if (!this.modelDisplay && attemptAt >= this.nextModelDisplayAttemptAt) {
        this.nextModelDisplayAttemptAt = attemptAt + 30000
        try {
          const propsResult = await this.client.props({ signal: this.abort.signal })
          if (this.disposed) return this.snapshot
          if (propsResult.status === 200) {
            const display = deriveModelDisplay(propsResult.body, null)
            if (display) this.modelDisplay = display
          }
        } catch (error) {
          if (this.disposed || error?.kind === 'aborted') return this.snapshot
          // `/props` is optional metadata; keep the alias fallback and retry later.
        }
      }
      const facts = normalizeUpstream(health, status, this.config)
      this.facts = facts
      this.connection = 'online'
      this.stale = false
      this.protocolError = false
      this.transientError = null
      this.offlineAttempts = 0
      this.updatedAt = attemptAt
      this.lastCheckedAt = attemptAt
      if (facts.loading || facts.loaded) {
        this.loadFailed = false
        this.loadError = null
      }
      this.publish()
    } catch (error) {
      if (this.disposed || error?.kind === 'aborted') return this.snapshot
      this.applyRefreshFailure(error, attemptAt)
    }
    return this.snapshot
  }

  applyRefreshFailure(error, attemptAt = this.now()) {
    this.lastCheckedAt = attemptAt
    this.stale = true
    if (error?.kind === 'auth' || error?.kind === 'credentials') {
      this.connection = 'auth_error'
      this.protocolError = false
      this.transientError = {
        code: error.kind === 'credentials' ? 'credential_unavailable' : 'auth_failed',
        message:
          error.kind === 'credentials'
            ? '无法读取 BASALT_API_KEY，请检查 DSH 凭据配置'
            : 'Basalt 鉴权失败，请检查 BASALT_API_KEY',
      }
    } else if (error?.kind === 'network' || error?.kind === 'timeout') {
      this.connection = 'offline'
      this.protocolError = false
      this.offlineAttempts += 1
      this.transientError = {
        code: error.kind === 'timeout' ? 'timeout' : 'offline',
        message: error.kind === 'timeout' ? '连接 Basalt 超时' : '无法连接 Basalt 服务',
      }
    } else {
      this.connection = 'online'
      this.protocolError = true
      this.transientError = {
        code: error?.kind === 'protocol' ? 'invalid_status' : 'upstream_error',
        message:
          error?.kind === 'protocol'
            ? '无法解析 Basalt 状态响应'
            : 'Basalt 返回了异常状态',
      }
    }
    this.publish()
  }

  publish() {
    const facts = this.facts
    const state = projectState(
      {
        connection: this.connection,
        operation: this.operation,
        loadFailed: this.loadFailed,
        protocolError: this.protocolError,
      },
      facts,
    )
    this.currentState = state

    let error = null
    if (this.connection === 'offline' || this.connection === 'auth_error' || this.protocolError) {
      error = this.transientError ? { ...this.transientError } : null
    } else if (this.loadFailed && !facts.loading && !facts.loaded) {
      error = this.loadError ? { ...this.loadError } : { code: 'load_failed', message: '模型加载失败' }
    } else if (this.stopError) {
      error = { ...this.stopError }
    }

    this.snapshot = {
      state,
      online: this.connection === 'online',
      connection: this.connection,
      stale: this.stale,
      model: this.config.model,
      model_display: this.modelDisplay || this.config.model,
      loaded: facts.loaded,
      loading: facts.loading,
      paused: facts.paused,
      busy: facts.busy,
      running: facts.running,
      queued: facts.queued,
      preempted: facts.preempted,
      percent: facts.loading ? facts.percent : null,
      load_gib: facts.loading ? facts.load_gib : null,
      context: facts.context,
      operation: this.operation,
      error,
      updated_at: this.updatedAt === null ? null : new Date(this.updatedAt).toISOString(),
      checked_at: this.lastCheckedAt === null ? null : new Date(this.lastCheckedAt).toISOString(),
    }
  }

  getSnapshot() {
    if (!this.snapshot) this.publish()
    return this.snapshot
  }

  async startModel() {
    if (this.disposed) {
      return { status: 503, body: this.errorBody('unavailable', '插件当前不可用') }
    }
    if (this.operation === 'stopping') {
      return {
        status: 409,
        body: {
          error: { code: 'operation_in_progress', message: '正在关闭模型，当前不能启动' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.operation === 'starting') {
      return { status: 202, body: this.getSnapshot() }
    }

    this.operation = 'starting'
    this.operationStartedAt = this.now()
    this.loadFailed = false
    this.loadError = null
    this.stopError = null
    this.publish()

    await this.refreshFresh()
    if (this.disposed) return { status: 503, body: this.errorBody('unavailable', '插件当前不可用') }

    if (this.connection === 'offline') {
      this.resetOperation()
      return {
        status: 503,
        body: {
          error: { code: 'upstream_unreachable', message: '无法连接 Basalt 服务' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.connection === 'auth_error') {
      this.resetOperation()
      return {
        status: 502,
        body: {
          error: { code: 'upstream_auth_failed', message: 'Basalt 鉴权失败' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.protocolError) {
      this.resetOperation()
      return {
        status: 502,
        body: {
          error: { code: 'upstream_error', message: '暂时无法读取 Basalt 状态' },
          status: this.getSnapshot(),
        },
      }
    }

    const facts = this.facts
    if (facts.loaded && !facts.loading && !facts.paused) {
      this.resetOperation()
      return { status: 200, body: this.getSnapshot() }
    }

    this.spawn(this.runStart())
    this.audit('start', 'accepted', { state: this.currentState })
    return { status: 202, body: this.getSnapshot() }
  }

  async runStart() {
    const { config } = this
    const startedAt = this.now()
    let loadIssued = false
    let loadSettled = false
    let unconfirmedChecks = 0
    let wakeBusySince = null
    let wakeFailures = 0
    let wakeRetryStep = 0

    try {
      while (!this.disposed && this.operation === 'starting') {
        if (this.connection === 'auth_error') {
          this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
          return
        }
        if (this.connection === 'offline') {
          await this.sleep(300)
          continue
        }
        if (this.protocolError) {
          this.finishStartFailure('status_unavailable', '暂时无法读取 Basalt 状态', startedAt)
          return
        }

        const facts = this.facts
        if (facts.loaded && !facts.loading && !facts.paused) {
          this.finishStartSuccess(startedAt)
          return
        }

        if (facts.loading) {
          wakeBusySince = null
          wakeFailures = 0
          wakeRetryStep = 0
          if (!loadIssued) unconfirmedChecks = 0
          await this.sleep(config.pollActiveMs)
          continue
        }

        if (facts.paused) {
          if (wakeBusySince !== null && this.now() - wakeBusySince > config.wakeTimeoutMs) {
            this.finishStartFailure(
              'wake_busy',
              '恢复服务超时：仍有请求占用，待排空后重试',
              startedAt,
            )
            return
          }

          let res
          try {
            res = await this.client.wake({ signal: this.abort.signal })
          } catch (error) {
            if (error?.kind === 'aborted' || this.disposed) return
            if (error?.kind === 'auth') {
              await this.refreshFresh()
              this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
              return
            }
            await this.refreshFresh()
            if (this.connection === 'offline') {
              await this.sleep(300)
              continue
            }
            wakeFailures += 1
            if (wakeFailures >= 3) {
              this.finishStartFailure('wake_failed', '恢复服务失败，请稍后重试', startedAt)
              return
            }
            await this.sleep(this.wakeDelay(wakeRetryStep++))
            continue
          }

          await this.refreshFresh()
          if (res.status === 200 && (res.body?.status === 'awake' || res.body?.status === 'not loaded')) {
            wakeBusySince = null
            wakeFailures = 0
            wakeRetryStep = 0
            continue
          }
          if (res.status === 409) {
            if (wakeBusySince === null) wakeBusySince = this.now()
            await this.sleep(this.wakeDelay(wakeRetryStep++))
            continue
          }
          if (res.status === 401 || res.status === 403) {
            this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
            return
          }
          wakeFailures += 1
          if (wakeFailures >= 3) {
            this.finishStartFailure('wake_failed', '恢复服务失败，请稍后重试', startedAt)
            return
          }
          await this.sleep(this.wakeDelay(wakeRetryStep++))
          continue
        }

        if (!loadIssued) {
          loadIssued = true
          loadSettled = false
          unconfirmedChecks = 0
          let res
          try {
            res = await this.client.load(config.model, { signal: this.abort.signal })
          } catch (error) {
            if (error?.kind === 'aborted' || this.disposed) return
            if (error?.kind === 'auth') {
              await this.refreshFresh()
              this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
              return
            }
            // A client timeout does not cancel a server-side load. Read the
            // real state before deciding; stay loading while /health says so.
            await this.refreshFresh()
            loadSettled = true
            if (this.connection === 'offline') {
              await this.sleep(300)
              continue
            }
            if (this.connection === 'auth_error') {
              this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
              return
            }
            if (this.facts.loading) continue
            if (this.facts.loaded && !this.facts.paused) {
              this.finishStartSuccess(startedAt)
              return
            }
            this.finishStartFailure(
              'load_unconfirmed',
              '启动结果未确认，请重新确认状态后重试',
              startedAt,
            )
            return
          }

          await this.refreshFresh()
          loadSettled = true
          if (res.status === 200) {
            if (this.facts.loading) continue
            if (this.facts.loaded && !this.facts.paused) {
              this.finishStartSuccess(startedAt)
              return
            }
            continue
          }
          if (res.status === 409) {
            if (this.facts.loading || (this.facts.loaded && !this.facts.paused)) continue
            this.finishStartFailure('load_busy', '模型当前忙碌，无法启动', startedAt)
            return
          }
          if (res.status === 401 || res.status === 403) {
            this.finishStartFailure('auth_failed', 'Basalt 鉴权失败，请检查 BASALT_API_KEY', startedAt)
            return
          }
          if (this.facts.loading) continue
          this.finishStartFailure('load_failed', '模型加载失败，请稍后重试', startedAt)
          return
        }

        if (loadSettled) {
          unconfirmedChecks += 1
          if (unconfirmedChecks >= 3) {
            this.finishStartFailure(
              'load_unconfirmed',
              '启动结果未确认，请重新确认状态后重试',
              startedAt,
            )
            return
          }
        }
        await this.sleep(config.pollActiveMs)
        await this.refreshFresh()
      }
    } catch {
      if (!this.disposed) {
        this.finishStartFailure('internal_error', '插件内部错误', startedAt)
      }
    }
  }

  finishStartSuccess(startedAt) {
    if (this.disposed) return
    this.operation = 'idle'
    this.operationStartedAt = null
    this.loadFailed = false
    this.loadError = null
    this.stopError = null
    this.publish()
    this.audit('start', 'success', { durationMs: this.now() - startedAt })
  }

  finishStartFailure(code, message, startedAt) {
    if (this.disposed) return
    this.operation = 'idle'
    this.operationStartedAt = null
    if (code === 'auth_failed') {
      if (this.connection !== 'auth_error') {
        this.connection = 'auth_error'
        this.stale = true
        this.transientError = { code: 'auth_failed', message }
      }
    } else {
      this.loadFailed = true
      this.loadError = { code, message }
    }
    this.publish()
    this.audit('start', 'failed', {
      code,
      durationMs: this.now() - startedAt,
    })
  }

  async stopModel() {
    if (this.disposed) {
      return { status: 503, body: this.errorBody('unavailable', '插件当前不可用') }
    }
    if (this.operation === 'starting') {
      return {
        status: 409,
        body: {
          error: { code: 'operation_in_progress', message: '正在启动模型，第一版暂不支持取消加载' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.operation === 'stopping') {
      return { status: 202, body: this.getSnapshot() }
    }

    this.operation = 'stopping'
    this.operationStartedAt = this.now()
    this.stopError = null
    this.publish()

    await this.refreshFresh()
    if (this.disposed) return { status: 503, body: this.errorBody('unavailable', '插件当前不可用') }

    if (this.connection === 'offline') {
      this.resetOperation()
      return {
        status: 503,
        body: {
          error: { code: 'upstream_unreachable', message: '无法连接 Basalt 服务' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.connection === 'auth_error') {
      this.resetOperation()
      return {
        status: 502,
        body: {
          error: { code: 'upstream_auth_failed', message: 'Basalt 鉴权失败' },
          status: this.getSnapshot(),
        },
      }
    }
    if (this.protocolError) {
      this.resetOperation()
      return {
        status: 502,
        body: {
          error: { code: 'upstream_error', message: '暂时无法读取 Basalt 状态' },
          status: this.getSnapshot(),
        },
      }
    }

    const facts = this.facts
    if (isPausedAndFullyUnloaded(facts)) {
      this.resetOperation()
      return { status: 200, body: this.getSnapshot() }
    }
    if (facts.loading && !facts.paused) {
      this.resetOperation()
      return {
        status: 409,
        body: {
          error: { code: 'load_in_progress', message: '模型正在加载，第一版暂不支持取消加载' },
          status: this.getSnapshot(),
        },
      }
    }

    this.spawn(this.runStop())
    this.audit('stop', 'accepted', { state: this.currentState })
    return { status: 202, body: this.getSnapshot() }
  }

  async runStop() {
    const { config } = this
    const startedAt = this.now()
    let backoffStep = 0
    let protocolFailures = 0
    let ambiguousFailures = 0

    try {
      while (!this.disposed && this.operation === 'stopping') {
        if (this.connection === 'auth_error') {
          this.finishStopFailure(
            'auth_failed',
            'Basalt 鉴权失败，请检查 BASALT_API_KEY',
            startedAt,
            true,
          )
          return
        }
        if (this.connection === 'offline') {
          await this.sleep(300)
          continue
        }

        await this.refreshFresh()
        if (this.disposed || this.operation !== 'stopping') return

        if (this.connection === 'auth_error') {
          this.finishStopFailure(
            'auth_failed',
            'Basalt 鉴权失败，请检查 BASALT_API_KEY',
            startedAt,
            true,
          )
          return
        }
        if (this.connection === 'offline') {
          await this.sleep(300)
          continue
        }
        if (this.protocolError) {
          protocolFailures += 1
          if (protocolFailures >= 3) {
            this.finishStopFailure('status_unavailable', '无法读取 Basalt 状态，关闭未确认', startedAt)
            return
          }
          await this.sleep(this.stopBackoff(backoffStep++))
          continue
        }
        protocolFailures = 0

        if (isPausedAndFullyUnloaded(this.facts)) {
          this.finishStopSuccess(startedAt)
          return
        }

        let res
        try {
          res = await this.client.pause(true, { signal: this.abort.signal })
        } catch (error) {
          if (error?.kind === 'aborted' || this.disposed) return
          if (error?.kind === 'auth') {
            await this.refreshFresh()
            this.finishStopFailure(
              'auth_failed',
              'Basalt 鉴权失败，请检查 BASALT_API_KEY',
              startedAt,
              true,
            )
            return
          }
          // A lost pause response is uncertain: read real state before acting.
          await this.refreshFresh()
          if (this.connection === 'offline') {
            await this.sleep(300)
            continue
          }
          if (this.connection === 'auth_error') {
            this.finishStopFailure(
              'auth_failed',
              'Basalt 鉴权失败，请检查 BASALT_API_KEY',
              startedAt,
              true,
            )
            return
          }
          if (isPausedAndFullyUnloaded(this.facts)) {
            this.finishStopSuccess(startedAt)
            return
          }
          await this.sleep(this.stopBackoff(backoffStep++))
          continue
        }

        if (res.status === 401 || res.status === 403) {
          await this.refreshFresh()
          this.finishStopFailure(
            'auth_failed',
            'Basalt 鉴权失败，请检查 BASALT_API_KEY',
            startedAt,
            true,
          )
          return
        }

        if (res.status === 200 && res.body && typeof res.body === 'object') {
          const body = res.body
          if (body.status !== 'paused') {
            ambiguousFailures += 1
            await this.refreshFresh()
            if (isPausedAndFullyUnloaded(this.facts)) {
              this.finishStopSuccess(startedAt)
              return
            }
            if (ambiguousFailures >= 3) {
              this.finishStopFailure('stop_unconfirmed', '关闭结果未确认，请重试', startedAt)
              return
            }
            await this.sleep(this.stopBackoff(backoffStep++))
            continue
          }

          const unload = body.unload
          if (unload === 'unloaded' || unload === 'not loaded') {
            await this.refreshFresh()
            if (this.connection === 'offline' || this.connection === 'auth_error') continue
            if (isPausedAndFullyUnloaded(this.facts)) {
              this.finishStopSuccess(startedAt)
              return
            }
            await this.sleep(this.stopBackoff(backoffStep++))
            continue
          }

          if (unload === 'busy') {
            // Admission is paused, but old work has not drained. Stay
            // stopping, never wake the server, and retry after backoff.
            await this.refreshFresh()
            if (this.disposed || this.operation !== 'stopping') return
            if (this.connection === 'auth_error') {
              this.finishStopFailure(
                'auth_failed',
                'Basalt 鉴权失败，请检查 BASALT_API_KEY',
                startedAt,
                true,
              )
              return
            }
            await this.sleep(this.stopBackoff(backoffStep++))
            continue
          }

          if (unload === undefined) {
            // `/pause {"unload":false}` answers `{status:"paused"}` without
            // `unload`. It never unloads the model; verify the real state.
            await this.refreshFresh()
            if (this.connection === 'offline') continue
            if (isPausedAndFullyUnloaded(this.facts)) {
              this.finishStopSuccess(startedAt)
              return
            }
            ambiguousFailures += 1
            if (ambiguousFailures >= 3) {
              this.finishStopFailure('stop_unconfirmed', '关闭结果未确认，请重试', startedAt)
              return
            }
            await this.sleep(this.stopBackoff(backoffStep++))
            continue
          }

          ambiguousFailures += 1
          await this.refreshFresh()
          if (isPausedAndFullyUnloaded(this.facts)) {
            this.finishStopSuccess(startedAt)
            return
          }
          if (ambiguousFailures >= 3) {
            this.finishStopFailure('stop_unconfirmed', '关闭结果未确认，请重试', startedAt)
            return
          }
          await this.sleep(this.stopBackoff(backoffStep++))
          continue
        }

        // Unexpected non-200 response: check reality before deciding.
        await this.refreshFresh()
        if (this.connection === 'offline') {
          await this.sleep(300)
          continue
        }
        if (isPausedAndFullyUnloaded(this.facts)) {
          this.finishStopSuccess(startedAt)
          return
        }
        ambiguousFailures += 1
        if (ambiguousFailures >= 3) {
          this.finishStopFailure('stop_failed', '关闭模型失败，请稍后重试', startedAt)
          return
        }
        await this.sleep(this.stopBackoff(backoffStep++))
      }
    } catch {
      if (!this.disposed) {
        this.finishStopFailure('internal_error', '插件内部错误', startedAt)
      }
    }
  }

  finishStopSuccess(startedAt) {
    if (this.disposed) return
    this.operation = 'idle'
    this.operationStartedAt = null
    this.stopError = null
    this.publish()
    this.audit('stop', 'success', { durationMs: this.now() - startedAt })
  }

  finishStopFailure(code, message, startedAt, isAuth = false) {
    if (this.disposed) return
    this.operation = 'idle'
    this.operationStartedAt = null
    if (isAuth) {
      if (this.connection !== 'auth_error') {
        this.connection = 'auth_error'
        this.stale = true
        this.transientError = { code: 'auth_failed', message }
      }
    } else {
      this.stopError = { code, message }
    }
    this.publish()
    this.audit('stop', 'failed', {
      code,
      durationMs: this.now() - startedAt,
    })
  }

  resetOperation() {
    this.operation = 'idle'
    this.operationStartedAt = null
    this.publish()
  }

  spawn(promise) {
    this.tasks.add(promise)
    promise.finally(() => {
      this.tasks.delete(promise)
    })
  }

  sleep(ms) {
    return new Promise((resolve) => {
      if (this.disposed) {
        resolve(false)
        return
      }
      const entry = { timer: null, resolve }
      entry.timer = setTimeout(() => {
        this.sleeps.delete(entry)
        resolve(true)
      }, Math.max(0, ms))
      this.sleeps.add(entry)
    })
  }

  stopBackoff(step) {
    const values = this.config.stopBackoffMs
    return values[Math.min(step, values.length - 1)]
  }

  wakeDelay(step) {
    const sequence = [1000, 1500, 2000, 3000, 4000, 5000]
    return sequence[Math.min(step, sequence.length - 1)]
  }

  offlineDelay() {
    const exponent = Math.max(0, Math.min(this.offlineAttempts - 1, 4))
    return Math.min(
      this.config.pollOfflineMaxMs,
      this.config.pollOfflineMinMs * 2 ** exponent,
    )
  }

  nextPollDelay() {
    if (this.operation === 'starting' || (this.facts.loading && this.operation !== 'stopping')) {
      return this.config.pollActiveMs
    }
    if (this.operation === 'stopping') {
      if (this.connection === 'offline') return this.offlineDelay()
      return this.config.pollStoppingMs
    }
    if (this.connection === 'offline') return this.offlineDelay()
    return this.config.pollIdleMs
  }

  async pollLoop() {
    while (!this.disposed) {
      await this.refreshNow()
      if (this.disposed) break
      await this.sleep(this.nextPollDelay())
    }
  }

  async waitForIdle(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (this.operation === 'idle' && !this.inflightRefresh) return this.getSnapshot()
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    return this.getSnapshot()
  }

  errorBody(code, message) {
    return { error: { code, message }, status: this.getSnapshot() }
  }

  audit(action, result, extra = {}) {
    if (typeof this.log !== 'function') return
    const entry = {
      ts: new Date(this.now()).toISOString(),
      action,
      result,
      ...extra,
    }
    try {
      this.log(entry)
    } catch {
      // Logging must never break control paths.
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.abort.abort()
    for (const entry of this.sleeps) {
      clearTimeout(entry.timer)
      entry.resolve(false)
    }
    this.sleeps.clear()
  }
}