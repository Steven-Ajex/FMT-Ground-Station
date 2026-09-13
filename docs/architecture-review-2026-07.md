# Mars Ground Station 架构与产品评审报告

评审日期：2026-07-18
评审对象：`main` @ 777ffc3（工作区干净）
评审目标：为"交互体验好、软件架构清晰稳定的产品级地面站"重构做准备

**评审方法**：多智能体交叉评审。7 个维度（系统架构、MAVLink 协议与链路、前端状态与渲染、Rust 后端、产品与交互、飞行安全与系统工程、测试与工程化）+ 完整性批评家提出的 4 个盲区补查（固件在环验证、数据持久化、地图资产供应链、跨平台交付矩阵），共 136 个评审/核实智能体。产出 143 条发现，其中 medium 及以上每条均由独立的对抗性核实智能体亲自重读代码尝试推翻：**97 条确认、25 条部分确认（修正了表述或严重度）、1 条被推翻、20 条 low 级未单独核实**。所有发现均带 `文件:行号` 级证据。另对 FMT-Firmware 源码（`task_comm.c` / `mavgcs.c` / `px4_custom_mode.h`）做了协议语义对拍。

---

## 1. 总体结论

这个项目的**分层意图、文档意识和测试底子明显高于同规模项目的平均水准**：view-models 纯函数层 + 依赖注入的 bridges/transports + 246 个 vitest + 46 个 cargo 测试 + protocol-contract.md 跨仓协议契约，都是重构时应当保留的资产。诊断页对占位数据的诚实标注（live/derived/unsupported）体现了正确的安全直觉。

但以"产品级地面站"为标尺，当前实现存在**三个结构性缺陷**，它们不是局部 bug，而是必须在重构中推倒重建的架构决策：

1. **协议栈"裂脑"**：MAVLink 在 Rust（1189 行）与 TypeScript（1134 行）各手写一份解析器，两侧都不校验 CRC，且已发生行为分歧（v1/v2、单帧/多帧）与共同的字段偏移错位 bug；后端还把每个原始包 hex 编码上抛给前端重复解析一遍。
2. **链路监督缺位 + UI 乐观造假链**：无心跳看门狗、`degraded` 状态永不置位（自动重连因此是死代码）、链路静默失效后 UI 永久显示"已连接"并冻结显示最后一帧数据；叠加"arm 超时无证据也标 accepted"、"任务上传无 ACK 1.8s 即判成功"、假丢包率/假心跳龄指标，形成多条操作员会被误导的链路。
3. **状态与渲染架构不可扩展**：自研 store 全量快照订阅 + 每条 MAVLink 消息一次 setState + 全仓零 `React.memo`，按固件默认 47 msg/s（QEMU SIH ~97 msg/s）推导，全树重渲染约 **70–140 次/秒**；`setState` 热路径上还有每次同步读 localStorage 的回灌副作用——它同时导致了"设置一经持久化即无法修改"的 blocker 级功能缺陷。

此外有一个**流程性结论**：目前不存在任何可重放的行为等价基准（唯一一次 QEMU 端到端验证在仓库外、未入库、已过期；CI 只打包不跑测试）。在建立 golden 流量夹具与 CI 测试门禁之前，任何大规模协议/状态重构都无法证明"改完行为等价"。

**结论：值得重构，且重构方向明确**。核心资产（view-model 层、测试架构、协议契约文档、Rust 编码侧）质量足以支撑重构；需要重建的是协议解析层、链路会话管理、命令可靠性层与前端状态订阅模型。

---

## 2. 构建健康基线（2026-07-18 实测）

| 检查 | 结果 |
|---|---|
| `npm test` (vitest) | **246/246 用例通过，但套件整体失败**——`tauriHeartbeatBridge.test.ts` 与 `telemetryRuntime.test.ts` 是 0 字节空文件，报 "No test suite found"，进程非零退出 |
| `tsc -b` | 通过，0 错误 |
| `npm run lint` | 449 problems（444 errors）——其中 **435 个是 eslint 扫进 `src-tauri/target` 构建产物的噪音**（ignore 未排除）；真实源码问题仅约 9 error + 5 warning（`react-hooks/set-state-in-effect` ×6、`exhaustive-deps` ×5、渲染期 `Date.now()` ×1 等） |
| `cargo check` | 通过，无警告 |
| CI | 仅 `windows-build.yml`（打包+发布），**不跑任何测试与 lint**；tsc 经 `beforeBuildCommand` 间接兜底 |

---

## 3. 值得保留的资产（重构时不要丢）

- **view-models 纯函数层**：12 个模块 11 个有测试，业务规则（任务守卫、校准阶段机、能力门控）集中且可重放。这是全仓最大的资产。
- **依赖注入式分层骨架**：bridges/transports/services 全部可注入 mock，IPC 命令名集中在 `tauriCommands.ts`，10 个 bridge 有单测。
- **`docs/protocol-contract.md`**：逐消息列出发送方/频率/消费者/缺失时降级语义，并要求固件 PR 同步更新——协议下沉重构的现成规格书。
- **Rust 发送侧编码质量**：抽查 HEARTBEAT/PARAM_SET/COMMAND_LONG/MISSION_ITEM_INT 等 CRC_EXTRA 常数均与官方字典一致，X.25 实现正确（`commands.rs:1426`），且有逐字节断言测试。
- **协议语义对拍结果（本次新验证）**：GS 与 FMT-Firmware 的 `custom_mode` 位切分与枚举值**双向一致**（PX4 式编码），重构不需要改模式语义——但需把这一对应关系固化成测试（GS 侧尚缺 ACRO=5 分支）。
- 安全意识的局部亮点：1 Hz GCS 心跳线程防固件 lost-link RTL（三链路齐备且有测试）、虚拟 RC 多重安全门 100ms 周期复核、命令确认的"回读为真"哲学、任务下载前基线快照 + diff/merge 工作流（细粒度超过 QGC）、诊断页 truth-model 诚实标注。
- 非测试代码几乎零 `unwrap/panic`；依赖面极简（前端 4 个运行时依赖、Rust 4 个 crate）；Tauri capabilities 接近最小权限。

---

## 4. Blocker 级发现（去重后 9 组，全部经对抗核实）

### B1. MAVLink 接收路径完全不校验 CRC（Rust 与 TS 双侧）【确认】

`decode_frame`（`src-tauri/src/mavlink.rs:352-389`）与 `parseMavlinkPacketFrame`（`src/adapters/mavlinkPacketParser.ts:994-1019`）都只按 magic/长度切帧，从不比对 X.25 校验和，也无接收侧 CRC_EXTRA 表；`push_bytes`（`mavlink.rs:246-282`）以缓冲区任意 0xFE/0xFD 字节重对齐，误同步无 CRC 兜底且坏帧按声明长度整段 drain（会吞掉后续真实帧）。发送侧反而有正确实现（`commands.rs:1426`）。
**后果**：串口数传（误码常态）上单个位翻转即产生被当真的假 GPS/姿态/PARAM_VALUE/COMMAND_ACK/MISSION_ITEM_INT；CRC_EXTRA 缺失使消息定义版本错配也无法检出。前端 25 个解析测试还用 `[0x00,0x00]` 假校验和构帧，把不校验固化成了"规范行为"。

### B2. 六种消息按 XML 声明序解码，飞行关键遥测系统性错位【确认】

MAVLink v1/v2 负载须按字段大小降序重排，但 `SYS_STATUS`、`BATTERY_STATUS`、`VFR_HUD`、`NAV_CONTROLLER_OUTPUT`、`POWER_STATUS`、`AUTOPILOT_VERSION` 按 XML 未排序偏移读取：

- `SYS_STATUS.battery_remaining` 实际在 offset 30，代码读 `payload[18]`——**读到的是通信丢包率低字节**（`mavlink.rs:574`）
- `BATTERY_STATUS` 电芯电压从 5..25 读（实际 10..30），横跨 energy/temperature 字段拼出垃圾值（`mavlink.rs:777-786`）
- `VFR_HUD` 高度/爬升/航向/油门全部错位，climb 把两个整数拼当 f32 解释（`mavlink.rs:876-883`）
- `POWER_STATUS` 按错误布局要求 len≥8，合规帧（6 字节）恒解析失败
- TS 侧解析器复制了完全相同的错误偏移

**后果**：Overview 显示的电池百分比、电芯电压、HUD 高度/爬升率是错误数据；因 HEARTBEAT/ATTITUDE/GPS 恰好解码正确、链路"看起来是通的"，此类错误极难被日常使用发现。**这直接证明手写偏移不可持续，必须换代码生成。**

### B3. 设置系统实质冻结：`setState` 每次用 localStorage 旧值回灌【确认，已用 vitest 复现】

`groundStationStore.setState`（`groundStationStore.ts:814-823`）每次执行都调 `applySessionPreferences`，用 localStorage 持久化旧值覆盖 updater 刚写入的新值；而 `App.tsx:228-230` 挂载即把默认值写入 localStorage。**因此首次持久化之后，用户对 Primary Link、端点、波特率、地图源、主题等全部 14 个持久化字段的修改都在同一次 setState 内被顶掉**——交付真机用户（要切 WLink/串口）时立即暴露为"设置改不了"。附带：该调用使每条遥测消息伴随一次同步 localStorage 读 + 一次 effect 写盘。
**修复成本极低**（删掉 :818 的回灌调用，构造时 :794 已有一次性 hydrate），必须先行修复并补回归测试。

### B4. 无心跳看门狗，链路静默失效后 UI 永久"已连接"，自动重连是死代码【确认】

- 真实 MAVLink 适配器只产生 connecting/connected/disconnected，`'degraded'` 仅 mock 适配器写入（`mavlinkTelemetryAdapter.ts:1038-1043`、`mockTelemetryAdapter.ts:497`）；而 `App.tsx:250-257` 自动重连以 `sessionState==='degraded'` 为必要条件——**设置页的 Auto Reconnect / Delay / Attempts 对所有真实链路完全不生效**。
- `heartbeatAgeMs` 唯一写入点是归零（`mavlinkTelemetryAdapter.ts:1101`），无任何老化定时器，UI 恒显 "Heartbeat 0 ms"；遥测停止时恰好不再触发重渲染，新鲜度判断永不重算，**整个 UI 冻结在最后一帧且显示 Vehicle live**。
- Rust 端接收线程 IO 错误 `Err(_) => break` 静默退出、不发任何事件（`telemetry.rs:295/559/823`）；TCP 对端关闭（`read`→`Ok(0)`）落入空分支**全速忙循环**（`telemetry.rs:770-825`）。
- 丢包率/RTT 只有 mock 写入，真实链路恒 0，诊断页却据此判定链路健康（`diagnostics.ts:364`）。

**后果**：飞行中数传断开/固件挂死，操作员面前的地面站继续显示在线与定格数据、无告警不重连。这是地面站最核心的安全职责失守。

### B5. 校准功能在产品中永远无法启动【确认】

`calibration.vehicleSafeToCalibrate` 初始 false（`groundStationStore.ts:512`）且全部生产代码无任何置 true 的路径，四个校准工作流的 Hold-to-Start 按钮因此永久禁用、恒显 "Hold for safe state"（`view-models/calibration.ts:226-240`）。使用手册 5.4 的操作指引与实现矛盾。同时暴露安全门未接线遥测：若有人直接改初始值为 true，解锁状态下也能发起校准。应改为派生值：`armState==='DISARMED' && hasHeartbeat && connected`。

### B6. 安全敏感操作单击直发，无任何确认层级【确认】

- Arm/Disarm/Takeoff/Land/Return 顶栏单击即发（`AppTopbar.tsx:52-63` → `App.tsx:412-445`），全仓唯一的 HoldToStartButton 只用在校准页；与 QGC "Slide to confirm" 惯例相悖，误触一次即可解锁旋桨或请求空中上锁。
- **Takeoff 高度硬编码 20 m**（`commands.rs:482`），UI 不显示也不可配——低净空场地一键起飞静默爬升 20 m。
- **Restore All（全参数恢复出厂）单击直发**（`ParametersPage.tsx:133-135`），一次误触抹掉全部调参成果。
- 叠加：arm 命令 12s 超时后**无 ACK 也无 armState 回读即标 accepted**（`vehicleActionRuntime.ts:51-53, 523-539`）——链路已死时点 Arm，12 秒后 UI 显示绿色成功。

### B7. 任务传输：无超时重发，缺失 MISSION_ACK 被判成功【确认】

任务微协议状态机在前端 `missionRuntime.ts`（1068 行），每步依赖对端下一条消息推进，任一帧丢失即挂起（无自动恢复）；全文件唯一定时器是末件后的 1.8s 兜底——**而它超时后调用 `finalizeUpload(0,...)` 把任务标成 synced**（`missionRuntime.ts:23, 833-848, 863-875`），迟到的拒绝 ACK 被丢弃。`mode-mission` 前置检查恰恰信任 `syncState`。丢一帧末件 = GCS 显示已同步、机上任务实际不完整，操作员按错误认知放飞。下载路径同样无超时重传。

### B8. 演示假数据烘焙进生产初始状态，未识别链路静默回落 mock【确认】

初始 store 内置：7 个上海坐标假航点且 `syncState:'synced'`（一键 Upload 即把从未存在的航线写入真机，校验只查结构）、"IMU healthy / GPS 3D fix valid" 假传感器健康、成套假参数（初始即有 'changed' 状态，Apply 可点）、假 RC 通道值、42% 假校准进度（`groundStationStore.ts:122-227, 449-474, 518-547, 690-697`）。且链路 label 未匹配任何 profile 时 `createTelemetryAdapterForLink` **直接返回 mock 适配器**（`telemetryProfiles.ts:80-84`），打包版中生成滚动假遥测——与代码自己在 :87-91 的安全注释直接矛盾。假数据与真数据在 UI 上不可区分。

### B9. 重构无行为等价基准：唯一端到端验证在仓库外且已过期【部分确认】

唯一一次与真实固件的联调工件在 `/Users/stevenajex/FMT/qemu-integration-test/`（非 git 仓库、本仓文档零引用），完成于 2026-04-22，早于固件 ef667ad3（04-25）的 GCS 集成改动；仓库内无 golden 流量夹具；CI 不跑 292 个现有测试。rust-mavlink 迁移、协议下沉、状态聚合三项重构目前只能靠肉眼验证等价性。（修正：仓内 vitest/cargo 测试本身可重放，缺的是 CI 门禁与端到端夹具。）

---

## 5. 主题一：协议与链路层（重构重点 #1）

| 发现 | 级别 | 核实 | 要点 |
|---|---|---|---|
| 双语言双解析器已实际漂移 | high | 确认 | TS 侧仅 v1、只解析数据报首帧、缺 4 种消息；Rust 侧 v1+v2 多帧。`commandAck/missionAck` 无条件永走 TS 回退路径（`PACKET_FALLBACK_ALWAYS_TYPES`），v2 固件下该路径静默失效；同一 ACK 双通道重复投递，正确性靠隐式幂等约定 |
| 每包 hex 全量上抛 + 语义事件双流 | high | 确认 | `telemetry.rs:279-288` 每包 hex 编码（体积 ×2）+ 前端对每包再跑一遍 TS 解析；packet 事件几乎只用于生成一条调试日志。IPC/CPU 开销翻倍 |
| MAVLink v2 零截断未还原 | high | 确认 | v2 发送端截尾零、接收端须补零；当前所有 `parse_*` 要求全长，v2 配置下消息随字段取值间歇性丢失（hdg=0 的 GLOBAL_POSITION_INT 被丢弃等"幽灵丢数据"） |
| UDP 对端/目标 (sysid,compid) 被任意入站包改写 | high | 部分确认 | `last_peer` 对任意 UDP 包（含噪声）无条件更新（`telemetry.rs:253-255`），绑定 0.0.0.0:14550 时同网段任何主机发一个包即可劫持后续 arm/参数写入的目标；`last_target` 取最后切帧的 ID，无 msgid/mav_type 过滤，他机/他 GCS 心跳会改写目标。GCS 类型心跳也会触发 discovered |
| 命令三链路隐式回退路由 | high→medium | 部分确认 | 16 个 send 命令按 UDP→TCP→Serial 试错，后端无 active link 概念；正常单链路下路由正确，但 UDP send_to 对失效对端恒"成功"会阻断回退，链路切换竞态窗口内命令可能走旧链路 |
| COMMAND_LONG 无重发、confirmation 恒 0；模式切换用已废弃 SET_MODE（无 ACK） | high | 确认 | 丢包即命令蒸发；确认靠对 heartbeat 模式字符串 `includes()` 子串匹配 |
| Rust 三套传输 runtime ~800 行镜像复制 | high→medium | 部分确认 | 无 Transport trait；serial/tcp 复用名为 `UdpMavlinkConfig` 的类型；协议核心已集中在 mavlink.rs，属可维护性问题 |
| v1 帧夹带 v2 extension 字段（mission_type） | medium | 确认 | 严格实现会丢帧；GCS 无 v2 发送能力 |
| 心跳与命令两套独立 seq 计数器 | low | — | 对端丢包统计失真 |
| 参数写入无超时，pending 永久挂起；`param_type` 硬编码 REAL32 | medium | 确认 | 整型参数按浮点发送；`parameterRuntime.ts:62-67` 注释自己承认过同类问题 |

**协议文档失真（已证实）**：contract 声称消费 ALTITUDE(141) 但解析器无该分支（固件确实在以 5Hz 发送）；firmware-support-mapping 的 RC_CHANNELS 结论已过时、周期消息清单缺 3 项。

## 6. 主题二：前端状态与渲染性能（重构重点 #2）

| 发现 | 级别 | 核实 | 要点 |
|---|---|---|---|
| 每消息一次 setState + 全应用唯一订阅点是恒等选择器 | high | 确认 | `App.tsx:67` 订阅整棵快照并把整个 state 以 props 下发；每 packet 还额外一次 setState 写调试日志；全仓 grep 零 `React.memo/useCallback`。推导全树重渲染 ~70–140 次/秒（QEMU SIH 97 msg/s 下必现），**且无任何实测性能基线数字** |
| 自研 store 的 selector 无等价比较 | medium | 部分确认 | 返回新对象的 selector 会触发重渲染循环；引用稳定切片可用但从未被使用；36 处调用点手写 5-7 层对象展开 |
| App.tsx 1131 行上帝组件 | high | 确认 | 连接/重连状态机（5 个 ref 协作的 103 行 effect）+ 字符串三元路由 + 30+ handler + 3 个 runtime 在每次 render 的函数体内重建（`App.tsx:394-403`，与其他 runtime 的 useState 惰性模式在同文件并存）；MissionPage 接 24 个 props |
| 全应用无 ErrorBoundary | high | 确认 | 任一组件渲染异常 = 整站白屏，Tauri 下用户连控制台都看不到 |
| MissionGeoMap 1678 行、每 tick 全量重建 9 组 GeoJSON | high | 确认 | 3 个 useMemo 依赖整个 state；Overview/Mission 各一份实例，切页销毁重建且有 500ms WebGL 空窗；回调闭包策略不一致（7 个 ref 化、3 个直捕），隐含"回调必须引用稳定"的未声明契约 |
| 切链路不清理挂起的重连定时器 | medium | 确认 | 旧定时器闭包捕获旧配置，会"切了又自己连回去"（当前被 degraded 死代码掩盖，修看门狗后会显形） |
| 长列表零虚拟化 | medium | 确认 | 500 行 transcript 每条前插重建数组；参数表数百受控 input 逐 tick reconcile |
| 5125 行单文件全局 CSS；Theme 设置纯装饰 | medium | 确认 | `themeMode` 无任何 DOM 应用点，切主题只改设置页文字；无浅色主题（户外强光是真实痛点） |
| 地图错误兜底一刀切 | medium | 部分确认 | 任何非致命瓦片/glyph 错误即静默切到在线 OSM；离线样式 glyphs 指向在线 demo 服务器→真离线时必触发兜底，把可用的离线地图换成连不上的 OSM |
| GPS 航迹上限 32 点 | low | — | 真实任务中轨迹层基本失效 |

## 7. 主题三：架构分层与代码结构

- **依赖方向多处违反声明分层**【确认】：adapters 反向调用 services 全局单例（`mavlinkTelemetryAdapter.ts:10-11, 1073-1080` ↔ `missionRuntime.ts:187-192` 互相 import）；store 依赖 services 与 bridges，模块加载即发 IPC（`groundStationStore.ts:3-4, 840`）；单例装配时序绑在 React 生命周期上。
- **Rust/TS 类型手写双份镜像**【确认】：33 变体的 serde enum ↔ 222 行 TS union 逐字段手工对齐，10 个命令请求结构同样两份；事件名常量也两处手写。任何字段变更需 4 处同步，漂移只能在运行时以 undefined 暴露。
- **commands.rs 2093 行单文件**【确认】：16 个命令 × 三 runtime 注入样板 + 两份半回退模板 + 编码函数 + **测试专用的重复实现副本（:711-1055）——且副本已与生产漂移**（takeoff/hold 参数不一致、缺 mode-stabilize），vehicle action 测试实际测的是副本，给出虚假回归防护。
- **配置模型 stringly-typed**【确认】：链路路由按 UI 显示字符串字面量匹配（'CUAV WLink WiFi'）、重连延迟从 `'3 s'` parseInt——改文案即断功能，i18n 不可能。
- **错误处理全 `Result<_, String>`**【确认】：前端只能字符串匹配区分错误；日志全部 `eprintln!`（Windows 发布版 `windows_subsystem="windows"` 下 stderr 不可见），无级别无落盘——**现场问题无法事后取证**。
- **文档-代码漂移集群**【确认】：README/工程手册描述不存在的 `{udp,tcp,serial}_mavlink.rs`；README 徽章/package.json/Cargo.toml 三处写 React 18（实际 19）；02 手册 Overview"空速/距 home 距离"与实现不符；Console/主题/校准文档失实（见产品主题）。

## 8. 主题四：飞行安全与命令可靠性（除 Blocker 外）

- MANUAL_CONTROL 流由 WebView `setInterval` 驱动、逐拍跨 IPC【确认】：窗口最小化/遮挡时 JS 定时器被节流，跨引擎行为不一致且未测。因安全门硬性要求 DISARMED，实际后果限于台架测试，但"流循环应在 Rust 侧"是重构必改项（`manualControlRuntime.ts:291`，模式照抄 telemetry.rs 心跳线程即可）。另：docs 两处称该流 1Hz，代码实为 10Hz。
- 下载任务忽略 `frame` 字段、上传恒用 RELATIVE_ALT【确认】：AMSL 任务下载→再上传会静默改变高度语义；param1(hold)/param4(yaw) 恒 0；航点编辑器的自由文本 "Action" 字段被后端 `let _ = request.action;` 丢弃——**纯装饰输入误导用户以为配置了动作**。
- 任务校验过浅【部分确认】:无经纬度语义范围/高度限制/航程 vs 电池检查；|lat|>90 的越界值会被编码发出（仅 >214.7° 才因 i32 溢出被拒）。
- 校准无 COMMAND_ACK(241) 拒绝处理、无会话超时【确认】：固件静默拒绝或中途断链 → 校准页永久 in_progress 并锁死其他工作流。
- `ackPending` 计数簿记混乱【确认】：校准每条进度文本都递减一次、VTOL 双重递减，并发操作的 pending 计数被吞。
- 真实链路下 `vtol.transitionState` 恒 idle【确认】：过渡防重入门形同虚设，8s 超时后可在气动敏感阶段重复发送反向过渡。
- MAV_RESULT 3/5 未映射【low】：固件合法回 IN_PROGRESS 会被当"拒绝"。
- MISSION_CURRENT 按序号映射本地脏表【low】：dirty 状态下"当前航点"高亮错位。
- 航点坐标 `toFixed(5)` 量化到 ~1.1 m【low】：未用足 MISSION_ITEM_INT 的 1e-7 精度。
- **协议对拍的正面结论**：固件 Standby 置 SAFETY_ARMED 是 2023 年以来的上游一贯语义（Standby=pre-arm 通过的"已解锁待起飞"），GS 显示 ARMED **语义正确**——评审中唯一被推翻的发现。残留改进项：GS 可结合 system_status 细分 DISARMED/STANDBY/ARMED 三态；GS 缺 ACRO(main_mode=5) 分支，届时顶栏会显示 `CUSTOM 0x00050000`。

## 9. 主题五：产品功能与交互（PM 视角）

**用户旅程断点**：首次连接无引导（默认链路 QEMU，真实用户静默失败后只见 AWAITING HEARTBEAT）→ 校准断裂（B5）→ 飞行监控主页缺电池/链路质量/STATUSTEXT 告警（沉浸式 Overview 只有 Alt/GS/VS/HDG + 3 个 chip，`overview.ts:175-198`；承载这些的 `buildOverviewTelemetryCards`/`ActivityFeed`/`state.timeline` 全是死代码/无消费者）→ **事后复盘为零**（无日志下载/回放/曲线，轨迹只留 32 点，timeline 只留 6 条）。

**对标 QGC/Mission Planner 的缺失盘点**【确认】：地理围栏、返航点设置（HOME_POSITION 只读）、物理摇杆（Web Gamepad API + 现有 manual_control 通道基本现成）、MAVLink 消息检查器、遥测曲线、固件烧录、多机、单位制切换、i18n、深浅色主题。

**交互与诚实性问题**：
- Console 页 UI 与 runtime 能力严重脱节【确认】：冻结/清空/快捷命令/话题监听的 handler 全部实现并传入，`ConsolePage` 只解构 6 个 props，其余控件不存在；手册照着已砍的 UI 写。
- 参数行按 Enter 实际触发"应用全部 changed"而非文档所称单条写入【确认】——调 PID"改三个想先试一个"会全部推给飞控。
- Clear Local / Bulk Delete 无确认，全局无 undo【确认】；任务不落盘、无 .plan 导入导出【确认】——几十个航点的成果可被一次误触清空且应用关闭即失。
- 设置页大量 Cycle 轮换按钮反模式【确认】；Session Profile 是三个硬编码私有机型名；串口无枚举（`serialport` crate 自带 `available_ports()` 却未暴露命令），用户手打设备路径，**且出厂默认值/占位符全是 macOS 路径而唯一正式安装包是 Windows**。
- 离线/未连接时 mock 数据无任何 DEMO 标注（见 B8）。
- "Auto log on arm" 日志策略是纯 UI 字符串，后端零落盘实现——**虚假的安全承诺**。

**优先级建议**：P0 = 安全确认交互、校准可用性、Overview 告警可见性、连接引导+串口枚举；P1 = 飞行日志录制(tlog)/回放/曲线、任务持久化与 .plan 互导、消息检查器、摇杆、单位制；P2 = i18n、真主题、多机、固件烧录、geofence（需固件配合）。

## 10. 主题六：工程化与交付

- **CI 无测试门禁**【部分确认】：292 个测试在交付链上形同虚设，tag push 直接发布未经测试的安装包（tsc 有 beforeBuildCommand 兜底）。
- **测试覆盖偏科**【确认/部分确认】：纯逻辑层充分，但 `mavlink.rs` 约 30 个 parse 函数只有 2 个测试、`push_bytes` 流重组零测试；重连状态机零测试；store 订阅语义、9 个页面、18/19 组件零测试，无 jsdom/@testing-library。
- **版本管理**【部分确认→low】：三处 0.0.0 手工同步、无 CHANGELOG；v0.0.0 标签的那次 release 构建实际失败、从未真正发布过产物。
- **无代码签名、无 updater**【确认】：SmartScreen 拦截 + 每次修 bug 靠用户手动重装。
- **平台矩阵未决策**【部分确认】：事实上是"Windows 对外 CI 交付 + macOS 本机 dmg 内部使用"两条并行线，macOS 无任何 CI 保护（连编译冒烟都没有），Linux 的 udev/dialout/webkit2gtk 前提全仓零提及却暗示可出 .deb。
- **持久化架构缺位**【确认】：唯一持久层是 1 个无版本号 localStorage key（WebView 清数据即全丢），Rust 侧零文件能力，`app data dir` 从未使用；无 schema 版本/迁移（`sessionPreferences.ts:104-120` 已出现硬编码迁移补丁证明痛点真实）；任务/飞行日志/tile 缓存无处可放。
- **地图资产供应链**【确认】：默认与兜底底图硬编码直连 OSMF 官方 tile 服务器且无应用标识 UA（违反 OSMF Tile Usage Policy，有被封禁→全体用户底图变白的单点风险）；attribution 写成无意义的 "Map data contributors"，**缺 ODbL 要求的 © OpenStreetMap contributors 署名（法律义务）**；glyphs 与默认 Custom Style 指向 maplibre demo 服务器，外场断网时航点序号等符号文字整体消失；02 手册把 OSM 官方 URL 当"离线 tile 示例"。
- **许可证合规**【确认】：npm/cargo 429 crate 审计无强 copyleft 冲突（MPL-2.0 ×8、unescaper 择 MIT 即可），但分发物未附第三方许可文本/NOTICE（MIT/BSD/MPL 的分发义务未履行），无 cargo-deny/license-checker 门禁。
- eslint ignore 未排除 `src-tauri/target`（444 错误中 435 是噪音）；无覆盖率度量；Rust 网络测试依赖固定 sleep 有 flaky 风险；commands.rs 存在 "Ok 分支零断言"弱测试模式。

---

## 11. 目标架构建议

```
┌────────────────────────────────────────────────────────┐
│ React 前端：pages / components / view-models(保留)      │
│  - zustand(或带 selector 的 store)，按 slice 订阅        │
│  - 只消费①节流聚合的状态事件 ②类型化命令结果             │
│  - 两级 ErrorBoundary；页面注册表路由；App 只做壳         │
└─────────────▲──────────────────────┬───────────────────┘
   10-20Hz 批量状态事件(生成类型)      │ 粗粒度领域命令(生成类型)
┌─────────────┴──────────────────────▼───────────────────┐
│ Rust 后端                                               │
│  LinkManager: 单一 active link，状态事件一等公民          │
│    (connected/degraded/eof/error/心跳龄/真实丢包率)      │
│  MavlinkSession: rust-mavlink 解析(CRC/CRC_EXTRA/v1+v2) │
│    目标锁定(首个 CRC 有效的非 GCS 心跳)                   │
│  可靠性层: COMMAND_LONG confirmation 重发 + ACK 关联、    │
│    mission 微协议状态机(超时重传)、param 类型表+超时       │
│  实时流: MANUAL_CONTROL 定时线程(前端只 start/stop/set)   │
│  Transport trait: Udp/Tcp/Serial 只做字节 IO             │
│  持久层: app data dir + schema 版本化(config/missions/    │
│    logs/tlog/tile-cache)，tracing 日志落盘               │
└────────────────────────────────────────────────────────┘
```

核心决策（均有对应已确认发现支撑）：

1. **协议唯一真源 = Rust + 代码生成**（rust-mavlink 或 mavgen），一步解决 B1/B2/v2 截断/双实现漂移/手抄 CRC_EXTRA；删除 `mavlinkPacketParser.ts`（1134 行）与 packet-hex 常规上抛，raw 帧改按需开启的调试订阅。
2. **类型单源生成**（tauri-specta / ts-rs）：消灭 Rust enum ↔ TS union 手工镜像与两处事件名常量。
3. **链路状态是一等公民**：后端 worker 任何退出路径必须 emit 状态事件；前端 1s 看门狗驱动心跳龄/degraded/自动重连/STALE 水印；丢包率由 RX seq 缺口真实统计。
4. **命令的可信性来自 ACK 闭环**，不是 socket send 成功：删除一切 graceful-accept；确认策略（单击/长按/滑动/二次确认）做成命令元数据，在 runtime 层强制。
5. **前端只做呈现**：mission/param 状态机下沉后，前端 services 层大幅缩水；view-models 纯函数层原样保留并继续扩大测试覆盖。
6. **持久化先做架构决策再搬代码**（ADR）：app data dir 目录布局、schema 版本信封 + 迁移函数、localStorage 一次性迁移退役。

## 12. 重构路线图

### Phase 0 — 止血与基线（先于一切重构，约 1-2 周）

1. 删除 `groundStationStore.ts:818` 的 localStorage 回灌 + 回归测试（B3，一行修复恢复设置系统）
2. 接收侧补 CRC 校验（复用 `commands.rs:1426` 的 X.25 + 补 CRC_EXTRA 表，失败丢 1 字节重扫 + 计数上报）（B1 短期版）
3. 修正 6 种消息字段偏移 + 以官方字典为基准的 golden 帧回归测试（B2；测试向量勿按现有实现反推）
4. 链路看门狗：1s tick → 心跳龄/degraded/STALE 水印，复活自动重连；Rust worker 退出必 emit 事件、TCP Ok(0) 按断链处理（B4）
5. 校准安全门接线为派生值（B5）；Arm/Takeoff/Restore All/Clear Local 确认交互（复用 HoldToStartButton）+ takeoff 高度显示（B6）
6. 删除任务上传"无 ACK 即成功"，先补最小超时重发（B7 短期版）
7. 清空种子假数据；未识别链路报错而非回落 mock；mock 加 DEMO 水印（B8）
8. 门禁：删除/补齐 2 个空测试文件；eslint ignore `src-tauri/target` + 清 9 处真实违规；新增 ci.yml（tsc+eslint+vitest+cargo test），发布 job 加 needs（B9 之一）
9. QEMU harness 迁入仓库（tests/hil/），录制 golden 流量夹具（60s 默认遥测 + 完整 mission 往返 + 各模式切换）；测量并记录性能基线四数字（emit 速率 / setState 频率 / 帧耗时 / soak 内存）（B9）

### Phase 1 — 协议与链路层重构（目标架构第 1/3/4 条）

rust-mavlink 迁移（golden 夹具守门）→ Transport trait + LinkManager（消灭三套 runtime 镜像与三链路回退，目标锁定）→ 命令可靠性层（confirmation 重发、SET_MODE→DO_SET_MODE、param 类型表+超时、mission 状态机下沉为 upload/download 粗粒度命令+进度事件）→ MANUAL_CONTROL 下沉 Rust → 语义事件合帧节流（10-20Hz 批量）→ tauri-specta 类型生成 → 删除 TS 解析器 → thiserror 结构化错误 + tracing 落盘日志。commands.rs 按域拆分，删除测试副本（改测生产路径）。

### Phase 2 — 前端状态与壳重构

zustand + slice 订阅 + 批量合帧入口 → App.tsx 拆分（connection runtime service 化、页面注册表、handler 下放、runtime 组合根装配）→ 两级 ErrorBoundary → MissionGeoMap 三分（GeoJSON 纯函数入 view-models / 手势控制器 / React 包装）+ 单一 map 实例共享 + 依赖收窄 → 长列表虚拟化 → 类型化配置模型（替换 stringly settings，串口枚举下拉）→ CSS Modules 渐进迁移；主题真正实现或暂时移除入口。重构后复测性能基线（目标建议：setState ≤10/s、帧耗时 P95 ≤8ms @ 97 msg/s）。

### Phase 3 — 产品完整性（P0/P1 功能）

Overview 电池/链路质量/STATUSTEXT 告警（复活 ActivityFeed/timeline）→ 首次连接引导卡 → 任务持久化 + .plan 互导 + undo + 校验增强（坐标范围/高度/航程）→ 持久化架构落地（ADR + app data dir + schema 迁移）→ 飞行日志录制(tlog)/回放/遥测曲线 → Console 工具条补齐或正式裁剪（文档同步）→ 设置页 Cycle→select → 摇杆支持、消息检查器、单位制。

### Phase 4 — 交付工程

平台矩阵决策（ADR；建议 Windows Tier-1 + macOS Tier-2 起步）→ macOS CI 冒烟 job → 版本单源 + tag 校验 + CHANGELOG → 代码签名（Windows 证书/Azure Trusted Signing；macOS 公证视矩阵）→ updater 评估 → 地图供应链（tile 供应商/自建缓存决策、本地打包 glyph、ODbL 署名修正、兜底不再指向外部服务器）→ 许可证审计入 CI（cargo-deny + license-checker）+ THIRD-PARTY NOTICE 打进 bundle → QEMU 在环 job（手动触发）+ soak 通过线。

**排序原则**：Phase 0 全部是"当前用户就在踩的坑 + 重构安全网"，收益立现且不与后续冲突；Phase 1 先于 Phase 2，因为前端订阅模型的最优形态取决于后端推送粒度；Phase 3/4 可与 Phase 2 部分并行。

---

## 13. 附录

### 13.1 被推翻/显著修正的结论（对抗核实的价值）

- **推翻**：「固件把 Standby 报为 SAFETY_ARMED 是新引入的语义变化、GS 显示 ARMED 是错的」——实际是 2023-05 以来上游一贯语义且 GS 显示正确（详见 §8 末尾）。
- **降级**：三套 Rust runtime 复制粘贴（协议核心其实已集中，high→medium）；命令三链路回退（单链路正常场景路由正确）；「CI 无任何检查」（tsc 有 beforeBuildCommand 兜底）；「v0.0.0 已发布过安装包」（该次构建失败，从未发布）；「串口波特率硬编码」（实为可配置的缺省值）；「参数种子值可被直接写入飞控」（Apply 只写 changed 记录，实际风险是假基线误导编辑）。
- **修正**：MANUAL_CONTROL WebView 节流的实际后果限于台架场景（安全门要求 DISARMED）；自研 store 的 selector 并非完全不可用（引用稳定切片可行，但从未被使用）。

### 13.2 文档勘误清单（重构 kickoff 时一次性处理）

1. README/01 手册：删除不存在的 `{udp,tcp,serial}_mavlink.rs`，结构图补 adapters/transports 层
2. README 徽章 + package.json + Cargo.toml：React 18 → 19
3. README「246 个测试」与「npm test 全绿」表述改为 CI 徽章
4. 02 手册：Overview（空速/距 home）、Console（冻结/清空/快捷键）、参数 Enter 语义、主题（Dark/Light/Auto）、离线 tile 示例 URL 各节勘误
5. 03 手册 5.4 校准操作指引（当前与实现矛盾）
6. protocol-contract：ALTITUDE(141) 行、Virtual RC "1 Hz"（实为 10 Hz）
7. firmware-support-mapping：RC_CHANNELS 结论、周期消息清单（BATTERY_STATUS/NAMED_VALUE_INT/HOME_POSITION）
8. development-plan/current-feature-report：持久化「已交付」降级为「临时方案」；平台矩阵表述统一
9. 删除空文件：`tauriHeartbeatBridge.ts`、`tauriHeartbeatBridge.test.ts`、`telemetryRuntime.test.ts`（或补实测试）

### 13.3 与固件的联动项（重构期间需固件侧配合）

- ALTITUDE(141)：固件在发送、GS 不解析——补解析或从注册表移除，写入 contract
- ACRO(main_mode=5) 显示分支；Standby/Arm 细分展示语义与固件确认
- golden 夹具录制依赖 QEMU 目标构建（`qemu-vexpress-a9`，SIH 下 +50Hz HIL_STATE 需在夹具中体现）
- geofence / DO_SET_HOME 等 P2 功能的固件能力确认（沿用 protocol-contract 流程）
