<div align="center">

# Mars Ground Station

[![Windows Build](https://github.com/Steven-Ajex/Mars-Ground-Station/actions/workflows/windows-build.yml/badge.svg)](https://github.com/Steven-Ajex/Mars-Ground-Station/actions/workflows/windows-build.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Tauri](https://img.shields.io/badge/Tauri-2.x-FFC131?logo=tauri&logoColor=white)](https://tauri.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)

通用 MAVLink 桌面地面站，提供 [Firmament (FMT-Firmware)](https://github.com/FirmamentPilot) 专项支持

</div>

---

## 概览

Mars Ground Station 是面向 MAVLink 飞行器的通用桌面地面站，提供 FMT-Firmware 工程支持，通过 MAVLink 与飞控通信，提供任务规划、参数配置、传感器校准、实时遥测、虚拟手动操控等完整功能。基于 **Tauri 2 + React 19 + Rust** 构建。

## 主要功能

| 模块 | 说明 |
|---|---|
| **Flight deck** | 全屏地图、右侧紧凑导航仪表和电量，按需展开完整遥测 |
| **Mission** | 地图直接拖拽航点、批量改高、本地草稿与机载任务对比合并 |
| **Parameters** | 分组参数表、模糊检索、回车即写、出厂值一键回滚、自动同步 |
| **Calibration** | 多步分阶段陀螺/加速度/磁力计校准，姿态指引立方体 |
| **Console** | 飞控 shell 直连（`mcn`/`param`/`syscmd`），命令补全、历史回退、话题监听 |
| **Diagnostics** | 估计器/传感器/失效保护/runtime 健康度面板与恢复建议 |
| **RC / Actuator** | RC 输入与舵机输出可视化、虚拟 RC 操控（带安全门） |
| **Aircraft capabilities** | 按飞行器能力显示 VTOL 过渡控制，集成在飞行与诊断页面 |
| **Settings** | UDP / TCP / Serial 链路、地图源、自动重连配置 |

## 名称与升级

项目已更名为 **Mars Ground Station**，原名称为 FMT Ground Station。
应用标识 `com.fmt.groundstation` 和设置存储键保持兼容，继续使用已有连接与界面设置。
已有源码目录可继续使用；新克隆的默认目录为 `Mars-Ground-Station`。

Windows 安装器的产品名也已改变，因此旧版与新版可能分别出现在已安装应用中，
不保证原位覆盖升级。升级前关闭旧版并备份应用数据；安装新版后先确认连接配置正常。
清理旧版时保留应用数据，避免删除新旧版本共用的设置。

## 安装

### Windows 用户：直接下载

到 [Releases](https://github.com/Steven-Ajex/Mars-Ground-Station/releases) 页面查看已发布的 Windows 安装包。新版构建名称为 `Mars Ground Station_*_x64-setup.exe`；历史版本可能仍使用 FMT Ground Station 名称。

> 首次运行 Windows SmartScreen 会警告（安装包未做代码签名），点击 **"更多信息 → 仍要运行"** 放行。

需要 Microsoft Edge **WebView2 Runtime**（Win11 自带，Win10 通常已通过 Edge 更新预装）。

### 从源码构建

```bash
git clone https://github.com/Steven-Ajex/Mars-Ground-Station.git
cd Mars-Ground-Station
npm install

npm run tauri dev          # 开发模式 (HMR)
npm run tauri -- build     # 生产构建（同平台 .app / .deb / .msi …）
```

### macOS / Linux 交叉编译 Windows 安装包

```bash
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin
brew install llvm nsis              # macOS（Linux 用 apt/yum 同名包）

PATH=".build-bin:/opt/homebrew/opt/llvm/bin:$PATH" \
  XWIN_ACCEPT_LICENSE=1 \
  npm run tauri -- build --runner cargo-xwin --target x86_64-pc-windows-msvc
```

详见 [docs/01-工程说明手册.md](docs/01-工程说明手册.md)。

## 技术栈

- **前端**：React 19 · TypeScript · Vite · MapLibre GL v5
- **后端**：Rust · Tauri 2
- **协议**：MAVLink v1/v2 over UDP / TCP / Serial
- **测试**：Vitest（340 个单元/集成测试）+ Rust（52 个测试）

## 项目结构

```
.
├── src/                       React 前端
│   ├── pages/                 飞行、任务、配置与诊断页面
│   ├── components/            通用组件
│   ├── view-models/           纯函数业务逻辑
│   ├── stores/                全局状态容器
│   ├── services/              运行时（mission / parameter / calibration / ...）
│   ├── adapters/              遥测适配器（mavlink / mock）
│   └── bridges/               Tauri IPC 桥接
├── src-tauri/                 Rust 桌面壳
│   ├── src/commands.rs        所有 IPC 命令
│   ├── src/mavlink.rs         MAVLink 帧编解码
│   └── src/telemetry.rs      UDP / TCP / 串口运行时
└── docs/                      工程文档与用户手册
```

## 验证

```bash
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
```

通信改进及真机验证边界见 [链路可靠性记录](docs/link-reliability-2026-09.md)。

## 文档

| 手册 | 内容 |
|---|---|
| [工程说明手册](docs/01-工程说明手册.md) | 项目架构、技术栈、模块结构、构建流程、已知限制 |
| [功能说明手册](docs/02-功能说明手册.md) | 页面功能与操作说明 |
| [使用手册](docs/03-使用手册.md) | Windows 安装、链路连接、常见工作流、QEMU 联调、故障排查 |
| [开发计划](docs/development-plan.md) | 路线图与设计目标 |
| [QEMU 联调指南](docs/qemu-linkup-guide.md) | QEMU 仿真环境对接说明 |

## 贡献

欢迎 issue 与 PR。提交前请确保：

- 通过 `npm test` 全部用例
- TypeScript 与 ESLint 无新增告警
- 涉及飞控协议改动时附 QEMU 复测说明

## License

[Apache License 2.0](LICENSE) © 2026 Steven Ajex
