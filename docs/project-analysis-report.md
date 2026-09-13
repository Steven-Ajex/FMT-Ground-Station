# Mars Ground Station 工程分析报告

生成时间：2026-04-24
项目路径：`/Users/stevenajex/FMT/FMT-Ground-Station`
分析范围：`src/`、`src-tauri/`、`docs/` 的完整静态扫描
相关文档：
- [功能报告](./current-feature-report.md)：产品功能现状
- [开发计划](./development-plan.md)：发布节奏与里程碑
- [实施清单](./implementation-checklist.md)：阶段勾选
- [协议契约](./protocol-contract.md)：GS↔FW 消息矩阵
- [固件支持映射](./firmware-support-mapping.md)：GS↔FW 能力对照

---

## 1. 项目概览

### 1.1 产品定位

`Mars Ground Station` 是面向 `FMT-Firmware` 飞控的**工程调试型桌面地面站**，对标 QGroundControl 3.5.6 的操作模型，但聚焦 FMT 专有的 VTOL 与运行时可视化场景。主要使用者为飞控开发、控制/估计算法工程师、集成测试与外场试飞工程师。

### 1.2 技术栈

| 层 | 技术选型 | 版本 |
|---|---|---|
| 桌面壳 | Tauri | 2.x（features: devtools） |
| 前端框架 | React | 19.2.4 |
| 语言 | TypeScript | ~5.9.3 |
| 构建 | Vite | 8.0.1 |
| 测试 | Vitest | 4.1.2 |
| Lint | ESLint | 9.39.4 + typescript-eslint 8.57 |
| 地图 | MapLibre GL | 5.22.0 |
| 状态管理 | 自制 Observable + `useSyncExternalStore` | — |
| Rust 依赖 | serde / serde_json / serialport 4 / tauri 2 | — |

特点：**极简依赖**。无 React Router、无 UI 组件库（shadcn/antd 均未引入）、无图表库（SVG 自绘）、无 Zustand / Redux（自制 store）。核心业务代码全部手写，换取对飞控行为建模的完全控制权。

### 1.3 规模数据（静态扫描）

| 模块 | 文件数 | 近似代码量 |
|---|---|---|
| `src-tauri/src/` | 5 个 `.rs` | ~4600 行（commands.rs 2093 / mavlink.rs 1189 / telemetry.rs 1339 / lib.rs 60 / main.rs 5）|
| `src/transports/` | 3 实现 + 3 test | ~700 行 |
| `src/bridges/` | 12 实现 + 10 test | ~1800 行 |
| `src/adapters/` | 4 实现 + 3 test | ~3400 行（mavlinkTelemetryAdapter 1730 / mavlinkPacketParser 1134） |
| `src/services/` | 10 runtime + 3 辅助 + 8 test | ~6400 行 |
| `src/view-models/` | 12 vm + 10 test | ~5400 行 |
| `src/stores/` | 1 | ~900 行 |
| `src/pages/` | 9 页面 | ~2550 行 |
| `src/components/` | 17（含 1 test） | ~2700 行（MissionGeoMap 1666 占 60%） |
| `src/types/` | 1 | ~510 行 |
| `src/App.tsx + App.css` | — | ~1150 行 + ~4740 行 CSS |
| **合计** | — | **约 3.1 万行代码（含测试）** |

### 1.4 交付状态（`implementation-checklist.md` 2026-04-18）

| 阶段 | 完成度 |
|---|---|
| Phase A 基础与通路 | 96% |
| Phase B 核心 GCS MVP | 91% |
| Phase C 工程工具 | 91% |
| Phase D FMT 专用面板 | 52% → 80%+（Wave 3/4 已完成后实际更高）|
| Phase E 稳定性与打包 | 42% |
| 总体执行度 | 86% |

---

## 2. 系统架构总览

### 2.1 分层拓扑

```
┌──────────────────────────────────────────────────────────────────┐
│                         UI 层（React 19）                        │
│  ┌─────────────┐  ┌────────────────────────────────────────────┐ │
│  │ 9 Pages     │  │ 17 Components（MissionGeoMap 为核心容器） │ │
│  └─────────────┘  └────────────────────────────────────────────┘ │
│                           ↓ consume                              │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │           View-Models（纯函数投影，12 个）                  │ │
│  │  overview / mission / parameters / calibration / console /  │ │
│  │  diagnostics / vtolTransition / capabilities / rcActuator / │ │
│  │  fmtRuntime / settings / appShell                           │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                           ↕ read/write                           │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │       Store（groundStationStore：自制 Observable）          │ │
│  │       单一 GroundStationState 根类型（510 行 types）        │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                           ↑ pushUpdate                           │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │          Services / Runtime（10 个，业务派发层）            │ │
│  │  telemetry / mission / parameter / calibration / console /  │ │
│  │  vehicleAction / manualControl + telemetryProfiles +        │ │
│  │  sessionPreferences + mockTelemetry                         │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                           ↓ subscribe      ↑ invoke              │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │             Adapters（MAVLink 语义映射）                    │ │
│  │  mavlinkTelemetryAdapter（主路径，语义事件 → state）        │ │
│  │  mavlinkPacketParser（压缩中的前端回退解析器）              │ │
│  │  mockTelemetryAdapter（无 Tauri 离线模式）                  │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                  │
│  ┌───────────────────────────────┐ ┌──────────────────────────┐  │
│  │ Transports（3 个，MAVLink IO） │ │ Bridges（12 个 RPC 门面）│  │
│  │ serial / udp / tcp             │ │ calibration/console/     │  │
│  │ supportsSemanticEvents 标记    │ │ mission/parameter/action/│  │
│  │                                │ │ manualControl/heartbeat/ │  │
│  │                                │ │ tcp|udp|serial Mavlink/  │  │
│  │                                │ │ bootstrap/runtime        │  │
│  └───────────────────────────────┘ └──────────────────────────┘  │
│                           ↓ invoke + listen                      │
├──────────────────────────────────────────────────────────────────┤
│                 Tauri 2 IPC 边界（~23 commands / 6 events）      │
├──────────────────────────────────────────────────────────────────┤
│                     Rust 后端（src-tauri/src/）                  │
│  ┌───────────────┐ ┌─────────────────┐ ┌──────────────────────┐  │
│  │ lib.rs（60）   │ │ commands.rs     │ │ telemetry.rs         │  │
│  │ App 初始化     │ │ （2093）        │ │ （1339）             │  │
│  │ State 注册     │ │ MAVLink v1 编码 │ │ Udp/Serial/Tcp       │  │
│  │ 命令路由       │ │ 三传输故障回退  │ │ Runtime + heartbeat  │  │
│  │                │ │ 23 command      │ │ 后台线程模型          │  │
│  └───────────────┘ └─────────────────┘ └──────────────────────┘  │
│                         ↓ parse                                  │
│  ┌──────────────────────────────────────────────────────────────┐│
│  │ mavlink.rs（1189）：33 个 parse_* / 42 个函数 / v1+v2 兼容   ││
│  └──────────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────────┘
                           ↓ tokio UDP / serialport 4 / std::net::TcpStream
                   ┌─────────────────────────────────────┐
                   │  FMT-Firmware 或 QEMU 仿真（MAVLink）│
                   └─────────────────────────────────────┘
```

### 2.2 数据流方向

**接收路径（遥测）**：
1. Rust `telemetry.rs` 后台线程从 socket/串口读字节流
2. `MavlinkFrameBuffer` 组帧 → `mavlink.rs::parse_*` 输出 `MavlinkSemanticEvent`
3. 通过 Tauri `emit` 发送到 `*-mavlink-semantic` 事件通道
4. Bridge 订阅事件 → Transport 转发 → Adapter 映射到 `TelemetrySnapshot` updater
5. `pushUpdate(state => nextState)` 写入 Store
6. View-Model 订阅 Store 派生 UI 状态 → Page 渲染

**写回路径（控制）**：
1. Page 组件触发 View-Model 或 Runtime 方法
2. Runtime 通过 Bridge 调用 `invoke(TAURI_XXX_SEND_COMMAND)`
3. Rust `commands.rs` 编码 MAVLink v1 frame
4. `send_targeted_frame_via_transport()` 按 **UDP → TCP → Serial** 顺序尝试写回
5. Firmware 发 `COMMAND_ACK` / `PARAM_VALUE` / `MISSION_ACK` 通过接收路径回到 Runtime
6. Runtime 更新反馈槽（`vehicleActionFeedback` 等），UI 显示 `pending/accepted/rejected/timeout`

### 2.3 关键设计决策

1. **单向数据流 + 纯函数 View-Model**：最接近 Redux Thunks + Elm view 函数组合，**非 MVVM 非 Zustand 标准 slice**。
2. **后端优先语义解析**：Rust 完整解析 33 个 MAVLink 消息，前端 `mavlinkPacketParser` 仅在后端未提供语义事件时降级。`COMMAND_ACK`/`MISSION_ACK` 仍由前端强制解析以保证协议状态机同步。
3. **QGC 兼容会话模型**：明确区分 `link connected` 与 `vehicle discovered`，在顶部状态栏、诊断页、控制台、Mission-mode 入口处均分别门控。
4. **统一操作反馈**：`OperationFeedbackBanner` + 5 态状态机（idle/pending/accepted/rejected/timeout）跨 vehicle action / parameter / mission / calibration 四个写回流一致使用。

---

## 3. Rust 后端详解

### 3.1 模块职责

- [main.rs](../src-tauri/src/main.rs)（5 行）：入口点调用 `lib.rs::run()`，`windows_subsystem` 标记生产构建无控制台。
- [lib.rs](../src-tauri/src/lib.rs)（60 行）：注册 `Udp/Serial/TcpMavlinkRuntime` 三个全局状态，挂载 23 个 `#[tauri::command]`，定义 6 个事件常量（`*-mavlink-{packet,semantic}`）。
- [commands.rs](../src-tauri/src/commands.rs)（2093 行）：14 个请求 `struct`、11 种消息编码器、三层传输故障回退路由；含 56 个 `#[test]` 函数。
- [mavlink.rs](../src-tauri/src/mavlink.rs)（1189 行）：`MavlinkFrame` + `MavlinkFrameBuffer` 有状态组帧器；33 个 `parse_*` 函数；`MavlinkSemanticEvent` 33 变体 enum。
- [telemetry.rs](../src-tauri/src/telemetry.rs)（1339 行）：UDP/Serial/TCP 三个 Runtime struct，每个含 `session` + `packet_sink` + `semantic_sink` + `last_peer` + `tx_sequence`；每 Runtime 启动 `recv_worker` + `heartbeat_worker` 两个后台线程。

### 3.2 MAVLink 覆盖矩阵

**接收端（33 条已解析）**：HEARTBEAT(0), SYS_STATUS(1), SYSTEM_TIME(2), PARAM_VALUE(22), GPS_RAW_INT(24), ATTITUDE(30), LOCAL_POSITION_NED(32), GLOBAL_POSITION_INT(33), RC_CHANNELS_RAW(35), SERVO_OUTPUT_RAW(36), MISSION_CURRENT(42), MISSION_COUNT(44), MISSION_REQUEST_INT(51), MISSION_ITEM_INT(73), MISSION_ITEM_REACHED(46), MISSION_ACK(47), VFR_HUD(74), COMMAND_ACK(77), NAV_CONTROLLER_OUTPUT(62), RC_CHANNELS(65), RADIO_STATUS(109), TIMESYNC(111), POWER_STATUS(125), SERIAL_CONTROL(126), BATTERY_STATUS(147), AUTOPILOT_VERSION(148), EKF_STATUS_REPORT(193), HOME_POSITION(242), EXTENDED_SYS_STATE(245), NAMED_VALUE_FLOAT(251), NAMED_VALUE_INT(252), STATUSTEXT(253)。

**发送端（11 条已编码）**：SET_MODE(11), PARAM_REQUEST_READ(20), PARAM_REQUEST_LIST(21), PARAM_SET(23), MISSION_REQUEST_LIST(43), MISSION_COUNT(44), MISSION_ACK(47), MISSION_REQUEST_INT(51), MANUAL_CONTROL(69), MISSION_ITEM_INT(73), COMMAND_LONG(76), SERIAL_CONTROL(126)。

GCS 身份：`system_id=255, component_id=190`。CRC：X.25（含 crc_extra），MAVLink v1 MAGIC `0xfe`。

### 3.3 并发模型与仲裁

- **原语**：全部使用 `Arc<Mutex<T>>` + `AtomicBool(shutdown)` + `AtomicU8(tx_sequence)` + `AtomicU64(packet_count)`。无 `RwLock`，无 `mpsc` channel（事件通过 `Arc<dyn Fn>` 回调传递）。
- **心跳线程**：每 Runtime 独立，1 Hz 发送 GCS heartbeat，防止固件侧触发 RTL。
- **命令仲裁**：硬编码 UDP → TCP → Serial 回退顺序（`commands.rs:276-364`），每层失败后 `eprintln` 后尝试下一层；无运行时可配置优先级。
- **tx_sequence 计数**：每 Runtime 独立 `AtomicU8`，wrap-around 自动溢出；Ordering::Relaxed 足够（无需跨核同步顺序）。

### 3.4 测试与依赖

- 测试规模：593 行（commands 172 / mavlink 152 / telemetry 261 + 后端总 66 个 `#[test]`）
- 关键覆盖缺口：mission item 坐标边界、serial 异常断连、心跳线程 lock 失败场景
- Cargo 依赖精简（4 个主依赖），无 async runtime（同步阻塞 + timeout 轮询）

---

## 4. 前端通信层详解

### 4.1 Transport（3 个统一契约）

接口：`connect(config, onEvent)` + `disconnect()` + 可选 `supportsSemanticEvents` 标记。通过工厂函数 `createXxxTransport()` 注入 Bridge 依赖，支持运行时 mock。每个 Transport 维护 `started / activeEventHandler / unsubscribePackets / unsubscribeSemanticEvents` 四个生命周期变量。

### 4.2 Bridge（12 个 RPC 门面）

按职能分三组：
- **传输类**（3）：`tauriSerial/Udp/TcpMavlinkBridge` — `open/close` + 订阅 packet/semantic 两条流
- **业务类**（7）：`tauriVehicleAction/Parameter/Mission/Calibration/Console/ManualControl/HeartbeatBridge` — 对应 Tauri 命令封装
- **基础类**（2）：`tauriBootstrapBridge`（`request_autopilot_capabilities`）+ `tauriRuntime`（`resolveInvoke/resolveListen/describeInvokeError`）

`tauriCommands.ts` 集中定义 30 个命令/事件字符串常量（单一真实源）。所有 bridge 遵循 `createTauriXxxBridge()` 工厂模式，`hasTauriRuntime()` 返回 false 时自动降级为 rejected Promise。

### 4.3 Adapter（MAVLink 语义映射）

- [mavlinkTelemetryAdapter.ts](../src/adapters/mavlinkTelemetryAdapter.ts)（1730 行）：主适配器。消费 30+ 语义事件，switch case 1070-1656 映射到 15+ 个 state 域。
- [mavlinkPacketParser.ts](../src/adapters/mavlinkPacketParser.ts)（1134 行）：前端 v1 帧解析回退路径。仅在 `!transport.supportsSemanticEvents || !backendSemanticStreamActive` 时激活。`PACKET_FALLBACK_ALWAYS_TYPES = [commandAck, missionAck]` 强制前端解析以保证协议状态机同步。
- [mockTelemetryAdapter.ts](../src/adapters/mockTelemetryAdapter.ts)（554 行）：无 Tauri 依赖，`setInterval(1200ms)` 生成模拟遥测。

**关键观察**：`mavlinkPacketParser.ts` 是纯 binary 解析逻辑，1134 行却**完全无单元测试**，仅靠 adapter 集成测试间接覆盖——这是当前最大的测试盲区。

### 4.4 类型系统

[types/ground-station.ts](../src/types/ground-station.ts) 510 行定义单一 `GroundStationState` 根类型 + 29 个嵌套接口。`MavlinkTelemetryEvent` 定义 30+ 事件变体（声明于 adapter）。

---

## 5. 业务与 UI 层详解

### 5.1 Store（自制 Observable 模式）

[groundStationStore.ts](../src/stores/groundStationStore.ts) 896 行：
- 基于 `Set<Listener>` + `useSyncExternalStore` (React 18+)，**非 Zustand**
- 单一 `GroundStationState` 对象，约 680 行初始值
- 顶级域：`link` / `vehicle` / `flight` / `gps` / `power` / `rcActuator` / `console` / `mission` / `calibration` / `parameters` / `vtol` / `diagnostics` / `fmtRuntime` + 4 个 feedback 槽
- 仅 `sessionPreferences` 持久化至 localStorage（theme、endpoints、reconnect params）

### 5.2 Services（10 个 Runtime + 3 辅助）

一致模式：`createXxxRuntime({ bridge, getState, setState })` 工厂，返回带 `start/stop/dispatch` 方法的对象。统一通过 `setState(updater)` 写入 Store，订阅 Bridge 事件派发业务反应。

| Runtime | 职责 | 关键依赖 |
|---|---|---|
| `telemetryRuntime` | 适配器管理、会话启停 | `mavlinkTelemetryAdapter` |
| `vehicleActionRuntime` | Arm/Takeoff/Land/Mode/VTOL 动作 + ACK 追踪 | `tauriVehicleActionBridge` + `buildVtolTransitionGate` |
| `parameterRuntime` | PARAM_SET/REQUEST/LIST + ACK 等待 | `tauriParameterBridge` |
| `missionRuntime` | 上传/下载/diff/merge 任务协议 | `tauriMissionBridge` + `buildMissionDiffSummary` |
| `calibrationRuntime` | 陀螺/加速度/磁/水平 4 套校准流 | `tauriCalibrationBridge` |
| `consoleRuntime` | SERIAL_CONTROL shell + topic monitor | `tauriConsoleBridge` |
| `manualControlRuntime` | 虚拟 RC 1 Hz 流 + 仲裁 UX | `tauriManualControlBridge` + `canSendVirtualRc` |

### 5.3 View-Models（12 个纯函数投影）

**纯函数**，无副作用，负责 state → UI 模型的派生计算：
- `overview` / `mission` / `parameters` / `calibration` / `console` / `diagnostics`：各自主页面专用视图模型
- `vtolTransition`（置信度分类）、`capabilities`（消息新鲜度）、`rcActuator`（仲裁）、`fmtRuntime`（`frt.*` 命名值）、`settings`（链路恢复摘要）、`appShell`（全局健康分类）

### 5.4 UI 层

- **App 壳**：[App.tsx](../src/App.tsx) 1156 行自制 tab 路由，通过 `React.lazy` 对 8 个非 Overview 页面做代码分割。OverviewPage 为直接导入（沉浸式全屏模式）。
- **核心组件**：[MissionGeoMap.tsx](../src/components/MissionGeoMap.tsx) 1666 行是唯一复杂容器（MapLibre 生命周期 + GeoJSON 实时更新 + 5 种规划模式状态机）；其余 16 个组件多为无状态展示层。
- **样式**：[App.css](../src/App.css) 4742 行单文件，BEM 变体命名（`.airframe-cube-*`/`.mission-*` 等）。[index.css](../src/index.css) 73 行定义 CSS tokens（`--bg-0/-1/-2` / `--accent-info/good/warn/bad`）。深色主题硬编码，无 light/dark 切换机制。
- **安全门**：`HoldToStartButton`（600ms 长按）+ 5 态 `OperationFeedbackBanner` 贯穿所有写回流。

---

## 6. 测试覆盖分析

| 层 | 文件 | 带 test | 覆盖率 |
|---|---|---|---|
| transports | 3 | 3 | 100% |
| bridges | 12 | 10 | 83%（缺 manualControl、runtime） |
| adapters | 4 | 3 | 75%（**缺 mavlinkPacketParser 1134 行**）|
| services | 13 | 8 | 62% |
| view-models | 12 | 10 | 83% |
| stores | 1 | 0 | 0% |
| components | 17 | 1 | 6%（仅 `holdToStartController`）|
| pages | 9 | 0 | 0% |
| Rust 后端 | 5 | 66 个 `#[test]` | ~12.7% 代码量 |

**总计**：前端约 34 个 test 文件，项目在架构关键层（transport/bridge/adapter/vm）测试扎实，但在 **UI 渲染、集成 e2e、packet parser 二进制逻辑、App.tsx shell 编排**四处形成盲区。

---

## 7. 构建、打包与分发

- `npm run build` 当前绿灯，主 chunk 1,395 kB（`chunkSizeWarningLimit` 提升至 1500 kB）。`MissionGeoMap` lazy 化曾于 2026-04-18 完成并在当天被回退——Suspense 边界在打包的 Tauri WebKit WebView 内首次渲染失败。
- `cargo tauri build` 产出 `Mars Ground Station.app` + `Mars Ground Station_0.0.0_aarch64.dmg`（arm64 macOS）。安装路径 `/Applications/Mars Ground Station.app` 已本地验证。
- **尚未完成**：crash log 持久化、`sessionPreferences` schema 版本化、团队成员分发文档、live-target 硬件验证记录。

---

## 8. 技术债与优化建议（按优先级）

### 8.1 P0 — 阻塞生产就绪

1. **MapLibre 主 chunk 肥胖**（1,395 kB）：需调研 Tauri WebKit Suspense 首帧时序问题或在 App 挂载时 `preload` 地图模块；否则 S7 无法真正落地。
2. **Live-target 验证文档缺失**：§19 S17 未开工。至少需要对 UDP（CUAV WLink）+ Serial（USB FC）+ TCP（QEMU）每条路径做一次端到端验证并写入 `docs/` 下的实机记录。
3. **Packet parser 测试盲区**：1134 行二进制解析无单元测试，回退路径出问题只能通过 adapter 集成测试发现。建议对 HEARTBEAT/COMMAND_ACK/MISSION_ACK 三条仍走前端的关键路径补直接单测。
4. **Crash handling 缺失**：`Phase E` 42% 完成度的主要缺口。建议在 Rust 侧接入 `panic_hook` 写入 `~/Library/Logs/FMT-GS/crash-*.log`，前端侧在 `App.tsx` 顶层加 ErrorBoundary。

### 8.2 P1 — 影响可维护性

5. **App.tsx 1156 行**：telemetry session + mission guard + parameter apply + manual control 编排全部挤在一个文件。建议拆分为 `appShell` / `telemetryController` / `missionController` / `parameterController` / `manualControlController` 5 个 hook 或 controller 模块。
6. **App.css 单文件 4742 行**：按功能块切分为 `airframe-pose.css` / `mission.css` / `calibration.css` / `immersive.css` / `shell.css`，并用 Vite 的 CSS Modules 或 `@import` 机制组合。
7. **MissionGeoMap 1666 行混合容器**：拆分为 `MissionGeoMap`（容器）+ `MissionMapController`（MapLibre 生命周期）+ `MissionPlanningMode`（状态机）+ `MissionMapLayers`（GeoJSON 源管理）。
8. **Rust 命令路由代码重复**：`commands.rs:276-670` 故障回退逻辑重复 12 次。提取 `try_route_frame!(runtimes, target_ids, frame_builder)` 宏或泛型辅助函数。
9. **Rust 接收线程错误吞掉**：`telemetry.rs:295/559/822` 处 `Err(_) => break` 无日志。需补 `eprintln!` 至少记录错误类型与传输种类，或引入 `log`/`tracing` crate。
10. **`makeTimeLabel` 在 6 个 service 重复定义**：移至 `src/utils/time.ts`。

### 8.3 P2 — 体验与扩展

11. **`capabilities` Tauri 权限粗粒度**：当前仅 `core:default`，23 个命令（含 arm/disarm/takeoff）全部默认暴露。建议按 `readonly` / `control` / `dangerous` 三档拆分 capability 文件，为后续多窗口/多用户做准备。
12. **View-Model 与 Runtime 双向引用**：`missionRuntime` import `buildMissionDiffSummary`、`vehicleActionRuntime` import `buildVtolTransitionGate`、`manualControlRuntime` import `canSendVirtualRc` 形成跨层调用。建议将这些门控函数抽离到 `src/policies/` 独立层，使 view-model 和 runtime 都依赖它而非互相依赖。
13. **Session 状态组合爆炸**：`link.sessionState` × `link.vehicleDiscoveryState` × `vehicle.discovered` 三维布尔无类型约束。建议引入 branded union type 约束合法状态组合，消除"connected 但未 discovered 却 armed"类不变量违规。
14. **Topic monitor 非协议级订阅**：当前 `console.ts` 的 topic monitor 靠 `mcn echo` shell 命令间接实现，仍属"shell 驱动"而非"MAVLink 订阅"。待固件侧提供独立订阅端点后可升级为协议级。
15. **Mission bulk-drag / route-segment attribute editing**：已明确延后的 3 项地图能力。

### 8.4 P3 — 长期规划

16. **Apple-style 视觉统一（Phase F）**：development-plan §17 与 §6 Phase F 已约定在功能完整后再启动。当前仍有 52%/42% 完成度的 Phase D/E，应继续推进功能而非并行视觉。
17. **Fleet 支持**：当前 store 为单飞行器建模（`vehicle` 单数）。多机支持需要将 `vehicle/flight/mission/parameters/calibration/vtol` 全部改为 `Map<systemId, VehicleState>`，是重大结构调整。
18. **响应式适配**：当前 `@media` 查询仅 3 个，<1024px 布局崩溃。若要支持平板/远程 web 访问需补响应式层。

---

## 9. 生产就绪度评估

| 维度 | 状态 | 说明 |
|---|---|---|
| **功能完整性** | 🟢 强 | 9 页面全部可用，4 条写回链路闭环，86% 交付 |
| **协议正确性** | 🟢 强 | 33 条 MAVLink 消息解析 + `protocol-contract.md` 双边契约 |
| **容错能力** | 🟡 中 | 自动重连、三传输故障回退、pending/timeout 反馈齐备；但 crash handling、错误日志持久化缺失 |
| **可维护性** | 🟡 中 | 分层清晰、测试密度合理；但 App.tsx/App.css/MissionGeoMap 三个肥胖文件拖累演进速度 |
| **性能** | 🟡 中 | 主 chunk 1.4MB 偏重；Rust 侧粗粒度 Mutex 在高并发下可能 lock contention |
| **安全** | 🟡 中 | Tauri capability 全开放；无命令级权限；serial 写回无确认 |
| **可测性** | 🟡 中 | 架构层测试好，UI 层和二进制解析层弱 |
| **打包分发** | 🟡 中 | `.app/.dmg` 可生成；缺 crash 收集、schema 版本、操作员文档 |
| **实机验证** | 🔴 弱 | 尚无正式 live-target 验证记录 |

**总体评估**：**已具备内部 alpha 分发条件**，距离团队外发布（beta）还需完成 P0 的 4 项和 P1 的 2-3 项（推荐拆 App.tsx 与补 crash handling）。

---

## 10. 后续开发路线建议

### 短期（1-2 周）完成 release 关卡

- **S16b**：crash log writer + Settings 面板 + schema 版本化 + 分发 README → 解锁 Phase E 至 70%+
- **S17**：UDP/Serial/TCP 三条路径各做一次 live-target 实机验证，产出 `docs/live-target-validation.md` → Phase E 完成
- **P0-3**：`mavlinkPacketParser` 补 HEARTBEAT/COMMAND_ACK/MISSION_ACK 单测
- **P0-1**：调研 MapLibre 在 Tauri WebKit 内的 Suspense 首帧问题，重新完成 S7 延迟加载

### 中期（3-6 周）重构与深化

- **P1-5**：拆 `App.tsx` 为 `appShell` + 多个 controller hook
- **P1-6**：拆 `App.css` 按功能分片
- **P1-7**：拆 `MissionGeoMap` 为容器 + controller + mode 三件
- **P2-11**：Tauri capability 按 readonly/control/dangerous 三档分权限
- **协议扩展**：若固件侧继续推进 Wave 2 S8 遗留项（`NAV_CONTROLLER_OUTPUT` / `EKF_STATUS_REPORT` / `POWER_STATUS` 的 `pack_func`），同步更新 GCS 的 `protocol-contract.md` 与 Diagnostics 解除 "Not reported" 标记

### 长期（Phase F 启动前后）

- 视觉统一 Apple 化（development-plan §17 / Milestone 8）
- 多机队支持（store 结构升级）
- 响应式适配（若决定扩展到 web/tablet 形态）
- Topic 协议级订阅（需固件侧提供独立 API）

---

## 11. 配套 Skill 评估

项目已在 `implementation-checklist.md` 声明两个专用 skill：
- `$fmt-ground-station-progress-audit`：round dry-run 审计
- `$fmt-ground-station-progress-sync`：doc 回写同步

**本次扫描未新增 skill**。理由：
1. 内置工具（Read/Edit/Explore agent/TodoWrite/Bash）已足以完成"扫描 + 产出报告"任务
2. 项目已有两个专用 skill 覆盖 round-closeout 维护工作流
3. 后续优化若需要重复性报告，可按需在 `.claude/skills/` 下新增，但当前不是瓶颈

如需为后续优化新增 skill，建议优先考虑：
- `$fmt-gcs-mavlink-coverage-audit`：扫描 mavlink.rs 解析器与 `protocol-contract.md` 的同步性，在固件新增消息时触发
- `$fmt-gcs-test-gap-report`：扫描无对应 `.test.ts` 的源文件并按风险排序

---

## 12. 附录：关键文件速查

| 主题 | 文件 |
|---|---|
| 入口 | [App.tsx](../src/App.tsx) / [main.tsx](../src/main.tsx) / [src-tauri/src/main.rs](../src-tauri/src/main.rs) |
| 状态中枢 | [groundStationStore.ts](../src/stores/groundStationStore.ts) / [types/ground-station.ts](../src/types/ground-station.ts) |
| 协议 | [src-tauri/src/mavlink.rs](../src-tauri/src/mavlink.rs) / [src-tauri/src/commands.rs](../src-tauri/src/commands.rs) / [mavlinkTelemetryAdapter.ts](../src/adapters/mavlinkTelemetryAdapter.ts) / [mavlinkPacketParser.ts](../src/adapters/mavlinkPacketParser.ts) |
| 传输 | [src-tauri/src/telemetry.rs](../src-tauri/src/telemetry.rs) / [src/transports/](../src/transports/) / [src/bridges/](../src/bridges/) |
| 地图 | [MissionGeoMap.tsx](../src/components/MissionGeoMap.tsx) / [MissionPlot.tsx](../src/components/MissionPlot.tsx) |
| 安全门 | [HoldToStartButton.tsx](../src/components/HoldToStartButton.tsx) / [holdToStartController.ts](../src/components/holdToStartController.ts) |
| 反馈 | [OperationFeedbackBanner.tsx](../src/components/OperationFeedbackBanner.tsx) |
| 权限 | [src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) |
| 构建 | [package.json](../package.json) / [src-tauri/Cargo.toml](../src-tauri/Cargo.toml) / [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) / [vite.config.ts](../vite.config.ts) |
