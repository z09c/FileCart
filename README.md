# FileCart

> 一枚会呼吸的中转站。把文件、图片或文字拖进来，再用 300px 窄栏把它们一次带走。
> 默认只接收主动拖入与选择的内容，剪贴板自动探测需要在「设置」里手动打开。
> 交互灵感来自 [HarmonyOS 4.2 超级中转站](https://consumer.huawei.com/cn/support/content/zh-cn15916204/)，面向 Windows 桌面做原生能力适配。

![FileCart 中转站展开态](./docs/screenshots/expanded.png)

<p align="center">
  <img src="./docs/screenshots/ball.png" width="104" alt="悬浮球">
  <img src="./docs/screenshots/selection.png" width="290" alt="多选与批量传送">
  <img src="./docs/screenshots/file-preview.png" width="290" alt="文件中转预览">
</p>

---

## 它和中转站一样在哪

FileCart 不再只是“剪贴板历史”，而是一个跨应用的临时内容中转区：

| HarmonyOS 4.2 中转站 | FileCart 的桌面实现 |
| --- | --- |
| 复制/长按拖入内容 | 主动拖入文件、图片或文字；剪贴板自动探测默认关闭，可在「设置」开启 |
| 文本、图片、文件中转 | 文本、链接、代码、颜色、图片、任意本地文件；卡片只显示名称与缩略图/类型图标 |
| 单个拖出 | 卡片右下角的拖出按钮，按住拖到其他应用 |
| 多个拖出 | 「多选」勾选若干项后，在底部操作条按住「拖出」 |
| 整体拖出 | 直接按住顶部「取出全部」按钮拖出，或全选后拖出 |
| 一键批量流转 | 「取出全部 / 复制所选」写入多格式剪贴板 |
| 管理中转内容 | 批量移除、清空、右键预览、定位文件、导出 |
| 中转内容堆叠 | 悬浮球角标显示本次中转数量，展开为玻璃卡片墙 |
| 跨设备流转 | 桌面端不模拟手机跨设备；内容只在本机暂存 |

> 鼠标拖出时，主进程会调用 Electron `webContents.startDrag`：文本/图片实时落成临时文件，文件类型直接使用原文件路径，因此可以拖进资源管理器、邮件、聊天、文档等支持文件拖放的目标。

---

## 快速开始

```bash
npm install
npm start
```

开发模式（自动打开 DevTools）：

```bash
npm run dev
```

检查 ES5 语法红线：

```bash
npm run check
```

## 打包 Windows 绿色版

单架构打包（产物在 `dist/win-*-unpacked/`，双击其中的 `FileCart.exe` 即可运行）：

```bash
npm run dist:x64     # 64 位
npm run dist:ia32    # 32 位
npm run dist:arm64   # ARM64
```

把对应目录整个压缩，即为免安装绿色版。三架构共用同一套源码与依赖，仅 `--config.electronDist` 指向不同架构的 Electron 预编译包（`.electron-dist/{arch}`）。

当前交付版本（1.0.1）：

| 架构 | 下载 | 适用设备 |
| --- | --- | --- |
| x64 | `dist/FileCart-1.0.1-win-x64.zip` | 常规 Intel / AMD 电脑 |
| ia32 | `dist/FileCart-1.0.1-win-ia32.zip` | 老旧 32 位 Windows |
| arm64 | `dist/FileCart-1.0.1-win-arm64.zip` | Windows on ARM（如骁龙本） |

- 解压后进入 `win-unpacked` / `win-ia32-unpacked` / `win-arm64-unpacked` 目录，双击 `FileCart.exe`；请保持整个文件夹完整，不要只移动 exe。
- `dist/BUILD-INFO.txt`：版本、文件大小与 SHA-256 校验和。
- 应用图标为黑购物车 + 文档（`build/icon.png` / `icon.ico`，打包时自动嵌入并生成系统托盘图标）。

> 当前 Windows 环境的 NSIS 安装器临时文件写入异常，因此不再提供会弹出 “Error writing temporary file” 的安装器；应用本体无需 NSIS，绿色版已验证可启动并跑通全部功能。程序未做数字签名，首次运行 Windows SmartScreen 可能提示“未知发布者”。

> Electron 已精确锁定为 `37.10.3`，该版本保留需求指定的同步 `clipboard.readText()` / `readImage()` / `writeImage()` API，同时兼容 Windows 10。自动化截图在受限桌面环境使用了测试启动参数，应用本身没有放宽安全设置。

---

## 交互一览

| 操作 | 效果 |
| --- | --- |
| 点击右下角悬浮球 | 展开 300px 窄栏中转站闪控窗 |
| `Ctrl / Cmd + Shift + V` | 全局唤出 / 收起 FileCart |
| 设置 → 自动探测剪贴板 | 默认关闭；开启后新复制的文本、链接和图片会进入中转站 |
| 点击「取出全部」 | 把全部内容以多格式写入剪贴板（多图会写入富文本 HTML） |
| 按住「取出全部」拖动 | 把全部内容作为系统文件拖出到其他应用 |
| 点击「多选」 | 进入多选模式，底部出现批量操作条 |
| 多选后「复制所选」 | 文本合并 + 图片内嵌 HTML，一次带走多项 |
| 多选后「拖出」 | 把所选内容一起拖到其他应用 |
| 多选后「移除」 | 批量移出本次中转站 |
| 卡片右下角拖出按钮 | 单个内容拖出；多选模式下拖出所选全部 |
| 从系统拖入文件 | 接收图片、文本和任意文件，保留原始文件路径 |
| 标题栏文件按钮 | 通过系统文件选择器添加文件 |
| 点击卡片 | 全屏预览；文件支持定位与文本预览 |
| 右键卡片 / `Shift + F10` | 自定义上下文菜单 |
| 拖动卡片 | 排序（多选模式下自动禁用排序，避免误触） |
| `Ctrl / Cmd + F` / `Ctrl / Cmd + K` | 聚焦搜索 |
| `Ctrl / Cmd + A`（多选模式） | 全选当前可见项 |
| `Esc` | 依次关闭浮层 / 退出多选 / 收起；悬浮球态下隐藏窗口 |
| 标题栏拖动 | 移动窗口 |

---

## 文件预览

点击卡片进入预览层；卡片本身仍然只显示名称 + 缩略图/类型图标，不展开内容。

| 格式 | 预览方式 |
| --- | --- |
| PDF | MuPDF 在本地渲染页面为 PNG，默认预览前 6 页，不联网 |
| DOCX | 内置 mammoth 解析为排版 HTML；有 LibreOffice 时优先转 PDF |
| XLSX | 内置 ExcelJS 解析为可横向滚动的表格，首个工作表优先，最多 4 个工作表 |
| CSV / TSV | 内置分隔符解析，渲染为表格 |
| PPTX | 提取内嵌首屏缩略图 + 每页文字大纲；有 LibreOffice 时优先转 PDF |
| ZIP / JAR / APK | 文件清单、目录结构与未压缩大小 |
| 图片 | 原生解码后缩放显示 |
| 文本 / 代码 / Markdown | 文本预览，单文件最多 512 KB |
| MP3 / MP4 等音视频 | 通过受限的 `filecart-media://` 本地流协议内嵌播放，支持 Range 拖动 |
| DOC / XLS / PPT / ODT 等旧格式 | 需要 LibreOffice；没有时显示占位与“用默认应用打开” |

LibreOffice 是可选的“高保真转换器”，不会随应用打包。安装后会自动探测常见路径，也可以通过环境变量指定：

```bash
set FILECART_SOFFICE=C://Program Files\LibreOffice\program\soffice.exe
```

预览转换结果缓存在 `cache/previews/`，超过 7 天自动清理；所有解析都在本机完成。

---

## 分层架构

```
main.js                              进程编排、托盘、全局快捷键、安全加固
preload.js                           contextBridge 白名单桥接
src/
├─ shared/
│  └─ content-algorithm.js           主进程 / 渲染进程共用内容分类算法
├─ main/                             Main Process
│  ├─ window-manager.js              窗口形态、尺寸、置顶与锚点
│  ├─ clipboard-watcher.js           1s 剪贴板轮询、图片指纹、变化识别
│  ├─ draft-engine.js                文本/图片/文件对象生成、预览元数据
│  ├─ draft-store.js                 内存缓存、签名索引、JSON 原子持久化
│  ├─ preview-service.js             图片缓存、缩略图、全尺寸预览与清理
│  ├─ file-preview-service.js        PDF/Office/表格/压缩包/媒体预览与 LibreOffice 转换
│  ├─ media-protocol.js              filecart-media:// 本地媒体流与 Range 支持
│  ├─ transfer-service.js            批量复制、富文本剪贴板、拖出文件打包
│  ├─ settings-store.js              设置持久化与字段白名单
│  ├─ ipc-router.js                  IPC 校验、业务编排、导入导出
│  ├─ json-file.js                   JSON 读写 / 原子替换
│  ├─ constants.js                   窗口、通道、限制常量
│  └─ utils.js                       hash、id、debounce 等
└─ renderer/                         Renderer（sandboxed，无 Node）
   ├─ index.html                     DOM、CSP、SVG sprite
   ├─ css/
   │  ├─ tokens.css                 HMOS 7 设计变量、明暗与强调色
   │  ├─ style.css                  液态玻璃材质、HMOS 6.1 缓出动画
   │  └─ compact.css                300px 窄栏、HarmonyOS Symbol 文件行
   └─ js/
      ├─ core/ui-utils.js           DOM、时间、格式化、节流
      ├─ data/data-layer.js         DATA 层：内存缓存、筛选缓存、统一数据入口
      ├─ preview/preview-layer.js   PREVIEW 层：卡片摘要、全屏预览、文件详情
      ├─ algorithm/algorithm-layer.js ALGORITHM 层：右键菜单、拖拽识别、文件分流
      ├─ ui/context-menu.js         玻璃上下文菜单与键盘导航
      ├─ ui/settings-layer.js       设置页、主题即时应用
      ├─ ui/ui-layer.js             UI 层：渲染、多选、批量操作、Toast
      └─ renderer.js                启动入口
```

### 各层职责

- **UI 层**：中转卡片墙、搜索筛选、多选状态机、批量操作条、悬浮光效、预览、窗口形态。
- **DATA 层**：内存中转内容、索引、可见列表/计数缓存；所有批量复制、删除、拖出均通过统一入口。
- **PREVIEW 层**：卡片内容摘要、全屏文本/图片/文件预览、图片 LRU、请求 token 防竞态。
- **ALGORITHM 层**：内容分类、内部排序拖拽、外部文件识别、`webUtils.getPathForFile` 路径分流、原生拖出触发、右键菜单生成。
- **TRANSFER SERVICE（主进程）**：把选中内容打包成系统拖拽文件；将多条文本/图片合成为 `text + HTML` 剪贴板负载。
- **SETTINGS 层**：接住方式、明暗模式、强调色、窗口与存储设置。
- **MAIN 服务层**：窗口、剪贴板、文件导入、中转仓库、预览资源、IPC 与安全校验。

---

## 数据与缓存

默认数据目录（Windows）：

```
%APPDATA%\FileCart\
├─ settings.json           外观、采集与窗口设置
├─ data/drafts.json        中转内容（内存缓存 + 防抖原子写）
├─ cache/
│  ├─ images/              去重后的图片与图片预览
│  └─ thumbs/              卡片缩略图
└─ drag-out/               拖出时生成的临时 txt/png 文件，启动时清理 24h 前内容
```

- 文件类型只记录本地路径、名称、大小、修改时间和可选文本预览，**不会复制原文件**；拖出/导出时直接使用原路径。
- 「取出全部」或「复制所选」：单条图片写图片剪贴板；单条文本写文本；多条内容同时写入纯文本和富 HTML，兼容支持富文本粘贴的应用。
- 图片缓存有 LRU 内存缓存；「清空整个中转站」会同时清理图片缓存；「清理未使用缓存」不会动到仍被中转内容引用的文件。
- 中转项数量上限可在设置中调整，**置顶项不会被自动清理**。

---

## 安全模型

主窗口严格启用：

```js
webPreferences: {
  preload: preloadPath,
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  spellcheck: false
}
```

同时：

- `preload.js` 只通过 `contextBridge.exposeInMainWorld` 暴露白名单 API，不暴露 `ipcRenderer`、`require`、`clipboard`。
- 文件路径获取只通过 preload 中的 `webUtils.getPathForFile(file)`，渲染层不直接访问 Node。
- 所有 IPC handler 校验调用来源必须是主窗口；拖出与批量导入均限制数量。
- 禁止新窗口、页面导航、`<webview>` 与所有权限请求。
- 渲染层使用严格 CSP；中转内容使用 `textContent` 构建，不注入 HTML；剪贴板 HTML 在 main 中通过转义格式化。
- 外链只允许 `http:`、`https:`、`mailto:`；图片/文件路径均做 basename 与存在性校验。

---

## 视觉系统

- **HarmonyOS Symbol**：内置官方 `HMSymbol.ttf`，所有按钮、类型图标与卡片操作统一使用 HM Symbol 字形；文件卡片按扩展名给出 ZIP / DOCX / PDF / XLSX / PPTX 等类型色块。
- **HMOS 设计底色**：取自 HarmonyOS 组件库的 `#0A59F7` 强调色、16/24px 圆角、白色卡片与细发丝描边；窄栏只保留必要的层级。
- **卡片只留一眼信息**：名称 + 缩略图/类型图标 + 类型、大小与时间，不展开正文、摘要或路径。
- **HMOS 6.1 缓出**：核心动画统一 `cubic-bezier(0.16, 1, 0.3, 1)`，悬浮球展开、底部批量条、预览与菜单共享同一节奏。
- **多选反馈**：选圈、选中态玻璃描边、批量操作条、批量 Toast 抬升，避免操作条遮挡内容。

---

## ES5 语法红线

项目不使用：

- `let` / `const`
- 箭头函数
- 模板字符串
- 解构赋值
- `class`
- `async` / `await`

统一使用 `var` 与 `function`，异步以 `Promise.then(callback)` 或传统回调表达。`npm run check` 会扫描全部 JS 文件、运行 `node --check`，并检查上述禁用语法。

---

## 冒烟测试

`main.js` 内置只在 `--smoke-test` 下运行的截图与行为验证流程：

```bash
# 需要有桌面会话；受限环境可加 Electron 测试参数
npx electron . --smoke-test --no-sandbox --disable-gpu
```

当前覆盖：悬浮球点击展开、剪贴板文本/图片接住、图片预览、文件中转预览、多选与批量条、批量复制（text + HTML）、文件路径导入、拖出文件打包、批量移除、设置持久化、深色模式、搜索空态。测试截图写入 `artifacts/`。

复现示例数据（会写入 `.smoke-user-data/`）：

```bash
python tools/seed-demo.py
```

---

## License

[GPL-3.0](./LICENSE)（GNU General Public License v3.0）

```text
Copyright (C) 2026 FileCart
```

本程序按 GNU 通用公共许可证第 3 版发布，**不提供任何担保**；你可以再分发和/或修改它，但必须同样以 GPL-3.0 开源并保留版权声明。完整条款见 [LICENSE](./LICENSE) 文件。

第三方依赖（Electron、MuPDF、mammoth、exceljs、unzipper 等）各自保留其原有许可证。
