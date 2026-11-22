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
| `cosmic.js` | 远距暗伴体黑洞「归墟」（含希尔稳定界与潮汐尘埃流）、黑洞引力牵引 N-body 演练（洛希瓣恒星吸积流与双引力势井网格）及远空超新星爆发 |
| `sandbox.js` / `sandbox-bodies.js` / `sandbox-scenarios.js` / `sandbox.css` | 可选「宇宙沙盒 3.1」互动模式（宽间距稳态开局、自由 3D 相机/WASD+QE/双击追踪/极坐标 AU 刻度环/实时星图雷达与离屏指向标、自适应子步长 `0.001×～1000×` Velocity Verlet + 线段扫掠 CCD 防穿模、全参数滑块 + 自由直输双轨与折叠坐标/速度矢量编辑、「🔗 双体互动编排器」含实时 3D 预览轨与定向相撞/斜向擦撞/逃逸弹射/可调偏心率与自动调距共同质心互绕/一键尾流引力弹弓、一键配卫星系、全局「物理法则」抽屉与阵型快照、11 类天体、4 档深度碰撞演化、可折叠物理日志、6 套剧本、5 项天象与 8 项彩蛋） |
| `vendor/postprocessing/`、`vendor/shaders/` | 来自 three `examples/jsm` 的 HDR 后期链（泛光、输出通道） |
| `gallery.html` | 实际渲染截图对比 |
| `vendor/` | 本地依赖、字体、纹理、肖像与预览 |
| `tools/` | 离线纹理和截图生成器 |
| `tests/` | 逻辑与浏览器检查 |

## 配置入口

`data.js` 的 `url` 是服务入口，`base` 是可复制的 API 示例地址；卫星的 `url` 或 `copy` 提供相应操作。当前使用 IANA 保留的 `example.com` 示例域名。服务凭据不应写入浏览器代码。

星球名称与视觉分别定义：修改功能入口不会改变天体外观。素霰的空入口对应预留状态。轨道距离与显示半径经过艺术化压缩，并非同比例天文模拟。

## 运行与测试

`python server.py` 默认只监听 `127.0.0.1:43178`，静态服务器只开放页面资源与 `vendor/` 中的文件。环境变量 `PORT` 可指定其他端口。

`npm test` 启动临时服务器并串行运行检查；测试完成后关闭该服务器。可以用 `PYTHON` 指定 Python 可执行文件，用 `PLAYWRIGHT_BROWSERS_PATH` 指定已有浏览器目录。测试结果和截图位于被 Git 忽略的 `artifacts/`。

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

## 下一轮分阶段施工

施工与验收依据为 [NEXT-ITERATION-BLUEPRINT.md](NEXT-ITERATION-BLUEPRINT.md)，接续点见 [ITERATION-HANDOFF.md](ITERATION-HANDOFF.md)。Stage 1 已拆分 `sandbox-utils.js`（单位与数值）、`sandbox-physics.js`（互引、扫掠碰撞几何）及 `sandbox-ui.js`（面板结构），继续保持原生 ESM。

浏览器回归优先使用 Playwright 指定的 Chromium；版本缓存不同且已有 Chromium 时，`tests/browser.cjs` 复用本机缓存，也可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 明确指定。无需改用户日常浏览器配置。`npm test -- --observatory` 仅运行母站回归。
