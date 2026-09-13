# Mars Ground Station 当前功能报告

更新时间：2026-04-24
项目路径：`/Users/stevenajex/FMT/FMT-Ground-Station`
配套文档：[工程分析报告](./project-analysis-report.md)、[协议契约](./protocol-contract.md)、[固件映射](./firmware-support-mapping.md)、[实施清单](./implementation-checklist.md)

## 1. 报告说明

本报告基于 `Mars-Ground-Station` 当前仓库中的实际代码进行整理，重点参考了以下内容：

- `src/` 页面、组件、状态和运行时实现
- `src-tauri/` 的 Tauri 命令与 Rust 侧遥测实现
- 各类 bridge、transport、adapter、runtime 测试
- 现有规划文档 `development-plan.md`、`implementation-checklist.md`、`protocol-contract.md`

这份报告回答的是"项目现在已经能做什么"，而不是"计划将来做什么"。与 2026-04-12 版相比，本次新增了 **Wave 2-5** 交付、**FMT Runtime 面板**、**VTOL 过渡置信度分类**、**Manual-control 仲裁 UX**、**macOS 打包 S16a**、**GCS↔FW 协议契约落地**等内容。

## 2. 项目当前定位

`Mars Ground Station` 已经不是一个单纯的 UI 原型，而是一个面向 `FMT-Firmware` 的桌面地面站工程基线。

当前工程已经具备：

- 完整的 `Tauri + React + TypeScript` 桌面应用壳
- 多页面操作界面（9 页）
- `UDP`、`Serial`、`TCP` 三类真实遥测接入路径
- Rust 后端侧的 MAVLink 收包、解帧和语义事件解析（33 条消息）
- 前端状态模型与真实遥测、真实写回流程的联动
- 飞行控制、任务、参数、校准、控制台、VTOL、FMT 运行时等工程能力面板
- 已发布的 macOS `.app` + `.dmg` 打包产物

从产品形态看，它更接近"工程调试型地面站"，而不是面向普通用户的简化飞控 App。

## 3. 当前已实现功能总览

### 3.1 应用壳与导航结构

当前应用已经提供完整导航壳，包含以下 9 个页面：

- `Overview`（沉浸式全屏，非 lazy）
- `Mission`、`Parameters`、`Calibration`、`RC / Actuator`、`Console`、`Diagnostics`、`VTOL`、`Settings`（均 React.lazy 动态加载）

共享壳层还包括：

- 侧边导航栏（`SidebarRail`，含健康指标卡）
- 顶部状态栏（`AppTopbar`，主要 KPI pills + 操作反馈）
- 页面级健康摘要
- 统一操作反馈横幅（`OperationFeedbackBanner`，5 态状态机）
- 时间线与日志展示

### 3.2 遥测链路与连接管理

遥测子系统已经形成较清晰的分层，包括 transport、bridge、adapter、runtime、store。

当前支持的链路类型有：

- `CUAV WLink WiFi`：`UDP`
- `Telemetry Radio`：`Serial`
- `USB Flight Controller`：`Serial`（默认 921600 baud）
- `TCP Relay / QEMU Simulation`：`TCP`

当前已经实现的链路能力有：

- 在设置页切换主遥测链路
- 打开和关闭遥测会话
- 保存链路相关会话偏好至 localStorage
- 自动重连（可配置延迟与重试上限）
- 手动连接和断开当前链路
- 区分"链路已连接"和"飞行器已发现"两个状态（QGC-style 会话模型）

当前会话状态模型已经覆盖：

- 正在打开链路
- 链路已连接
- 已发现飞行器心跳
- 飞行器心跳陈旧
- 链路退化或断开

Rust 后端每个传输运行时（Udp/Serial/Tcp）都独立启动 `recv_worker` + `heartbeat_worker` 两个后台线程，1 Hz 发送 GCS heartbeat 以防止固件侧触发失联动作。

### 3.3 MAVLink 后端语义解析

Rust 后端已经不是只做透明转发，而是能对 MAVLink 数据进行语义提取，并向前端发出语义事件。

当前已经覆盖的后端语义消息有 **33 条**（接收）：

`HEARTBEAT`、`SYS_STATUS`、`SYSTEM_TIME`、`PARAM_VALUE`、`GPS_RAW_INT`、`ATTITUDE`、`LOCAL_POSITION_NED`、`GLOBAL_POSITION_INT`、`RC_CHANNELS_RAW`、`RC_CHANNELS`（id 65）、`SERVO_OUTPUT_RAW`、`MISSION_CURRENT`、`MISSION_COUNT`、`MISSION_REQUEST_INT`、`MISSION_ITEM_INT`、`MISSION_ITEM_REACHED`、`MISSION_ACK`、`VFR_HUD`、`COMMAND_ACK`、`NAV_CONTROLLER_OUTPUT`、`RADIO_STATUS`、`TIMESYNC`、`POWER_STATUS`、`SERIAL_CONTROL`、`BATTERY_STATUS`、`AUTOPILOT_VERSION`、`EKF_STATUS_REPORT`、`HOME_POSITION`、`EXTENDED_SYS_STATE`、`NAMED_VALUE_FLOAT`、`NAMED_VALUE_INT`、`STATUSTEXT`。

**发送端编码 12 条**：`SET_MODE`、`PARAM_REQUEST_READ/LIST`、`PARAM_SET`、`MISSION_REQUEST_LIST/COUNT/REQUEST_INT/ITEM_INT/ACK`、`MANUAL_CONTROL`、`COMMAND_LONG`、`SERIAL_CONTROL`。

当前后端语义已成为稳定数据通路，前端 `mavlinkPacketParser` 仅在后端未提供语义事件或 `backendSemanticStreamActive=false` 时作为降级回退使用；`COMMAND_ACK` 与 `MISSION_ACK` 仍由前端强制解析以保证协议状态机同步。

### 3.4 Overview 总览页

`Overview` 页面当前已经具备基础飞行状态总览能力，包括：

- 飞行器发现状态与 readiness 状态
- 当前飞行模式与解锁状态
- 电池摘要（含电芯分解）
- GPS 摘要（fix 类型、卫星数、HDOP）
- 位置与 Home 相关信息（全球/本地坐标、Home 距离）
- 横滚、俯仰、偏航、航向、地速、爬升速度、相对高度
- 3D 姿态可视化（基于 `AirframePoseCube` + 罗盘刻度动画）
- 姿态与航向平滑插值（角度最短路径计算）
- VTOL 状态
- 时间线事件摘要（`ActivityFeed`）
- 内嵌 MissionGeoMap 地图快照

这部分已经接入共享状态，不是静态展示页。

### 3.5 Mission 任务规划与任务管理

`Mission` 是当前实现最完整的能力之一（页面 719 行，核心组件 `MissionGeoMap` 1666 行）。

已实现的任务能力包括：

- 本地任务列表编辑
- 航点新增、插入、复制、删除、上下移动、字段编辑
- 基于地图的航点插入与移动
- 多选航点操作
- 批量高度偏移
- 任务校验状态
- 任务上传
- 任务下载
- 任务传输进度展示
- 下载覆盖与离页保护（`downloadGuard` + `leavePageGuard`）
- 本地任务与机载任务 diff / compare / merge
- 行级和字段级任务差异取舍
- 基于遥测的任务进度显示
- 当前航点与已到达航点更新
- 基于 `NAV_CONTROLLER_OUTPUT` 的任务引导信息
- Mission-mode 入口门控（要求 heartbeat discovered + 任务 staging synced + 已解锁）
- Mission workspace 标签与真实上传/下载的机载任务联动（不再显示 "No mission loaded" 占位符）

任务地图已经采用 `MapLibre GL`，并支持：

- 在线地图
- 自定义样式 URL
- 离线栅格瓦片模板
- 跟随飞行器
- 一键适配任务范围
- 图层显隐控制（航迹 / 航线 / 引导 / 航向 / 目标 / Home / Vehicle）
- 航迹、航线、引导线、航向可视化
- 框选与选中航点聚焦
- 5 种规划模式：browse / insert-after / insert-on-route / drag-to-move / box-select

已明确延后的地图能力（`implementation-checklist.md` Mission Map Deferred TODO）：
- 地图上集群航点批量拖拽
- 地图上直接编辑路段属性（高度/动作）
- 超越当前可配置瓦片模板的更丰富离线资产工作流

### 3.6 Parameters 参数管理

`Parameters` 页面当前已经支持：

- 分组参数浏览（`ParameterManagerHeader` 含同步率指标）
- 参数搜索与过滤（按组/按状态）
- 参数值内联编辑
- changed / pending / volatile / synced 状态高亮
- 最近修改面板
- 参数写入安全提示
- 只读参数识别
- 默认值恢复能力（`parameter_restore_default_send` / `parameter_restore_all_defaults_send`）

真实参数协议链路已经实现：

- `PARAM_SET`
- 单参数读取（`PARAM_REQUEST_READ`）
- 全量参数列表请求（`PARAM_REQUEST_LIST`）
- 基于 `PARAM_VALUE` 的确认等待逻辑

这意味着当前已经具备"查看参数、修改参数、同步参数、确认结果、默认值恢复"的完整工程调参闭环。

### 3.7 Calibration 校准流程

`Calibration` 页面经过 Tier 1 / Tier 2 / Tier 3 三轮迭代（§19 Slice S3/S5/S6），当前已经提供：

- 多种校准工作流卡片（Gyro / Accelerometer / Magnetometer / Level）
- 可执行安全状态判断（`vehicleSafeToCalibrate`）
- 当前活动工作流展示
- 姿态引导与下一步提示（`nextInstruction` 文本始终在场）
- **AirframePoseCube 3D 立方体**：CSS preserve-3d 驱动的 180×180 立方体，完成面填充绿色、当前目标面青色描边呼吸；磁力计模式切换为旋转指向箭头
- **阶段驱动动画**：dispatching 微光、hold-still 呼吸、reposition 抖动 + 条纹、complete 链式绿光、failed 红色震动；全部遵守 `prefers-reduced-motion`
- **Hold-to-start 安全门**：600 ms 长按触发动作，带环形进度
- **Explicit Cancel**：实时派发 `MAV_CMD_PREFLIGHT_CALIBRATION(0,0,0,0,0,0,0)` 取消
- **Auto-focus lastResult**：complete/failed 时自动滚动/聚焦到对应工作流卡片的结果栏
- 统一校准反馈横幅（`calibrationFeedback` 5 态）

校准的派发、失败回退、pending 状态保持均由 `calibrationRuntime.ts` 覆盖并有 runtime 测试。

### 3.8 RC / Actuator 控制输入输出页

`RC / Actuator` 页面当前已经具备较强的工程调试价值，包括：

- RC 输入总览
- 实时 RC 通道展示（基于 `RC_CHANNELS` / `RC_CHANNELS_RAW` 统一适配）
- 执行器输出展示（`SERVO_OUTPUT_RAW`）
- RC 链路质量摘要
- 中位通道与高输入通道诊断
- 安全门限与 mixer 状态显示
- 输出使能或 standby 状态显示
- `MAIN` 与 `AUX` 总线诊断
- 输出限幅检测
- 峰值与平均输出统计
- **Virtual RC 抽屉**：5 通道（roll / pitch / yaw / throttle + enable）滑杆，1 Hz `MANUAL_CONTROL` 流式发送；仅在 disarmed + discovered + Offboard 模式下可开启；链路失联、页面离开、安全门变化、组件卸载会自动停止
- **Manual-control 仲裁卡**：`ready` / `contested` / `unknown` 三态展示，基于 `messageFreshness.rcChannelsRaw` 识别固件 1 秒物理 RC 优先窗口，避免操作员误解"已接受 vs 被忽略"（§19 S13）

这部分已经能支持控制链路、混控状态、执行器行为的排查，以及受限的虚拟遥控操纵。

### 3.9 Console 工程控制台

`Console` 页面当前不仅有输入框，还形成了完整的工程控制面。

已实现功能包括：

- Shell 命令输入（`SERIAL_CONTROL`，70 字节分块）
- 命令回显与终端 transcript
- 命令历史（会话内）
- 失败命令重试
- 快捷命令按钮
- topic monitor 管理（基于 `mcn echo`）
- 按来源筛选日志
- 日志冻结与清理
- `STATUSTEXT` 自动进入日志与时间线

真实控制台写回链路已经实现：

- shell command send
- shell interrupt（Ctrl-C 通过 `SERIAL_CONTROL` flags）
- `mcn echo ...` 类 topic 监控辅助逻辑

控制台会话状态还能区分：

- 没有链路
- 链路已连通但未发现飞行器
- 已发现飞行器
- 飞行器心跳陈旧

### 3.10 Diagnostics 诊断页

`Diagnostics` 页面已经具备比较完整的工程诊断视图。

当前能力包括：

- runtime integrity 摘要（链路稳定性、丢包、ACK 压力、控制路径健康）
- estimator health 摘要（`EKF_STATUS_REPORT` 方差字段）
- failsafe watch 列表
- 板级与运行时元数据展示（target / profile / transport / recorder / shell-path）
- 各传输路径状态卡片（UDP CUAV WLink / Telemetry Radio / USB FC / TCP Relay）
- endpoint / port 解析结果显示
- 写回路径与 fallback 顺序摘要（UDP → TCP → Serial）
- transport-aware recovery guidance
- 传感器更新信息
- 时钟同步相关信息（`SYSTEM_TIME` / `TIMESYNC`）
- 电源轨与链路质量相关元数据（`POWER_STATUS` / `RADIO_STATUS` 带 "Not reported by firmware" 区分标记）
- **FMT Runtime 面板**（§19 Wave 4 S15）：
  - 构建标签（`AUTOPILOT_VERSION.flight_custom_version` 解析的 `"FMT-2026"`）
  - `frt.up_s`（运行时间秒）
  - `frt.cpu_pct`（CPU 占用百分比）
  - `frt.tick_hz`（RTOS tick 频率）
  - 每字段 `live` / `stale` / `unreported` 新鲜度标记与解释性说明

这部分是当前项目很有辨识度的能力面，明显不是只做基础飞行状态展示。

### 3.11 VTOL 专用可视化

`VTOL` 页面（§19 Wave 3 S12）当前已实现：

- 当前 VTOL 模式与目标模式
- 过渡状态（基于 `EXTENDED_SYS_STATE`）
- 过渡进度
- 空速和推桨油门显示
- transition gate 状态（基于心跳新鲜度、VTOL 状态新鲜度、固件能力）
- MC / FW / Transition 参数高亮
- 基于 checkpoint 的过渡检查清单
- 与 vehicle、mission、mixer 关联的协调说明
- **VTOL 过渡置信度分类器**：`Verified on this firmware` / `Unverified on this firmware` / `Recently rejected`，基于实际观测到的 `MAV_CMD_DO_VTOL_TRANSITION` ACK 结果判断，而非仅依赖能力位（因为 MAVLink 标准中无 VTOL 专用能力位）
- **操作员过渡按钮**：受置信度分类器与安全门双重门控

Firmware 侧 `MAV_CMD_DO_VTOL_TRANSITION` handler 已于本地 dirty state 落地（§19 Wave 3 S11），GS 端能通过观测 ACK 动态校准置信度。

### 3.12 Settings 设置与会话偏好

`Settings` 页面（515 行）当前已支持：

- 操作员 profile 展示
- 主题模式切换
- 日志策略切换
- 会话 profile 切换
- shell bridge 选择
- 主链路激活
- 连接与断开操作
- 自动重连策略配置
- 重连间隔与重试次数配置
- UDP endpoint 编辑（CUAV WLink WiFi）
- Serial 端口与波特率编辑（Telemetry Radio / USB Flight Controller）
- TCP endpoint 编辑（TCP Relay / QEMU）
- 地图源模式切换（Online / Custom / Offline）
- 自定义地图样式 URL
- 离线瓦片 URL 模板配置
- 恢复建议与错误原因提示

这些设置已支持本地持久化（localStorage）。

## 4. 已打通的真实写回能力

当前项目已经具备真实 Tauri 命令桥接与 runtime 流程的写回能力，主要包括：

### 4.1 飞行器动作

基于 `COMMAND_LONG` / `SET_MODE`：

- 解锁 / 上锁（`MAV_CMD_COMPONENT_ARM_DISARM`）
- 起飞（`MAV_CMD_NAV_TAKEOFF`）
- 降落（`MAV_CMD_NAV_LAND`）
- 悬停（`MAV_CMD_DO_REPOSITION`；固件侧单 ACK 保证已落地）
- 返航（`SET_MODE`）
- 手动 / 稳定 / 高度 / 定点 / Mission / Offboard 模式（`SET_MODE`）
- VTOL 过渡（`MAV_CMD_DO_VTOL_TRANSITION`，置信度校准）
- Manual control（1 Hz `MANUAL_CONTROL` 流）

所有动作走统一 `vehicleActionFeedback` 状态机（pending / accepted / rejected / timeout）。

### 4.2 参数写回

- 设置参数（`PARAM_SET`）
- 读取单个参数（`PARAM_REQUEST_READ`）
- 请求全量参数（`PARAM_REQUEST_LIST`）
- 恢复默认参数（`parameter_restore_default_send` / `parameter_restore_all_defaults_send`）

等待 `PARAM_VALUE` 回读确认，`parameterFeedback` 5 态反馈。

### 4.3 任务协议

- 请求任务列表（`MISSION_REQUEST_LIST`）
- 发送任务数量（`MISSION_COUNT`）
- 请求任务项（`MISSION_REQUEST_INT`）
- 发送任务项（`MISSION_ITEM_INT`；支持 WAYPOINT / LOITER / TAKEOFF / LAND / VTOL_TRANSITION 等任务类型）
- 发送任务 ACK（`MISSION_ACK`）

`missionFeedback` 5 态反馈 + 行/字段级 diff/merge 工作流。

### 4.4 其它工程动作

- 校准命令派发（Gyro / Accel / Mag / Level 以及 Cancel 取消）
- 控制台命令发送（70 字节分块的 `SERIAL_CONTROL`）
- 控制台中断发送（Ctrl-C）
- **自驾仪能力请求**（`REQUEST_AUTOPILOT_CAPABILITIES`）：在 `link connected` + `heartbeat discovered` 两种时机下幂等发起（§19 Wave 2 S10）

Rust 侧命令路由当前支持在 `UDP`、`TCP`、`Serial` 之间按顺序尝试写回，失败会完整记录三层错误信息。

## 5. 协议契约与固件协同

### 5.1 双边协议契约

`docs/protocol-contract.md`（§19 Wave 2 S10 产出）已成为 GS ↔ FW 联合维护的单一真实源：

- 明确哪些消息由固件周期发送（`HEARTBEAT` / `SYS_STATUS` / `SYSTEM_TIME` / `EXTENDED_SYS_STATE` / `BATTERY_STATUS` / `ATTITUDE` / `LOCAL_POSITION_NED` / `GLOBAL_POSITION_INT` / `VFR_HUD` / `ALTITUDE` / `GPS_RAW_INT` / `RC_CHANNELS` / `HOME_POSITION` / `NAMED_VALUE_INT`）
- 明确哪些消息是事件驱动（`COMMAND_ACK` / `STATUSTEXT` / `PARAM_VALUE` / `MISSION_*` / `AUTOPILOT_VERSION` / `SERIAL_CONTROL`）
- 明确哪些消息 GS 能解码但固件当前不发（`RADIO_STATUS` / `POWER_STATUS` / `NAV_CONTROLLER_OUTPUT` / `EKF_STATUS_REPORT` / `TIMESYNC` / `SERVO_OUTPUT_RAW`），需要 UI 显示 "Not reported" 而非永等 spinner
- 明确 `AUTOPILOT_VERSION.capabilities` 当前宣告位（`MISSION_INT` / `PARAM_FLOAT` / `FTP` / `MAVLINK2`）
- 明确 `COMMAND_ACK` 单一 ACK 不变量（§19 Wave 2 S9 修复）

### 5.2 FMT 专有运行时信息

采用 `NAMED_VALUE_INT` 在保留命名空间 `frt.*` 下以稳定顺序 1 Hz 轮询发送（每键每 3 秒刷新一次）：

- `frt.up_s`：自驾仪启动后时长（秒）
- `frt.cpu_pct`：`get_cpu_usage() * 100`
- `frt.tick_hz`：`RT_TICK_PER_SECOND`

未来的结构化替代 `FMT_RUNTIME_INFO`（id 12004）已暂存于 `fmt.xml`，但激活需要：
1. pymavlink 驱动的 mavgen 重生成 fmt 方言头文件
2. 拓宽 `mavproxy_register_period_msg` 的 `uint8_t msgid` 参数以接受 ≥ 12000 的 fmt 方言 ID

在两项前置升级落地前，`frt.*` 命名空间是权威运行时信息通道。

## 6. 打包与分发现状

- **macOS 构建产物**（§19 Wave 5 S16a）：
  - `src-tauri/target/release/bundle/macos/Mars Ground Station.app`
  - `src-tauri/target/release/bundle/dmg/Mars Ground Station_0.0.0_aarch64.dmg`
  - 已本地安装到 `/Applications/Mars Ground Station.app`
- 构建命令：`npm run tauri build`（便捷脚本）或 `cargo tauri build`
- 主 chunk 大小：1,395 kB（Vite `chunkSizeWarningLimit` 抬升至 1500 kB）

**尚未完成的 S16b 子项**：
- Crash log 写入器（结合 panic_hook）
- Settings 页面的崩溃日志展示/导出
- `sessionPreferences` schema 版本化
- 面向团队成员的分发 README

## 7. 当前项目的优势

从代码现状来看，当前工程最明显的优势有：

- **页面覆盖完整**：9 页面已经形成一套清晰的工程工作流
- **连接方式多样**：不是写死单一路径，而是面向真实链路场景设计（含 QEMU 回环）
- **任务工作流完成度高**：任务编辑、地图联动、diff/merge、5 种规划模式齐备
- **诊断与控制台工程导向**：体现工程调试价值，非消费级状态面板
- **后端语义优先**：Rust 负责 33 条 MAVLink 消息解析，前端降级路径明确
- **分层测试扎实**：bridge、transport、parser、runtime、view-model 多层均有测试（整体前端 ~82% 覆盖率）
- **协议契约双边维护**：`protocol-contract.md` 消除了"固件不发 vs GS 等不到"的历史分歧
- **FMT 专有可见性**：FMT Runtime 面板 + VTOL 置信度分类器 体现了相对通用 GCS 的差异化价值
- **统一反馈模式**：5 态 `OperationFeedbackBanner` 贯穿 vehicle action / parameter / mission / calibration 四条写回链

## 8. 当前仍然存在的不足

虽然当前功能已经比较丰富，但还不能算完全收口，主要缺口包括：

- **Live-target 实机验证记录缺失**：§19 S17 未开工，UDP/Serial/TCP 三条路径尚无书面实机验证记录
- **Crash handling 未实现**：§19 S16b 子项，Phase E 完成度停在 42%
- **分发文档缺失**：虽然 `.app/.dmg` 可生成，但团队成员安装操作说明未落地
- **Packet parser 测试盲区**：前端 1134 行 `mavlinkPacketParser.ts` 无直接单测（仅靠 adapter 集成测试覆盖）
- **App.tsx 肥胖单文件**：1156 行混合了 telemetry / mission guard / parameter apply / manual control 等多条业务编排
- **App.css 单文件 4742 行**：无分片，无 light/dark 主题
- **MissionGeoMap 1666 行**：容器组件混合了 MapLibre 生命周期、GeoJSON、事件、UI 状态机
- **MapLibre lazy 化失败**：S7 尝试延迟加载地图模块后在 Tauri WebKit 内首帧失败，已回退为主 chunk 内直接导入
- **Topic monitor 非协议级**：仍靠 `mcn echo` shell 命令，非独立订阅子系统
- **Tauri 权限粗粒度**：capability 文件仅配 `core:default`，23 个命令（含 arm/disarm）无分级
- **多机支持缺失**：`store` 仅为单飞行器建模
- **部分固件侧周期消息缺失**：`NAV_CONTROLLER_OUTPUT` / `EKF_STATUS_REPORT` / `POWER_STATUS` 的固件 pack_func 尚未实现，已在 `protocol-contract.md` 标记 "Not reported"

## 9. 当前结论

综合当前代码实现，`Mars-Ground-Station` 已经从 2026-04-12 版的"具备真实链路和真实控制路径的工程地面站基线版本"进一步演进为：

**"功能已相当完整的内部工程版 Ground Station，已有 macOS 打包产物，Wave 2-4 协议对齐全部落地，FMT 专有可见性（Runtime 面板 + VTOL 置信度分类 + Manual-control 仲裁 UX）到位；下一步重点是实机验证、崩溃处理、分发文档、协议契约的剩余固件侧补齐。"**

当前已经明确具备：

- 真实遥测会话管理（含自动重连、QGC-style 会话语义）
- 真实 MAVLink 状态更新（33 条接收消息）
- 真实写回链路（12 条发送消息、4 条写回工作流）
- 可用的任务编辑与任务对比流程
- 面向工程调试的诊断、控制台、RC/Actuator、VTOL、FMT Runtime 可视化能力
- 统一的 5 态操作反馈
- macOS `.app/.dmg` 打包产物
- GS↔FW 双边协议契约

距离"可外发布的 beta 版本"还需要完成：Live-target 实机验证记录（S17）、Crash handling 与分发文档（S16b）、Packet parser 单测补齐、App.tsx / App.css / MissionGeoMap 的拆分重构。预计 1-2 周内完成 release 关卡，3-6 周内完成中期重构。
