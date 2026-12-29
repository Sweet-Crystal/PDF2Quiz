# PDFQuiz — Android 端 PDF 智能导入刷题 App

面向单人/伴侣自用的离线刷题应用：**导入电子版 PDF → 本地提取文本并分批调用 DeepSeek 解析为结构化题库 → 离线刷题**。

## 功能亮点

- **题库总览与圆形题号网格**：复刻经典刷题 App 体验，支持按 **斩题（全部/已斩/未斩）**、**题型（全部/单选/多选/判断/案例题）**、**分类（全部/做错的/收藏的/未做的）**、**模式（练习模式/背题模式）** 筛选，5 列彩色圆圈直观展示对（绿）/ 错（红）/ 未做，底部实时统计正确率。
- **重量级容错 PDF 导入**：按每 3 页为一批、附带上一批末尾上下文处理跨页题；默认并发 2，失败自动指数退避重试 3 次，逐批落盘到 IndexedDB，失败批次可一键断点续传。
- **案例组合题上下分屏**：上半屏固定共用题干（独立滚动、可折叠、可调高度），下半屏展示小题，支持左右滑动切换。
- **原 PDF 核对兜底**：每道题右上角可一键弹出全屏原 PDF 页面（支持双指缩放、按钮缩放、上下翻页）。
- **错题本 / 收藏 / 斩题 / 搜索 / 统计**：底部 `题库 / 错题 / 已斩 / 统计 / 设置` 5 大 Tab，首页内置全局关键词搜索。
- **按需 AI 生成解析**：判题后可点击「AI 生成解析」，结果自动缓存到本地 IndexedDB，不再重复请求。

---

## 一、在电脑浏览器本地测试

1. 安装依赖（Node.js ≥ 18）：
   ```bash
   npm install
   ```
2. 启动开发服务器：
   ```bash
   npm run dev
   ```
3. 浏览器打开终端显示的本地地址（通常是 `http://localhost:5173`）。
4. 进入 **设置** 页填入你的 DeepSeek API Key，点击 **测试连接** 确认可用。
5. 回到 **题库** 页点击右上角 **导入 PDF** 即可测试完整流程。

> 本地开发时，请求会自动通过 Vite 内置的 `/api-proxy` 中间件转发，避免浏览器 CORS 限制；打包到安卓 APK 后会自动切换为 `@capacitor/core` 的 `CapacitorHttp` 原生通道。

---

## 二、推送到 GitHub 自动打包 APK（无需 Android Studio）

### 1. 创建 GitHub 私有仓库并推送代码

在 GitHub 新建一个 **Private（私有）** 仓库，然后在本项目目录执行：

```bash
git init
git add .
git commit -m "init PDFQuiz"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

### 2. 配置 GitHub Secrets（把 API Key 安全预置进 APK）

为了让安装 APK 后打开就能直接用、不用手动填 Key，同时**不把 Key 写死在代码仓库里**：

1. 打开你的 GitHub 仓库 → **Settings** → **Secrets and variables** → **Actions**。
2. 点击 **New repository secret**：
   - Name：`DEEPSEEK_API_KEY`
   - Secret：你的 DeepSeek API Key（如 `sk-...`）
3. （可选）如果你使用中转或自定义接口，还可以添加：
   - `DEEPSEEK_BASE_URL`（默认 `https://api.deepseek.com/v1`）
   - `DEEPSEEK_MODEL`（默认 `deepseek-chat`）

> 提示：APK 仍建议仅在私下传给家人/伴侣使用，并在 DeepSeek 后台设置月度消费上限，防止意外消耗。即使预置了 Key，App 的 **设置** 页依然支持随时手动覆盖修改。

### 3. 下载编译好的 `.apk` 并安装到安卓手机

1. 推送代码后（或配置完 Secrets 后），打开仓库顶部的 **Actions** 标签页。
2. 找到 `Build Android Debug APK` 工作流（如果配置 Secrets 后想重新触发，点击右侧 **Run workflow**）。
3. 等待约 5~10 分钟编译完成后，点进该次运行记录，在底部 **Artifacts** 区域下载 **`PDFQuiz-debug-apk`** 压缩包。
4. 解压得到 `app-debug.apk`，传到安卓手机点击安装（若手机提示“未知来源应用”，允许安装即可）。

---

## 三、项目结构

```text
pdf2quiz/
├─ .github/workflows/build-apk.yml   # GitHub Actions 自动编译 APK
├─ capacitor.config.ts               # Capacitor 安卓配置
├─ vite.config.ts                    # Vite + 本地开发代理配置
├─ src/
│  ├─ types.ts                       # 数据模型与路由类型
│  ├─ db.ts                          # Dexie (IndexedDB) 持久化存储
│  ├─ lib/
│  │  ├─ http.ts                     # CapacitorHttp / Vite Proxy 兼容层
│  │  ├─ pdf.ts                      # pdfjs-dist 本地提取与加载（内置 worker）
│  │  ├─ prompt.ts                   # 题库解析与讲解 Prompt
│  │  ├─ llm.ts                      # API 调用与 JSON 归一化
│  │  ├─ importer.ts                 # 分批并发 + 指数退避重试 + 断点续传
│  │  └─ helpers.ts                  # 判题、去重、格式化工具
│  ├─ components/
│  │  ├─ BottomNav.tsx               # 底部 5-Tab 导航栏
│  │  ├─ ProgressBar.tsx             # 进度条
│  │  ├─ QuestionCard.tsx            # 单题作答 + 斩题/收藏 + AI 解析
│  │  ├─ CaseGroupView.tsx           # 案例组合题上下分屏 + 左右滑切换
│  │  └─ PdfViewerModal.tsx          # 全屏原 PDF 核对弹窗（支持双指缩放）
│  └─ pages/
│     ├─ HomePage.tsx                # 题库列表 + 全局搜索 + PDF 导入
│     ├─ ImportPage.tsx              # 解析进度与失败批次重试
│     ├─ BankOverviewPage.tsx        # 题库筛选与 5 列圆形题号网格
│     ├─ PracticePage.tsx            # 刷题 / 背题 / 错题重刷页
│     ├─ WrongBookPage.tsx           # 错题本
│     ├─ SlashedPage.tsx             # 已斩题目
│     ├─ StatsPage.tsx               # 学习统计
│     └─ SettingsPage.tsx            # API 设置与偏好
└─ README.md
```
