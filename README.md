# Basalt Control

DeepSeek Harness（DSH）桌面插件：在 DSH 界面里查看 Basalt 固定模型 `unbound` 的真实状态、启动进度，并执行启动、关闭、完成卸载和恢复服务。适合在 Mac 上通过本机端口转发控制台式机的 Basalt，也支持在 Windows 上直接控制本机 Basalt。

- 当前版本：`0.1.4`
- 插件包名：`@local/basalt-control`（通过 Git 分发，不发布到 npm；保留包名以兼容已有本地 `link:` 安装）
- 适用：DSH Desktop `0.3.0-rc.1` 至 `<0.4.0`（macOS / Windows）
- 控制对象：Basalt v0.10.0 中固定模型 `unbound`

## 功能

- **侧栏状态入口**：位于 `sidebar.footer.action`。展开侧栏时显示极简线框「Basalt 核心」图标与状态文案（如 `Basalt · 已待机`、`Basalt · 就绪`，加载时附带百分比）；折叠侧栏时显示图标。图标右下角状态点保留原有状态色；鼠标悬浮时图标轻微放大，内部轨道旋转 45°，加载时轨道持续旋转。插件清单使用同款 64px 浅色圆角图标 `icon.svg`。
- **状态浮层**：点击侧栏入口在入口正上方打开非模态 Popover（上方空间不足时回退到入口下方），默认展示状态、模型显示名、状态说明、关键摘要和主操作按钮；「详细信息」按需展开模型、上下文、准入、当前操作和更新时间。模型显示名优先读取 `/props.model_path` 的文件名（去掉 `.basalt` 等扩展名），仅在读取失败时回退到控制别名 `unbound`；API 控制目标仍固定为 `unbound`。有请求运行时点击「关闭模型」会在浮层内展开二次确认。
- **状态投影**：支持 `offline`、`unloaded`、`loading`、`ready`、`busy`、`stopping`、`paused_unloaded`、`paused_loaded`、`error` 九种状态。
- **真实进度**：启动后由 Host 轮询 Basalt `/health.percent`，面板显示百分比和进度条；不使用假进度条或剩余时间估算。
- **安全操作**：
  - 启动 / 恢复服务：`POST /basalt-control/start`，Host 异步返回 `202`，随后跟随真实加载进度。
  - 关闭 / 完成卸载：`POST /basalt-control/stop`，Host 调用 `/pause {"unload":true}`；若 Basalt 返回 `unload:"busy"`，进入 `stopping` 并退避重试，直到 `unloaded` 或 `not loaded`。
  - Host 重启后若模型仍加载但已暂停，显示 `paused_loaded`，提供“完成卸载”和“恢复服务”。
- **离线与错误**：离线时保留最近一次成功状态并标注过期；401/403 归一为鉴权错误；不会把离线当成就绪或已卸载。
- **并发保护**：Host 内全局单飞锁，避免多个标签页或重复点击并发执行 start/stop。

## 架构与边界

```
Windows 本机 DSH Client（React UI）
  └─ same-origin fetch /basalt-control/*
       └─ DSH Host 插件（持有 BASALT_API_KEY）
            └─ 固定上游 http://127.0.0.1:8090 → 本机 Basalt

远程 Mac DSH Client（React UI）
  └─ same-origin fetch /basalt-control/*
       └─ Mac 上的 DSH Host 插件（持有 BASALT_API_KEY）
            └─ 固定上游 http://127.0.0.1:18090
                 └─ 本机端口转发 → 台式机 Basalt 127.0.0.1:8090
```

- **API Key 只在 Host 侧**：Host 通过 `ctx.get('credentials').resolve('BASALT_API_KEY')` 读取，注入上游 `Authorization` 请求头；不下发到 Client，不写入日志或状态快照。
- **固定目标**：Host 只访问 Host 本机固定端点（Windows `http://127.0.0.1:8090`；macOS/Linux `http://127.0.0.1:18090`）和固定模型 `unbound`，不接受前端传入任意 URL、模型名或命令。
- **不做什么**：不提供远程 shell；不开放公网；不修改 Tailscale 或本地转发拓扑；不拉起已经退出的 `basalt serve` 进程；不发送 SSE/系统通知；第一版不支持取消正在进行的加载。
- **关闭的影响**：关闭操作会暂停 Basalt 对所有客户端的新请求，并在现有请求结束后卸载模型，不只影响当前客户端。
- **前提条件**：Basalt 已运行 `basalt serve --lazy`。若上游不可达，插件显示离线，不会尝试启动 `basalt serve`。

## 前置条件

1. DSH Desktop 版本满足 `>=0.3.0-rc.1 <0.4.0`。
2. Basalt 正在运行，并启用懒加载模式（`basalt serve --lazy`）。
3. DSH 运行 Host 的机器上，凭据文件 `~/.dsh/.credentials.yaml` 中存在 `BASALT_API_KEY`，值与 Basalt 的 API Key 一致。不要把 Key 写进仓库、README 或插件配置。

端点约定：

| Host 平台 | 插件访问的固定端点 | 说明 |
| --- | --- | --- |
| Windows | `http://127.0.0.1:8090` | 直接访问本机 Basalt |
| macOS / Linux | `http://127.0.0.1:18090` | 需要本机端口转发到 Basalt 所在机器的 `127.0.0.1:8090` |

远程 Mac 可用 SSH 本地转发，例如：

```bash
ssh -N -L 127.0.0.1:18090:127.0.0.1:8090 <desktop-user>@<desktop-host>
```

也可以使用 Tailscale 等私有网络方案，只要最终在本机 `127.0.0.1:18090` 可访问 Basalt 即可。

## 安装

### 方式一：从 Git 克隆后用 DSH CLI 安装（推荐）

```bash
git clone https://github.com/IanPaws/basalt-control.git
cd basalt-control
<DSH_CLI> plugin --profile desktop add "$(pwd)"
```

其中 `<DSH_CLI>` 替换为 DSH 自带 CLI：

- macOS：`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`
- Windows：`<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd`

Windows PowerShell 示例：

```powershell
git clone https://github.com/IanPaws/basalt-control.git
Set-Location .\basalt-control
& "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add (Get-Location).Path
```

安装后完全退出并重新启动 DeepSeek Harness。仅复制文件不会让桌面 Electron 已加载的 Client bundle 自动更新。

### 方式二：通过「自定义插件索引」安装

1. 在 DSH 的「插件」页打开实验性插件「自定义插件索引」开关。
2. 进入「发现」→「添加索引源」，填入：

```text
git+https://github.com/IanPaws/basalt-control.git
```

3. 在发现页选择「Basalt Control」，确认来源后安装。

索引文件 `index.json` 位于仓库根目录，版本来源固定到某个 Git 提交，不随默认分支漂移；更新版本时会在新提交中更新索引。

### 安装后检查

1. 确认 `~/.dsh/.credentials.yaml` 中有 `BASALT_API_KEY`，且 Basalt 与端口转发已就绪。
2. 重启 DSH 后，侧栏出现 `Basalt` 入口即表示插件已加载；点击入口可查看状态面板。

## Host 路由

| 路由 | 方法 | 说明 |
| --- | --- | --- |
| `/basalt-control/status` | GET | 返回 Host 归一化后的固定模型状态快照（无密钥） |
| `/basalt-control/start` | POST | 触发启动/恢复，立即返回 `202`，后台任务跟随真实加载 |
| `/basalt-control/stop` | POST | 触发暂停并卸载，立即返回 `202`，后台任务处理 `busy` 重试 |

安全校验：

- 依赖 DSH Host 默认认证（无有效 cookie 返回 `401`）。
- 只接受 loopback 访问；校验 `Host` 为本机地址，`Origin` 为 `dsh-app://app` 或同 host 的 `http(s)://`，`Sec-Fetch-Site` 为 `same-origin`/`none`。
- POST 要求 `Content-Type: application/json` 且请求体为空对象 `{}`，体积不超过 4096 字节。
- 审计日志不输出 API Key、Authorization 或 cookie。

## UI 与样式兼容

- 侧栏入口使用 `<section data-dsh-claude-footer-block>` 包裹按钮，以兼容 `dsh-claude-style` 对 `sidebar.footer.action` 的接管规则。
- 浮层通过 `ReactDOM.createPortal` 挂载到 `document.body`，锚定在侧栏入口上方，避免被侧栏遮挡；浮层本身不设遮罩，关闭时不影响后台任务。
- 颜色使用 DSH 主题 CSS 变量并带 fallback，不硬编码只适用于单一主题的色值。
- 支持 `Escape`、关闭按钮和点击外部关闭浮层；加载/关闭进行中仍可关闭浮层，后台任务继续并按状态重新投影。
- 展开/收起详情使用 CSS grid 高度过渡，首次弹出与详情过渡统一为 240ms 展开、170ms 收起；箭头使用统一 SVG 图标，并遵循 `prefers-reduced-motion`。

## 文件结构

```
basalt-control/
├── .gitattributes        # 文本文件统一 LF 换行
├── package.json          # DSH 插件清单、exports、client 注入配置
├── cordis.patch.yml      # 插件包 patch
├── index.js              # Host 插件入口与 /basalt-control/* 路由
├── client.js             # Client 模块：侧栏入口、面板、状态 store
├── lib/
│   ├── upstream.js       # 固定上游 HTTP 客户端与 API Key 注入
│   ├── state.js          # 上游状态归一化与 UI 状态投影
│   └── controller.js     # 单飞控制、启动进度跟随、stop busy 重试、审计日志
├── locale/
│   ├── zh.json
│   └── en.json
├── index.json            # 供 DSH「发现」读取的插件索引
├── icon.svg
└── test/
    ├── mock-basalt.mjs
    ├── controller.test.mjs
    └── client-module.test.mjs
```

## 测试

需要 Node.js 20 及以上，无第三方依赖：

```bash
npm test
# 或
node --test test/*.test.mjs
```

若通过 DSH 桌面应用自带的 Electron Node 运行：

```bash
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" --test test/*.test.mjs
```

测试覆盖：状态归一化与九态投影、跨平台固定端点选择、`paused_loaded` 恢复、401/403 鉴权、离线 stale、启动 202 与进度轮询、停止 busy 重试、单飞锁、审计日志不泄露密钥、Client 模块注册与文案/按钮渲染等。

## 已知限制

- 第一版不提供取消加载；加载中关闭面板不会中断后台任务。
- 不做 SSE/推送，状态由 Client 轮询 Host 获取；后台标签页刷新频率由浏览器定时器调度。
- 不做自动启动 `basalt serve`、WoL、远程命令或公网暴露。
- 只控制固定模型 `unbound`，不支持在 UI 中切换模型。
- 通过 Git 分发，不在 npm 上发布。

## License

[MIT](./LICENSE)