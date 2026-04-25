<div align="center">

# FMT Ground Station

[![Windows Build](https://github.com/Steven-Ajex/FMT-Ground-Station/actions/workflows/windows-build.yml/badge.svg)](https://github.com/Steven-Ajex/FMT-Ground-Station/actions/workflows/windows-build.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Tauri](https://img.shields.io/badge/Tauri-2.x-FFC131?logo=tauri&logoColor=white)](https://tauri.app)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev)

面向 [Firmament (FMT-Firmware)](https://github.com/FirmamentPilot) 飞控的桌面端地面站

</div>

---

## 概览

FMT Ground Station 是 Firmament 飞控的配套地面站，通过 MAVLink 与飞控通信，提供任务规划、参数配置、传感器校准、实时遥测、虚拟手动操控等完整功能。基于 **Tauri 2 + React 18 + Rust** 构建，原生体积 < 10 MB，启动即开箱可用。

## 主要功能

| 模块 | 说明 |
|---|---|
| **Overview** | 沉浸式飞行仪表盘，姿态/航向/位置/电池实时显示，地图自动跟随 |
| **Mission** | 地图直接拖拽航点、批量改高、本地草稿与机载任务对比合并 |
| **Parameters** | 分组参数表、模糊检索、回车即写、出厂值一键回滚、自动同步 |
| **Calibration** | 多步分阶段陀螺/加速度/磁力计校准，姿态指引立方体 |
| **Console** | 飞控 shell 直连（`mcn`/`param`/`syscmd`），命令补全、历史回退、话题监听 |
| **Diagnostics** | 估计器/传感器/失效保护/runtime 健康度面板与恢复建议 |
| **RC / Actuator** | RC 输入与舵机输出可视化、虚拟 RC 操控（带安全门） |
| **VTOL** | 倾转飞行模式过渡、操作员手动安全门 |
| **Settings** | UDP / TCP / Serial 链路、地图源、自动重连配置 |

## 安装

### Windows 用户：直接下载

到 [Releases](https://github.com/Steven-Ajex/FMT-Ground-Station/releases) 页面下载最新的 `FMT Ground Station_*_x64-setup.exe`，双击安装即可。

> 首次运行 Windows SmartScreen 会警告（安装包未做代码签名），点击 **"更多信息 → 仍要运行"** 放行。

需要 Microsoft Edge **WebView2 Runtime**（Win11 自带，Win10 通常已通过 Edge 更新预装）。

### 从源码构建

```bash
git clone https://github.com/Steven-Ajex/FMT-Ground-Station.git
cd FMT-Ground-Station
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

- **前端**：React 18 · TypeScript · Vite · MapLibre GL v5
- **后端**：Rust · Tauri 2
- **协议**：MAVLink v1/v2 over UDP / TCP / Serial
- **测试**：Vitest（246 个单元/集成测试）

## 项目结构

```
.
├── src/                       React 前端
│   ├── pages/                 9 个顶层页面
│   ├── components/            通用组件
│   ├── view-models/           纯函数业务逻辑
│   ├── stores/                全局状态容器
│   ├── services/              运行时（mission / parameter / calibration / ...）
│   ├── adapters/              遥测适配器（mavlink / mock）
│   └── bridges/               Tauri IPC 桥接
├── src-tauri/                 Rust 桌面壳
│   ├── src/commands.rs        所有 IPC 命令
│   ├── src/mavlink.rs         MAVLink 帧编解码
│   └── src/{udp,tcp,serial}_mavlink.rs   传输层运行时
└── docs/                      工程文档与用户手册
```

## 文档

| 手册 | 内容 |
|---|---|
| [工程说明手册](docs/01-工程说明手册.md) | 项目架构、技术栈、模块结构、构建流程、已知限制 |
| [功能说明手册](docs/02-功能说明手册.md) | 顶栏/侧栏 + 9 个页面功能逐项说明 |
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
