import test from 'node:test'
import assert from 'node:assert/strict'

import { BasaltController, endpointForPlatform } from '../lib/controller.js'
import { deriveModelDisplay, normalizeUpstream, projectState } from '../lib/state.js'
import { HttpBasaltClient, UpstreamError } from '../lib/upstream.js'
import { startMockBasalt } from './mock-basalt.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('Host chooses fixed loopback endpoint per platform (never from Client)', () => {
  assert.equal(endpointForPlatform('win32'), 'http://127.0.0.1:8090')
  assert.equal(endpointForPlatform('darwin'), 'http://127.0.0.1:18090')
  assert.equal(endpointForPlatform('linux'), 'http://127.0.0.1:18090')
})

async function waitFor(predicate, { timeoutMs = 3000, intervalMs = 10, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = predicate()
    if (value) return value
    await sleep(intervalMs)
  }
  throw new Error(`timed out waiting for ${label}`)
}

function buildClient(mock, { apiKey = 'test-key', healthTimeoutMs = 300, controlTimeoutMs = 400, loadTimeoutMs = 1500 } = {}) {
  return new HttpBasaltClient({
    endpoint: mock.url,
    getApiKey: async () => apiKey,
    healthTimeoutMs,
    controlTimeoutMs,
    loadTimeoutMs,
  })
}

function buildController(client, config = {}, logs = []) {
  return new BasaltController({
    client,
    config: {
      pollActiveMs: 15,
      pollStoppingMs: 20,
      pollIdleMs: 40,
      pollOfflineMinMs: 15,
      pollOfflineMaxMs: 60,
      wakeTimeoutMs: 400,
      stopBackoffMs: [15, 20, 30],
      ...config,
    },
    log: (entry) => logs.push(entry),
  })
}

async function setup(t, mockOptions = {}, clientOptions = {}, config = {}) {
  const mock = await startMockBasalt(mockOptions)
  const logs = []
  const client = buildClient(mock, clientOptions)
  const controller = buildController(client, config, logs)
  t.after(async () => {
    controller.dispose()
    await mock.close()
  })
  return { mock, client, controller, logs }
}

test('pause unload:false keeps the model loaded (paused_loaded), never paused_unloaded', () => {
  const facts = normalizeUpstream(
    { status: 'ok', model: 'unbound', loaded: true, loading: false, percent: null, max_context: 262144 },
    {
      service: 'basalt',
      model: 'unbound',
      loaded: true,
      loading: false,
      paused: true,
      concurrency: { running: 0, queued: 0, preempted: 0 },
    },
    { model: 'unbound' },
  )
  assert.equal(facts.paused, true)
  assert.equal(facts.loaded, true)
  assert.equal(
    projectState({ connection: 'online', operation: 'idle', loadFailed: false, protocolError: false }, facts),
    'paused_loaded',
  )

  const loadingFacts = normalizeUpstream(
    { status: 'loading', model: 'unbound', loaded: false, loading: true, percent: 16, max_context: null },
    { service: 'basalt', model: 'unbound', loaded: false, loading: true, paused: true, context: { native: 0 } },
    { model: 'unbound' },
  )
  assert.equal(loadingFacts.context, null)
})

test('model display name derives from /props model_path while control alias stays unbound', async (t) => {
  const { mock, controller } = await setup(t)
  await controller.start()
  const snap = controller.getSnapshot()
  assert.equal(snap.model, 'unbound')
  assert.equal(snap.model_display, 'Qwen4-35B-A3B-Unbound-NVFP4')
  assert.equal(mock.state.propsCalls, 1)

  await controller.refreshFresh()
  assert.equal(mock.state.propsCalls, 1)

  // Pure fallback behavior for POSIX paths and missing metadata.
  assert.equal(deriveModelDisplay({ model_path: '/models/unbound/Qwen4-35B-A3B.basalt' }), 'Qwen4-35B-A3B')
  assert.equal(deriveModelDisplay({ model_alias: 'unbound' }, 'unbound'), 'unbound')
  assert.equal(deriveModelDisplay(null, 'unbound'), 'unbound')
})

test('paused_loaded recovery after Host restart, restore, idle stop, unload:false semantics', async (t) => {
  const { mock, client, controller } = await setup(t, { paused: true, loaded: true })

  await controller.start()
  let snap = controller.getSnapshot()
  assert.equal(snap.state, 'paused_loaded')
  assert.equal(snap.paused, true)
  assert.equal(snap.loaded, true)
  assert.equal(snap.stale, false)
  assert.equal(snap.operation, 'idle')
  assert.equal(snap.context, 262144)

  // `/pause {"unload":false}` only pauses admission; it must not be
  // normalized as unloaded or as a soft unload.
  const pauseFalse = await client.pause(false)
  assert.equal(pauseFalse.status, 200)
  assert.deepEqual(pauseFalse.body, { status: 'paused' })
  snap = await controller.refreshFresh()
  assert.equal(snap.state, 'paused_loaded')
  assert.equal(snap.loaded, true)

  // Restore from paused_loaded: wake only, no load call.
  const restore = await controller.startModel()
  assert.equal(restore.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'ready', { label: 'ready after restore' })
  assert.equal(mock.state.wakeCalls, 1)
  assert.equal(mock.state.loadCalls, 0)
  assert.equal(mock.state.paused, false)

  // Idle stop: hard close via pause unload:true.
  const stop = await controller.stopModel()
  assert.equal(stop.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'paused_unloaded', { label: 'paused_unloaded' })
  assert.equal(mock.state.loaded, false)
  assert.equal(mock.state.paused, true)
  assert.equal(mock.state.pauseCalls.at(-1).unload, true)
  snap = controller.getSnapshot()
  assert.equal(snap.state, 'paused_unloaded')
  assert.equal(snap.loaded, false)
  assert.equal(snap.paused, true)
  assert.equal(snap.operation, 'idle')

  // Stopping an already closed server is a no-op 200.
  const again = await controller.stopModel()
  assert.equal(again.status, 200)
})

test('lazy unloaded -> stop pauses admission, start wakes then loads with real progress; duplicate calls', async (t) => {
  const { mock, controller } = await setup(
    t,
    { loaded: false, paused: false, loadDelayMs: 180, loadProgressMs: 10 },
    { loadTimeoutMs: 2500 },
  )
  await controller.start()
  assert.equal(controller.getSnapshot().state, 'unloaded')

  // Closing an unloaded but unpaused server still pauses admission.
  let res = await controller.stopModel()
  assert.equal(res.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'paused_unloaded', { label: 'paused_unloaded from unloaded' })
  assert.deepEqual(mock.state.pauseCalls.at(-1), { unload: true })

  // Start from paused_unloaded must call /wake then /v1/load.
  const snapshots = []
  const recorder = setInterval(() => {
    snapshots.push(controller.getSnapshot())
  }, 5)
  t.after(() => clearInterval(recorder))

  const first = controller.startModel()
  const second = controller.startModel()
  const [r1, r2] = await Promise.all([first, second])
  assert.equal(r1.status, 202)
  assert.equal(r2.status, 202)

  await waitFor(() => controller.getSnapshot().state === 'ready', { label: 'ready after load', timeoutMs: 4000 })
  clearInterval(recorder)

  const loadingSeen = snapshots.some((s) => s.state === 'loading')
  const progressSeen = snapshots.some(
    (s) => s.state === 'loading' && typeof s.percent === 'number' && s.percent >= 0 && s.percent <= 100,
  )
  assert.equal(loadingSeen, true, 'should observe loading state')
  assert.equal(progressSeen, true, 'should observe real /health.percent progress')
  assert.equal(mock.state.wakeCalls, 1)
  assert.equal(mock.state.loadCalls, 1, 'duplicate start must not spawn a second load')
  assert.deepEqual(mock.state.loadBodies[0], { model: 'unbound' })
  assert.equal(controller.getSnapshot().state, 'ready')
  assert.equal(controller.getSnapshot().percent, null)
})

test('loading disables stop (409) and starting disables stop (409)', async (t) => {
  const { mock, controller } = await setup(t, { loadDelayMs: 200 }, { loadTimeoutMs: 2000 })
  await controller.start()

  const startPromise = controller.startModel()
  const stopDuringStarting = await controller.stopModel()
  assert.equal(stopDuringStarting.status, 409)
  assert.equal(stopDuringStarting.body.error.code, 'operation_in_progress')

  await startPromise
  await waitFor(() => controller.getSnapshot().state === 'loading', { label: 'loading state' })

  // Wait out the operation lock? `starting` is still the operation during
  // loading, so stop is a 409; after the start finishes, try a fresh load
  // state driven by another client to check load_in_progress too.
  const stopDuringLoad = await controller.stopModel()
  assert.equal(stopDuringLoad.status, 409)
  assert.equal(mock.state.pauseCalls.length, 0)

  await waitFor(
    () => controller.getSnapshot().state === 'ready' && controller.getSnapshot().operation === 'idle',
    { timeoutMs: 3000, label: 'ready' },
  )

  // Simulate an externally started load with no Host operation.
  mock.state.loaded = false
  mock.state.loading = true
  mock.state.percent = 25
  await controller.refreshFresh()
  assert.equal(controller.getSnapshot().state, 'loading')
  const stopExternalLoad = await controller.stopModel()
  assert.equal(stopExternalLoad.status, 409)
  assert.equal(stopExternalLoad.body.error.code, 'load_in_progress')
  assert.equal(mock.state.pauseCalls.length, 0)
})

test('busy stop enters stopping, rejects start, never wakes, retries and unloads after drain', async (t) => {
  const { mock, controller } = await setup(t, {
    loaded: true,
    running: 1,
    paused: false,
    loadDelayMs: 50,
  })
  await controller.start()
  assert.equal(controller.getSnapshot().state, 'busy')

  const stopRes = await controller.stopModel()
  assert.equal(stopRes.status, 202)

  await waitFor(
    () =>
      controller.getSnapshot().state === 'stopping' &&
      controller.getSnapshot().paused === true &&
      mock.state.paused === true &&
      mock.state.pauseCalls.length > 0,
    { label: 'stopping with paused admission' },
  )
  const snap = controller.getSnapshot()
  assert.equal(snap.state, 'stopping')
  assert.equal(snap.paused, true)
  assert.equal(snap.loaded, true)
  assert.equal(snap.operation, 'stopping')
  assert.equal(mock.state.wakeCalls, 0)

  // Duplicate stop returns 202 and keeps stopping.
  const stopAgain = await controller.stopModel()
  assert.equal(stopAgain.status, 202)

  // Start is forbidden during stopping and must not call /wake.
  const startConflict = await controller.startModel()
  assert.equal(startConflict.status, 409)
  assert.equal(startConflict.body.error.code, 'operation_in_progress')
  assert.equal(mock.state.wakeCalls, 0)

  // Busy drains; retry should complete the unload automatically.
  await sleep(80)
  assert.equal(controller.getSnapshot().state, 'stopping')
  assert.equal(mock.state.loaded, true)

  mock.state.running = 0
  mock.state.busy = false
  await waitFor(() => controller.getSnapshot().state === 'paused_unloaded', {
    timeoutMs: 3000,
    label: 'paused_unloaded after drain',
  })
  assert.equal(mock.state.loaded, false)
  assert.equal(mock.state.paused, true)
  assert.equal(mock.state.wakeCalls, 0)
  assert.ok(mock.state.pauseCalls.length >= 2, 'should retry pause after busy')
  assert.equal(mock.state.pauseCalls.every((call) => call.unload === true), true)
  assert.equal(controller.getSnapshot().operation, 'idle')
})

test('Host restart during stopping reconstructs paused_loaded from Basalt and can complete unload', async (t) => {
  const mock = await startMockBasalt({ loaded: true, running: 1, paused: false, loadDelayMs: 50 })
  const logs1 = []
  const client1 = buildClient(mock)
  const controller1 = buildController(client1, {}, logs1)
  t.after(async () => {
    controller1.dispose()
    await mock.close()
  })

  await controller1.start()
  const accepted = await controller1.stopModel()
  assert.equal(accepted.status, 202)
  await waitFor(() => controller1.getSnapshot().state === 'stopping' && mock.state.paused === true)

  // Simulate Harness restart: dispose the old controller while still stopping.
  controller1.dispose()
  const logs2 = []
  const client2 = buildClient(mock)
  const controller2 = buildController(client2, {}, logs2)
  t.after(() => controller2.dispose())

  await controller2.start()
  let snap = controller2.getSnapshot()
  assert.equal(snap.state, 'paused_loaded')
  assert.equal(snap.paused, true)
  assert.equal(snap.loaded, true)
  assert.equal(snap.operation, 'idle')
  assert.equal(snap.stale, false)

  const stopRes = await controller2.stopModel()
  assert.equal(stopRes.status, 202)
  mock.state.running = 0
  mock.state.busy = false
  await waitFor(() => controller2.getSnapshot().state === 'paused_unloaded', {
    timeoutMs: 3000,
    label: 'paused_unloaded after restart',
  })
  assert.equal(mock.state.loaded, false)
  assert.equal(mock.state.wakeCalls, 0)
})

test('load client timeout does not cancel a server-side load; UI stays loading then ready', async (t) => {
  const { mock, controller } = await setup(
    t,
    { loaded: false, paused: false, loadDelayMs: 260, loadProgressMs: 15 },
    { loadTimeoutMs: 30, controlTimeoutMs: 300, healthTimeoutMs: 300 },
    { pollActiveMs: 15 },
  )
  await controller.start()
  const res = await controller.startModel()
  assert.equal(res.status, 202)

  await waitFor(() => controller.getSnapshot().state === 'loading', { label: 'loading state' })
  // Let the client-side /v1/load timeout fire while the mock server keeps loading.
  await sleep(80)
  let snap = controller.getSnapshot()
  assert.equal(snap.state, 'loading')
  assert.equal(snap.operation, 'starting')
  assert.equal(snap.error, null)

  await waitFor(() => controller.getSnapshot().state === 'ready', {
    timeoutMs: 4000,
    label: 'ready after timed-out load request finished server-side',
  })
  snap = controller.getSnapshot()
  assert.equal(snap.loaded, true)
  assert.equal(snap.error, null)
  assert.equal(mock.state.loadCalls, 1)
})

test('explicit load failure surfaces error and can be retried', async (t) => {
  const { mock, controller } = await setup(t, {
    loaded: false,
    paused: false,
    loadFail: true,
    loadDelayMs: 40,
  })
  await controller.start()
  assert.equal(controller.getSnapshot().state, 'unloaded')

  const res = await controller.startModel()
  assert.equal(res.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'error', { label: 'load failure error' })
  let snap = controller.getSnapshot()
  assert.equal(snap.error.code, 'load_failed')
  assert.equal(snap.loaded, false)
  assert.equal(snap.operation, 'idle')

  mock.state.loadFail = false
  const retry = await controller.startModel()
  assert.equal(retry.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'ready', { label: 'ready after retry' })
  snap = controller.getSnapshot()
  assert.equal(snap.error, null)
  assert.equal(mock.state.loadCalls, 2)
})

test('401 is auth_error rather than offline, no key in snapshot or audit logs; start returns 502', async (t) => {
  const secret = 'very-secret-test-key'
  const mock = await startMockBasalt({ loaded: false, apiKey: secret })
  const logs = []
  const client = buildClient(mock, { apiKey: 'wrong-secret-key' })
  const controller = buildController(client, {}, logs)
  t.after(async () => {
    controller.dispose()
    await mock.close()
  })

  await controller.start()
  let snap = controller.getSnapshot()
  assert.equal(snap.state, 'error')
  assert.equal(snap.connection, 'auth_error')
  assert.equal(snap.online, false)
  assert.equal(snap.error.code, 'auth_failed')

  const startRes = await controller.startModel()
  assert.equal(startRes.status, 502)
  assert.equal(startRes.body.error.code, 'upstream_auth_failed')
  assert.equal(mock.state.loadCalls, 0)
  assert.equal(mock.state.wakeCalls, 0)

  const serialized = JSON.stringify({ snapshots: [snap, controller.getSnapshot()], logs })
  assert.equal(serialized.includes('wrong-secret-key'), false)
  assert.equal(serialized.includes(secret), false)
})

test('offline keeps stale last facts, rejects actions, and recovers when the service returns', async (t) => {
  let mock = await startMockBasalt({ loaded: true, paused: false })
  const port = mock.port
  const logs = []
  const client = buildClient(mock, { healthTimeoutMs: 150, controlTimeoutMs: 150, loadTimeoutMs: 300 })
  const controller = buildController(
    client,
    { pollIdleMs: 30, pollOfflineMinMs: 20, pollOfflineMaxMs: 80 },
    logs,
  )
  t.after(() => controller.dispose())

  await controller.start()
  assert.equal(controller.getSnapshot().state, 'ready')
  const lastUpdated = controller.getSnapshot().updated_at
  assert.ok(lastUpdated)

  await mock.close()
  await waitFor(() => controller.getSnapshot().connection === 'offline' && controller.getSnapshot().stale, {
    timeoutMs: 3000,
    label: 'offline stale state',
  })
  let snap = controller.getSnapshot()
  assert.equal(snap.state, 'offline')
  assert.equal(snap.stale, true)
  assert.equal(snap.loaded, true, 'last known model details may be retained')
  assert.equal(snap.updated_at, lastUpdated, 'last successful refresh timestamp is preserved')
  assert.ok(snap.error)
  assert.equal(snap.error.code === 'offline' || snap.error.code === 'timeout', true)

  const startOffline = await controller.startModel()
  assert.equal(startOffline.status, 503)
  assert.equal(startOffline.body.error.code, 'upstream_unreachable')
  const stopOffline = await controller.stopModel()
  assert.equal(stopOffline.status, 503)

  // Service process restarts on the same endpoint: lazy, unloaded, unpaused.
  mock = await startMockBasalt({ port, loaded: false, paused: false })
  t.after(() => mock.close())
  // Point the existing client at the new same-port mock (URL is identical).
  await waitFor(() => controller.getSnapshot().connection === 'online', {
    timeoutMs: 3000,
    label: 'online recovery',
  })
  snap = controller.getSnapshot()
  assert.equal(snap.stale, false)
  assert.equal(snap.state, 'unloaded')
  assert.equal(snap.loaded, false)
  assert.equal(snap.paused, false)
})

test('lost /pause response still converges by re-reading real state', async (t) => {
  const { mock, controller } = await setup(
    t,
    { loaded: true, paused: false, pauseDelayMs: 120 },
    { controlTimeoutMs: 30, healthTimeoutMs: 300, loadTimeoutMs: 300 },
    { stopBackoffMs: [15, 20] },
  )
  await controller.start()
  assert.equal(controller.getSnapshot().state, 'ready')

  const res = await controller.stopModel()
  assert.equal(res.status, 202)
  await waitFor(() => controller.getSnapshot().state === 'paused_unloaded', {
    timeoutMs: 3000,
    label: 'paused_unloaded after lost pause response',
  })
  assert.equal(mock.state.loaded, false)
  assert.equal(mock.state.paused, true)
  assert.equal(mock.state.wakeCalls, 0)
})

test('audit log shape contains only action/result/timing fields and no secrets', async (t) => {
  const { mock, controller, logs } = await setup(t, { loaded: false, paused: false, loadDelayMs: 40 })
  await controller.start()
  const res = await controller.startModel()
  assert.equal(res.status, 202)
  await waitFor(
    () => controller.getSnapshot().state === 'ready' && controller.getSnapshot().operation === 'idle',
    { label: 'ready' },
  )

  assert.ok(logs.some((entry) => entry.action === 'start' && entry.result === 'success'))
  for (const entry of logs) {
    assert.equal('headers' in entry, false)
    assert.equal('authorization' in entry, false)
    assert.equal(JSON.stringify(entry).includes('test-key'), false)
  }
})