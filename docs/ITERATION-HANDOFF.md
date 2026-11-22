# 下一阶段施工接续

施工总文件：[NEXT-ITERATION-BLUEPRINT.md](NEXT-ITERATION-BLUEPRINT.md)。仓库 E:\code\yaoguang-galaxy，基线 60b1f92。只做本地分阶段 commit，禁止 push。

Stage 1–5 已全部完成。各阶段正文保留当时的施工记录；当前验收结果与接续点以末尾 Stage 5 为准。

## 不可丢失的验收

依次完成 Stage 1–5。Stage 5 必须启动独立本地服务，Playwright 截取母站/实验室/远空奇点、黑洞多角度、生态群/探测器/文明夜灯、沙盒/分层检查器/390px、守恒重聚序列、光粒/二向箔/虫洞。逐张肉眼审图，至少两轮实际修正和复截图；最终 npm test 串行全绿，零页面/控制台错误、WebGL警告和外网请求。更新 README 与 DEVELOPMENT。

## Stage 1 施工

母站实验室改为窄单列，去掉三项极端天象常规按钮，独立演化器入口。归墟移至 1480 AU / 场景距离 650，无首屏标签与常规地图入口，探索点击解锁；远空超新星低概率偶遇，也可通过长夜守望的隐蔽双击线索触发。

拆出 sandbox-utils（数值与单位）、sandbox-ui（面板结构）、sandbox-physics（互引与CCD几何），后续新物理和武器模块依职责继续拆分。观星专项 cosmic.cjs 全通过（远空实际选取、近景、隐藏超新星、暂停、390/320px、无错误/警告/外网）；完整观星回归的 discoveries、eggs、extended、revision2 已通过，后续 sky-navigation 在并行 Stage2 新材质模块尚未加入服务器路由期间加载超时，待 Stage2 集成后续跑。Stage 2–5 尚未完成。

用户随后明确授权低关联、中等以上任务子代理。已并行派出黑洞光学、生态/探测器/光照、分层UI三个独占文件工作包；主线程负责物理/玩具/集成/验收。允许分阶段实现关联代码，但提交只包含该阶段文件。

## Stage 2 视觉资产与集成

20种生态 / 31个造物目录，新增8套2K原创烘焙地貌并复用六套worlds与太阳系资源，多通道微地形、海/冰/金属高光、云影及三恒星光照。母站与沙盒统一连续流黑洞光学（full72/balanced48/software28步），属于实时光线弯曲代理，并非精确Kerr积分。升级探测器与资产许可已入库。浏览器SwiftShader实际编译、母站启动、沙盒动态黑洞/生态投放通过，零页面错误与WebGL警告。最终多角度肉眼审图在Stage5完成。

Stage3正在拆分动力学并接分层UI/守恒；Stage4道具与文明模块尚在实现，Stage5未开始。用户最新允许独立中等以上任务用子代理，旧goal内未授权措辞已被覆盖。

## Stage 3 分层操控与物质闭环

动力学约1500行拆至sandbox-dynamics，初始化依赖位置已实机修复。四组单层底坞、可折叠视角、常用/精调检查器、H电影界面、1/2/3工具与Space/Esc/F、标签优先级与屏幕避让；默认HUD占画面低于15%，390px无横向溢出。

守恒默认关闭；开启灾变事务补回真实质量/动量/热能，64团自引力碎块回拢后新生熔岩原星并携残骸环。势能与力共核，主积分禁非对称限幅；未解析结合能、辐射与数值误差独立记账，失败事务可回退。14项引擎测试通过；浏览器实测jixi在远场撞碎→12s内回拢新生，场内质量18.993 M☉保持，零页面错误，专项UI/移动测试通过。主积分误差用beginHostStep/endHostStep记录，不能宣称无限精度数值守恒。

Stage 1–3 本地提交：ab52a08、29d4b21、ced9457。

## Stage 4 宇宙玩具与文明

独立模块 sandbox-weapons / sandbox-tool-controls / sandbox-strikes / sandbox-civilizations 已接入。4/5快捷键、鼠标点射与蓄力、倾角投箔、行星贯穿与恒星延迟0.8秒爆发、渐进UV展平（含环、卫星、恒星光晕、尘埃）、独立私有时空复原、成对虫洞CCD与光粒穿梭、稳定温带夜面文明渐亮和灾变灭灯均落地。

修正主Verlet子步覆盖prevPos导致虫洞漏检；降维体退出三维动力学但保留质量账；私有复原不占用户快照slot并保留生态/热能/守恒/文明/工具状态。动态黑洞注入相机，吸积半径回写修正，默认雷达收折。23项道具/文明逻辑测试通过，tests/toys.cjs实际鼠标蓄力命中、恒星延迟爆发、私有快照/用户slot、实体与光粒虫洞穿越通过，零错误/警告/外网请求。宜居场90秒后文明level约0.98，守恒光粒击碎产生24团并明确记录外来能量。

下一步必须执行Stage5全场景两轮截图、逐张看图与实际修正，最终npm test全量串行全绿后更新README/DEVELOPMENT并交付。tests/iteration.cjs当前是待完善截图工具，不代表Stage5已完成。

## Stage 5 验收与四轮抛光（2026-11-23，已完成）

接续原会话 `01a20417-8462-7e41-999c-40121c5a5e85`。用户最新要求自主完成；主渠道不读多图，先产生截图再逐张调用 askgo API，失败才用子代理。本轮 askgo 可用，未使用子代理。持续目标已保存完整施工总文件与验收边界；不写 Codex 全局记忆，不 push。

本轮独立本地服务 `http://127.0.0.1:43180` 已启动（仅本轮进程；43179 是既有服务，未操作）。`tests/iteration.cjs` 首轮完成27张实机截图及功能断言，`artifacts/iteration/baseline/report.json` 记录零错误/警告/外网请求。图片单独调用 `E:/code/_diag/image-lift-proxy/vision.py`，文字意见在 `baseline/reviews/`。首屏第一张直接调用，意见已在本轮工具输出；其中文字OCR错误不作为修改依据。

第一轮实际修正：近景标签取消48px偏移上限，移到天体轮廓外；群岛云密度0.64→0.48；造物工坊使用本地真实生态贴图预览。`polish1/` 4张复截图（海洋、探测器、桌面及390px工坊）和功能检查通过，逐图askgo复审确认探测器主体清晰，同时指出工坊提示遮挡与辅助线问题。

第二轮实际修正：结霜smoothstep参数反置导致常温星球发白，现改为正确温度渐变；参考网格默认减亮；碎块使用不规则岩石几何、三恒星照明及发光裂纹，方形光点改为柔和圆光；检查器重复速率移到精调弹弓读数；打开抽屉时提示让位；位置跳转不再连出虚假轨迹；光粒贯穿加入有界、随模拟时间演化的定向喷流；移除闲置旧光盘黑洞实现，工厂兜底仍使用统一相对论光学。截图机位先取消相机过渡，降维中间帧改在明显展平阶段捕捉。

第三轮定点修正：黑洞多普勒高光压缩保留流纹；黑洞档案把自旋0.92的外视界25.5 km与史瓦西尺度36.6 km分开；母站小行星带减淡，彗星/回声/静态带进入沙盒时让位。核实Three.js的反置smoothstep边界会让远距离误画洛希物质桥、近距离低估潮汐应力，现统一为距离递减曲线并加入远距不画亮桥的浏览器断言。光粒喷流改为流动、横向软边与轴向渐隐的shader；虫洞复用本地星海。`final-validation/`的33张图均已逐张askgo审视，`delivery/`12张复审也完成。

第四轮定点修正：回拢中间帧在23团残骸、1.04秒模拟时间捕捉，近景呈现正在汇聚的实体，增强碎块热裂纹与柔光；虫洞补强门内星野与双门穿越脉冲；工坊打开时速度浮窗让位。`accepted/`33张关键截图与功能检查通过，24张受本轮改动影响的图已逐张askgo复审。最后修改后，`verified/`重新采集33张并完成回拢、撞碎、光粒命中、工坊桌面/移动和虫洞共6张定点复审；随后调整虫洞截图机位，`release/27-wormhole-transit.png`完整容纳出口探测器并完成单图复审。

实机度量：默认核心动作坞与视角栏占用3.6761%，默认85%+宇宙视野专项通过；该比例不代表所有界面元素的总占用。文明level达到1，轨道热失衡后为0；重聚前后场内质量均18.993000000000002 M☉，新生1颗；虫洞同时转移探测器与光粒，探测器速度20保持。最新 `release/report.json`记录0页面/控制台错误、0 WebGL警告与0外网请求。

审图取舍：已采纳标签压主体、常温结霜、过亮辅助线、浮窗遮卡、回拢中间帧、视界数据和虫洞过暗等实际问题。未采纳M☉/R被OCR读成M⊕/R⊕、B3V读成83V、把不规则真实碎块当占位模型、把主动打开的抽屉当默认首屏，以及要求本近似模型精确Kerr阴影等推断。黑洞中央区域左右亮像素平均亮度约94.6/163.6，确有多普勒差；不是按“所有API意见均通过”代替判断。沙盒使用缩放尺度和玩法坍缩阈值，数值模型边界见DEVELOPMENT。

测试修正有明确原因：TDE场景在100x演化后先复位并确认受击天体存活；温度在暂停时精确验证2800 K、恢复后允许实际冷却；大爆炸等待真实粒子生成；辅助参考层通过UI显式开启；弹弓驱动真实积分器至实际加速事件，避免SwiftShader帧调度影响墙钟等待。独立弹弓诊断在1.34秒模拟时间内速度15.05→29.21，并实际解锁。自由参数先在暂停时验证全部输入，再独立读取250x倍率，避免恢复后真实吸积改变黑洞质量而误判输入失败。`tests/run.cjs`支持PREVIEW_URL复用43180服务，仍串行运行全部测试。

独立服务修正：沙盒所有功能检查通过后，最后零错误断言发现一次资源ECONNREFUSED。用48连接并发GET复现，原默认五条监听队列仅17/48成功；`server.py`改64条队列，服务器完成启动后同项48/48成功、0拒绝。仅重启本轮43180进程，当前PID1116，stdout/stderr落在`artifacts/iteration/server.*.log`，43179既有服务未动。

最终验收：2026-11-23 03:25:31（Asia/Shanghai），全量串行 `npm test` 退出0，日志以 `PASS all public demo checks` 结束。13组入口依次覆盖conservation、weapons、discoveries、iteration、eggs、extended、revision2、sky-navigation、looks、gallery、cosmic、sandbox、toys；其中沙盒21项检查、18张回归截图全部通过。施工专项、母站和沙盒报告错误/警告均为空，玩具浏览器最后的错误、WebGL警告和外网断言也全部通过。

最终证据位置（相对仓库根目录，artifacts被Git忽略并保留在本机）：

| 验收内容 | 证据 |
| --- | --- |
| 串行全量全绿 | `artifacts/iteration/npm-test.log` |
| 最终33张关键场景，含390px | `artifacts/iteration/verified/` 与 `report.json` |
| 最新虫洞出口取景与完整功能复验 | `artifacts/iteration/release/27-wormhole-transit.png` 与 `report.json` |
| 全图审视及逐轮复审文字 | `baseline/reviews/`、`polish1/reviews/`、`final-validation/reviews/`、`delivery/reviews/`、`accepted/reviews/`、`verified/reviews/`、`release/reviews/`（均在 `artifacts/iteration/` 下） |
| 母站与沙盒全回归 | `artifacts/cosmic/results.json`、`artifacts/sandbox/results.json` |
| 服务48连接同时请求成功 | `artifacts/iteration/server-concurrency.json` |

本次最终全量命令为设置 `PREVIEW_URL=http://127.0.0.1:43180`、`ITERATION_OUT=artifacts/iteration/release`、`ITERATION_SHOTS=27-wormhole-transit` 后运行 `npm test`；图片筛选不裁剪功能检查。既有33张最终截图只补拍变化的虫洞取景，避免无变化的重复截图。早期失败尝试不作为最终通过证据。

当前接续点：全部明确项与Stage5验收完成，无待施工必做项。P2加餐和程序化音效属于可选项，本轮优先抛光基础与P0/P1。预览服务 `http://127.0.0.1:43180` 保留运行，交付前HTTP200；启动日志在 `artifacts/iteration/server.*.log`。README、DEVELOPMENT与施工总文件DoD已同步；只提交本地，未push，未写Codex全局记忆。
