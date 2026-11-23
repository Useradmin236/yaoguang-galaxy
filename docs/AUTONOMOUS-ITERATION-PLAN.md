# 瑶光星系 · 自由自主迭代施工总账（Autonomous Iteration Plan）

> **抗压缩锚点**：如果上下文发生压缩或切换会话，请**立刻先读本文件**，对照「执行进度检查表」中的 `[ ]` 项继续施工，并在每完成一项后即时打勾 `[x]` 与更新「实时进展日志」。

- **仓库**：`E:\code\yaoguang-galaxy`
- **基线提交**：`2d71e60`（`feat: gargantua bent-ray black hole, high-legibility UI, polished weapons, white hole fountain & Web Audio`）
- **用户授权与边界（2026-11-23 已确认）**：
  - **完全自由迭代**：无需中途请示，直接按本计划推进、实机截图自检、修复迭代。
  - **母站红线**：母站观测台保持纯净克制，不堆料；归墟黑洞（1480 AU）与超新星仅保留为低干扰彩蛋。
  - **性能平衡（A2）**：桌面高清优先，同时保证核显/移动端自动降级流畅运行（单 draw call / instanced / 自适应步数与粒子上限）。
  - **交付与提交（A3）**：集中完成以下 3 大主题后，执行统一实机截图审图 + 全套回归测试 + 做干净的本地 `git commit`（**严禁执行 `git push`**）。

---

## 三大迭代主题与设计明细

### 主题一：天体物理奇观升级（Astrophysics Wonders）

1. **脉冲星双极相对论喷流与磁层升级（`sandbox-bodies.js`）**
   - 替换原有的简单单层光锥，升级为：
     - **双层相对论双极喷流**：炽白窄内芯高速射线 + 蓝紫螺旋电浆外锥，动态螺旋流 Shader。
     - **磁极冠热点 + 偶极磁力线环弧**：倾斜磁轴上的发光磁偶极环弧（轻量化单几何体），随中子星高速自转形成灯塔扫掠视觉。
   - **移动端/低配自适应**：磁力线与喷流均使用低面数共享几何体 + 纯 GPU Shader，无额外纹理和阴影开销。

2. **黑洞 / 致密星并合「3D 四极引力波时空涟漪」（`sandbox-wonders.js` + `sandbox.js`）**
   - 新建独立模块 `sandbox-wonders.js`（并加入 `server.py` 白名单）。
   - 在双黑洞并合、中子星并合（千新星）或超新星爆发时，触发 **Gravitational Wave Ripple** 特效：
     - 多层向外传播的透明四极时空波纹盘（`cos(2θ - kr)` 驻波+扩散包络 + 柔和时空折射蓝青/琥珀色晕边）。
     - 同步驱动 `sandbox-audio.js` 的低频引力波“啁啾（chirp）”音效。

3. **洛希极限「潮汐撕裂成环」（`sandbox.js` + `sandbox-dynamics.js`）**
   - 当卫星或近距行星跌入大质量天体（气态巨星、恒星、黑洞、中子星）的洛希极限并触发潮汐解体时：
     - 在母体周围自动调用或增强真实持久的**碎屑吸积星环（`ensureBodyRing`）**，并沿轨道切向释放螺旋拉伸的碎屑流；
     - 播报清晰的物理事件日志与横幅：「洛希潮汐解体成环」，让“卫星被潮汐撕成土星环”成为可稳定复现的物理奇观。

---

### 主题二：科幻巨构与时空玩具拓展（Sci-Fi Megastructures & Toys）

1. **恒星戴森云 / 戴森环（Dyson Swarm）（`sandbox-wonders.js` + `sandbox-weapons.js` + `sandbox-tool-controls.js` + `sandbox-ui.js`）**
   - 在宇宙兵器/造物抽屉中新增 **「☉ 戴森云」** 卡片工具（`data-weapon="dyson"`）：
     - 点击任意恒星（或在空白处自动锁定最近恒星），围绕该恒星渐进式建造 **3 层错落倾角的几何能量收集环带 + 数百颗反光集能帆节点（Points 单 draw call）**。
     - 建造进度 `0% → 100%` 实时推进，环带自带金青色能源流脉动，并向恒星光环叠加轻微能量汲取视觉反馈；若宿主恒星被黑洞吞噬或超新星引爆，戴森云自动崩解消散。
     - 支持在「时空复原」或场景重置时完整清理。

2. **时空减速 / 加速气泡场（Chrono Field）（`sandbox-wonders.js` + `sandbox-weapons.js` + `sandbox-tool-controls.js` + `sandbox-ui.js`）**
   - 在宇宙兵器/造物抽屉中新增 **「⏳ 时空场」** 卡片工具（`data-weapon="chrono"`）：
     - 点击空间投放一个半透明扭曲网格+呼吸折射边缘的球形时空场（最多同时存在 3 个）。
     - 抽屉内提供简洁切换按钮：**减速滞留（0.16×） / 加速跃迁（2.6×）**。
     - 在物理主步进与武器步进中，对位于场内的所有非锚定天体和光粒施加平滑的局部时间膨胀系数（空间过渡带防突变），实现“把坠向黑洞的星球或光粒冻在半空”或“局域超频加速”。

3. **引力弹弓发射器（Slingshot Cannon）（`sandbox-tool-controls.js` + `sandbox.js` + `sandbox-ui.js`）**
   - 在玩具栏新增 **「🛸 弹弓炮」** 卡片工具（`data-weapon="slingshot"`）：
     - 按住拖动拉弓即可显示增强版高精度引力弯曲弹道、近心点标记与实时预计 Δv 增益 HUD；松手瞬间发射一颗高速带青白尾迹的弹弓探测器，专为体验贴脸黑洞/巨行星极限借力甩飞而设计。

---

### 主题三：沙盒体验工具（Sandbox UX & Navigation Tools）

1. **场景快照 JSON 导出 / 导入 + localStorage 持久化（`sandbox.js` + `sandbox-ui.js` + `sandbox.css`）**
   - 在快照按钮组旁增加 **「导出 JSON」** 与 **「导入 JSON」**（简洁融入底部或管理条，不破坏单行主 Dock 布局与既有 `sb-snap-save`/`sb-snap-load` 契约）。
   - 保存快照时同步备份到 `localStorage`（带 try/catch 兼容无痕模式），支持刷新页面后仍可一键恢复；导入时做严格字段校验与错误提示。

2. **实时轨道预测增强（`sandbox.js`）**
   - 桌面端将 N-body 预测轨迹从 72 步升级为 **120 步**（移动端 `innerWidth <= 760` 自动保持 72 步保流畅度）。
   - 增加**预测近心点 / 预计撞击点发光标记环**，并在拖拽 HUD 显示更直观的轨道诊断（预计速度、Δv 增益、轨道形态：闭合椭圆 / 逃逸双曲 / 撞击预警）。

3. **自由星舰巡航视角（Starship Flycam）（`sandbox.js` + `sandbox-ui.js` + `sandbox.css`）**
   - 在顶部 `#sb-cam-bar` 新增 **「🚀 巡航」** 切换按钮（快捷键 `Shift+F` 或点击按钮进入/退出，避免与现有 `F` 键冲突）。
   - 开启后进入第一人称星舰自由漫游模式：
     - `WASD` 前后左右推进、`Q/E` 垂直升降、`Shift` 曲率加速、鼠标左键拖拽柔和转向（带惯性阻尼）。
     - 右下/中下极简透明驾驶舱遥测条（航速、最近天体名称与距离、一键退出提示），窄屏自动精简。
     - 退出巡航时平滑交还给 OrbitControls，不破坏现有视角预设与所有 E2E 测试。

---

## 执行进度检查表（Live Checklist）

- [x] **0. 施工账本建立**：写入 `docs/AUTONOMOUS-ITERATION-PLAN.md`、`docs/ITERATION-HANDOFF.md` 锚点、以及对话 Artifact。
- [x] **1. 主题一实现**：
  - [x] 1.1 `sandbox-bodies.js`：脉冲星双层相对论喷流 + 磁极热点 + 偶极磁力线环弧
  - [x] 1.2 `sandbox-wonders.js`（新建）+ `server.py` 白名单：引力波四极涟漪 + 戴森云 + 时空场核心模块
  - [x] 1.3 `sandbox.js` / `sandbox-dynamics.js`：接入并合引力波触发 + 洛希极限潮汐撕裂成环 + `sandbox-audio.js` 啁啾/时空场音效
- [x] **2. 主题二实现**：
  - [x] 2.1 `sandbox-wonders.js` + `sandbox-weapons.js`：戴森云建造与恒星生命周期联动 + 时空场局部时间膨胀接入物理步进（零开销快路径）
  - [x] 2.2 `sandbox-tool-controls.js` + `sandbox-ui.js` + `sandbox.css`：抽屉新增戴森云、时空场（含减速/加速切换）、弹弓炮卡片与交互预览
- [x] **3. 主题三实现**：
  - [x] 3.1 `sandbox.js` + `sandbox-ui.js`：场景快照 JSON 导出/导入与 `localStorage` 持久化
  - [x] 3.2 `sandbox.js`：120 步自适应轨道预测（移动端 72 步）+ 近心点/撞击点光环标记 + HUD 增强
  - [x] 3.3 `sandbox.js` + `sandbox-ui.js` + `sandbox.css`：自由星舰巡航视角（Flycam）与极简驾驶舱遥测
- [x] **4. 实机验证与多轮视觉打磨**：
  - [x] 4.1 语法检查（`node --check`）与单元测试（`weapons.cjs` 23/23、`conservation.cjs` 14/14、`discoveries.cjs` PASS）
  - [x] 4.2 新增 `tests/wonders.cjs` 在独立端口运行 Playwright 截取 7 张实机图，完成 2 轮逐张肉眼审图与视觉/性能抛光（时空场通透度、戴森环带宽度与反光帆亮度、引力波动态缩放消减全屏过绘）
  - [x] 4.3 全套核心回归全绿（`wonders.cjs` 8/8、`toys.cjs`、`cosmic.cjs`、`sandbox.cjs` 21/21，零报错、零 WebGL 警告、零外网请求）
- [x] **5. 本地收口**：
  - [x] 5.1 更新本施工账本与 `docs/ITERATION-HANDOFF.md`
  - [x] 5.2 执行干净的本地 `git commit`（不 `git push`）

---

## 实时进展日志

- `2026-11-23 17:44`：完成用户边界确认（A1 全三项、A2 桌面高清+移动端自适应降级、A3 集中完成后统一验收并本地 commit，禁止 push），建立抗压缩施工账本。
- `2026-11-23 17:55`：完成三大主题代码实现并通过首轮 `tests/wonders.cjs`（8 checks, 7 captures）；肉眼审图后完成第 2 轮视觉与性能抛光（通透时空折射场、强化戴森环阵辨识度、脉冲星双层喷流+磁力线特写复审、引力波环带动态缩放降过绘、时空场零开销快路径、`TRAJ_PREVIEW_STEPS=120` 与双体预览 72 步解耦、修复 `commandPairSlingshot` 受旧子弹时间慢动作拖累问题）。
- `2026-11-23 18:16`：全套验证通过：`weapons.cjs` (23/23)、`conservation.cjs` (14/14)、`discoveries.cjs`、`wonders.cjs` (8/8)、`toys.cjs`、`cosmic.cjs`、`sandbox.cjs` (21/21)，准备本地 commit 收口。
