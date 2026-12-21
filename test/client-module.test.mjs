import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientPath = path.resolve(here, '..', 'client.js')

function loadClientModule() {
  let registered = null
  globalThis.window = {
    __ModuleLoader__: {
      load(definition) {
        registered = definition
      },
    },
  }
  const reactStub = {
    createElement: () => null,
    useState: (initial) => [initial, () => {}],
    useEffect: () => {},
    useRef: () => ({ current: null }),
  }
  const source = fs.readFileSync(clientPath, 'utf8')
  // The bundle is a browser script; evaluate it with a minimal loader shim.
  new Function('window', source)(globalThis.window)
  assert.ok(registered)
  assert.equal(registered.id, '@local/basalt-control')
  return registered.factory((name) => {
    if (name === 'react') return reactStub
    if (name === 'react-dom') return { createPortal: (node) => node }
    throw new Error('unexpected client module: ' + name)
  })
}

test('client bundle registers the documented module shape and slots', () => {
  const mod = loadClientModule()
  assert.equal(mod.name, 'basalt-control')
  assert.deepEqual(mod.inject, ['slots', 'locale'])
  assert.equal(typeof mod.apply, 'function')

  const effects = []
  const slotRegistrations = []
  let dictionaries = null

  const ctx = {
    effect(fn, label) {
      const cleanup = fn()
      effects.push({ label, cleanup })
    },
    locale: {
      register(ns, dict) {
        assert.equal(ns, 'basaltControl')
        dictionaries = dict
        return () => {}
      },
      bind() {
        return (key) => (dictionaries?.zh?.[key] ?? key)
      },
    },
    slots: {
      inject(owner, fn) {
        fn()
        return () => {}
      },
      register(options, component) {
        slotRegistrations.push({ options, component })
        return () => {}
      },
    },
  }

  mod.apply(ctx)

  const names = slotRegistrations.map((entry) => entry.options.name)
  assert.deepEqual(names.sort(), ['shell.overlay', 'sidebar.footer.action'])
  for (const entry of slotRegistrations) {
    assert.equal(typeof entry.component, 'function')
    assert.equal(entry.options.locale, 'basaltControl')
  }

  assert.ok(dictionaries.zh)
  assert.ok(dictionaries.en)
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  assert.equal(dictionaries.zh['action.start'], '启动模型')
  assert.equal(dictionaries.zh['action.stop'], '关闭模型')
  assert.equal(dictionaries.zh['action.completeUnload'], '完成卸载')
  assert.equal(dictionaries.zh['action.restore'], '恢复服务')
  assert.equal(dictionaries.zh.title, 'Basalt · unbound')
  assert.ok(dictionaries.zh.closeHint.includes('关闭会暂停所有客户端的新请求'))

  // Every t('...') lookup in client.js must exist in both dictionaries.
  const source = fs.readFileSync(clientPath, 'utf8')
  const keys = new Set([...source.matchAll(/\bt\('([^']+)'\)/g)].map((match) => match[1]))
  for (const key of keys) {
    assert.ok(key in dictionaries.zh, `missing zh key: ${key}`)
    assert.ok(key in dictionaries.en, `missing en key: ${key}`)
  }

  for (const entry of effects) {
    if (typeof entry.cleanup === 'function') entry.cleanup()
  }
})

test('plugin icon uses monochrome geometric core with hover animation keyframes', () => {
  const source = fs.readFileSync(clientPath, 'utf8')
  assert.ok(source.includes('basalt-orbit-spin'))
  assert.ok(source.includes('basalt-core-pulse'))
  assert.ok(source.includes('function BasaltIcon'))
  assert.ok(source.includes('animate: hover'))
  const iconSvg = fs.readFileSync(path.resolve(here, '..', 'icon.svg'), 'utf8')
  assert.ok(iconSvg.includes('M12 2.8 19.95'))
  assert.ok(iconSvg.includes('#1F1F1F'))
  assert.equal(iconSvg.includes('#60a5fa'), false)
})

test('client bundle does not contain literal secret values or upstream credentials', () => {
  const source = fs.readFileSync(clientPath, 'utf8')
  assert.equal(/Authorization\s*:/i.test(source), false)
  assert.equal(/Bearer\s+/i.test(source), false)
  assert.equal(source.includes('18090/v1'), false)
  assert.equal(source.includes('/v1/status'), false)
  assert.equal(source.includes('/v1/load'), false)
  assert.equal(source.includes('/pause'), false)
  assert.equal(source.includes('/wake'), false)
  // The client talks only to its same-origin host routes.
  assert.ok(source.includes('/basalt-control/status'))
  assert.ok(source.includes("/basalt-control/' + (kind === 'stop' ? 'stop' : 'start')"))
})