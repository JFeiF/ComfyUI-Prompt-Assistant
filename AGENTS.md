# 项目约定（AI / Agent 编码规范）

本文件供 AI 编码助手与本项目协作时参考，用户级指令优先于本文件。

## 语言

- 与用户沟通、提交说明、代码注释、文档新增内容一律使用简体中文。
- 面向用户的界面文案必须走多语言机制：JS 用 `tUI(key, fallback)`（`js/utils/uiI18n.js`），新增文案同步补 `locales/<语言>/ui.json`；节点文案补 `nodeDefs.json`。
- 目前支持的语言目录：`ar`、`en`、`es`、`fa`、`fr`、`ja`、`ko`、`pt-BR`、`ru`、`tr`、`zh`、`zh-TW`，新增 key 时至少补齐 `zh`、`zh-TW`、`en`。

## 项目结构

- `__init__.py`：插件入口，注册节点与 `WEB_DIRECTORY = "./js"`。
- `server.py`：HTTP 路由层，统一前缀 `API_PREFIX = f'/{NODE_DIR_NAME}/api'`，只做参数校验与编排。
- `config_manager.py`：配置读写、迁移与默认值。
- `node/`：ComfyUI 节点定义，`node/base/` 放 LLM / VLM 节点基类。
- `services/`：模型服务实现（`llm.py`、`vlm.py`、`openai_base.py`、`ollama_native.py`、`baidu.py` 等）。
- `utils/`：图片、视频、迁移等通用工具。
- `js/`：前端入口 `index.js`，模块在 `js/modules/`，服务在 `js/services/`，工具在 `js/utils/`，样式在 `js/css/`，节点贴附界面在 `js/node/`。
- `config/`：`*_template.json` 默认配置模板，用户实际配置写在 ComfyUI 用户目录下。
- `locales/`：多语言文案。
- 发布：`.github/workflows/publish_action.yml`。

## 前端约定

- 兼容范围
  - ComfyUI 新版前端已移除 PrimeVue，改用 Tailwind + Reka UI；`--p-*` 变量与 `.p-*` 结构类不再由宿主提供。
  - 兼容映射集中在 `js/css/compat.css`，它是第一个加载的样式文件，由业务样式覆盖。
  - 新增 `--p-*` 变量引用时，必须同时在 `js/css/compat.css` 补映射。
  - 需要宿主风格的 DOM 节点，挂上 `pa-theme` / `pa-settings-root` / `pa-setting-row` / `pa-overlay-layer` 之一作为作用域。
- 浮层与层级
  - 所有弹窗、下拉、右键菜单、tooltip 等浮层一律通过 `appendToOverlayLayer()`（`js/utils/overlayLayer.js`）挂载。
  - 禁止直接 `document.body.appendChild()`：新版前端打开设置弹窗时给 body 设 `pointer-events:none`，并带焦点陷阱，直接挂 body 的浮层会点不动。
  - 关闭与清理、判断父节点时用 `isInOverlayLayer()` / `removeFromOverlayLayer()`，不要写 `parentNode === document.body`。
  - 层级使用 CSS 变量（`--settings-*-z-index`），由兼容层按宿主统一换算，禁止再按 `.p-dialog` 自行探测 z-index。
- 设置项
  - 注册的设置自定义渲染器只能返回单个 `<HTMLElement>`，宿主每次重渲染都会清空容器重建，不要在返回值外面保存状态。
  - 禁止在自定义渲染器里返回 `<tr>` / `<td>` / 表格结构，宿主用 div 包裹，会错位。
  - 设置项名称由宿主左侧渲染，插件只负责右侧控件，不要再输出空 label 单元格。
  - 原生 `<select>` 必须用 `pa-visually-hidden` 隐藏，`p-hidden-accessible` 在宿主面板内不生效，会与自绘下拉文本重复显示。
- 服务商配置
  - 新增内置服务商时同时更新：`apiConfigManager.js` 的 `PRESET_SERVICE_IDS` 与 `BUILTIN_SERVICE_TEMPLATES`、`config/config_template.json`、README 更新区。
  - 后端 `create_service()` / `update_service()` 不接收模型列表，预置模型必须逐个走 `POST /services/{id}/models`，否则该服务不会出现在设置的服务下拉里。
  - 预置服务商的 `base_url` 不允许用户修改（ollama 除外）。
- 资源与依赖
  - 静态资源 URL 一律通过 `ResourceManager` 解析，不写死绝对路径。
  - 不新增前端第三方依赖；确有需要时使用 `js/lib/` 下已有的本地库。

## 后端约定

- 改动保持最小化，只动解释该问题的代码路径；不做无关重构。
- 保持现有 API、节点名称、工作流兼容性不变，除非目标就是替换它。
- 新增接口与参数需在 `server.py` 注册，业务逻辑放 `config_manager.py` / `services/`，不要在路由里堆实现。
- 不在核心代码里发起非用户触发的外网请求；联网仅用于用户显式发起的模型调用。
- 配置文件只在用户目录下读写，路径与默认值统一走 `config_manager.py`，不要散落在各处。

## 版本与提交

### 版本号

- 用户可见的行为变更必须同步升级版本：`pyproject.toml` 的 `version`、`js/version.js` 的 `PromptAssistant_Version`。
- `js/version.js` 被 `.gitignore` 忽略，不进仓库；确认它在本地已更新再发布。
- README 中英文更新区同步补充条目。

### 提交说明（必须使用中文）

格式：

```
<类型>：<做了什么>（可选补充范围）
```

- 类型用固定词：
  - `新增`：新功能
  - `修复`：缺陷修复
  - `优化`：性能或体验改进
  - `重构`：不改变行为的结构调整
  - `兼容`：适配宿主或依赖版本变化
  - `文档`：文档与说明
  - `杂务`：构建、依赖、配置
  - `回退`：撤销此前的改动
  - `版本`：发布版本号提升
- 标题用中文陈述，一句话说清"改了什么"，不超过 50 字，结尾不加句号。
- 一次提交只做一件相关的事；不要把互不相关的改动塞进同一个提交。
- 需要说明"为什么改、影响什么"时，在空行后写正文，分条列出，同样用中文。
- 不写"update code""fix bug""修改了一些文件"之类的空泛描述。
- 生成提交说明时不要附加 AI 署名、工具名或自动生成标记。

示例：

```
修复：API 管理器弹窗在新版前端无法点击

- 浮层统一挂载到 Reka 对话框内部，避免被 body 的 pointer-events:none 拦截
- 补齐 PrimeVue 变量映射，恢复弹窗背景与边框
```

```
新增：API 管理器支持 DeepSeek 服务商

- 补充预置模板、默认模型与申请链接
- 老配置打开管理器时自动补齐缺失的内置服务
```

### 提交前检查

- JS 改动至少通过 `node --check`。
- 新增 `--p-*` 变量、`.p-*` 类已在 `js/css/compat.css` 覆盖。
- 浮层都走 `appendToOverlayLayer()`。
- 版本号、README 更新区与多语言文件保持一致。

## 自动化与发布

- 发布走 `.github/workflows/publish_action.yml`，提交信息使用中文标题即可，不写 `[Publish]` 之外的英文补充。
- `js/version.js`、`__pycache__/`、`doc/` 已在 `.gitignore` 中忽略，不要强行加入版本库。
