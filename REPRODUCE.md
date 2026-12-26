# 复现一次交接

## 先做无需权重的核验

保留仓库原始文件字节，包括 CSV 的 BOM 和换行。Python 只用标准库，Node 只用内置模块。以下在项目根目录执行。

```powershell
python -I -B verify.py
node --permission "--allow-fs-read=$PWD" test.mjs
```

第一条命令独立读取六条输入、预设、CSV、HTML 和回执，核对批次、字段、工具调用、字节数、摘要与判定阈值。原始优先级、原始分类及交付优先级依次为 4/6、5/6、5/6。第二条命令逐条重算送入网关前的请求摘要，重放本地规则并逐字节比对 CSV 与 HTML，再测试无效引文、表格公式、截断响应、未知范围和 HTML 转义。重放不进行新推理。

## 完整运行的固定配置

| 组件 | 本次使用的版本或设置 |
|---|---|
| 主机 | Windows 11 家庭版 x64 10.0.26200，AMD Ryzen 7 6800H，系统可见内存约 39.2 GiB，CPU 推理 |
| 宿主 | ShiftProof 1.0.0，Node.js 24.24.0，Python 3.13.7。启动器面向 Windows x64，Python 3.11+，Node 24.11+ 的 24.x |
| [SparkACEHarness](https://github.com/XHToken/spark-ace-harness/tree/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6) | @sparkaceharness/core 0.1.0，commit `241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6`，Apache-2.0 |
| [官方模型卡](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF) | XHToken/Spark-X2.6-1.7B-GGUF，HF revision `547ea7e236a6021ff027eab8e393f1bc38b6de81`，Apache-2.0，官方 Q4_K_M，1,768,720,512 字节 |
| [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b13718) | b13718，commit `5595b906da7fe0e9b60bdfa70ad657db6ca9e230`，Windows CPU x64，MIT。随附运行库遵循上游许可 |
| [fflate](https://www.npmjs.com/package/fflate/v/0.8.3) | 0.8.3，MIT，唯一额外 JS 包，按 Harness 的 pnpm-lock.yaml 核验 SHA-512 |
| 服务 | CPU 线程和批处理线程各 6，上下文 4096，单槽，GPU 层数 0，Jinja，reasoning off，关闭额外 RAM 提示缓存 |
| 请求 | temperature 0，top_k 1，seed 42，reasoning_effort none，每单最多 192 个输出 token，非流式 JSON Schema。详见 [字段约束和提示词](src/policy.mjs) |

参照[官方快速开始](https://github.com/XHToken/spark-ace-harness/blob/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6/README.zh-CN.md#快速开始)和 [Spark 模型指南](https://github.com/XHToken/Spark-X2.6)。这里选用自建宿主接入官方核心模块。没有启动完整 Web 工作台、Pi 内核、结构化 Office 技能或下载加速草稿模型。官方工作台配置的 pnpm 11.5.2 不参与本路径。

## 准备四个文件

本次先检查磁盘、内存和常用缓存，展示大小并取得同意后首次从 Hugging Face 官方仓库下载指定 GGUF。复现时优先复用相同散列的已有文件。缺少权重时，请先向设备使用者说明 **1,768,720,512 字节，约 1.77 GB** 并获得确认。启动器本身不会下载任何内容。

在项目目录旁新建独立的 `assets` 目录，内建 `tools` 和 `model`。只把以下文件放入对应位置。前三个压缩包无需解压，下载后按表中名称保存。不要把资产目录放入源代码树。下表提供固定地址和完整散列。

| 相对 assets 的位置和下载链接 | 摘要 |
|---|---|
| [model/Spark-X2.6-1.7B-Q4_K_M.gguf](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/resolve/547ea7e236a6021ff027eab8e393f1bc38b6de81/Spark-X2.6-1.7B-Q4_K_M.gguf) | SHA-256 `7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7` |
| [tools/source.zip](https://codeload.github.com/XHToken/spark-ace-harness/zip/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6) | SHA-256 `ddd67f3efaed03ce55b81c9d9ebc81d057d1dfcc5baeb823dd86996bed6413fc` |
| [tools/llama.zip](https://github.com/ggml-org/llama.cpp/releases/download/b13718/llama-b13718-bin-win-cpu-x64.zip) | SHA-256 `ca89c205048e38ec40f2408b8b9d1b5092db20c12e1ad4c71596c2c6f96a5c78` |
| [tools/fflate.tgz](https://registry.npmjs.org/fflate/-/fflate-0.8.3.tgz) | SHA-512 Base64 `tbZNuJrLwGUp3zshBtdy4W+ORxZuIh8a5ilyIEQDC5rY1f3U20JMry0Ll3WBzU58EZKsEuJFXhb5gwv8CsPvgA==` |

[HF 文件详情](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/blob/547ea7e236a6021ff027eab8e393f1bc38b6de81/Spark-X2.6-1.7B-Q4_K_M.gguf) 的 LFS 散列和[官方 Harness 目录](https://github.com/XHToken/spark-ace-harness/blob/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6/resources/local-model/catalog.json)中的主模型散列相同。目录另列的 ModelScope revision 不作为本次 HF revision 使用。若上游重打压缩包导致散列不同，启动器会停止，需重新核实来源。

## 启动和验收

先阅读 `run.py` 与所列上游组件。Node 24 在 PATH 上时执行以下命令。使用便携版时在命令末尾加 `--node` 和经核实的 node.exe 路径。

```powershell
python -I -B run.py --assets ..\assets
```

每次生成新的 `run-…` 目录。启动器已调用 `verify.py`，可把输出路径作为位置参数再次独立验收。直接打开其中的 `handoff.html`，先筛选 P1，再查看转人工。导出的 JSON 带批次和 CSV 摘要，记录当前浏览器中每条工单的勾选状态。请勿将 `private-server.log` 上传，该日志可能含本地路径。[公开日志节选](evidence/engine.log) 仅保留线程、上下文、加载完成及六次推理计时等原始行。

### 哪一步由谁完成

1. [启动器](run.py) 检查三个压缩包和权重，按清单解压官方源文件、CPU 引擎及 fflate。在独立工作目录启动 llama-server，仅监听 127.0.0.1 的临时端口，每次生成短期随机密钥。关闭 Web UI、Agent 工具和 slots 端点，显式设置 offline。模型文件使用本机路径。
2. [宿主](src/run.mjs) 调用官方 [createEdgeModelGateway](https://github.com/XHToken/spark-ace-harness/blob/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6/packages/core/src/model/edge-model-gateway.js)，让网关向本地服务转发六次请求并覆盖采样参数。保留模型返回的正文和用量，不记录鉴权字段。宿主不执行模型生成的指令。
3. 宿主负责逐字引文检查、缺失范围转交及 CSV 序列化。通过小型事件适配器注册官方 [artifact](https://github.com/XHToken/spark-ace-harness/blob/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6/packages/core/src/extension/artifact-tool.js) 和 [DeliveryGate](https://github.com/XHToken/spark-ace-harness/blob/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6/packages/core/src/extension/delivery-gate.js)。在两次真实工具调用前后触发工具事件，每次都通过 `agent_before_settle` 检查磁盘。空文件会要求纠正。修复后附加调用 `deliverableProblem`，避免将重复提示被抑制误作文件有效。此处 artifact 只在本地登记 CSV，HTML 和 JSON 由宿主生成。
4. [独立验收器](verify.py) 读回三份文件并与输入和预设比对。运行批次、耗时随机器而变。模型结果若有差异，应保留实际返回与失败。退出非零时不应移交。示例阈值见 [ACCEPTANCE.md](ACCEPTANCE.md)。

### 隔离范围与实测边界

Windows Job Object 限制最多三个并行进程、每个进程 6 GiB 提交内存，退出时结束子进程。子进程只继承最小环境，缓存与临时目录位于本次工作区。Node 权限模式仅开放源码、用到的依赖与输出目录的读取，写入限于本次输出目录，未授予子进程、原生扩展或 Worker 权限。宿主还限定 TCP 使用两个回环端口。llama.cpp 是按官方发布摘要核验的本机原生程序，应用级 offline 与进程限制不提供虚拟机级隔离。没有进行物理断网实验。

在测试副本把等长的 Q-02 改为 Q-09 时，验收器报告 CSV SHA-256 mismatch，退出码 1。这是原始运行的负向测试。新版界面仍直接读取同一份批次记录。

## 界面更新与独立复验

新版交接页从[首次运行](https://github.com/brucehu-create/spark-ticket-handoff/tree/9bdb136cbc9622d3157f0d996d14ef10b68dbdce)的冻结记录生成。新界面的短标题只用于导航，不传给模型。交接规则和模型回复保持原样。本次复验没有启动 llama.cpp，也没有重新调用 SparkACEHarness。

- [HTML 生成器](src/viewer.mjs) 将[样式](src/desk.css)、[交互逻辑](src/desk.js)和转义后的 JSON 快照打包成一个 HTML 文件。内容安全策略按 SHA-256 只允许内置脚本，禁止网络连接。核对状态仅保存在内存中。
- Python 验收器检查内嵌快照与原始 trace 逐字段一致。Node 重算请求摘要、规则及 CSV，再核对生成的 HTML 字节。[摘要清单](SHA256SUMS)覆盖源码、数据、截图及文档，不包含清单自身。
- 可用 `node refresh.mjs` 仅重建 `evidence/handoff.html`。这会覆盖本地样例页。打开 HTML 后，`#board/Q-04/evidence` 可直达展开原始回复的工单，`#input`、`#spark`、`#gate` 和 `#check` 对应其他四个记录页。

### 浏览器复验

使用 Windows 上的 Chrome 159 无窗口模式验证 320、390、760、768、1024、1060、1280、1440 像素宽的视口。八种宽度全部通过。覆盖五个视图、原话及引用、状态和优先级筛选、正逆排序、搜索与空状态、侧栏、详情展开、键盘焦点和快捷键、核对与撤销、保持 HOLD 的 JSON 导出及重置。测试核验了导出文件名和内存中的 JSON，拦截了下载动作。未测试真实设备触摸、读屏软件或浏览器最终保存位置。

可选复验使用 [test-ui.mjs](test-ui.mjs)。以下命令中的两个参数分别为可信本机 Chrome 可执行文件的路径和已有的独立测试目录。仅在这条复验命令中启动浏览器。

```powershell
node test-ui.mjs "$env:CHROME_EXE" "$env:TEST_SCRATCH"
```

脚本使用无窗口子进程和独立浏览器配置文件，禁用扩展和后台联网，在测试副本中加入检查脚本。使用合成键盘事件和点击，不代替真实人工核对。测试副本和临时配置留在测试目录。请勿上传这些临时文件。

公开的桌面首屏、五张连续视图和两张窄屏图由未加入测试脚本的交接页重新截取。设备缩放为 1.5，桌面视口宽 1440 像素，窄屏使用 390 × 844 的本地嵌入视口。第四张图使用更高的视口以显示展开后的完整响应。所有公开截图均未标记人工已核对。
