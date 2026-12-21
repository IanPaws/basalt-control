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
  assert.equal(dictionaries.zh.title, 'Basalt')
  assert.ok(dictionaries.zh.closeHint.includes('关闭后，所有客户端的新请求都会暂停'))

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

test('plugin icon uses one-shot hover motion and reserves continuous motion for loading', () => {
  const source = fs.readFileSync(clientPath, 'utf8')
  assert.ok(source.includes('basalt-orbit-spin'))
  assert.ok(source.includes('basalt-orbit-hover'))
  assert.equal(source.includes('basalt-core-pulse'), false)
  assert.ok(source.includes('function BasaltIcon'))
  assert.ok(source.includes("motion: reduced ? 'none' : view.state === 'loading' ? 'loading' : 'none'"))
  assert.ok(source.includes('function useReducedMotion'))
  const iconSvg = fs.readFileSync(path.resolve(here, '..', 'icon.svg'), 'utf8')
  assert.ok(iconSvg.includes('M12 2.8 19.95'))
  assert.ok(iconSvg.includes('#1F1F1F'))
  assert.equal(iconSvg.includes('#60a5fa'), false)
})

test('panel is an anchored non-modal popover with progressive details and inline busy confirmation', () => {
  const source = fs.readFileSync(clientPath, 'utf8')
  assert.ok(source.includes("id: 'basalt-control-popover'"))
  assert.ok(source.includes("'aria-modal': 'false'"))
  assert.ok(source.includes('pointerEvents: \'none\''))
  assert.equal(source.includes('background: COLOR.mask'), false)
  assert.ok(source.includes("document.addEventListener('pointerdown', onPointerDown, true)"))
  assert.ok(source.includes('store.getAnchor()'))
  assert.ok(source.includes("t('details.show')"))
  assert.ok(source.includes('confirmStop && view.busy'))
  assert.ok(source.includes('width: 336'))
  assert.ok(source.includes("'aria-expanded': Boolean(state.open)"))
  assert.ok(source.includes('let left = rect ? rect.left : margin'))
  assert.ok(source.includes('let top = rect ? rect.top - height - gap : viewportHeight - height - margin'))
  assert.equal(source.includes('rect.right + gap'), false)
  assert.ok(source.includes('function ChevronIcon'))
  assert.ok(source.includes("h(ChevronIcon, { size: 12, direction: 'down', reduced })"))
  assert.ok(source.includes("direction: detailsOpen ? 'up' : 'down'"))
  assert.equal(source.includes("'⌃'"), false)
  assert.equal(source.includes("+ '⌄'"), false)
  assert.ok(source.includes("gridTemplateRows: detailsOpen ? '1fr' : '0fr'"))
  assert.ok(source.includes("transform: detailsOpen ? 'translateY(0)' : 'translateY(-4px)'"))
  assert.ok(source.includes('grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1)'))
  assert.ok(source.includes('grid-template-rows 170ms cubic-bezier(0.4, 0, 1, 1)'))
  assert.ok(source.includes("transform: reduced ? 'none' : visible ? 'translateY(0)' : 'translateY(4px)'"))
  assert.ok(source.includes('opacity 180ms ease-out, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'))
  assert.ok(source.includes('opacity 110ms ease-in, transform 170ms cubic-bezier(0.4, 0, 1, 1)'))
  assert.ok(source.includes('setTimeout(() => setRendered(false), reduced ? 0 : 180)'))
  assert.equal(source.includes('scale(0.98)'), false)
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