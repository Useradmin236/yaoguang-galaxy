# 素材来源

本项目作者：**Useradmin236**。六颗行星的地貌、背景、程序几何和界面由本项目提供；截图是项目实际 Three.js 渲染结果。虚构天体外观并非天文观测影像。

本项目原创素材采用 [MIT License](../LICENSE)。下列第三方素材及其衍生部分继续适用各自许可证；项目的 MIT 许可不替代这些许可。

| 组件或素材 | 来源 | 许可与修改 |
| --- | --- | --- |
| Three.js、本地 OrbitControls | [Three.js](https://threejs.org/) | MIT，见 [THREE-LICENSE.txt](THREE-LICENSE.txt) |
| 离线噪声生成器 simplex-noise | [simplex-noise.js](https://github.com/jwagner/simplex-noise.js) | MIT，见 [SIMPLEX-NOISE-LICENSE.txt](SIMPLEX-NOISE-LICENSE.txt) |
| 云、卫星、环系及保留的太阳系纹理 | [Solar System Scope](https://www.solarsystemscope.com/textures/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)；使用时修改了映射、颜色、亮度或材质，云图经过球面重映射 |
| 中文标题字体 `yaoguang.woff2` | [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) | SIL Open Font License 1.1，见 [NOTO-SERIF-SC-OFL.txt](NOTO-SERIF-SC-OFL.txt)；仅保留标题所用字符子集 |

`textures/worlds/` 中的原创地貌和背景由 `tools/bake-worlds.cjs`、`tools/bake-nebula.cjs` 生成。云层衍生图使用上述 CC BY 4.0 来源；不将第三方纹理声明为本项目原创。

`portraits/` 与 `previews/` 的肖像、截图和拼版继承画面内第三方素材的许可要求。

## Stage 2 多生态行星与探测器（2026-11-23）

`textures/ecologies/` 全部是本项目离线原创素材，适用项目 [MIT License](../LICENSE)。使用 `node tools/bake-ecologies.cjs` 在本地可复现；生成器仅使用现有开发依赖 `simplex-noise`（MIT）和 `pngjs`（MIT），不访问网络、下载 API 或生成式图像服务。`pngjs` 的依赖许可见 `node_modules/pngjs/LICENSE`；它只用于开发时写 PNG，不随页面运行。

| 文件组 | 地貌与来源 | 许可 |
| --- | --- | --- |
| `archipelago-{albedo,relief,material}.png` | 原创球面岛弧、陆架浅海、极地冰盖 | 项目 MIT |
| `desert-canyon-{albedo,relief,material}.png` | 原创峡谷支流、台地层理、定向沙丘、极冠 | 项目 MIT |
| `lava-{albedo,relief,material}.png` | 原创玄武岩板块、分支岩浆河和炽热裂谷 | 项目 MIT |
| `ice-fractures-{albedo,relief,material}.png` | 原创双尺度冰裂纹、红褐沉积、冰脊 | 项目 MIT |
| `carbon-craters-{albedo,relief,material}.png` | 原创球面撞击坑、中央峰、叠压坑缘和放射纹 | 项目 MIT |
| `metal-core-{albedo,relief,material}.png` | 原创铁镍金属板块、赤铜断层、锤击坑 | 项目 MIT |
| `crystal-core-{albedo,relief,material}.png` | 原创球面 Voronoi 晶胞、台阶棱脊、碎晶沟槽 | 项目 MIT |
| `hot-jupiter-{albedo,relief,material}.png` | 原创强剪切纬向风带、椭圆热涡与风暴眼 | 项目 MIT |
| `cyclone-clouds.png`、`dust-clouds.png` | 原创球面风切变云系、螺旋气旋与沙尘云 | 项目 MIT |
| `manifest.json` | 本地生成参数、种子、分辨率和通道说明 | 项目 MIT |
| 探测器几何与表面细纹 | 本项目程序几何；金属舱、隔热箔褶皱、光伏网格与蓝离子尾焰着色器 | 项目 MIT |

新增纹理不含任何第三方影像或其像素衍生。`world-ecologies.js` 同时复用既有六套 `worlds/*`（原创地貌 MIT；衍生云图 CC BY 4.0），以及 Solar System Scope 的月球、水星、金星、木星、海王星、天王星和土星环纹理（CC BY 4.0，来源链接见上表）。复用时通过 PBR、微地形、云影、多恒星与大气着色修改表现；不将这些第三方影像重新声明为原创或改用 MIT。

页面使用原生 ESM 直接读取已烘焙 PNG 与既有 WebP/JPEG；烘焙是资源维护步骤，启动页面无需构建。新颜色通道为 sRGB；`relief` 的 R/G/B 分别为高度/海水/发光裂隙，`material` 的 R/G/B 分别为粗糙度/金属度/冰面，均按线性数据读取。既有 `worlds` 的 relief 蓝通道保持原格式，不参与发光采样。
