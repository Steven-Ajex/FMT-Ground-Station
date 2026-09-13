# Mars Ground Station 联调 `FMT-Firmware QEMU` 指南

这份文档说明如何把 `FMT-Firmware/target/qemu/qemu-vexpress-a9` 跑起来，并让 `Mars-Ground-Station` 通过真实 Tauri 传输层接入，而不是回落到浏览器里的 mock telemetry。

## 前提

- `FMT-Firmware` 已经能在 `target/qemu/qemu-vexpress-a9` 下成功 `scons -j4`
- `Mars-Ground-Station` 已经安装前端依赖，并且本机有 Rust / Cargo / Tauri CLI
- Ground Station 联调时应使用 Tauri 桌面模式，不要只开 `npm run dev`

原因：

- `UDP / TCP / Serial` 传输在 Ground Station 里走的是 Tauri 后端
- 纯浏览器模式下没有真实 Tauri runtime，会回落到 mock telemetry

代码依据：

- [telemetryProfiles.ts](/Users/stevenajex/FMT/FMT-Ground-Station/src/services/telemetryProfiles.ts:72)
- [tauriRuntime.ts](/Users/stevenajex/FMT/FMT-Ground-Station/src/bridges/tauriRuntime.ts:11)
- [groundStationStore.ts](/Users/stevenajex/FMT/FMT-Ground-Station/src/stores/groundStationStore.ts:500)

## Ground Station 启动

在 `Mars-Ground-Station` 根目录运行：

```bash
npm install
cargo tauri dev
```

说明：

- `tauri.conf.json` 已配置 `beforeDevCommand: "npm run dev"`，所以执行 `cargo tauri dev` 时会自动带起前端 dev server
- 不建议只运行 `npm run dev` 做联调，因为那样没有真实 TCP / UDP / Serial 后端

参考：

- [tauri.conf.json](/Users/stevenajex/FMT/FMT-Ground-Station/src-tauri/tauri.conf.json:1)

## macOS / Linux: 对接 QEMU TCP

### 1. 启动 Firmware QEMU

在 `FMT-Firmware` 根目录执行：

```bash
cd target/qemu/qemu-vexpress-a9
scons -j4
./qemu.sh
```

这个脚本会：

- 启动 `build/fmt_qemu-vexpress-a9.bin`
- 把串口控制台输出到当前终端
- 开两个 MAVLink TCP server：
  - `127.0.0.1:5760`
  - `127.0.0.1:5761`

参考：

- [qemu.sh](/Users/stevenajex/FMT/FMT-Firmware/target/qemu/qemu-vexpress-a9/qemu.sh:1)

### 2. Ground Station 里选择 TCP profile

在 Ground Station 的 `Settings` 页面确认：

- `Primary Link` = `QEMU Simulation`
- `TCP Relay Endpoint` = `127.0.0.1:5760`

然后点击 `Connect`。

说明：

- `QEMU Simulation` 在 Ground Station 内部映射到 `tcp` 传输
- 默认 endpoint 就是 `127.0.0.1:5760`

参考：

- [telemetryProfiles.ts](/Users/stevenajex/FMT/FMT-Ground-Station/src/services/telemetryProfiles.ts:54)
- [SettingsPage.tsx](/Users/stevenajex/FMT/FMT-Ground-Station/src/pages/SettingsPage.tsx:410)

### 3. 预期结果

连接成功后通常会看到：

- Top bar / Settings / Diagnostics 先变成 `link connected`
- 收到首个 `HEARTBEAT` 后进入 `vehicle discovered`
- Ground Station 会自动请求 `AUTOPILOT_VERSION`
- `Overview`、`Diagnostics`、`Mission`、`Console` 页开始收到真实 MAVLink 数据

## Windows: 对接 QEMU UDP

### 1. 启动 Firmware QEMU

在 `FMT-Firmware` 根目录执行：

```powershell
cd target\qemu\qemu-vexpress-a9
scons -j4
.\qemu.bat
```

这个脚本会：

- 启动 `build\fmt_qemu-vexpress-a9.bin`
- 把串口控制台输出到当前终端
- 发两个 MAVLink UDP 输出：
  - `127.0.0.1:14550`
  - `127.0.0.1:14551`

参考：

- [qemu.bat](/Users/stevenajex/FMT/FMT-Firmware/target/qemu/qemu-vexpress-a9/qemu.bat:1)

### 2. Ground Station 里选择 UDP profile

在 Ground Station 的 `Settings` 页面确认：

- `Primary Link` = `CUAV WLink WiFi`
- `CUAV WLink Endpoint` = `0.0.0.0:14550`

然后点击 `Connect`。

说明：

- `CUAV WLink WiFi` 在 Ground Station 内部映射到 `udp`
- `0.0.0.0:14550` 表示本地绑定接收 14550 端口，能接住 `127.0.0.1:14550` 发来的包

参考：

- [telemetryProfiles.ts](/Users/stevenajex/FMT/FMT-Ground-Station/src/services/telemetryProfiles.ts:28)
- [SettingsPage.tsx](/Users/stevenajex/FMT/FMT-Ground-Station/src/pages/SettingsPage.tsx:356)

## iOS / iPadOS 终端

不建议在 iOS 本地直接跑这套联调。

原因：

- Ground Station 真实联调依赖 Tauri 桌面壳
- Firmware QEMU 依赖 `qemu-system-arm`
- iOS 终端应用通常不具备完整的桌面进程和 GUI 能力

推荐方式：

1. 在 iOS 上使用 `Blink`、`Termius` 或 `ShellFish`
2. 通过 SSH 连接到一台 macOS / Linux / Windows 主机
3. 在远程主机上分别运行 Firmware QEMU 和 Ground Station

如果只是远程看日志：

```bash
ssh your-user@your-host
cd /path/to/FMT-Firmware/target/qemu/qemu-vexpress-a9
./qemu.sh
```

如果要完整联调：

- 远程桌面进入 macOS / Windows 主机运行 Ground Station Tauri
- 或者在远程主机上运行 Ground Station，再通过本机 SSH / RDP / VNC 观察

## 快速排查

### Ground Station 里还是 mock 数据

优先检查：

- 你是否只运行了 `npm run dev`
- 是否真正使用了 `cargo tauri dev`

### TCP 连不上

优先检查：

- `qemu.sh` 是否还在运行
- `TCP Relay Endpoint` 是否还是 `127.0.0.1:5760`
- 本机是否已有其他程序占用了 `5760`

### UDP 没数据

优先检查：

- Windows 下 Ground Station 是否选成了 `CUAV WLink WiFi`
- `CUAV WLink Endpoint` 是否是 `0.0.0.0:14550`
- `qemu.bat` 是否正常启动并持续输出

### Console 页面没内容

说明：

- `qemu.sh` / `qemu.bat` 当前把 QEMU 的启动终端直接输出到 `stdio`
- Ground Station 的 `Console` 主要接的是 MAVLink `SERIAL_CONTROL` 语义，不等价于宿主终端的直接输出

## 推荐联调组合

最省事的组合是：

- macOS / Linux:
  - `FMT-Firmware QEMU` 用 `./qemu.sh`
  - `Mars-Ground-Station` 用 `cargo tauri dev`
  - Ground Station 选择 `QEMU Simulation`

- Windows:
  - `FMT-Firmware QEMU` 用 `.\qemu.bat`
  - `Mars-Ground-Station` 用 Tauri dev 模式
  - Ground Station 选择 `CUAV WLink WiFi`

如果后面统一了 QEMU 脚本的传输方式，建议优先收敛到同一条链路语义，目前最顺手的是本地 `TCP 5760`。
