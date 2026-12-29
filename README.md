# PDFQuiz

将电子版 PDF 或 Word（`.docx` / `.doc`）题库导入为离线刷题题库的移动端应用，支持 Web 浏览器与 Android（Capacitor）。

## 主要功能

- **多格式导入**：支持 `.pdf`、`.docx`、`.doc` 新建题库或追加到已有题库（自动去重）。
- **双模式解析**：
  - **本地免 API（默认）**：内置分栏识别（兼容 1/2/3 栏排版），直接解析规整题库（单选 / 多选 / 判断 / 共用题干 / 共用备选答案）。
  - **AI 智能解析**：支持配置 DeepSeek 或其他 OpenAI 兼容接口，分批并发解析并自动重试。
- **刷题体验**：
  - 题库总览页支持按 **斩题**、**题型**、**分类**、**模式（练习 / 背题）** 筛选，5 列圆形题号网格直观展示对/错/未做状态。
  - 共用题干案例题采用上下分屏布局，支持折叠、调高与左右滑动切换小题。
  - 支持原 PDF 页面全屏预览核对（缩放、翻页）、错题本、收藏、已斩题目管理、全局搜索、学习统计与断点续刷。
  - 判题后可按需调用 AI 生成解析并缓存在本地 IndexedDB。

## 本地运行

```bash
npm install
npm run dev
```

生产构建：

```bash
npm run build
```

## Android APK 构建（GitHub Actions）

仓库内置 `.github/workflows/build-apk.yml`，无需本地配置 Android Studio：

1. 在 GitHub 仓库 `Actions` 页面运行 **Build Android Debug APK**（推送至 `main` 也会自动触发）。
2. 构建完成后在页面底部 **Artifacts** 下载 `PDFQuiz-debug-apk` 并解压安装。
3. （可选）如需在打包时预置 API 默认配置，可在仓库 `Settings → Secrets and variables → Actions` 中添加：
   - `DEEPSEEK_API_KEY`
   - `DEEPSEEK_BASE_URL`（默认 `https://api.deepseek.com/v1`）
   - `DEEPSEEK_MODEL`（默认 `deepseek-chat`）

## 目录结构

```text
.
├─ .github/workflows/build-apk.yml   # Android Debug APK 自动构建
├─ capacitor.config.ts               # Capacitor 配置
├─ vite.config.ts                    # Vite 构建与本地代理配置
└─ src/
   ├─ types.ts                       # 数据模型
   ├─ db.ts                          # Dexie (IndexedDB) 本地存储
   ├─ lib/                           # PDF/Word 提取、本地解析、LLM 与导入引擎
   ├─ components/                    # 通用组件（答题卡、分屏案例、PDF 预览等）
   └─ pages/                         # 题库、总览、刷题、错题、已斩、统计、设置
```

## 技术栈

React · TypeScript · Vite · Tailwind CSS · Dexie (IndexedDB) · pdfjs-dist · mammoth · cfb · Capacitor
