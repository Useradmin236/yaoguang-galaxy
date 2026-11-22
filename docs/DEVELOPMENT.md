# 维护说明

## 文件结构

| 文件 | 用途 |
| --- | --- |
| `app.js` | 场景、相机、选取、近景、导航与星象 |
| `data.js` | 瑶光、六颗行星与十四颗卫星的数据 |
| `materials.js` | 表面、云层、大气和环系材质 |
| `looks.js` / `looks.css` | 四种观看风格 |
| `discoveries.js` / `discovery.css` | 观测手记、天象奖励与探索反馈 |
| `eggs.js` / `eggs.css` | 后四则手记（灯火、晨昏线、漂流、第七星）的触发与重看 |
| `intro.js` | 开场序列与全景闲置漂移 |
| `dust.js` | 多层视差星际尘埃（含引力场扰动耦合） |
| `cosmic.js` / `blackhole-optics.js` | 1480 AU 归墟探索与隐藏超新星；母站和沙盒共用弯光、多普勒、湍流与背景采样黑洞 |
| `sandbox.js` / `sandbox-bodies.js` / `sandbox-scenarios.js` / `sandbox.css` | 可选「宇宙沙盒 3.1」互动模式（宽间距稳态开局、自由 3D 相机/WASD+QE/双击追踪/极坐标 AU 刻度环/实时星图雷达与离屏指向标、自适应子步长 `0.001×～1000×` Velocity Verlet + 线段扫掠 CCD 防穿模、全参数滑块 + 自由直输双轨与折叠坐标/速度矢量编辑、「🔗 双体互动编排器」含实时 3D 预览轨与定向相撞/斜向擦撞/逃逸弹射/可调偏心率与自动调距共同质心互绕/一键尾流引力弹弓、一键配卫星系、全局「物理法则」抽屉与阵型快照、11 类天体、4 档深度碰撞演化、可折叠物理日志、6 套剧本、5 项天象与 8 项彩蛋） |
| `vendor/postprocessing/`、`vendor/shaders/` | 来自 three `examples/jsm` 的 HDR 后期链（泛光、输出通道） |
| `gallery.html` | 实际渲染截图对比 |
| `vendor/` | 本地依赖、字体、纹理、肖像与预览 |
| `tools/` | 离线纹理和截图生成器 |
| `tests/` | 逻辑与浏览器检查 |
| `sandbox-ui.js` / `sandbox-tool-controls.js` | 恢复的旧工具栏、完整检查器、快捷键、投放与瞄准状态 |
| `sandbox-utils.js` / `sandbox-physics.js` / `sandbox-dynamics.js` | 单位与数值、互引/CCD几何、Verlet积分及碰撞演化 |
| `sandbox-conservation.js` | 最多64团真实残骸的自引力、吸收、新生与能量账本 |
| `sandbox-weapons.js` / `sandbox-strikes.js` / `sandbox-civilizations.js` | 光粒、二向箔/私有复原、虫洞与文明环境时钟 |
| `world-ecologies.js` / `stellar-lighting.js` | 20种本地多通道生态、最多三恒星照明 |

## 配置入口

`data.js` 的 `url` 是服务入口，`base` 是可复制的 API 示例地址；卫星的 `url` 或 `copy` 提供相应操作。当前使用 IANA 保留的 `example.com` 示例域名。服务凭据不应写入浏览器代码。

星球名称与视觉分别定义：修改功能入口不会改变天体外观。素霰的空入口对应预留状态。轨道距离与显示半径经过艺术化压缩，并非同比例天文模拟。

## 运行与测试

`python server.py` 默认只监听 `127.0.0.1:43178`，静态服务器只开放页面资源与 `vendor/` 中的文件。环境变量 `PORT` 可指定其他端口。

预览服务器使用64条监听等待队列，容纳浏览器冷启动时并发加载的ESM与贴图。Windows上默认五条队列曾导致资源请求间歇ECONNREFUSED；本轮48连接同时请求复验为48/48成功。

`npm test` 默认启动临时服务器并串行运行检查；测试完成后关闭该服务器。设置 `PREVIEW_URL` 时复用指定的本地服务，结束后保留它，便于长时间验收与查看。可以用 `PYTHON` 指定 Python 可执行文件，用 `PLAYWRIGHT_BROWSERS_PATH` 指定已有浏览器目录。测试结果和截图位于被 Git 忽略的 `artifacts/`。

运行单项浏览器检查时，先启动 `server.py`，再运行相应 `node tests/<文件名>.cjs`；服务不在默认端口时设置 `PREVIEW_URL`。

## 更新截图

先运行本地服务器，再执行：

```console
npm run capture:portraits
python tools/export-portraits.py
npm run capture:looks
python tools/export-previews.py
node tests/gallery.cjs
```

Python 素材工具需要 Pillow。生成中文对比图前，将 `PREVIEW_FONT` 环境变量设为本机可用中文字体文件的路径；该路径不进入仓库。肖像和预览均来自实际页面渲染。

## 更新纹理

`bake-worlds.cjs` 生成六颗行星的原创球面地图，`bake-nebula.cjs` 生成背景，`refine-clouds.py` 重映射云图，`optimize-textures.py` 生成运行时 WebP。修改源图后需要重新执行相关生成器并更新预览。

保留素材原始署名与许可；云图和环系的衍生资产继续遵守对应来源的许可。

## 分阶段施工与视觉验收

施工与初次验收依据为 [NEXT-ITERATION-BLUEPRINT.md](NEXT-ITERATION-BLUEPRINT.md)，各阶段提交、实测结果与截图审视见 [ITERATION-HANDOFF.md](ITERATION-HANDOFF.md)。Stage 1–5 于2026-11-23完成初次全量验收；随后用户要求「回退ui」，当前沙盒恢复迭代前的工具栏、右上视角栏与完整检查器，新增物理、材质和兵器保留。旧分层/默认85%视野契约不再作为本次UI要求；相关测试改为验证旧入口直接可用、面板与移动布局正常。所有模块继续保持原生 ESM，不增加运行时构建或外网资源。

浏览器回归优先使用 Playwright 指定的 Chromium；版本缓存不同且已有 Chromium 时，`tests/browser.cjs` 复用本机缓存，也可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 明确指定。无需改用户日常浏览器配置。`npm test -- --observatory` 仅运行母站回归。

单独运行 `node tests/iteration.cjs` 采集施工关键场景；`PREVIEW_URL` 指定独立服务，`ITERATION_OUT` 指定本轮输出。`ITERATION_SHOTS` 可用逗号分隔场景名，仅保存指定图片，功能检查仍完整执行。图像与 `report.json` 留在被忽略的 `artifacts/iteration/`，报告记录时间、HUD占用、文明强度、重聚质量和运行错误。

主渠道不适合读图时，用 `python tools/review-iteration.py --source artifacts/iteration/verified --vision-tool <外部vision.py路径>` 将每张截图单独送交已配置的读图渠道。输出文字与逐图报告在本轮 `reviews/`，成功条目可断点接续；本工具不读取或保存凭据。模型的审视意见须对照代码和DOM量测判断，OCR误读或把特写当默认首屏不作为改动依据。Stage5初次验收截图集为 `verified/` 的33张，虫洞出口取景更新见 `release/27-wormhole-transit.png`；当时串行全量测试日志见 `artifacts/iteration/npm-test.log`。UI回退后的新证据单独保存在 `artifacts/ui-rollback/`，历史截图不代表当前界面。

UI回退的相关验证为依次执行 `node tests/iteration.cjs`、`node tests/sandbox.cjs`、`node tests/toys.cjs`，均退出0；沙盒21项检查及18张功能截图在 `artifacts/ui-rollback/sandbox/`。回退专项9张界面图在 `iteration/`，手机遮挡修正后完整复跑专项、补拍4张图在 `mobile-polish/`；两份专项报告均记录0错误、0WebGL警告、0外网请求。`mobile-dom-audit.json` 记录390px下恒星按钮、守恒读数与全部8个雷达天体实际可选。此次未重新跑全量 `npm test`。

守恒账本区分质量、合动量、热能、辐射、未解析结合能和数值积分误差。保持力与势能共用核，勿用非对称限幅掩盖误差。二向箔私有复原不占用户快照slot；二维画卷不参与三维动力学。黑洞光线弯曲是Schwarzschild启发的实时近似，并非精确Kerr解；软件/移动降级仍使用同一发光流。

沙盒的质量输入统一标为 `M☉`，半径 `R` 与速度换算使用演化器的缩放尺度；坍缩阈值属于玩法参数，不代表真实恒星结构模型。审图时不要把 `M☉` 误读为 `M⊕`，也不要把场景半径当作地球半径。洛希物质桥与潮汐应力随距离递减，使用 `1 - smoothstep(distance, near, far)`，避免反置边界让远场产生虚假的亮桥。
