# Mars Ground Station 对 FMT-Firmware 的支持映射

本文按当前代码现状梳理 `Mars-Ground-Station` 与 `FMT-Firmware` 的功能对应关系，重点回答两个问题：

1. 地面站现在已经对上了 FMT-Firmware 的哪些能力。
2. 哪些页面只是“可展示 / 可扩展”，但和固件侧还没有形成完整闭环。

结论基于当前源码，不按 roadmap 推断。

## 总结

- 当前地面站已经和 `FMT-Firmware` 的核心 GCS 能力形成闭环：飞行动作、模式切换、参数读写、任务上传下载、校准触发、Shell 控制台、基础遥测展示。
- 对接主入口在固件侧集中于 `src/task/comm/mavgcs.c`，在地面站侧集中于 `src-tauri/src/commands.rs`、`src-tauri/src/mavlink.rs` 和各 runtime / bridge。
- 目前最稳的对应关系是“标准 MAVLink GCS 链路”。
- 当前仍然偏弱或不完整的部分主要是：`RC / Actuator` 的主动控制能力、诊断页里部分链路指标、VTOL 专项控制语义。

## 一览表

| 地面站区域 | 地面站当前行为 | FMT-Firmware 对应 | 结论 |
| --- | --- | --- | --- |
| Overview / 顶栏状态 | 依据心跳、姿态、位置、GPS、电源、Home、扩展状态更新主界面 | 固件默认周期发送 `HEARTBEAT`、`SYS_STATUS`、`SYSTEM_TIME`、`EXTENDED_SYS_STATE`、`ATTITUDE`、`LOCAL_POSITION_NED`、`GLOBAL_POSITION_INT`、`VFR_HUD`、`ALTITUDE`、`GPS_RAW_INT`、`RC_CHANNELS` | 已确认 |
| 快捷动作 | 支持 `arm/disarm/takeoff/land/hold/return` 和 `manual/stabilize/altitude/position/mission/offboard` | 固件处理 `COMMAND_LONG`、`SET_MODE`，再转换为 `gcs_set_cmd` / `gcs_set_mode` | 已确认 |
| Parameters | 支持 `PARAM_REQUEST_LIST`、`PARAM_REQUEST_READ`、`PARAM_SET`，并等待 `PARAM_VALUE` 回流确认 | 固件实现 `PARAM_REQUEST_READ`、`PARAM_REQUEST_LIST`、`PARAM_SET`，参数变更后会主动回发 `PARAM_VALUE` | 已确认 |
| Mission | 支持 `MISSION_REQUEST_LIST`、`MISSION_COUNT`、`MISSION_REQUEST_INT`、`MISSION_ITEM_INT`、`MISSION_ACK` 的上传下载闭环 | 固件完整处理任务协议，并写入 `MISSION_FILE` 后重新加载到 `mission_data` | 已确认 |
| Calibration | 支持 Gyro / Mag / Acc / Level 校准触发，并在前端等待状态反馈 | 固件通过 `MAV_CMD_PREFLIGHT_CALIBRATION` 触发 `mavproxy_cmd` 校准流程，并用 `STATUSTEXT` 回报进度 | 已确认 |
| Console | 通过 `SERIAL_CONTROL` 发送 shell 命令和 Ctrl-C，中控台展示回显 | 固件接收 `SERIAL_CONTROL` 并交给 `mavlink_console_process_rx_msg` 处理 | 已确认 |
| Diagnostics | 能显示 radio / power / ACK / time sync 等诊断信息 | 固件稳定提供 `COMMAND_ACK`、`SYSTEM_TIME`；`RADIO_STATUS` / `POWER_STATUS` 在当前 GCS 默认周期注册里未见直接发送 | 部分匹配 |
| RC / Actuator | 当前主要展示 RC/输出状态，地面站侧未看到主动发送操纵量命令 | 固件会周期发送 `RC_CHANNELS`，也支持 `MANUAL_CONTROL` 作为 RC 失效时输入补偿，但地面站未实现这条发送链路 | 部分匹配 |
| VTOL 页面 | 可展示 VTOL 相关状态和任务项类型 | 固件心跳 / 扩展状态 / mission item 可以支撑 VTOL 状态展示，但未确认地面站有专门 VTOL 控制命令对接固件专用语义 | 部分匹配 |
| Settings / 链路管理 | 地面站支持 UDP / TCP / Serial 链路配置与切换 | 固件在 GCS 通道层是标准 MAVLink 终端，不绑定地面站的链路管理 UI | 地面站侧能力 |

## 已形成闭环的功能

### 1. 飞行动作与模式切换

地面站 Tauri 命令层会直接发送标准 MAVLink 指令：

- `arm / disarm` -> `MAV_CMD_COMPONENT_ARM_DISARM`
- `takeoff` -> `MAV_CMD_NAV_TAKEOFF`
- `land` -> `MAV_CMD_NAV_LAND`
- `hold` -> `MAV_CMD_DO_REPOSITION`
- `return` / `manual` / `stabilize` / `altitude` / `position` / `mission` / `offboard` -> `SET_MODE`

固件侧在 `mavgcs.c` 中接收这些指令后，不直接修改控制器，而是统一下沉到：

- `gcs_set_cmd(...)`
- `gcs_set_mode(...)`

再由 `gcs_cmd` 总线发给系统内部模块处理。这意味着地面站现在已经不是“仅改 UI 状态”，而是确实在走 `FMT-Firmware` 的正式 GCS 命令入口。

### 2. 参数系统

地面站参数页的行为与固件的参数接口是标准对齐的：

- 拉全量参数：`PARAM_REQUEST_LIST`
- 读单个参数：`PARAM_REQUEST_READ`
- 写参数：`PARAM_SET`
- 等待确认：`PARAM_VALUE`

固件不仅支持这三类请求，还在参数修改时通过 `on_param_modify()` 自动回发最新参数值。因此地面站里“提交后等待 ACK / PARAM_VALUE 回写”的设计，是和固件当前实现匹配的。

### 3. 任务管理

任务页与固件的任务协议基本完整对齐，上传下载两条链路都成立：

- 下载：`MISSION_REQUEST_LIST` -> `MISSION_COUNT` -> `MISSION_REQUEST_INT` -> `MISSION_ITEM_INT`
- 上传：`MISSION_COUNT` -> 多次 `MISSION_REQUEST_INT` / `MISSION_ITEM_INT` -> `MISSION_ACK`
- 清空任务：固件还支持 `MISSION_CLEAR_ALL`

固件在接收任务后会先写 `MISSION_FILE`，然后 `load_mission_data()` 再 `mission_reset()`，并把结果发布到 `mission_data` 总线。状态任务还会继续发送：

- `MISSION_CURRENT`
- `HOME_POSITION`
- `STATUSTEXT`

所以地面站的任务页既能上传下载，也能和固件的任务执行状态形成联动。

### 4. 校准

地面站校准页通过 `MAV_CMD_PREFLIGHT_CALIBRATION` 触发：

- Gyro
- Magnetometer
- Accelerometer
- Level

固件把这些命令映射到 `mavproxy_cmd` 的各个校准流程，并在过程中通过 `STATUSTEXT` 发出开始、进度、完成等消息，最终写入 `CALIB` 参数。这说明当前地面站对 FMT-Firmware 的校准支持不是“预留按钮”，而是已经能驱动真实校准流程。

### 5. 控制台 / Shell

地面站 Console 页发的是 `SERIAL_CONTROL`，目标设备是 shell，支持：

- 输入命令
- 分块发送
- 中断命令（Ctrl-C）

固件收到后进入 `mavlink_console_process_rx_msg(...)`。这条链路与参数、任务一样，也属于真实写回能力。

## 遥测与状态的对应关系

### 地面站已经能消费的语义

地面站后端解析器当前已经明确支持以下消息：

- `HEARTBEAT`
- `SYSTEM_TIME`
- `PARAM_VALUE`
- `LOCAL_POSITION_NED`
- `RC_CHANNELS_RAW`
- `SERVO_OUTPUT_RAW`
- `MISSION_CURRENT`
- `MISSION_ITEM_REACHED`
- `NAV_CONTROLLER_OUTPUT`
- `COMMAND_ACK`
- `RADIO_STATUS`
- `POWER_STATUS`
- `SERIAL_CONTROL`
- `AUTOPILOT_VERSION`
- `HOME_POSITION`
- `EXTENDED_SYS_STATE`

这说明地面站的数据模型已经是“按真实 MAVLink 语义建模”的，而不是只靠 mock 页面状态。

### 固件默认稳定发送的语义

`FMT-Firmware` 在 GCS 通道默认注册的周期消息包括：

- `HEARTBEAT`
- `SYS_STATUS`
- `SYSTEM_TIME`
- `EXTENDED_SYS_STATE`
- `ATTITUDE`
- `LOCAL_POSITION_NED`
- `GLOBAL_POSITION_INT`
- `VFR_HUD`
- `ALTITUDE`
- `GPS_RAW_INT`
- `RC_CHANNELS`

再叠加状态任务即时发送的：

- `MISSION_CURRENT`
- `HOME_POSITION`
- `STATUSTEXT`

所以 Overview、Mission、部分 Diagnostics 的大部分关键数据都能在固件侧找到明确来源。

## 目前只算“部分匹配”的区域

### 1. RC / Actuator 页面

这是当前最需要区分清楚的一页。

固件侧确认有两类相关能力：

- 周期发送 `RC_CHANNELS`
- 在 RC 失效时支持接收 `MANUAL_CONTROL` 作为替代输入

但地面站侧当前没有看到以下主动发送链路：

- `MANUAL_CONTROL`
- `RC_CHANNELS_OVERRIDE`
- `SET_ACTUATOR_TARGET`
- `ACTUATOR_CONTROL_TARGET`

因此现在更准确的说法是：

- 地面站已经支持“RC / 输出状态监看”
- 还不能说已经支持“通过地面站主动遥控 / 主动驱动执行机构”

另外，地面站解析器当前重点支持的是 `RC_CHANNELS_RAW` 与 `SERVO_OUTPUT_RAW`，而固件默认周期注册的是 `RC_CHANNELS`。这意味着这一页在“显示什么消息最稳定”上还存在协议细节需要统一。

### 2. Diagnostics 页面

Diagnostics 页的数据模型覆盖了：

- `COMMAND_ACK`
- `RADIO_STATUS`
- `POWER_STATUS`
- `SYSTEM_TIME`

其中：

- `COMMAND_ACK`、`SYSTEM_TIME` 与固件当前实现是对得很稳的
- `RADIO_STATUS`、`POWER_STATUS` 虽然地面站能解码，但在固件默认 GCS 周期发送列表里没有看到明确注册

所以这页应理解为“地面站已具备消费能力”，但不是所有字段都能保证由当前 `FMT-Firmware` 默认持续提供。

### 3. VTOL 页面

地面站任务模型里已经支持 `VTOL_TRANSITION` 任务项类型，UI 也有单独的 VTOL 页面；但从当前核对结果看，固件侧对地面站稳定暴露出来的还是：

- 通过任务项表达 VTOL 任务阶段
- 通过心跳 / 扩展状态表达飞行阶段

还没有在这次核对中确认到“地面站专门发一条 VTOL 切换命令，固件也专门接一条 VTOL 过渡命令”的独立闭环。所以这一部分更像“有展示和任务语义基础”，但专门控制能力还不算明确。

## 对后续规划最有用的判断

如果你后面要按 `FMT-Firmware` 的实际能力继续规划地面站，建议把优先级理解成下面三层：

### 第一层：已经成熟可继续增强

- 飞行动作 / 模式切换
- 参数系统
- 任务上传下载
- 校准工作流
- Shell 控制台
- 核心飞行遥测展示

这些都已经和固件的真实接口闭环，继续做体验和稳定性优化收益最高。

### 第二层：协议已具备，但地面站还没完全吃满

- `AUTOPILOT_VERSION` / capability 展示
- FTP 能力利用
- `STATUSTEXT` 更完整接入
- Mission 执行反馈增强
- Diagnostics 字段按固件真实输出收敛

### 第三层：需要重新定义“支持范围”

- RC / Actuator 是否只做监看，还是要做真正的替代操纵
- VTOL 页面到底是状态页、任务页，还是控制页
- 是否要对接固件的 `MANUAL_CONTROL` / Offboard / Actuator 相关能力

## 关键源码位置

地面站侧：

- `Mars-Ground-Station/src/App.tsx`
- `Mars-Ground-Station/src/stores/groundStationStore.ts`
- `Mars-Ground-Station/src/services/missionRuntime.ts`
- `Mars-Ground-Station/src/services/vehicleActionRuntime.ts`
- `Mars-Ground-Station/src/bridges/tauriMissionBridge.ts`
- `Mars-Ground-Station/src/bridges/tauriParameterBridge.ts`
- `Mars-Ground-Station/src-tauri/src/commands.rs`
- `Mars-Ground-Station/src-tauri/src/mavlink.rs`

固件侧：

- `FMT-Firmware/src/task/comm/mavgcs.c`
- `FMT-Firmware/src/module/sysio/gcs_cmd.c`
- `FMT-Firmware/src/module/mavproxy/mavlink_mission.c`
- `FMT-Firmware/src/module/sysio/mission_data.c`
- `FMT-Firmware/src/task/status/task_status.c`
- `FMT-Firmware/src/module/mavproxy/mavproxy.c`
- `FMT-Firmware/src/module/mavproxy/mavproxy_cmd.c`

