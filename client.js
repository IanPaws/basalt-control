window.__ModuleLoader__.load({
  id: '@local/basalt-control',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    let ReactDOM = null
    try {
      ReactDOM = require('react-dom')
    } catch {
      ReactDOM = null
    }

    const NS = 'basaltControl'
    const name = 'basalt-control'
    const inject = ['slots', 'locale']

    const zh = {
      title: 'Basalt · unbound',
      footerPrefix: 'Basalt',
      'action.start': '启动模型',
      'action.stop': '关闭模型',
      'action.completeUnload': '完成卸载',
      'action.restore': '恢复服务',
      'action.closePanel': '关闭面板',
      'state.offline': 'Basalt 离线',
      'state.error': '状态异常',
      'state.unloaded': '模型未加载',
      'state.paused_unloaded': '已关闭',
      'state.loading': '模型加载中',
      'state.ready': '就绪',
      'state.busy': '有请求运行',
      'state.stopping': '已暂停，等待卸载',
      'state.paused_loaded': '已暂停，模型仍占用资源',
      'short.offline': '离线',
      'short.error': '错误',
      'short.unloaded': '未加载',
      'short.paused_unloaded': '已关闭',
      'short.loading': '加载中',
      'short.ready': '就绪',
      'short.busy': '有请求',
      'short.stopping': '等待卸载',
      'short.paused_loaded': '已暂停',
      'desc.offline': '无法连接台式机上的 Basalt 服务。',
      'desc.error': 'Basalt 返回了异常状态或鉴权失败。',
      'desc.unloaded': '模型未加载，推理请求可自动加载。',
      'desc.paused_unloaded': '已关闭，请求不会唤醒模型。',
      'desc.loading': '正在加载模型。',
      'desc.ready': '模型已加载，可以接受请求。',
      'desc.busy': '模型已加载，当前有请求正在运行或排队。',
      'desc.stopping': '新请求已被拒绝，现有请求结束后会自动释放模型。',
      'desc.paused_loaded': '服务已暂停，但模型尚未卸载，仍占用显存和内存。',
      'progress.waiting': '等待进度…',
      'progress.hint': '进度来自 Basalt /health.percent，不代表剩余时间。',
      'progress.loadingNote': '第一版需等待加载完成后再关闭。',
      'stop.waitingNote': '正在等待现有请求结束并卸载模型，期间不会重新开启服务。',
      'help.offline': '请检查 Basalt 服务是否正在运行，以及 Host 的本机访问端点（Windows 127.0.0.1:8090；Mac 转发 127.0.0.1:18090）是否正常。',
      'help.auth': '请检查 DSH 凭据中的 BASALT_API_KEY 是否正确。',
      'stale.warning': '数据可能已过期，显示的是上次成功刷新的状态。',
      'detail.model': '模型',
      'detail.context': '上下文',
      'detail.admission': '准入',
      'detail.admission.paused': '已暂停（拒绝新请求）',
      'detail.admission.unpaused': '允许请求',
      'detail.workload': '工作负载',
      'detail.workload.idle': '空闲',
      'detail.workload.running': '运行',
      'detail.workload.queued': '排队',
      'detail.operation': '操作',
      'detail.operation.idle': '空闲',
      'detail.operation.starting': '正在启动',
      'detail.operation.stopping': '正在关闭',
      'detail.updated': '最近成功刷新',
      'detail.freshness': '数据状态',
      'detail.fresh': '实时',
      'detail.stale': '已过期',
      never: '尚无',
      closeHint: '关闭会暂停所有客户端的新请求，并在现有请求结束后卸载模型。',
      pending: '正在提交…',
      'host.routeError': '无法连接插件后台路由',
      'error.unknown': '未知错误',
      'unit.tokens': 'tokens',
    }

    const en = {
      title: 'Basalt · unbound',
      footerPrefix: 'Basalt',
      'action.start': 'Start model',
      'action.stop': 'Stop model',
      'action.completeUnload': 'Finish unload',
      'action.restore': 'Resume service',
      'action.closePanel': 'Close panel',
      'state.offline': 'Basalt offline',
      'state.error': 'Status error',
      'state.unloaded': 'Model unloaded',
      'state.paused_unloaded': 'Closed',
      'state.loading': 'Model loading',
      'state.ready': 'Ready',
      'state.busy': 'Requests running',
      'state.stopping': 'Paused, waiting to unload',
      'state.paused_loaded': 'Paused, model still resident',
      'short.offline': 'offline',
      'short.error': 'error',
      'short.unloaded': 'unloaded',
      'short.paused_unloaded': 'closed',
      'short.loading': 'loading',
      'short.ready': 'ready',
      'short.busy': 'busy',
      'short.stopping': 'unloading',
      'short.paused_loaded': 'paused',
      'desc.offline': 'Cannot reach the Basalt service on the desktop.',
      'desc.error': 'Basalt returned an error status or rejected authentication.',
      'desc.unloaded': 'The model is not loaded; inference requests may load it automatically.',
      'desc.paused_unloaded': 'Closed. Requests cannot wake the model.',
      'desc.loading': 'Loading the model.',
      'desc.ready': 'The model is loaded and ready for requests.',
      'desc.busy': 'The model is loaded and requests are running or queued.',
      'desc.stopping': 'New requests are paused; the model will be unloaded when active requests drain.',
      'desc.paused_loaded': 'Admission is paused, but the model is still loaded and holding memory and VRAM.',
      'progress.waiting': 'Waiting for progress…',
      'progress.hint': 'Progress comes from Basalt /health.percent and is not an ETA.',
      'progress.loadingNote': 'This first version waits for loading to finish before allowing stop.',
      'stop.waitingNote': 'Waiting for active requests to finish, then unloading. Admission will not be resumed automatically.',
      'help.offline': 'Check that the Basalt service is running and that the Host local endpoint (Windows 127.0.0.1:8090; Mac forward 127.0.0.1:18090) is healthy.',
      'help.auth': 'Check the BASALT_API_KEY value in DSH credentials.',
      'stale.warning': 'This data may be stale; it shows the last successful refresh.',
      'detail.model': 'Model',
      'detail.context': 'Context',
      'detail.admission': 'Admission',
      'detail.admission.paused': 'Paused (new requests refused)',
      'detail.admission.unpaused': 'Accepting requests',
      'detail.workload': 'Workload',
      'detail.workload.idle': 'Idle',
      'detail.workload.running': 'running',
      'detail.workload.queued': 'queued',
      'detail.operation': 'Operation',
      'detail.operation.idle': 'Idle',
      'detail.operation.starting': 'Starting',
      'detail.operation.stopping': 'Stopping',
      'detail.updated': 'Last successful refresh',
      'detail.freshness': 'Data state',
      'detail.fresh': 'Fresh',
      'detail.stale': 'Stale',
      never: 'Never',
      closeHint: 'Stopping pauses new requests from every client and unloads the model after active requests finish.',
      pending: 'Submitting…',
      'host.routeError': 'Cannot reach the plugin host route',
      'error.unknown': 'Unknown error',
      'unit.tokens': 'tokens',
    }

    const STATE_META = {
      offline: { dot: 'var(--dsw-alias-state-idle-primary, #9ca3af)', label: 'state.offline', short: 'short.offline', desc: 'desc.offline' },
      error: { dot: 'var(--dsw-alias-state-error-primary, #ef4444)', label: 'state.error', short: 'short.error', desc: 'desc.error' },
      unloaded: { dot: 'var(--dsw-alias-state-idle-primary, #9ca3af)', label: 'state.unloaded', short: 'short.unloaded', desc: 'desc.unloaded' },
      paused_unloaded: { dot: 'var(--dsw-alias-state-idle-primary, #9ca3af)', label: 'state.paused_unloaded', short: 'short.paused_unloaded', desc: 'desc.paused_unloaded' },
      loading: { dot: 'var(--dsw-alias-brand-primary, #3b82f6)', label: 'state.loading', short: 'short.loading', desc: 'desc.loading' },
      ready: { dot: 'var(--dsw-alias-state-success-primary, #22c55e)', label: 'state.ready', short: 'short.ready', desc: 'desc.ready' },
      busy: { dot: 'var(--dsw-alias-state-warn-primary, #f59e0b)', label: 'state.busy', short: 'short.busy', desc: 'desc.busy' },
      stopping: { dot: 'var(--dsw-alias-state-warn-primary, #f59e0b)', label: 'state.stopping', short: 'short.stopping', desc: 'desc.stopping' },
      paused_loaded: { dot: 'var(--dsw-alias-state-warn-primary, #f59e0b)', label: 'state.paused_loaded', short: 'short.paused_loaded', desc: 'desc.paused_loaded' },
    }

    const COLOR = {
      textPrimary: 'var(--dsw-alias-label-primary, light-dark(#1f2328, #f2f2f2))',
      textSecondary: 'var(--dsw-alias-label-secondary, light-dark(#57606a, #b8b8b8))',
      textTertiary: 'var(--dsw-alias-label-tertiary, light-dark(#6e7781, #9a9a9a))',
      surface: 'var(--dsw-alias-bg-elevated, light-dark(#ffffff, #1f1f1f))',
      surfaceSoft: 'var(--dsw-alias-bg-l1, light-dark(#f6f8fa, #262626))',
      border: 'var(--dsw-alias-border-l2, light-dark(rgba(31,35,40,0.14), rgba(255,255,255,0.16)))',
      separator: 'var(--dsw-alias-separator-primary, light-dark(rgba(31,35,40,0.1), rgba(255,255,255,0.1)))',
      mask: 'var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.32))',
      primaryFill: 'var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #2563eb))',
      primaryHover: 'var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary, #1d4ed8))',
      onColor: 'var(--dsw-alias-label-on-color, #ffffff)',
      dangerFill: 'var(--dsw-alias-state-error-primary, #dc2626)',
      hover: 'var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12))',
      track: 'var(--dsw-alias-bg-l2, light-dark(rgba(31,35,40,0.1), rgba(255,255,255,0.14)))',
      brand: 'var(--dsw-alias-brand-primary, #3b82f6)',
      warn: 'var(--dsw-alias-state-warn-primary, #d97706)',
      error: 'var(--dsw-alias-state-error-primary, #dc2626)',
    }

    function createStatusStore() {
      let snapshot = null
      let hostError = null
      let open = false
      let actionPending = null
      let actionError = null
      let disposed = false
      let inFlight = false
      let timer = null
      const listeners = new Set()

      function emit() {
        for (const listener of listeners) {
          try {
            listener()
          } catch {
            // A broken subscriber must not stop other slots from updating.
          }
        }
      }

      function get() {
        return { snapshot, hostError, open, actionPending, actionError }
      }

      function subscribe(listener) {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      }

      function schedule() {
        if (timer) clearTimeout(timer)
        timer = null
        if (disposed) return
        let delay = 4000
        if (open) delay = 1200
        if (actionPending) delay = 500
        if (snapshot && (snapshot.state === 'loading' || snapshot.state === 'stopping' || snapshot.operation !== 'idle')) {
          delay = 900
        }
        if (!snapshot && hostError) delay = 2000
        timer = setTimeout(() => {
          timer = null
          refresh()
        }, delay)
      }

      async function refresh() {
        if (disposed || inFlight) return
        inFlight = true
        try {
          const response = await fetch('/basalt-control/status', {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          if (!response.ok) throw new Error('status route returned ' + response.status)
          const data = await response.json()
          if (disposed) return
          snapshot = data && typeof data === 'object' ? data : null
          hostError = null
        } catch (error) {
          if (disposed) return
          hostError = { code: 'host_route_unavailable', message: 'host route unavailable' }
        } finally {
          inFlight = false
          if (!disposed) {
            emit()
            schedule()
          }
        }
      }

      async function performAction(kind) {
        if (disposed || actionPending) return
        actionPending = kind
        actionError = null
        emit()
        schedule()
        try {
          const response = await fetch('/basalt-control/' + (kind === 'stop' ? 'stop' : 'start'), {
            method: 'POST',
            cache: 'no-store',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          })
          let body = null
          try {
            body = await response.json()
          } catch {
            body = null
          }
          if (disposed) return
          if (body && body.status && typeof body.status === 'object') {
            snapshot = body.status
          }
          if (!response.ok) {
            const code = body && body.error && body.error.code ? body.error.code : 'action_failed'
            const message = body && body.error && body.error.message ? body.error.message : null
            actionError = { code, message }
          } else {
            actionError = null
          }
        } catch (error) {
          if (disposed) return
          actionError = { code: 'host_route_unavailable', message: null }
        } finally {
          actionPending = null
          if (!disposed) {
            emit()
            await refresh()
            schedule()
          }
        }
      }

      function start() {
        refresh()
        return () => {
          disposed = true
          if (timer) clearTimeout(timer)
          timer = null
          listeners.clear()
        }
      }

      function dispose() {
        disposed = true
        if (timer) clearTimeout(timer)
        timer = null
        listeners.clear()
      }

      return {
        get,
        subscribe,
        start,
        dispose,
        refresh,
        performAction,
        toggleOpen() {
          open = !open
          emit()
          schedule()
        },
        closePanel() {
          if (!open) return
          open = false
          emit()
          schedule()
        },
      }
    }

    function useStore(store) {
      const [, setTick] = React.useState(0)
      React.useEffect(() => store.subscribe(() => setTick((value) => value + 1)), [store])
      return store.get()
    }

    function effectiveView(state, t) {
      if (state.snapshot) {
        return state.snapshot
      }
      return {
        state: 'error',
        connection: 'offline',
        stale: true,
        model: 'unbound',
        model_display: 'unbound',
        loaded: false,
        loading: false,
        paused: false,
        busy: false,
        running: 0,
        queued: 0,
        percent: null,
        load_gib: null,
        context: null,
        operation: 'idle',
        error: {
          code: state.hostError ? state.hostError.code : 'host_route_unavailable',
          message: t('host.routeError'),
        },
        updated_at: null,
        checked_at: null,
      }
    }

    function stateMeta(view) {
      return STATE_META[view.state] || STATE_META.error
    }

    function formatTime(iso, t) {
      if (!iso) return t('never')
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return t('never')
      try {
        return date.toLocaleString(undefined, {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      } catch {
        return iso
      }
    }

    function Btn({ label, onClick, disabled, tone, title, t }) {
      const [hover, setHover] = React.useState(false)
      const isPrimary = tone === 'primary'
      const isDanger = tone === 'danger'
      const background = disabled
        ? COLOR.track
        : isPrimary
          ? hover
            ? COLOR.primaryHover
            : COLOR.primaryFill
          : isDanger
            ? COLOR.dangerFill
            : hover
              ? COLOR.hover
              : COLOR.surfaceSoft
      const color = disabled
        ? COLOR.textTertiary
        : isPrimary || isDanger
          ? COLOR.onColor
          : COLOR.textPrimary
      const style = {
        appearance: 'none',
        border: isPrimary || isDanger ? '1px solid transparent' : '1px solid ' + COLOR.border,
        borderRadius: 8,
        padding: '7px 12px',
        fontFamily: 'inherit',
        fontSize: 13,
        fontWeight: isPrimary || isDanger ? 600 : 500,
        lineHeight: 1.25,
        color,
        background,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : isDanger && hover ? 0.9 : 1,
        whiteSpace: 'nowrap',
        transition: 'background 120ms ease, opacity 120ms ease',
      }
      return h(
        'button',
        {
          type: 'button',
          style,
          title: title || label,
          disabled: Boolean(disabled),
          'aria-label': title || label,
          onClick: disabled ? undefined : onClick,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
        },
        label,
      )
    }

    function BasaltIcon({ size = 20, animate = false }) {
      const orbitStyle = {
        transformOrigin: '12px 12px',
        transformBox: 'view-box',
        ...(animate ? { animation: 'basalt-orbit-spin 2.6s linear infinite' } : {}),
      }
      const coreStyle = {
        transformOrigin: '12px 12px',
        transformBox: 'view-box',
        ...(animate ? { animation: 'basalt-core-pulse 1.15s ease-in-out infinite' } : {}),
      }
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: 'false',
          style: { display: 'block', flexShrink: 0, overflow: 'visible' },
        },
        h(
          'style',
          null,
          '@keyframes basalt-orbit-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}' +
            '@keyframes basalt-core-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.72);opacity:.55}}',
        ),
        h('path', { d: 'M12 2.8 19.95 7.4v9.2L12 21.2 4.05 16.6V7.4Z' }),
        h(
          'g',
          { style: orbitStyle },
          h('path', { d: 'M15.44 7.09a6 6 0 0 1 0 9.82' }),
          h('path', { d: 'M8.56 16.91a6 6 0 0 1 0-9.82' }),
        ),
        h('circle', { cx: 12, cy: 12, r: 1.85, fill: 'currentColor', stroke: 'none', style: coreStyle }),
      )
    }

    function createComponents(store, t) {
      function FooterAction(props) {
        const state = useStore(store)
        const view = effectiveView(state, t)
        const meta = stateMeta(view)
        const wide = !props || props.wide !== false
        const [hover, setHover] = React.useState(false)
        let shortLabel = t(meta.short)
        if (view.state === 'loading' && typeof view.percent === 'number') {
          shortLabel += ' ' + Math.round(view.percent) + '%'
        }
        const label = t('footerPrefix') + ' · ' + shortLabel
        return h(
          'section',
          {
            'data-dsh-claude-footer-block': '',
            style: {
              width: '100%',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              margin: 0,
              padding: 0,
            },
          },
          h(
            'button',
            {
              type: 'button',
              title: t('title') + ' — ' + t(meta.label),
              'aria-label': t('title') + ' — ' + t(meta.label),
              onClick: () => store.toggleOpen(),
              onMouseEnter: () => setHover(true),
              onMouseLeave: () => setHover(false),
              style: {
                appearance: 'none',
                border: 'none',
                background: hover ? COLOR.hover : 'transparent',
                color: hover ? COLOR.textPrimary : COLOR.textSecondary,
                borderRadius: 8,
                padding: wide ? '5px 8px' : '5px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: wide ? 'flex-start' : 'center',
                gap: 8,
                width: wide ? '100%' : 'auto',
                minWidth: 0,
                fontFamily: 'inherit',
                fontSize: 12,
                lineHeight: 1.2,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 140ms ease, color 140ms ease',
              },
            },
            h(
              'span',
              {
                'aria-hidden': true,
                style: {
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 20,
                  height: 20,
                  flexShrink: 0,
                  color: COLOR.textPrimary,
                  transform: hover ? 'scale(1.06)' : 'scale(1)',
                  transition: 'transform 180ms ease',
                },
              },
              h(BasaltIcon, { size: 20, animate: hover }),
              h('span', {
                style: {
                  position: 'absolute',
                  right: -2,
                  bottom: -1,
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  background: meta.dot,
                  boxShadow: '0 0 0 1.5px var(--dsw-alias-bg-primary, light-dark(#ffffff, #1b1b1b))',
                  display: 'block',
                },
              }),
            ),
            wide
              ? h(
                  'span',
                  {
                    style: {
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      color: COLOR.textSecondary,
                    },
                  },
                  label,
                )
              : null,
          ),
        )
      }

      function ProgressBar({ view }) {
        if (view.state !== 'loading') return null
        const percent = typeof view.percent === 'number' ? Math.max(0, Math.min(100, view.percent)) : null
        return h(
          'div',
          { style: { marginTop: 10 } },
          h(
            'div',
            {
              style: {
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                fontSize: 12,
                color: COLOR.textSecondary,
                marginBottom: 5,
              },
            },
            h('span', null, t('state.loading')),
            h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, percent === null ? t('progress.waiting') : Math.round(percent) + '%'),
          ),
          h(
            'div',
            {
              role: 'progressbar',
              'aria-label': t('state.loading'),
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              ...(percent === null ? {} : { 'aria-valuenow': Math.round(percent) }),
              style: {
                height: 8,
                borderRadius: 999,
                background: COLOR.track,
                overflow: 'hidden',
              },
            },
            h('div', {
              style: {
                height: '100%',
                width: (percent === null ? 0 : percent) + '%',
                borderRadius: 999,
                background: COLOR.brand,
                transition: 'width 200ms ease',
              },
            }),
          ),
          h(
            'div',
            { style: { fontSize: 11, color: COLOR.textTertiary, marginTop: 5 } },
            t('progress.hint'),
          ),
        )
      }

      function DetailRow({ label, value, valueColor }) {
        return h(
          'div',
          {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 12,
              padding: '2px 0',
            },
          },
          h('span', { style: { color: COLOR.textSecondary, flexShrink: 0 } }, label),
          h(
            'span',
            {
              style: {
                color: valueColor || COLOR.textPrimary,
                textAlign: 'right',
                wordBreak: 'break-word',
              },
            },
            value,
          ),
        )
      }

      function renderActions(view, state) {
        const pending = state.actionPending
        const disabled = Boolean(pending)
        const start = (tone = 'primary') =>
          h(Btn, {
            label: pending === 'start' ? t('action.start') : t('action.start'),
            onClick: () => store.performAction('start'),
            disabled,
            tone,
            t,
          })
        const stop = (label = t('action.stop'), tone = 'danger') =>
          h(Btn, {
            label,
            onClick: () => store.performAction('stop'),
            disabled,
            tone,
            t,
          })

        let nodes = []
        if (view.state === 'paused_loaded') {
          nodes = [
            stop(t('action.completeUnload'), 'primary'),
            h(Btn, {
              label: t('action.restore'),
              onClick: () => store.performAction('start'),
              disabled,
              tone: 'secondary',
              t,
            }),
          ]
        } else if (view.state === 'unloaded') {
          nodes = [start('primary'), stop(t('action.stop'), 'secondary')]
        } else if (view.state === 'paused_unloaded') {
          nodes = [start('primary')]
        } else if (view.state === 'loading' || view.state === 'stopping') {
          nodes = [
            h(Btn, { label: t('action.start'), disabled: true, tone: 'secondary', t }),
            h(Btn, { label: t('action.stop'), disabled: true, tone: 'secondary', t }),
          ]
        } else if (view.state === 'ready' || view.state === 'busy') {
          nodes = [stop(t('action.stop'), 'danger')]
        } else if (view.state === 'offline') {
          nodes = [
            h(Btn, { label: t('action.start'), disabled: true, tone: 'secondary', t }),
            h(Btn, { label: t('action.stop'), disabled: true, tone: 'secondary', t }),
          ]
        } else if (view.state === 'error') {
          const canRetry = view.connection === 'online' && !view.paused
          nodes = [
            h(Btn, {
              label: t('action.start'),
              onClick: () => store.performAction('start'),
              disabled: disabled || !canRetry,
              tone: 'primary',
              t,
            }),
            h(Btn, {
              label: t('action.stop'),
              onClick: () => store.performAction('stop'),
              disabled: disabled || !canRetry,
              tone: 'secondary',
              t,
            }),
          ]
        } else {
          nodes = [
            h(Btn, { label: t('action.start'), disabled: true, tone: 'secondary', t }),
            h(Btn, { label: t('action.stop'), disabled: true, tone: 'secondary', t }),
          ]
        }

        return h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 } }, ...nodes)
      }

      function Panel() {
        const state = useStore(store)
        const open = state.open
        const cardRef = React.useRef(null)
        const closeRef = React.useRef(null)

        React.useEffect(() => {
          if (!open) return undefined
          const previous = document.activeElement
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              store.closePanel()
            }
          }
          window.addEventListener('keydown', onKeyDown)
          if (closeRef.current && typeof closeRef.current.focus === 'function') {
            closeRef.current.focus()
          }
          return () => {
            window.removeEventListener('keydown', onKeyDown)
            if (previous && typeof previous.focus === 'function') {
              try {
                previous.focus()
              } catch {
                // Focus restoration is best-effort.
              }
            }
          }
        }, [open])

        if (!open) return null

        const view = effectiveView(state, t)
        const meta = stateMeta(view)
        const stateLabel = t(meta.label)
        const contextValue =
          typeof view.context === 'number'
            ? view.context.toLocaleString() + ' ' + t('unit.tokens')
            : '—'
        let workload = t('detail.workload.idle')
        if (view.busy) {
          workload =
            t('detail.workload.running') +
            ' ' +
            String(view.running ?? 0) +
            ' · ' +
            t('detail.workload.queued') +
            ' ' +
            String(view.queued ?? 0)
        }
        const operation =
          view.operation === 'starting'
            ? t('detail.operation.starting')
            : view.operation === 'stopping'
              ? t('detail.operation.stopping')
              : t('detail.operation.idle')
        const showStale = Boolean(view.stale)
        const errorMessage = view.error ? view.error.message || t('error.unknown') : null
        const isLocalHostError = !state.snapshot && state.hostError

        const content = h(
          'div',
          {
            style: {
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: COLOR.mask,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-start',
              padding: 16,
              boxSizing: 'border-box',
            },
            onMouseDown: (event) => {
              if (event.target === event.currentTarget) store.closePanel()
            },
          },
          h(
            'div',
            {
              ref: cardRef,
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('title'),
              style: {
                width: 380,
                maxWidth: 'calc(100vw - 32px)',
                maxHeight: 'calc(100vh - 32px)',
                overflowY: 'auto',
                boxSizing: 'border-box',
                borderRadius: 12,
                border: '1px solid ' + COLOR.border,
                background: COLOR.surface,
                color: COLOR.textPrimary,
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.24)',
                padding: 16,
                fontFamily: 'inherit',
                fontSize: 13,
                lineHeight: 1.5,
                colorScheme: 'light dark',
              },
              onMouseDown: (event) => event.stopPropagation(),
            },
            // Header
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                },
              },
              h(
                'div',
                { style: { minWidth: 0 } },
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      minWidth: 0,
                    },
                  },
                  h(
                    'span',
                    {
                      'aria-hidden': true,
                      style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: COLOR.textPrimary,
                      },
                    },
                    h(BasaltIcon, { size: 22 }),
                  ),
                  h(
                    'div',
                    { style: { fontSize: 15, fontWeight: 600, lineHeight: 1.3 } },
                    t('title'),
                  ),
                ),
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      marginTop: 5,
                      fontSize: 13,
                      color: COLOR.textPrimary,
                    },
                  },
                  h('span', {
                    'aria-hidden': true,
                    style: {
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: meta.dot,
                      flexShrink: 0,
                      display: 'inline-block',
                    },
                  }),
                  h('span', { style: { fontWeight: 500 } }, stateLabel),
                ),
              ),
              h(
                'button',
                {
                  ref: closeRef,
                  type: 'button',
                  'aria-label': t('action.closePanel'),
                  title: t('action.closePanel'),
                  onClick: () => store.closePanel(),
                  style: {
                    appearance: 'none',
                    border: 'none',
                    background: 'transparent',
                    color: COLOR.textSecondary,
                    width: 28,
                    height: 28,
                    borderRadius: 6,
                    lineHeight: 1,
                    fontSize: 18,
                    cursor: 'pointer',
                    flexShrink: 0,
                  },
                },
                '×',
              ),
            ),
            // Description
            h(
              'div',
              { style: { color: COLOR.textSecondary, marginTop: 8 } },
              t(meta.desc),
            ),
            // Progress (loading only)
            h(ProgressBar, { view }),
            view.state === 'loading'
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('progress.loadingNote'),
                )
              : null,
            view.state === 'stopping'
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('stop.waitingNote'),
                )
              : null,
            // Stale warning
            showStale
              ? h(
                  'div',
                  {
                    style: {
                      marginTop: 10,
                      padding: '7px 9px',
                      borderRadius: 7,
                      border: '1px solid ' + COLOR.border,
                      background: COLOR.surfaceSoft,
                      color: COLOR.textSecondary,
                      fontSize: 12,
                    },
                  },
                  t('stale.warning'),
                )
              : null,
            // Error / offline help
            errorMessage
              ? h(
                  'div',
                  {
                    style: {
                      marginTop: 10,
                      padding: '7px 9px',
                      borderRadius: 7,
                      border: '1px solid ' + COLOR.border,
                      background: COLOR.surfaceSoft,
                      color: COLOR.error,
                      fontSize: 12,
                    },
                  },
                  errorMessage,
                )
              : null,
            view.connection === 'auth_error'
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('help.auth'),
                )
              : null,
            view.state === 'offline'
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('help.offline'),
                )
              : null,
            isLocalHostError
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('help.offline'),
                )
              : null,
            state.actionError
              ? h(
                  'div',
                  {
                    style: {
                      marginTop: 8,
                      color: COLOR.error,
                      fontSize: 12,
                    },
                  },
                  state.actionError.code === 'host_route_unavailable'
                    ? t('host.routeError')
                    : state.actionError.message || t('error.unknown'),
                )
              : null,
            state.actionPending
              ? h(
                  'div',
                  { style: { color: COLOR.textSecondary, fontSize: 12, marginTop: 6 } },
                  t('pending'),
                )
              : null,
            // Details
            h(
              'div',
              {
                style: {
                  borderTop: '1px solid ' + COLOR.separator,
                  marginTop: 12,
                  paddingTop: 10,
                  fontSize: 12,
                },
              },
              h(DetailRow, { label: t('detail.model'), value: view.model_display || view.model || 'unbound' }),
              h(DetailRow, { label: t('detail.context'), value: contextValue }),
              h(DetailRow, {
                label: t('detail.admission'),
                value:
                  view.paused || view.state === 'stopping'
                    ? t('detail.admission.paused')
                    : t('detail.admission.unpaused'),
              }),
              h(DetailRow, { label: t('detail.workload'), value: workload }),
              h(DetailRow, { label: t('detail.operation'), value: operation }),
              h(DetailRow, {
                label: t('detail.updated'),
                value: formatTime(view.updated_at, t),
              }),
              h(DetailRow, {
                label: t('detail.freshness'),
                value: view.stale ? t('detail.stale') : t('detail.fresh'),
                valueColor: view.stale ? COLOR.warn : COLOR.textPrimary,
              }),
            ),
            // Actions
            renderActions(view, state),
            // Cross-client hint
            h(
              'div',
              {
                style: {
                  marginTop: 10,
                  color: COLOR.textSecondary,
                  fontSize: 12,
                  lineHeight: 1.45,
                },
              },
              t('closeHint'),
            ),
          ),
        )

        if (
          ReactDOM &&
          typeof ReactDOM.createPortal === 'function' &&
          typeof document !== 'undefined' &&
          document.body
        ) {
          return ReactDOM.createPortal(content, document.body)
        }
        return content
      }

      return { FooterAction, Panel }
    }

    function apply(ctx) {
      ctx.effect(
        () => ctx.locale.register(NS, { zh, en }),
        'basalt-control: locale dictionaries',
      )
      const t = ctx.locale.bind(NS)
      const store = createStatusStore()
      ctx.effect(() => {
        const stop = store.start()
        return () => {
          stop()
          store.dispose()
        }
      }, 'basalt-control: status polling')

      const { FooterAction, Panel } = createComponents(store, t)

      ctx.slots.inject('sidebar.footer.action', () =>
        ctx.slots.register(
          {
            name: 'sidebar.footer.action',
            id: 'basalt-control',
            order: 80,
            locale: NS,
          },
          FooterAction,
        ),
      )

      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          {
            name: 'shell.overlay',
            id: 'basalt-control-panel',
            locale: NS,
          },
          Panel,
        ),
      )
    }

    return { name, inject, apply }
  },
})