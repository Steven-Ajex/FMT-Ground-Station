# UI 视觉重设计 · 生图提示词手册

生成日期：2026-07-18。本手册为 Mars Ground Station 的视觉重设计（development-plan Phase F「Apple 风格」方向）提供生图软件用的效果图提示词。每个界面的内容描述均取自当前页面代码，保证生成的效果图与真实功能布局对得上。

## 统一视觉语言（Master Style）

所有提示词共享同一套视觉基因，生成整套图时请勿混用其他风格词：

> Premium desktop ground control station application UI for a VTOL drone, dark "avionics" theme with Apple-inspired design language — minimal, calm, spacious, precise. Deep graphite-navy layered background (#0A0E14 base, #10151D panels, #161D27 elevated surfaces), frosted-glass panels with subtle backdrop blur, 1px hairline borders (white at 8% opacity), soft diffused shadows, 12px rounded corners, generous negative space. Single cyan accent #22D3EE used sparingly; semantic status colors: green #22C55E / amber #F59E0B / red #EF4444. Typography inspired by SF Pro: large thin numerals for telemetry, small uppercase letter-spaced slate-gray labels (#94A3B8), monospace for console text. High information density yet uncluttered, engineering-grade clarity. Pixel-perfect Figma / Dribbble-quality product UI mockup, full desktop app window, 16:10.

## 使用建议

- **Midjourney**：直接用各节的 Midjourney 版（已带 `--ar 16:10 --v 6`；v7 可改 `--v 7`，想要更收敛加 `--style raw`）。
- **DALL-E / 即梦 / 可灵**：用「通用版」自然语言描述。
- **Stable Diffusion / ComfyUI**：正向用通用版或 MJ 版去掉参数后缀，负向用各节的 Negative Prompt；建议 16:10 分辨率（如 1680x1050），UI 类 LoRA 可选。
- 生图模型写不对 UI 小字是常态：把生成图当**布局与氛围参考**，文字标签后期在 Figma 里替换。
- 想要浅色（Light Deck）变体：把 master style 中的深色描述替换为 "light cool-paper background (#EEF2F7), white frosted panels, dark slate text"，其余不变。

---

## 设计系统 style tile / moodboard

**界面内容（来自代码）**：这不是应用内的某个页面，而是从 src/index.css 与 App.css 提炼的设计系统拼版。代码中真实存在的要素包括：色彩令牌（背景三层 #0b1220/#111827/#1f2937、#334155 发丝分割线、青色 #22d3ee 信息强调、绿 #22c55e / 琥珀 #f59e0b / 红 #ef4444 语义色、蓝 #60a5fa 链接色）；三套字体（Space Grotesk 标题、IBM Plex Sans 正文、IBM Plex Mono 用于遥测数值与参数）。共享组件有：胶囊形 action-btn（primary 青/danger 红/muted 灰三种 tone）、方圆角 ghost-btn、竖排「标签+数值」的 status-pill 状态胶囊、五色 chip 徽章（good/info/warn/bad/muted）、1.3rem 大圆角渐变 panel 卡片、mono 大数字 stat-card、metric-row 键值行、带 pending（青边）/accepted（绿边）/rejected-timeout（琥珀边）状态的操作反馈横幅、青色渐变高亮的激活导航项，以及圆形姿态仪 horizon 组件。风格为 avionics 工程仪表风：大写小号字距拉开的 slate 灰标签、毛玻璃与径向青光晕背景。

### Midjourney

```
UI design system style tile for a premium VTOL drone ground control station desktop app, dark avionics theme, Apple-inspired minimal precise aesthetic, single 16:10 board on deep graphite-navy background #0A0E14, organized grid of specimen groups with small uppercase letter-spaced slate-gray section labels: top-left color palette swatches as rounded squares showing layered dark surfaces #0A0E14 #10151D #161D27 plus accent cyan #22D3EE, green #22C55E, amber #F59E0B, red #EF4444, blue link #60A5FA with hex labels; top-right typography scale specimen showing large thin SF-Pro-style telemetry numerals, heading weights, small uppercase tracking-wide labels, and monospace console text sample; middle row of component specimens: pill-shaped buttons in primary cyan-tinted, danger red-tinted, and ghost outline variants, five status chips in green cyan amber red and muted gray, tall status-pill capsules with tiny label over bold value like "MODE POSCTL" "BATTERY 22.8V" "LINK UDP"; bottom row: frosted-glass rounded 12px panel card with 1px white 8% hairline border and soft diffused shadow containing metric rows of label-value pairs in monospace, a stat card with large thin cyan numeral, three feedback banner strips with cyan pending green accepted amber timeout left borders, an active nav item with subtle cyan gradient highlight, and a small circular attitude-horizon instrument; generous negative space, engineering-grade clarity, pixel-perfect Figma Dribbble-quality mockup, subtle radial cyan glow in one corner, no photo elements --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect design-system style tile board for a premium VTOL drone ground control station desktop application, laid out as a single dark 16:10 mockup on a deep graphite-navy background (#0A0E14). The board is organized into labeled specimen groups with small uppercase slate-gray captions: a color palette of rounded swatches showing three layered dark surface tones plus cyan #22D3EE, green #22C55E, amber #F59E0B, red #EF4444 and blue accents with hex codes; a typography scale featuring large thin telemetry numerals, SF-Pro-like headings, tiny letter-spaced uppercase labels, and a monospace console text sample. Below sit real component specimens: pill-shaped buttons (cyan primary, red danger, ghost outline), five colored status chips, capsule status pills showing "MODE POSCTL" and "BATTERY 22.8V", a frosted-glass rounded card with 1px hairline border containing monospace label-value metric rows, a stat card with a large thin cyan numeral, three feedback banners with cyan/green/amber state borders, a cyan-highlighted active navigation item, and a small circular attitude-horizon instrument. Calm, spacious, Apple-inspired avionics aesthetic with generous negative space and a faint cyan radial glow — rendered as a Figma/Dribbble-quality product design mockup.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, photorealistic, blurry, lowres, noise, grain, watermark, signature, text artifacts, gibberish text, misspelled labels, skeuomorphism, glossy 3d bevels, neon glow overload, rainbow colors, purple, light theme, white background, cluttered layout, overlapping elements, hand-drawn, sketch, cartoon, mobile phone frame, browser chrome, people, hands, drone photo, sky, landscape
```

**备注**：这张图是整套重设计的「基准板」，重点看四件事：1) 色板是否严格保持单一青色强调 + 绿/琥珀/红语义色，生图工具极易私自加紫色或彩虹渐变，出现即废；2) 字体层级对比——大而细的遥测数字、极小的大写字距标签、等宽 console 文字三者要同框出现；3) 组件样例（胶囊按钮三态、五色 chip、status-pill、毛玻璃卡片、反馈横幅）要以"规范拼版"的形式排列，而非拼成一个真实应用界面，若生成结果变成完整 app 截图说明提示词被理解偏了；4) 文字标签大概率是乱码，这在 moodboard 中可接受，取其排版结构与色彩气质即可。深色底不要跑成纯黑或偏蓝紫，应是石墨-藏青（graphite-navy）。

---

## 应用壳（顶栏+侧栏+整体布局）

**界面内容（来自代码）**：应用壳为纵向结构：顶部是一条 topbar，左侧为品牌区（方形 "FG" logo 徽标 + 小号 eyebrow 文字 "FMT GROUND STATION" + 当前页面大标题），中间是 7 个状态胶囊组成的 status strip（Vehicle、Link、Discovery、Mode、Arm、Battery、GPS，各带 good/info/warn 色调），右侧是 6 个快捷操作按钮（Connect/Disconnect 主色、Arm/Disarm 红色危险色、Takeoff 主色、Land/Hold/Return 灰色弱化），命令发送后顶栏还会出现一个反馈提示条（pending/accepted/rejected 状态）。顶栏下方是 workspace 两栏布局：左侧窄边栏含 "NAVIGATION" 面板（9 个纵向文字导航项：Overview、Mission、Parameters、Calibration、RC / Actuator、Console、Diagnostics、VTOL、Settings，当前项高亮）和一个随页面变化的小健康面板（如 "LINK HEALTH"：Packet loss、Round trip、Ack queue、Reconnect 等标签-数值行）；右侧大面积为当前页面内容区。注意导航项是文字按钮而非图标。

### Midjourney

```
premium desktop VTOL drone ground control station app shell UI, dark avionics theme, Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels and #161D27 elevated surfaces, top bar with square "FG" brand mark, small uppercase eyebrow label "FMT GROUND STATION" and large page title, centered status strip of 7 rounded pill badges labeled VEHICLE LINK DISCOVERY MODE ARM BATTERY GPS with green #22C55E amber #F59E0B and cyan #22D3EE tones, right-aligned row of 6 quick-action buttons Connect Arm Takeoff Land Hold Return with one red #EF4444 danger button, below the top bar a two-column workspace: narrow left sidebar panel titled NAVIGATION with 9 vertical text nav items (Overview Mission Parameters Calibration RC/Actuator Console Diagnostics VTOL Settings) one highlighted active in cyan, plus a small LINK HEALTH mini panel with label-value metric rows Packet loss Round trip Ack queue, large empty content canvas on the right, 1px hairline white 8% borders, 12px rounded corners, soft diffused shadows, subtle backdrop blur, SF Pro style typography with thin large numerals and letter-spaced slate-gray #94A3B8 uppercase labels, generous negative space, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-mode desktop application shell mockup for a VTOL drone ground control station, in an Apple-inspired minimal avionics style on a deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D), hairline white borders at 8% opacity, 12px rounded corners, and a single cyan accent (#22D3EE). The top bar shows a square "FG" logo with the uppercase caption "FMT GROUND STATION" and a large page title on the left, a horizontal strip of seven rounded status pills labeled Vehicle, Link, Discovery, Mode, Arm, Battery and GPS in green, amber and cyan tones in the middle, and six quick-action buttons on the right (Connect, Arm in red, Takeoff, Land, Hold, Return). Below it, a narrow left sidebar contains a "NAVIGATION" panel with nine vertical text menu items (Overview, Mission, Parameters, Calibration, RC / Actuator, Console, Diagnostics, VTOL, Settings) with one cyan-highlighted active item, plus a small "LINK HEALTH" panel with label-value rows like packet loss and round trip; the large right area is an open content canvas. SF Pro-style typography with thin numerals and letter-spaced slate-gray uppercase labels, spacious, calm, engineering-grade, rendered as a Figma-quality full desktop app window in 16:10.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, 3d render, skeuomorphism, glossy plastic, blurry, lowres, low quality, jpeg artifacts, watermark, signature, text artifacts, gibberish text, misspelled labels, cluttered layout, rainbow colors, oversaturated, neon glow overload, light theme, white background, mobile phone UI, hand-drawn, sketch, cartoon, illustration style, drop shadows too heavy, gradients everywhere, stock icons, fantasy HUD, sci-fi hologram, curved screen, perspective distortion, duplicated panels
```

**备注**：这张图重点看整体骨架而非某个页面内容：顶栏三段式（品牌区 / 7 个状态胶囊 / 6 个操作按钮）+ 左侧窄边栏（9 个文字导航项 + 小健康面板）+ 右侧大内容画布。容易跑偏的点：1) 生图工具倾向把侧栏画成图标栏，但代码里导航是纯文字按钮，如需忠实还原要强调 "text nav items, no icons"；2) 状态胶囊数量和文字容易乱码，7 个胶囊常被画成 3-5 个，标签拼写基本靠运气，后期可自行修字；3) 青色 accent 容易被泛滥成全屏霓虹，提示词里已写 "used sparingly"，若仍过量可在负向词加 neon；4) 右侧内容区在壳视角下应保持大面积留白或极浅占位，避免模型自动脑补出地图/仪表盘抢走壳的主体地位（若想要更真实感可自行在 generic 版补一句 faint placeholder content）。

---

## Overview 沉浸式飞行仪表盘

**界面内容（来自代码）**：该界面是全屏沉浸式布局：整个窗口背景是一张全出血的任务地图（MissionGeoMap，跟随飞机、隐藏了状态条/控件/来源角标），飞机位置与航点绘于其上。左侧悬浮一块玻璃拟态"姿态面板"：顶部一行 3 个状态胶囊（飞行模式/ARMED-DISARMED/GPS 状态），下方是航向徽标（小飞机图标+航向读数）、可横向滚动的罗盘刻度带（N/E/S/W 主刻度+中央航向数字窗口）、圆形人工地平仪（天空/地面/地平线/俯仰梯 ±20°/机翼参考符号/滚转弧），底部三个读数卡：Heading、Yaw（含坡度描述）、V/S Trend（垂速+地速）。右侧竖排 4 张小型遥测卡：Alt、GS、VS、HDG。左上角是品牌面板（FG 标志+Mars Ground Station+机体名称与链路副标签）；右上角是工具栏：Link 与 Vehicle（Arm/Disarm）两个胶囊按钮，加 Control 和 Menu 两个图标按钮，点击可展开下拉玻璃面板（Vehicle Actions 命令网格、6 个飞行模式快捷键 Manual/Stabilize/Altitude/Position/Mission/Offboard，或 Operations/Engineering 两组页面导航按钮）。指令执行时顶部居中弹出反馈面板。没有传统侧边栏和顶栏。

### Midjourney

```
Premium desktop ground control station app UI for a VTOL drone, immersive fullscreen flight dashboard, dark avionics theme with Apple-inspired minimal design, full-bleed dark satellite mission map filling entire window with drone marker and flight path, left side floating frosted-glass attitude panel with three small status pill chips at top (flight mode, ARMED green, GPS fix), circular artificial horizon instrument with sky/ground split, pitch ladder marks and roll arc, horizontal scrolling compass tape with N E S W ticks and centered heading readout window, small aircraft heading badge, three readout tiles below labeled Heading Yaw and V/S Trend with large thin numerals, right edge vertical stack of four small glass telemetry cards labeled ALT GS VS HDG with cyan and green accent values, top-left frosted brand panel with FG logo mark and vehicle name, top-right toolbar with two pill buttons Link and Vehicle plus Control and Menu icon buttons and a dropped-down frosted menu panel of flight mode shortcut buttons, deep graphite-navy palette #0A0E14 #10151D #161D27, single cyan accent #22D3EE, semantic green #22C55E amber #F59E0B red #EF4444, 1px hairline borders white 8% opacity, 12px rounded corners, subtle backdrop blur, generous negative space, SF Pro style typography with uppercase letter-spaced slate-gray labels, pixel-perfect Figma Dribbble product UI mockup, engineering-grade clarity, no decorative noise --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect desktop UI mockup of a VTOL drone ground control station in immersive fullscreen mode: a dark satellite mission map fills the entire window with a small drone marker and flight path, with no traditional sidebar or top bar. On the left floats a frosted-glass attitude panel containing three small status pill chips (flight mode, green ARMED, GPS fix), a horizontal compass tape with N/E/S/W ticks and a centered heading window, a circular artificial horizon with sky/ground halves, pitch ladder and roll arc, and three readout tiles for Heading, Yaw, and vertical-speed trend shown in large thin numerals. The right edge holds a vertical stack of four small glass telemetry cards (ALT, GS, VS, HDG); the top-left corner shows a frosted brand panel with an "FG" logo and vehicle name, and the top-right corner has a toolbar with Link and Arm pill buttons plus Control and Menu icon buttons, one expanded into a frosted dropdown of flight-mode shortcut buttons. Apple-inspired dark avionics style: deep graphite-navy layers (#0A0E14, #10151D, #161D27), a single cyan accent #22D3EE, semantic green/amber/red status colors, 1px hairline borders at 8% white, 12px rounded corners, backdrop blur, generous negative space, SF Pro-like typography with uppercase letter-spaced gray labels — calm, precise, engineering-grade, Dribbble-quality.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, blurry, lowres, low quality, jpeg artifacts, watermark, signature, logo soup, text artifacts, garbled text, gibberish labels, skeuomorphism, glossy 3d bevels, lens flare, cluttered, busy, neon glow overload, rainbow colors, purple gradient, light theme, white background, mobile phone UI, hand-drawn, sketch, cartoon, illustration style, real cockpit photo, physical hardware, people, hands, distorted grid, warped panels, oversaturated
```

**备注**：这张图的重点是"地图全屏打底 + 悬浮玻璃仪表"的沉浸式层次：全出血地图必须占满整窗，所有 UI 都是悬浮的磨砂玻璃面板，四角布局（左上品牌、右上工具栏、左侧姿态面板、右侧遥测卡列）。核心视觉锚点是左侧的圆形人工地平仪+横向罗盘带组合。容易跑偏的点：(1) 生图模型很爱加传统侧边栏/顶栏——这个界面没有，需盯住；(2) 地平仪容易被画成真实驾驶舱照片或 3D 拟物仪表，要保持扁平玻璃拟态；(3) 右侧只有 4 张小卡（ALT/GS/VS/HDG），别让它膨胀成大面板；(4) 青色 accent 只用于活跃数据，避免整屏泛蓝发光；(5) 文字标签易乱码，后期需在 Figma 里重排真实文案。

---

## Mission 任务规划（地图+航点表）

**界面内容（来自代码）**：页面顶部是两张并排卡片：左侧「Mission Workspace」卡显示任务名、同步状态胶囊（synced/pending/dirty）和 4 项 KPI（Progress %、Distance km、ETA min、Active Cmd）；右侧「Mission Actions」卡含 Validate / Download / Upload / Clear Local 四个幽灵按钮，以及按需出现的传输进度条、校验结果列表和本地-机载任务 diff 表（含 Use Local / Keep Vehicle 按钮）。中部主区左边是大幅 MapLibre 真实地图（OSM 瓦片，深色处理），叠加航线折线、飞行轨迹、引导线、航向向量、编号圆形航点标记、飞机图标与 Home 标记，右上角有 Follow/Fit/Tools 控件，Tools 展开后是 Plan 模式行（Browse/Box/Shift/Add/Insert/Move/Focus）和 Layers 行（Trail/Route/Guidance/Heading），地图底部有 footer 显示当前 WP、指令和 Home/模式信息。右侧是「Mission List」航点表格（Select 复选框、#、Type、Altitude、Status、ETA 列），上方有 Select All / Clear / Alt ±10m / Bulk Delete 批量工具条。底部再分两卡：选中航点编辑器（Type 下拉、Lat/Lon/Alt/Acceptance Radius/Action 输入框和 Add After / Duplicate / Move Up / Down / Delete / Apply / Reset 按钮组）与「Execution Notes」运行时状态注释栈。右键航点还会弹出分组上下文菜单。

### Midjourney

```
premium desktop drone ground control station UI, mission planning screen, dark avionics theme, Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels, 1px hairline white borders at 8% opacity, 12px rounded corners, soft diffused shadows, top row two cards: left "Mission Workspace" card with plan title, small cyan "synced" status chip, four KPI stats with large thin numerals (Progress 62%, Distance 12.4 km, ETA 18 min, Active Cmd), right "Mission Actions" card with four ghost buttons Validate Download Upload Clear Local plus slim cyan transfer progress bar and validation checklist rows with green and amber tags, main area: large dark-styled real street map panel on the left with glowing cyan mission route polyline connecting numbered circular waypoint markers, dotted flight trail, thin guidance line from small aircraft icon with heading vector, home marker H, floating frosted map controls top-right (Follow, Fit, Tools) and a tools strip with Plan mode toggles Browse Box Shift Add Insert Move Focus and Layers toggles Trail Route Guidance Heading, thin map footer strip with waypoint and mode labels, right column "Mission List" panel with bulk toolbar (Select All, Clear, Alt +10m, Alt -10m, Bulk Delete) above a clean data table with checkbox, #, Type, Altitude, Status, ETA columns, one row highlighted cyan, bottom row two cards: waypoint editor form with Type dropdown and Latitude Longitude Altitude Acceptance Radius Action input fields plus ghost button row, and Execution Notes card with stacked note items, small uppercase letter-spaced slate-gray labels #94A3B8, monospace coordinates, single cyan accent #22D3EE, semantic green #22C55E amber #F59E0B red #EF4444, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble-quality product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect desktop UI mockup of a VTOL drone ground control station's mission planning screen, in a dark Apple-inspired avionics theme: deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D), hairline borders, 12px rounded corners, and a single cyan accent (#22D3EE). The top row holds a "Mission Workspace" card showing the plan name, a synced status chip, and four KPI stats in large thin numerals (progress, distance, ETA, active command), next to a "Mission Actions" card with Validate / Download / Upload / Clear Local ghost buttons, a slim cyan transfer progress bar, and a validation checklist. The main area pairs a large dark real-street map with a glowing cyan route polyline, numbered circular waypoint markers, a dotted flight trail, an aircraft icon with heading vector, a home marker, and floating frosted controls (Follow, Fit, Tools with Plan-mode and Layer toggles), alongside a right-hand "Mission List" table (checkbox, #, Type, Altitude, Status, ETA) with a bulk-edit toolbar and one row highlighted in cyan. Along the bottom sit a waypoint editor card with labeled input fields (Type, Latitude, Longitude, Altitude, Acceptance Radius, Action) and a row of ghost action buttons, plus an Execution Notes card with stacked runtime notes; small uppercase slate-gray labels and monospace coordinates keep the dense layout calm and engineering-grade. 16:10 full desktop window.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, blurry, lowres, low quality, watermark, signature, text artifacts, garbled text, gibberish letters, skeuomorphism, glossy 3d bevels, cluttered, messy layout, bright white background, light theme, rainbow colors, oversaturated, neon glow everywhere, cartoon, illustration style, hand drawn, mobile phone UI, game HUD, satellite photo realism, extra fingers, distorted grid, noisy texture, gradients everywhere, drop shadow abuse, purple accent, orange dominant
```

**备注**：重点看三块布局关系：上方双卡（KPI + 操作按钮区）、中部「大地图在左 + 航点表在右」的主分区、底部双卡（航点编辑表单 + 执行注释）。地图必须是暗色真实街道地图（非纯示意图），路线为青色折线串起带数字的圆形航点，且有浮动的 Follow/Fit/Tools 玻璃控件——生图最容易跑偏成卫星照片或游戏 HUD，需靠负向词压制。青色只作单一强调色（选中行、路线、进度条），若整屏发蓝或出现多彩配色即偏离。文字必然是乱码，验收看排版密度与层级而非可读性；表格保持 6 列干净行距，按钮统一为描边幽灵样式，不要实心大彩色按钮。

---

## Parameters 参数管理

**界面内容（来自代码）**：页面顶部是一条工具栏：左侧为参数搜索框（占位文字 "Search by name, group, or note…"），旁边是 All / Changed / Pending 三个过滤胶囊（Changed/Pending 带数量角标），中间有一个同步状态徽章（同步中显示百分比如 "72% synced"，完成显示 "✓ synced"），右侧一排幽灵按钮：Read、Apply、Sync All、Restore Changed、Restore All（红色危险色调）。工具栏下方是元信息条，显示 "N groups · M parameters" 及 Expand all / Collapse all 按钮；参数写入操作时还会出现一条操作反馈横幅。主体是按组折叠的参数列表：每个组有可点击的组头（▶/▼ 折叠箭头、组名、摘要、参数计数、synced/pending/changed 状态小胶囊），展开后是五列表格——Name（等宽字体参数名+灰色备注）、Value（可编辑输入框，可带单位后缀）、Default（默认值）、Status（default/changed/pending/volatile 状态文字），以及仅在已修改行显示的 ↺ 恢复默认按钮；已修改和待确认的行有高亮底色。空状态时居中显示 "No parameters loaded yet" 提示文案。

### Midjourney

```
Premium desktop ground control station app UI for a VTOL drone, parameter management screen, dark avionics theme with Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels and #161D27 elevated surfaces, 1px hairline white borders at 8% opacity, 12px rounded corners, soft diffused shadows, generous negative space :: top toolbar with rounded search input field "Search by name, group, or note", three segmented filter pills labeled All / Changed / Pending with small count badges, a cyan "72% synced" progress badge, and a row of ghost buttons Read / Apply / Sync All / Restore Changed plus one red danger-toned Restore All button :: thin meta bar showing "6 groups · 142 parameters" with Expand all / Collapse all links :: main area filled with collapsible parameter group cards, each group header with chevron, uppercase group name, gray summary text, parameter count, and small status chip in green synced / amber pending / cyan changed :: expanded groups reveal clean five-column data tables: monospace parameter names with slate-gray note text, editable value input fields with unit suffixes, default value column, colored status text (default, changed, pending), tiny restore icon on modified rows, changed rows softly highlighted with cyan tint, pending rows amber tint :: single cyan accent #22D3EE used sparingly, semantic green #22C55E amber #F59E0B red #EF4444, SF Pro style typography, small uppercase letter-spaced slate-gray labels #94A3B8, monospace technical values, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-mode desktop UI mockup of a VTOL drone ground control station's parameter management screen, Apple-inspired minimal avionics design on a deep graphite-navy background (#0A0E14) with frosted-glass panels, hairline borders, 12px rounded corners and a single cyan accent (#22D3EE). At the top, a toolbar holds a rounded search field ("Search by name, group, or note"), three filter pills labeled All / Changed / Pending with small count badges, a cyan "72% synced" badge, and ghost buttons Read, Apply, Sync All, Restore Changed, plus a red-toned Restore All button; below it a slim meta bar reads "6 groups · 142 parameters" with Expand all / Collapse all links. The main area is a stack of collapsible parameter group cards, each header showing a chevron, group name, gray summary, parameter count and a small green/amber/cyan status chip; expanded groups reveal tidy five-column tables of monospace parameter names with gray notes, editable value inputs with unit suffixes, default values, colored status text, and a small restore icon on changed rows, which are subtly highlighted in cyan while pending rows glow faint amber. Typography follows SF Pro with small uppercase slate-gray labels and monospace technical values — high information density, engineering-grade clarity, rendered as a Figma/Dribbble-quality full desktop app window in 16:10.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, realistic photography, blurry, lowres, low quality, watermark, signature, text artifacts, gibberish text, distorted letters, skeuomorphism, 3d render, glossy plastic, cluttered layout, overlapping elements, bright white background, light theme, rainbow colors, oversaturated, neon glow overload, gradients everywhere, drop shadows too heavy, hand drawn, sketch, cartoon, mobile phone UI, browser chrome, jpeg artifacts, noise, grain, extra fingers, people, hands
```

**备注**：重点看：这是一个"工具栏 + 折叠分组表格"的密集数据编辑界面，没有地图、没有图表、没有左侧独立面板——主体就是全宽的参数分组列表。容易跑偏的点：(1) 生图工具喜欢自动加仪表盘/地图/曲线图，需靠负向词和描述压制，这个页面只有表格和按钮；(2) 表格是五列（名称/当前值/默认值/状态/恢复按钮），行内有可编辑输入框，注意让模型画出"输入框嵌在表格行里"的感觉；(3) 状态色要克制——绿色 synced、琥珀 pending、青色 changed 只出现在小胶囊和状态文字上，别让整屏染色；(4) "Restore All" 是唯一红色按钮，其余全部是幽灵按钮，若模型画出一排彩色实心按钮就跑偏了；(5) 同步徽章（如 72% synced）是小胶囊而非大进度条。文字内容生图必然拼错，仅作氛围参考，最终 UI 以代码为准。

---

## Calibration 传感器校准

**界面内容（来自代码）**：页面顶部为双面板头部区：左侧「Active Calibration」汇总面板含面板标题、两个状态胶囊（safe to run / hold 与阶段标签如 Hold still、Rotate airframe），三个 KPI（Progress 百分比、Stage、Captured 已采集面数）、一条醒目的进度条、阶段说明与操作指引文字，底部是四步 stepper（Dispatch → Hold steady → Reposition → Complete，带圆点状态）。右侧「Pose Guide」姿态引导面板含检测到的机身朝向标题、状态胶囊、反馈横幅，核心是一个 3D 姿态立方体（六个面标注 Up/Down/Front/Back/Left/Right，已采集面/当前面/待采集面三种着色，前面带小飞机标记，磁力计模式下有旋转箭头罗盘），旁边是已完成面的绿色胶囊列表、操作员指引文字、Cancel calibration 幽灵按钮和两张便签卡（当前阶段、台架前提条件）。下方为四张校准工作流卡片网格：Gyro、Accelerometer、Magnetometer、Level，每张含状态胶囊、进度百分比与进度条、操作说明、上次结果文字，以及一个带环形进度的「按住启动」按钮（Start X / Hold for safe state / Running…）。

### Midjourney

```
premium desktop drone ground control station app, sensor calibration screen, dark avionics UI, Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels, 1px hairline borders white 8% opacity, 12px rounded corners, top row two large panels: left "Active Calibration" summary panel with small uppercase slate-gray labels, status pill chips "SAFE TO RUN" green and "HOLD STILL" cyan, three KPI readouts with large thin numerals (progress 64%, stage, sides captured), prominent cyan progress bar, four-step horizontal stepper with dots Dispatch Hold Reposition Complete, right "Pose Guide" panel featuring a glowing isometric 3D wireframe cube with six labeled faces Up Down Front Back Left Right, faces tinted green completed / cyan active / gray pending, tiny drone aircraft icon on front face, circular rotation arrow hint, row of small green completed-orientation chips, operator instruction text, ghost "Cancel calibration" button, two small note cards, bottom row grid of four workflow cards Gyro Accelerometer Magnetometer Level each with status chip, thin progress bar, monospace result line, and a pill-shaped hold-to-start button with circular progress ring, single cyan accent #22D3EE, semantic green #22C55E amber #F59E0B red #EF4444, SF Pro style typography, generous negative space, engineering-grade clarity, pixel-perfect Figma Dribbble product UI mockup, full desktop window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect desktop UI mockup of a VTOL drone ground control station's sensor calibration screen, in a dark avionics theme with Apple-inspired minimal design: deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D), 1px hairline borders, 12px rounded corners, and a single cyan accent (#22D3EE). The top row has two panels: a left "Active Calibration" summary with green/cyan status pills, three KPI readouts in large thin numerals (progress percent, stage, sides captured), a prominent progress bar, guidance text, and a four-step dotted stepper (Dispatch, Hold steady, Reposition, Complete); a right "Pose Guide" panel centered on a glowing isometric 3D cube whose six labeled faces (Up, Down, Front, Back, Left, Right) are tinted green when captured, cyan when active, gray when pending, with a small drone icon on the front face, completed-side chips, operator instructions, a ghost cancel button, and two small note cards. The bottom row is a grid of four workflow cards — Gyro, Accelerometer, Magnetometer, Level — each with a status chip, thin progress bar, instruction and monospace result text, and a pill-shaped hold-to-start button with a circular progress ring. Uppercase letter-spaced slate-gray labels, generous negative space, engineering-grade clarity, Figma/Dribbble-quality product shot, 16:10 desktop window.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, photorealistic cockpit, blurry, lowres, jpeg artifacts, watermark, signature, logo, text artifacts, gibberish text, skeuomorphism, glossy 3D bevels, neon glow overload, rainbow colors, cluttered, busy layout, hand drawn, sketch, cartoon, mobile phone screen, light theme, white background, stock dashboard template, distorted grid, misaligned panels, extra fingers, people, hands
```

**备注**：重点看三处：1) 右侧姿态立方体是本页视觉锚点——六面立方体的三态着色（绿=已采集、青=当前、灰=待采集）和前面的小飞机标记，生图最容易把它画成普通装饰性 3D 方块或丢掉面标签；2) 底部必须是四张同构的工作流卡片（Gyro/Accelerometer/Magnetometer/Level），生图常只画两三张或画成表格；3) 「按住启动」按钮的环形进度是特色交互，可在提示词里强调 circular progress ring。注意本页没有地图、没有姿态仪表盘、没有图表曲线，若生成结果出现地图或曲线图即跑偏；青色仅作点缀，避免整屏泛蓝发光。文字部分（KPI 数值、胶囊标签）生图会产生乱码，仅取版式意象即可。

---

## Console 飞控终端

**界面内容（来自代码）**：该界面是一个极简的全屏终端（console-minimal），整体只有一个终端外壳卡片：上方绝大部分区域是可滚动的命令记录区，逐行显示历史命令（以 shell 提示符开头的命令行）和输出行，每条输出行前带小型来源标签（shell / console / mcn / param / syscmd），warn/error 级别的行以警示色显示，日志可冻结（暂停自动滚动跟随）。底部是一条命令输入栏：一个占位文字为 "type a command here" 的文本输入框和右侧的 Send 按钮（命令执行中会禁用并显示 Sending…）。输入支持 Tab 补全首个建议、上下键翻历史，建议来源包括快捷命令、历史命令、话题 echo 和已暂停话题的恢复命令；无输出时显示灰色空态提示文字。界面上没有地图、图表或状态卡片，就是纯终端。

### Midjourney

```
Premium desktop ground control station app UI for a VTOL drone, dark avionics theme, Apple-inspired minimal design, full desktop app window, single full-screen terminal console page: one large frosted-glass terminal panel filling the window on deep graphite-navy background #0A0E14 with #10151D panel and #161D27 elevated surfaces, 12px rounded corners, 1px hairline borders white 8% opacity, soft diffused shadows, scrolling monospace transcript of drone shell session, command lines starting with a cyan prompt symbol, output lines prefixed by tiny uppercase source tags "SHELL" "MCN" "PARAM" "SYSCMD" in letter-spaced slate gray #94A3B8, a few amber #F59E0B warning lines and one red #EF4444 error line among calm gray output text, generous line spacing, high information density yet uncluttered, bottom docked command input bar with monospace placeholder text and a subtle ghost "Send" button with cyan #22D3EE accent, faint tab-completion suggestion hint above the input, engineering-grade clarity, no decorative noise, pixel-perfect Figma Dribbble-quality product UI mockup --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-mode desktop app mockup of a drone ground control station's console page: one large frosted-glass terminal panel with 12px rounded corners and hairline white borders fills the entire window over a deep graphite-navy background (#0A0E14 base, #10151D panel). The panel shows a scrolling monospace transcript of a flight-controller shell session — command lines led by a cyan prompt, and output lines each prefixed with a small uppercase slate-gray source tag such as SHELL, MCN, PARAM, or SYSCMD, with occasional amber warning and red error lines among calm gray text. Docked at the bottom is a slim command input row with a monospace text field ("type a command here") and a subtle ghost Send button accented in cyan #22D3EE. Apple-inspired minimal avionics aesthetic: spacious, precise, high information density without clutter, rendered as a Figma/Dribbble-quality product UI shot in 16:10.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, realistic cockpit, 3D render, skeuomorphism, glossy plastic, blurry, lowres, jpeg artifacts, watermark, signature, logo, garbled text, unreadable gibberish text, rainbow colors, oversaturated, neon glow overload, light theme, white background, cluttered layout, overlapping panels, maps, charts, gauges, sidebar full of widgets, hand-drawn, sketch, cartoon, borders cut off, distorted aspect ratio
```

**备注**：重点看：这是全套界面里最"素"的一页——整屏只有一个终端面板加底部输入栏，评估时看等宽字体排版、行距、来源小标签（SHELL/MCN/PARAM/SYSCMD）的层级处理，以及青色 prompt 与琥珀/红色告警行如何在灰色正文中克制地点缀。生成时容易跑偏的点：(1) 生图模型极易自作主张加上地图、仪表盘、侧边栏小部件，负向词已排除，但仍需挑选最干净的结果；(2) 终端文字会是乱码，属正常，只要"看起来像结构化 shell 输出"即可，不要追求可读；(3) 注意保持单一大面板布局，不要被拆成多卡片网格；(4) 青色 accent 只应出现在 prompt、Send 按钮和少量活跃元素上，若整屏泛青即为跑偏。

---

## Diagnostics 诊断健康度

**界面内容（来自代码）**：该页是无 地图/图表 的纯卡片式诊断页，由四行网格区组成。顶部两卡：System Health 卡（大标题显示 healthy/watch 总体健康，右侧估计器 EKF 状态胶囊，下方 4 个真值指标小卡：Latency/CPU/Memory/Storage，每个带 live/derived/unsupported 来源胶囊与说明文字，底部注释堆栈）与 Failsafe Watch 注释卡。第二行两卡：Runtime Integrity（good/warn 胶囊 + 6 项 KPI 统计格：Telemetry/Vehicle/RTT/Packet Loss/Pending ACK/Clock Sync + 注释）与 Board/Runtime 平台元数据（Target/Profile/Primary Link/Firmware/Recorder/Clock Sync 六项 KPI + 注释）。第三行三卡：FMT Runtime（固件构建标签标题、live/stale 胶囊、摘要句、带 freshness 胶囊的运行时指标小卡如 uptime/CPU/tick rate、注释）、Transport Paths（每条链路一张小卡：链路名、传输类型如 UDP/WiFi、Serial/Radio、TCP/QEMU、端点与波特率、connected/standby/shell bridge 状态胶囊、RSSI 详情文字）、Command Routing（Primary write route/Resolved endpoint/Shell bridge/ACK queue 四项 KPI + 回退链注释）。底行两卡：Sensors 真值注释卡与 Recovery Playbook（状态胶囊 + Primary Link/State/Reconnect/Shell Bridge 四 KPI + 恢复步骤注释）。全页无按钮、无表格、无图表，元素为面板卡、KPI 统计格、状态胶囊（绿/黄/蓝）与标题+正文的注释条。

### Midjourney

```
Premium desktop ground control station app UI for a VTOL drone, dark avionics theme, Apple-inspired minimal calm precise design, diagnostics system-health dashboard screen, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels and #161D27 elevated cards, 1px white 8% hairline borders, 12px rounded corners, soft diffused shadows, generous negative space, page of stacked card grids no charts no map, top row large "System Health" card with big thin "healthy" title and green status pill plus four small truth-metric tiles labeled LATENCY CPU MEMORY STORAGE each with tiny live/derived/unsupported source chip large thin numeral and one-line caption, beside it a "Failsafe Watch" notes card with title-and-body note rows, second row "Runtime Integrity" card with green pill and six-cell KPI stat grid (Telemetry, Vehicle, RTT ms, Packet Loss %, Pending ACK, Clock Sync) plus a "Board / Runtime" metadata card with six KPI cells (Target, Profile, Primary Link, Firmware, Recorder, Clock Sync), third row "FMT Runtime" card with monospace firmware build tag heading cyan live chip and small freshness-tagged metric tiles for uptime CPU tick-rate, a "Transport Paths" card containing four small link route cards (WiFi UDP, Telemetry Radio serial, USB serial, QEMU TCP) each with endpoint text and connected/standby/shell-bridge status pill, and a "Command Routing" card with four KPIs and fallback-chain note, bottom row "Sensors" notes card and "Recovery Playbook" card with status pill four KPIs and recovery-step notes, small uppercase letter-spaced slate-gray #94A3B8 labels, large thin SF-Pro-style numerals, monospace technical values, single cyan #22D3EE accent used sparingly, semantic green #22C55E amber #F59E0B status pills, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-mode desktop app mockup of a VTOL drone ground control station's Diagnostics page, in a calm Apple-inspired avionics style: deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D/#161D27), 1px faint hairline borders, 12px rounded corners, and generous spacing. The screen is a grid of cards with no charts or maps: a large "System Health" card showing a big thin "healthy" headline, a green estimator status pill, and four small metric tiles (Latency, CPU, Memory, Storage) each tagged with a tiny live/derived/unsupported source chip; beside it a "Failsafe Watch" notes card. Below sit "Runtime Integrity" and "Board / Runtime" cards each with a six-cell KPI grid (values like RTT 42 ms, Packet Loss 0.3%, Firmware, Recorder), then a row with an "FMT Runtime" card showing a monospace firmware build tag and freshness-tagged uptime/CPU/tick-rate tiles, a "Transport Paths" card listing four link-route mini cards (WiFi UDP, telemetry radio, USB serial, QEMU TCP) with connected/standby status pills, and a "Command Routing" KPI card; the bottom row holds "Sensors" and "Recovery Playbook" note cards. Typography uses small uppercase slate-gray labels, large thin numerals, and monospace technical values, with a single cyan accent and green/amber semantic pills — dense but uncluttered, engineering-grade, Figma-quality UI.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, blurry, lowres, low quality, watermark, logo, signature, text artifacts, gibberish text, skeuomorphism, glossy 3d, cluttered, messy layout, bright colors, rainbow palette, light theme, white background, hand drawn, sketch, cartoon, illustration style, charts, line graphs, pie charts, world map, mobile phone UI, oversaturated neon glow, lens flare, noise, jpeg artifacts, distorted grid, overlapping panels
```

**备注**：重点看：这是一个"纯卡片 + KPI 格 + 状态胶囊 + 注释条"的诊断页，全页没有任何图表、地图、表格或按钮——生图最容易跑偏的就是模型自作主张加折线图/仪表盘圆环/地图，负向词里已压制但仍需人工筛选。第二个易跑偏点：真值来源胶囊（live/derived/unsupported）是本页的设计特色，希望在 System Health 的四个小指标卡上体现出小标签层级；若生成结果丢失可在提示词中加强 "tiny source-tag chips on each metric tile"。第三：状态胶囊颜色应克制——大面积仍是深灰蓝，绿/黄仅出现在小胶囊上，青色仅点缀；若整图偏彩需要重roll。布局为 2+2+3+2 四行卡片网格，Midjourney 未必精确还原行数，重点保证"多行卡片网格、左上大健康卡"的整体骨架即可。

---

## RC / Actuator 遥控与舵机

**界面内容（来自代码）**：页面顶部在无新鲜遥测时显示"Monitor only"横幅；随后是两卡头部区：左侧 "RC Input / Operator Command Surface" 卡带链路健康状态胶囊和 4 格 KPI（Input Mode、Mixer、Outputs、Safety Gate），右侧 "Safety / Live Interlocks" 卡列出 Arm state、命令源、写入纪律、Virtual RC 可用性等安全提示条。第二行为诊断区：左侧 "Signal Quality / RC Link Diagnostic Summary" 卡含 7 项统计（Link、Mode、Neutral、Hot Inputs、Peak Input、Safety、Outputs）加说明文字与状态胶囊；右侧 "Bus Health" 卡显示 MAIN 和 AUX 两块总线小卡，各含 Active/Limited/Standby/Peak/Avg 指标及受限输出的警告标签。第三行左右两列分别是 "RC Channels" 和 "Actuator Outputs" 通道卡堆栈，每张通道卡有名称、来源/总线标签、原始值 code 数字、水平填充条和 Norm/Trim 或状态元信息。底部是 "Virtual RC / Capability-Gated Manual Control" 面板：含 stream 状态胶囊、固件仲裁（Physical RC 优先权）提示卡、生命周期状态卡、Roll/Pitch/Yaw/Throttle 四个滑杆、Start Stream 主按钮与 Center 幽灵按钮、以及 Rate/Last sent/Last stop 元数据行。

### Midjourney

```
Premium desktop ground control station app UI for VTOL drone, RC and actuator control page, dark avionics theme, Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with frosted-glass panels #10151D and elevated cards #161D27, 1px hairline borders white 8% opacity, 12px rounded corners, soft diffused shadows, generous negative space :: top row two frosted cards - left "RC INPUT" card with cyan healthy-link status pill and 4-cell KPI grid showing thin large numerals for input mode, mixer, outputs enabled, safety gate; right "SAFETY" card with stacked interlock note rows :: second row - left "SIGNAL QUALITY" diagnostics card with 7 small stat tiles and green status chip; right "BUS HEALTH" card with two mini cards MAIN and AUX each showing active limited standby counts and small amber warning tags :: third row two tall columns of channel cards - left "RC CHANNELS" list of pilot input channels each with label, monospace raw value, thin horizontal cyan fill bar, norm and trim microcopy; right "ACTUATOR OUTPUTS" list with bus and function labels, green fill bars, status text :: bottom wide "VIRTUAL RC" manual control panel with stream state chips, firmware arbitration notice strip, four horizontal sliders labeled Roll Pitch Yaw Throttle with monospace values, cyan primary "Start Stream" button and ghost "Center" button, small metadata row Rate Hz last sent :: single cyan accent #22D3EE, semantic green #22C55E amber #F59E0B red #EF4444, SF Pro style typography, uppercase letter-spaced slate-gray labels #94A3B8, monospace technical values, engineering-grade clarity, high information density yet uncluttered, pixel-perfect Figma Dribbble product UI mockup, full desktop window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-themed desktop ground control station UI mockup for a VTOL drone, showing the RC and actuator page in an Apple-inspired minimal avionics style: deep graphite-navy background (#0A0E14) with frosted-glass panels, hairline borders, 12px rounded corners, and a single cyan accent (#22D3EE). The layout stacks four rows: a top pair of cards ("RC Input" with a four-cell KPI grid and a green link-status pill, and "Safety" with stacked interlock notes), a diagnostics row ("Signal Quality" with seven small stat tiles, and "Bus Health" with MAIN and AUX bus mini-cards showing active/limited/standby counts and amber warning tags), then two tall columns of channel cards — RC channels on the left and actuator outputs on the right, each card with a label, monospace value, and a thin horizontal cyan or green fill bar. At the bottom, a wide "Virtual RC" manual-control panel contains stream-state chips, a firmware-arbitration notice, four horizontal sliders labeled Roll, Pitch, Yaw and Throttle with monospace readouts, a cyan "Start Stream" primary button, a ghost "Center" button, and a small metadata row. Typography uses large thin numerals, small uppercase slate-gray labels, and monospace technical values — calm, spacious, engineering-grade, Dribbble-quality product design.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, photorealistic, 3d render, blurry, lowres, low quality, watermark, signature, logo, text artifacts, gibberish text, distorted letters, skeuomorphism, glossy plastic, heavy gradients, neon glow overload, rainbow colors, cluttered layout, overlapping elements, mobile phone screen, hand, person, cockpit photo, light theme, white background, sketch, cartoon, jpeg artifacts, frame border, tilted perspective
```

**备注**：重点看四段式纵向布局：顶部双卡（RC Input KPI + Safety 互锁提示）、诊断行（Signal Quality 统计 + MAIN/AUX 总线健康小卡）、中部左右两列带水平填充条的通道卡（RC 通道 vs 舵机输出），以及底部 Virtual RC 面板（四个滑杆 + Start Stream/Center 按钮 + 仲裁提示条）。这是本页最有辨识度的元素：一排排细长的通道进度条和底部滑杆区。容易跑偏的点：(1) 生图工具易把通道条画成摇杆/圆形仪表——本页没有任何摇杆或圆盘仪表，全是水平条和滑杆；(2) 没有地图、没有姿态球、没有曲线图表，出现即为跑偏；(3) 注意保持单一青色点缀，避免多彩仪表盘风；(4) 文字必然乱码，仅取版式感，落地时以真实文案替换；(5) MAIN/AUX 总线卡的 amber 警告标签是唯一暖色点，别让整图偏黄。

---

## VTOL 过渡控制

**界面内容（来自代码）**：页面上部是双卡片网格：左侧大卡「VTOL Coordination」，标题显示当前/目标 VTOL 模式，右上有 idle/warn 状态胶囊；内含 7 个真值指标小卡（Current Mode、Target Mode、Airspeed、Pusher、Transition Gate、Firmware Support、Transition Progress），每个小卡有 live/derived/unsupported 数据来源胶囊、大号数值和一行说明文字；其下是「Operator override armed」复选开关、一行门控提示文字、两个操作按钮（Transition to Fixwing 高亮主按钮、Retransition to Multicopter 幽灵按钮），以及命令反馈条（成功/失败/等待状态，含时间戳）。上部右侧是「Key Tuning Surface」笔记卡，说明参数调优暂不支持。下部为两列布局：「Transition Checklist」和「Coordination Notes (FMS / Control / Mixer)」两张卡，均为标题+段落式的笔记堆叠，无图表、无地图、无表格。

### Midjourney

```
Premium desktop ground control station app UI, VTOL transition control page for a drone, dark avionics theme with Apple-inspired minimal design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels and #161D27 elevated cards, 1px hairline white 8% borders, 12px rounded corners, soft diffused shadows, generous negative space, top area split into large left panel "VTOL COORDINATION" with small uppercase letter-spaced slate-gray label #94A3B8, title showing current and target VTOL mode, small amber status pill "transition idle" at top right, inside a grid of seven compact metric tiles: Current Mode, Target Mode, Airspeed 18.4 m/s, Pusher throttle, Transition Gate, Firmware Support, Transition Progress, each tile with large thin SF-Pro-style numeral, tiny source badge pill labeled LIVE in cyan #22D3EE or DERIVED in slate or UNSUPPORTED in muted gray, one-line caption text below, beneath the grid a toggle checkbox row "Operator override armed" with a hint sentence, then two action buttons side by side: cyan-outlined primary ghost button "Transition to Fixwing" and neutral ghost button "Retransition to Multicopter", below them a slim green success feedback strip with timestamp, top right smaller panel "KEY TUNING SURFACE" containing stacked note entries with bold titles and muted body text, bottom half two equal note panels "TRANSITION CHECKLIST" and "COORDINATION NOTES FMS / CONTROL / MIXER" with stacked text notes, single cyan accent used sparingly, semantic green #22C55E amber #F59E0B red #EF4444 status colors, monospace type for technical values, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble-quality product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-mode desktop UI mockup of a VTOL drone ground control station's transition control page, in a premium Apple-inspired avionics style: deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D), 1px hairline borders, 12px rounded corners and generous spacing. The upper-left panel titled "VTOL Coordination" shows a status pill (amber "transition idle"), a grid of seven small metric tiles — Current Mode, Target Mode, Airspeed, Pusher, Transition Gate, Firmware Support, Transition Progress — each with a large thin numeral or value, a tiny cyan "LIVE" or gray "DERIVED"/"UNSUPPORTED" source badge, and a one-line caption; below the grid sit an "Operator override armed" toggle with a hint sentence, two ghost buttons ("Transition to Fixwing" in cyan outline, "Retransition to Multicopter" neutral), and a slim green command-feedback strip with a timestamp. The upper-right is a smaller "Key Tuning Surface" card of stacked text notes, and the bottom half holds two equal note panels, "Transition Checklist" and "Coordination Notes (FMS / Control / Mixer)", each a stack of bold note titles with muted body text; a single cyan accent (#22D3EE), slate-gray uppercase labels, monospace technical values, high information density with engineering-grade clarity, rendered as a Figma-quality full desktop app window in 16:10.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, realistic cockpit, 3D render, skeuomorphism, glossy plastic, blurry, lowres, jpeg artifacts, watermark, signature, logo, garbled text, unreadable gibberish text, cluttered layout, rainbow colors, oversaturated, neon glow overload, light theme, white background, mobile phone UI, hand-drawn, sketch, cartoon, illustration style, map, world map, video game HUD, sci-fi hologram, lens flare, gradients everywhere, drop shadows too heavy, borders too thick
```

**备注**：重点看：左上大卡内 7 个指标小卡的「数据来源胶囊」（LIVE 青色 / DERIVED 灰 / UNSUPPORTED 暗灰）是这个页面的设计灵魂——它是一个「真值分级」界面，务必在提示词渲染中保留。容易跑偏的点：1) 生图工具常会擅自加地图、姿态仪、3D 飞机模型——这个页面完全没有图表和地图，只有指标卡+按钮+文字笔记，负向词里已排除 map/HUD；2) 页面下半部是纯文字笔记卡，AI 容易把它画成表格或图表，可在生成后检查；3) 青色只做点缀（LIVE 徽章和主按钮描边），若整图大面积发青说明跑偏；4) 只有两个操作按钮和一个复选开关，不要出现滑杆或摇杆控件。

---

## Settings 链路与偏好设置

**界面内容（来自代码）**：页面为多行卡片式布局。顶部两张并排卡片：左侧 "Workspace Profile" 显示当前会话配置名（如 sieon-s1-gcs）与主题胶囊，含 Theme / Logging / Links / Session 四格 KPI，以及 Cycle Theme、Cycle Log Policy、Cycle Profile、Cycle Shell Bridge 四个按钮；右侧 "Transport Recovery" 卡片显示遥测会话状态（nominal/idle 等）、状态胶囊、Session / Primary Link / Retry / Delay 四格指标和三条注释（失败原因、恢复策略、建议）。中间一行两卡：左 "Configured Links" 列出各链路条目（CUAV WLink WiFi、遥测电台、USB 直连等），激活链路带绿色 Active 胶囊和 Connect/Disconnect 按钮，其余为 Activate 按钮；右 "Operator Defaults" 是设置条目列表（Auto Reconnect、Reconnect Delay、Reconnect Attempts、Shell Bridge、Theme、Log Policy 等），每条带分类、值和 Cycle/Enable 按钮。第三行左卡 "Transport Profiles / Live Link Endpoints" 含六个文本输入框（CUAV WLink Endpoint、Telemetry Radio Port/Baud、USB FC Port/Baud、QEMU/TCP Endpoint）加三条说明注释；右卡 "Link Coverage" 为 WiFi/Radio/USB/Simulation 四格统计加注释。底部整宽 "Map Engine" 卡片：地图源模式胶囊（Online Streets/Custom Style/Offline Tiles）、Cycle Source 按钮、Custom Style URL 和 Offline Tile URL 两个输入框及离线地图注释。页面无地图画面、无图表，全部为表单、列表、KPI 网格与注释块。

### Midjourney

```
Premium desktop ground control station settings page UI for a VTOL drone, dark avionics theme, Apple-inspired minimal calm precise design, deep graphite-navy layered background #0A0E14 with #10151D frosted-glass panels and #161D27 elevated cards, 1px white 8% hairline borders, 12px rounded corners, soft diffused shadows, generous negative space, top row two cards side by side: left "Workspace Profile" card with profile name heading, cyan info chip, 2x2 KPI grid showing Theme Logging Links Session values in thin SF-Pro-style numerals with small uppercase letter-spaced slate-gray #94A3B8 labels, row of four subtle ghost buttons below, right "Transport Recovery" card with green #22C55E status chip "connected", 2x2 metric grid Session / Primary Link / Retry 0-3 / Delay 3s, stacked note rows, middle row two cards: left "Configured Links" list of three link rows CUAV WLink WiFi, Telemetry Radio, USB Flight Controller, active row with green Active pill and Disconnect button, others with Activate buttons, right "Operator Defaults" settings list rows each with name, description, category tag, monospace value and small Cycle button, third row: left "Live Link Endpoints" card with six labeled text input fields showing monospace values 0.0.0.0:14550, /dev/tty.usbserial-telemetry, 57600, 921600, 127.0.0.1:5760, right "Link Coverage" card with 2x2 stat grid WiFi Radio USB Simulation plus note stack, bottom full-width "Map Engine" card with source-mode cyan chip "Online Streets", Cycle Source button, two URL input fields, single cyan accent #22D3EE used sparingly for active states, high information density yet uncluttered, engineering-grade clarity, pixel-perfect Figma Dribbble-quality product UI mockup, full desktop app window --ar 16:10 --v 6
```

### 通用版（DALL-E / 即梦 / 可灵）

```
A pixel-perfect dark-themed desktop settings page for a VTOL drone ground control station, styled like a premium Apple-inspired avionics app on a deep graphite-navy background (#0A0E14) with frosted-glass panels (#10151D), hairline borders, 12px rounded corners and generous spacing. The page is a stack of card rows: a top row with a "Workspace Profile" card (profile name, theme chip, a 2x2 KPI grid for Theme/Logging/Links/Session, and four small ghost buttons) beside a "Transport Recovery" card (green "connected" status pill, a 2x2 metric grid for Session/Primary Link/Retry/Delay, and stacked advisory notes); a middle row with a "Configured Links" list (CUAV WLink WiFi, Telemetry Radio, USB Flight Controller rows — the active one showing a green Active pill and a Disconnect button) beside an "Operator Defaults" list of setting rows with category tags, monospace values and small Cycle buttons. Below, a "Live Link Endpoints" card holds six labeled text inputs with monospace values like 0.0.0.0:14550 and /dev/tty.usbserial-telemetry, next to a "Link Coverage" 2x2 stat card, and a full-width "Map Engine" card at the bottom with an "Online Streets" cyan chip, a Cycle Source button and two URL input fields. Typography uses thin SF Pro-like numerals, small uppercase slate-gray labels, and a single cyan accent (#22D3EE) used sparingly; the result should look like a Figma/Dribbble-quality product mockup of a full desktop app window in 16:10.
```

### Negative Prompt（Stable Diffusion）

```
photo, photograph, realistic photography, blurry, lowres, low quality, jpeg artifacts, watermark, signature, logo, text artifacts, gibberish text, distorted UI, skeuomorphism, glossy 3D icons, neon glow overload, rainbow colors, oversaturated, cluttered layout, overlapping panels, hand drawn, sketch, cartoon, mobile phone UI, light theme, white background, map imagery, 3D render, game HUD, sci-fi hologram, lens flare, noise, grain
```

**备注**：这张图的重点是"纯设置表单页"的秩序感：多行卡片栅格（顶部 2 卡 KPI、中部 2 卡列表、第三行输入表单+统计、底部整宽 Map Engine 卡），以及三类组件的层级——KPI 网格、带按钮的列表行、带 monospace 值的文本输入框。生成时容易跑偏的点：(1) 生图模型很爱在设置页里塞进地图或姿态仪表——本页没有任何地图/图表，负向词已加 map imagery，Midjourney 版可留意；(2) 绿色胶囊只出现在 Active 链路和 connected 状态处，青色 accent 仅用于 info 芯片和焦点态，若整页发蓝发青即为跑偏；(3) 界面内文字（如 0.0.0.0:14550、/dev/tty.usbserial-telemetry）大概率会被渲染成乱码，作为氛围效果图可接受，如需可读文字需后期用 Figma 重排；(4) 注意保持左侧无导航栏——本页组件本身不含侧边栏，若整套图其他页有统一侧栏（9 个导航图标），可在提示词前部手动补一句 "left sidebar with navigation icons" 以保持整套一致。

---
