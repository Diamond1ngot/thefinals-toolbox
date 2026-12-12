# THE FINALS Toolbox

<p align="center">
  <strong>An offline-first, red-and-white companion app &amp; Android APK for <em>THE FINALS</em></strong><br>
  <strong>一款专为《THE FINALS》打造的离线优先红白主题战术工具箱（支持 Web / PWA / Android APK）</strong>
</p>

<p align="center">
  <a href="#中文介绍">中文介绍</a> ·
  <a href="#english-documentation">English Documentation</a>
</p>

---

<a id="中文介绍"></a>

## 中文介绍

**THE FINALS Toolbox** 是一款面向《THE FINALS》玩家的跨端战术伴侣应用，采用游戏标志性的 **红（`#E8112D`）白斜切几何视觉风格**，内置离线字体与音视频资源，以**零前端构建依赖（Vanilla HTML / CSS / JS）+ Capacitor 6** 实现，既可在浏览器中直接离线打开，也可一键打包为原生 Android APK。

### 版本区别（Releases）

本项目在 GitHub Releases 中同时提供两个可直接安装的 Android APK 版本：

| 版本 | 文件名 | 核心差异 | 适用人群 |
| :--- | :--- | :--- | :--- |
| **v1.0** | `thefinals-toolbox-v1.0.apk` | **纯本地离线版（不含视觉 AI）**：包含红白主题、随机抽取器、战术笔记本（打字/涂鸦）、偷取音效与 6 秒练习器、Data 统计与 S12 图鉴，以及手动录入的对局记录（含模式联动地图选择）。完全离线零联网请求。 | 只需要纯离线工具箱、不打算配置视觉模型 API Key 的玩家 |
| **v1.1**（最新） | `thefinals-toolbox-v1.1.apk` | **在 v1.0 全部功能基础上新增「纯视觉 AI 拍照识图导入战绩」**：支持调用相机拍照或相册选图自动识别游戏结算面板并回填模式、地图、K/R/D 与提现金额；支持 Google Gemini / 智谱 GLM-4V / 通义千问 Qwen-VL / 硅基流动（默认 `Qwen/Qwen3-VL-32B-Instruct`）/ OpenAI / 自定义接口，并新增相机权限、高清晰度预处理及 `CapacitorHttp` 免跨域支持。 | 希望用手机直接拍结算界面自动录入战绩的玩家 |

---

### 核心功能

1. **四大主标签页（`HOME` / `TOOLS` / `DATA` / `OPTIONS`）**
   - **Home**：快速入口面板、关键统计卡片（策略总数 / 最佳偷取误差）、以及 **My Strategy** 战术列表。支持两行预览、超长文本与草图折叠展开（More / Less）、随时编辑与带动画删除。
   - **Tools**：三大横向大色块功能入口（紫 / 蓝 / 黄）与定制矢量图标：
     - **Weapon & Mode Randomizer（武器与模式随机抽取，紫色）**：全屏内嵌式随机轮盘，提供模式与全武器池随机抽选、Web Audio 合成音效与马达震动反馈。
     - **Strategy Notebook（战术笔记本，蓝色）**：点击弹出 **Choose Strategy Type** 四色分类面板（`Attack & Steal` 紫 / `Defend` 黄 / `Eliminate` 红 / `Others` 蓝）；进入后支持 **TYPE（多色画笔富文本输入）** 与 **DRAW（多色画笔自由涂鸦、三档笔粗、橡皮擦、撤销、清空）**，并带未保存草稿自动恢复。
     - **Steal SFX & Timer（偷取音效与 6 秒练习器，黄色）**：展示去背处理的透明金库（Cashbox）视觉主体，提供 **Loop SFX**（连续循环播放偷取音效）与 **Hold to Steal**（长按播放同一音频 + 6.00s 环形倒计时进度），按下期间金库随进度渐强摇晃并伴随同步脉冲震动，松手触发长震动并精确计算与目标时间的早/晚误差（支持 `★ PERFECT` 判定）。
   - **Data**：
     - **Match Log（对局记录）**：支持手动录入或 **Vision AI 拍照/相册自动识图导入**，包含 **模式 → 地图动态联动选择**（覆盖 Quick Cash / Cashout / Ranked Cashout 12 图、Team Deathmatch 14 图含独占图、Point Break 6 图、Power Shift 7 图、Solo Showdown 12+ 切割与迷你场地、Practice Range 靶场）、K/R/D 步进器、提现金额快捷键（`+1K / +5K / +10K / +50K`），并自动汇总总场次、综合 K/D、总复活、总提现/均提现/最高提现。
     - **统计与 S12 图鉴**：策略分类分布条、最近 20 次偷取误差柱状图（SVG 动画）、以及 **Season 12 平衡后体型血量与武器池参考**（Light `175 HP` / Medium `250 HP` / Heavy `325 HP`）。
   - **Options**：触觉反馈开关、减弱动画、SFX 音量滑块、偷取目标时长（5s–8s）与完美判定窗口（0.05s–0.20s）、Vision AI 模型配置与连通性测试、以及 JSON 备份导入/导出与数据清理。

---

### 核心原理与技术实现

| 模块 | 设计原理 | 实现方式 |
| :--- | :--- | :--- |
| **零构建跨端架构** | 不引入 Webpack/Vite，保证 `file://` 与原生容器均可毫秒级离线运行 | 纯原生 ES6+ 模块化 JS + CSS 变量 + 内联 SVG Symbol 图标雪碧图；通过 **Capacitor 6** 封装为 Android WebView 原生应用，并配套 `manifest.webmanifest` 与 `sw.js` 支持 PWA 离线缓存。 |
| **资源全内嵌离线化** | 摆脱外链字体与媒体请求，避免在不同设备或断网环境下加载失败 | 使用本地打包的 `GoogleSansFlex.woff2` 与 `SairaCondensed`（700/800/900）；提取源 MP4 容器中的 AAC 音轨为轻量化 `steal.m4a`（约 266 KB），并将去背处理后的 `cashbox.webp` 与音频统一 Base64 内嵌于 `www/js/media.js`；Randomizer 页面以字符串形式内嵌于 `www/js/randomizer.js` 并通过 `iframe.srcdoc` 瞬间渲染。 |
| **音画同步与双端震动** | 实现无延迟音频循环与随倒计时增强的触觉反馈 | **音频引擎（`Sfx`）**：优先使用 Web Audio API 将 Base64 解码为 `AudioBuffer` 实现零缝隙循环与渐变淡出，不支持时自动降级为 Blob URL `<audio>`。<br>**震动与摇晃（`Haptic` + CSS）**：原生 APK 优先调用 `@capacitor/haptics`（分级 `impact` / `vibrate`），浏览器端降级为 `navigator.vibrate`；长按期间每帧更新 CSS 变量 `--amp` 放大 `@keyframes boxShake` 幅度，并周期性下发渐密脉冲震动，到达目标秒数触发强提示，松手触发 500ms 长震动。 |
| **矢量草图与富文本持久化** | 保证草图跨分辨率不失真、重启不丢失、无 XSS 风险 | **矢量笔迹存储**：`canvas` 绘制坐标按画布宽度归一化（`0..1`）以二次贝塞尔曲线平滑采样保存，预览缩略图按包围盒动态重绘；富文本仅通过白名单 DOM 节点清洗器保留换行与安全色值。<br>**双层持久化**：所有策略、对局、计时统计与配置写入 `localStorage` 的同时镜像同步至 Capacitor `Preferences`（Android 原生 `SharedPreferences`），并在冷启动时自动兜底恢复。 |
| **纯视觉战绩拍照识别（零反作弊风险）** | 完全不读取游戏内存或进程，仅通过手机拍照/截图识别结算界面 | **端侧预处理**：Canvas 将照片等比缩放至长边 `1600px`（最小边不低于 `64px`）高质量 JPEG 并启用 `detail: "high"`。<br>**防串列 Prompt 与双语归一化（`TFVision`）**：支持按玩家昵称定位高亮行、严格隔离 `Kills / Assists / Revives / Deaths / Combat Score / $ Cashout`，并对 8 个模式与 16 张地图的中英文别名进行模糊匹配及独占地图反推；不确定字段自动标黄提示人工复核。<br>**多引擎与免跨域**：支持 Google Gemini、智谱 GLM-4V、通义千问 Qwen-VL、硅基流动（默认 `Qwen/Qwen3-VL-32B-Instruct`）、OpenAI 及自定义接口；在 Android 端自动走 `CapacitorHttp` 绕过 WebView CORS 限制，API Key 仅存本地且导出备份时自动剥离。 |
| **Android 全面屏与异形屏适配** | 解决高屏占比/挖孔屏/大圆角新机的顶部黑条与边缘裁切问题 | 在 `MainActivity.java` 启用 Edge-to-Edge（`WindowCompat.setDecorFitsSystemWindows(window, false)`）、`LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` 与透明系统栏，以 `#E8112D` 填充底色并禁用系统强加的半透明蒙层；动态读取 `systemBars + displayCutout + ime` 与 Android 12+ `RoundedCorner` 半径作为内容内边距，并锁定 `WebView.setTextZoom(100)` 与 `android:max_aspect="2.8"`，配合 CSS `clamp()` 与 360px 窄屏媒体查询保证全机型完整显示。 |

---

### 目录结构

```text
thefinals-toolbox/
├── package.json                 # Capacitor 依赖与打包脚本
├── capacitor.config.json        # Capacitor 应用配置 (com.thefinals.toolbox)
├── www/                         # Web 与 APK 共用前端源码
│   ├── index.html               # 应用主壳、四栏视图与二级页面 DOM
│   ├── randomizer.html          # 原始 Randomizer HTML 备份
│   ├── manifest.webmanifest     # PWA 清单文件
│   ├── sw.js                    # Service Worker 离线缓存
│   ├── css/style.css            # 红白主题样式、切角卡片、动效与窄屏适配
│   ├── js/
│   │   ├── app.js               # 核心状态机、路由栈、笔记本、计时器、对局与设置逻辑
│   │   ├── media.js             # 内嵌 Base64 透明金库图与偷取音效
│   │   ├── randomizer.js        # 内嵌 Randomizer 页面字符串 (iframe srcdoc)
│   │   └── vision.js            # Vision AI 拍照识别、图像预处理与中英别名归一化
│   ├── fonts/                   # 离线 Google Sans Flex 与 Saira Condensed 字体
│   └── assets/                  # icon.svg / cashbox.webp / steal.m4a
└── android/                     # Capacitor 生成的 Android 原生工程
    └── app/src/main/
        ├── AndroidManifest.xml  # CAMERA / VIBRATE / INTERNET 权限与全面屏配置
        ├── java/.../MainActivity.java  # Edge-to-Edge、安全区、圆角与缩放锁实现
        └── res/                 # 全分辨率自适应桌面图标 (mipmap-*) 与红底启动主题
```

---

### 本地运行与导出 Android APK

#### 1. 本地浏览器体验
- 直接用现代浏览器打开 `www/index.html` 即可离线体验全部本地功能（如需启用 Service Worker 或在电脑端调试相机/网络请求，可运行本地服务）：
  ```bash
  python -m http.server 8080 -d www
  ```
  浏览器访问 `http://localhost:8080`。

#### 2. 导出 Android APK
前置依赖：**Node.js (v18+)** 与 **Android Studio**（含 Android SDK & JDK 17）。

```bash
# 1. 安装 Capacitor 依赖
npm install

# 2. 首次生成 android 工程（若目录已存在可跳过）
npx cap add android

# 3. 同步 www/ 前端资源与原生插件到 Android 工程
npx cap sync android

# 4. 打开 Android Studio 构建 APK
npx cap open android
```
- 在 Android Studio 中选择 **Build → Build Bundle(s) / APK(s) → Build APK(s)** 生成测试版（`android/app/build/outputs/apk/debug/app-debug.apk`），或选择 **Generate Signed App Bundle / APK...** 导出签名正式版。
- 命令行直接构建 Debug APK：
  ```bash
  cd android
  .\gradlew assembleDebug
  ```

---

<a id="english-documentation"></a>

## English Documentation

**THE FINALS Toolbox** is an offline-first, red-and-white companion web app and Android APK for **THE FINALS**. Built with **zero-bundler Vanilla HTML/CSS/JS** and packaged via **Capacitor 6**, it runs instantaneously from local files in any browser and compiles cleanly into a native Android application.

### Version Comparison (Releases)

Two pre-built Android APKs are provided in **GitHub Releases**:

| Version | File | Differences | Best For |
| :--- | :--- | :--- | :--- |
| **v1.0** | `thefinals-toolbox-v1.0.apk` | **100% Offline Edition (No Vision AI)**: Includes the full red/white UI, Weapon & Mode Randomizer, Strategy Notebook (colored typing & sketching), Steal SFX & 6s Timer with dynamic haptics, S12 Class/Weapon Data, and manual Match Log with mode-linked maps. Makes zero network requests. | Players who want a strictly offline companion app with no API key setup |
| **v1.1** (Latest) | `thefinals-toolbox-v1.1.apk` | **Adds Vision AI Scoreboard Photo Scanner on top of v1.0**: Take a photo or pick a screenshot to auto-extract Mode, Map, Kills, Revives, Deaths, and Cashout `$`. Supports Google Gemini, Zhipu GLM-4V, Qwen-VL, SiliconFlow (`Qwen/Qwen3-VL-32B-Instruct`), OpenAI, and custom endpoints, with camera permissions, high-res preprocessing, and CORS-free `CapacitorHttp`. | Players who want one-tap photo import after matches |

---

### Key Features

1. **4-Tab Navigation (`HOME` / `TOOLS` / `DATA` / `OPTIONS`)**
   - **Home**: Quick-launch tiles, live summary counters (saved strategies & best steal gap), and the **My Strategy** board with 2-line previews, smooth expand/collapse (`More` / `Less`), inline sketch thumbnails, edit, and animated delete.
   - **Tools**: Full-width slanted color-block launchers with custom vector icons:
     - **Weapon & Mode Randomizer (Purple)**: Embedded secondary page hosting the custom randomizer with synthesized Web Audio ticks/fanfare and haptic patterns.
     - **Strategy Notebook (Blue)**: Opens the **Choose Strategy Type** sheet (`Attack & Steal` / Purple, `Defend` / Yellow, `Eliminate` / Red, `Others` / Blue). Features dual **TYPE** (multi-color rich text) and **DRAW** (multi-color freehand canvas with 3 brush sizes, eraser, undo, and clear) modes, plus crash-safe draft recovery.
     - **Steal SFX & Timer (Yellow)**: Centers on a background-removed isometric Cashbox with **Loop SFX** (gapless audio loop) and **Hold to Steal** (press & hold to play the same audio + 6.00s radial countdown ring). While active, the Cashbox shakes with escalating amplitude and synchronized pulsed haptics, triggering a 500 ms vibration on release and displaying the exact timing offset (`EARLY` / `LATE` / `★ PERFECT`).
   - **Data**:
     - **Match Log**: Manual entry and **Vision AI Photo/Gallery Scoreboard Scanner**, with **mode-linked dynamic map selection** (`Quick Cash / Cashout / Ranked Cashout`: 12 maps; `Team Deathmatch`: 14 maps incl. exclusives; `Point Break`: 6 maps; `Power Shift`: 7 maps; `Solo Showdown`: 12+ cut zones & mini-mode arena; `Practice Range`), K/R/D steppers, quick cashout presets (`+1K`–`+50K`), and aggregated career metrics (matches, K/D, revives, total/avg/best cashout).
     - **Analytics & S12 Reference**: Strategy distribution bars, animated SVG chart of the last 20 steal attempts, and **Season 12** Contestant Class HP (`Light 175 HP` / `Medium 250 HP` / `Heavy 325 HP`) & weapon pool reference.
   - **Options**: Haptic toggle, reduce-motion mode, SFX volume slider, customizable steal target time (`5s–8s`) & perfect window (`0.05s–0.20s`), Vision AI provider setup & connection tester, and JSON backup import/export.

---

### Architecture & Implementation Details

| Layer | Design Principle | Implementation |
| :--- | :--- | :--- |
| **Zero-Build Hybrid Shell** | Eliminate bundler complexity and ensure instant startup offline | Pure ES6+ IIFE architecture (`www/js/app.js`) paired with custom CSS clip-path geometry, spring transitions, and an inline SVG `<symbol>` sprite sheet. Wrapped by **Capacitor 6** (`@capacitor/app`, `haptics`, `preferences`, `splash-screen`, `status-bar`) with PWA fallback (`manifest.webmanifest` + `sw.js`). |
| **Self-Contained Offline Assets** | Guarantee zero missing fonts, images, or audio across all devices without downloads | Bundles local `GoogleSansFlex.woff2` and `SairaCondensed` (`700/800/900`). Extracts the AAC track into `steal.m4a` (~266 KB) and embeds both `cashbox.webp` and the audio as Base64 inside `www/js/media.js`. Embeds the randomizer document in `www/js/randomizer.js` and mounts it via `iframe.srcdoc` to prevent `file://` loading hangs. |
| **Audio & Dynamic Haptic Rumble** | Synchronize visual shake intensity with physical motor feedback | **Audio (`Sfx`)**: Decodes Base64 into a Web Audio `AudioBuffer` for seamless looping and linear gain fade-out, falling back to a Blob URL `<audio>` element.<br>**Haptics (`Haptic`)**: Routes through Capacitor `Haptics` on Android and `navigator.vibrate` on Web. During **Hold to Steal**, `requestAnimationFrame` updates `--amp` on `@keyframes boxShake` while `rumbleStart()` dispatches progressively tighter haptic pulses, culminating in a target-mark alert and a 500 ms release vibration. |
| **Normalized Vector Sketches & Dual Persistence** | Resolution-independent drawings and reliable cross-restart storage | Canvas strokes are stored as width-normalized (`0..1`) quadratic Bézier point arrays and cropped dynamically via bounding-box calculation for Home card previews. Typed notes pass through a strict DOM sanitizer allowing only line breaks and safe pen colors. Data persists to `localStorage` and mirrors asynchronously to Android `SharedPreferences` via Capacitor `Preferences`. |
| **Pure-Vision Scoreboard Scanner (Anti-Cheat Safe)** | Extract match stats across PC/Console without touching game memory or processes | **Preprocessing**: Scales photos via HTML5 Canvas to `≤ 1600px` max side (`≥ 64px` min side for VLM compatibility) at high JPEG quality.<br>**Prompting & Normalization (`TFVision`)**: Locates the user's row by in-game name or highlight cues, isolates Kills/Revives/Deaths/`$` Cashout from Assists and combat scores, and normalizes EN/CN mode & map aliases (including exclusive-map mode inference). Highlights uncertain fields in yellow for quick verification.<br>**Transport & Privacy**: Supports Gemini, Zhipu GLM-4V, Qwen-VL, SiliconFlow (`Qwen/Qwen3-VL-32B-Instruct`), OpenAI, and custom OpenAI-compatible endpoints. Uses native `CapacitorHttp` on Android to bypass CORS; API keys stay strictly on-device and are excluded from JSON backups. |
| **Android Edge-to-Edge & Display Cutout Fit** | Prevent black status bars and clipped UI on modern notch/rounded-corner phones | `MainActivity.java` enables `WindowCompat.setDecorFitsSystemWindows(false)`, `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS`, transparent system bars over `#E8112D`, and disables system contrast scrims. Applies `systemBars + displayCutout + ime` and Android 12+ `RoundedCorner` safe insets as container padding, locks `WebView.setTextZoom(100)`, sets `android:max_aspect="2.8"`, and pairs with fluid CSS `clamp()` rules verified down to `360px` width. |

---

### Local Preview & Android APK Export

1. **Preview Locally**: Open `www/index.html` directly in a browser, or serve locally:
   ```bash
   python -m http.server 8080 -d www
   ```
2. **Build Android APK** (requires **Node.js v18+** and **Android Studio**):
   ```bash
   npm install
   npx cap add android     # first time only
   npx cap sync android
   npx cap open android    # Build -> Build Bundle(s) / APK(s) -> Build APK(s)
   ```
   Or build directly via Gradle CLI:
   ```bash
   cd android
   .\gradlew assembleDebug
   ```

---

### Disclaimer / 免责声明

- Fan-made companion app for *THE FINALS*. Not affiliated with or endorsed by Embark Studios.
- Match photo scanning uses purely external screen photos/screenshots via user-configured Vision AI keys and never hooks, reads, or modifies any game files or memory.
