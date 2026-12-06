# AGENTS.md — 钟翔个人网页协作指南

本文件供任意 AI Agent（Antigravity、Codex、Claude Code 等）在接手或修改本仓库前**优先读取**。

## 1. 项目定位

- **网站主体**：钟翔（ZHONG XIANG）个人网页，面向中文读者与潜在新能源外贸 / AI 工作流合作方。
- **核心特色**：零框架依赖的纯静态网站（HTML + CSS + 原生 JS），除本人真实头像外，页面内所有插画与动效均由原生 Canvas 2D 算法实时绘制，支持一键导出 PNG 图片与 60fps 视频（MP4 / WebM）。
- **视觉风格**：暖米纸感杂志排版 + 建筑蓝图网格 + 左侧吸顶目录 + 建筑制图十字准星光标 + 深色巨幅英文页脚。

## 2. 目录结构

```text
.
├── index.html               # 页面全部结构与文案（6 个主章节 + Hero + 页脚）
├── assets/
│   ├── css/
│   │   └── style.css        # 全站配色变量、响应式布局、无障碍与光标样式
│   ├── js/
│   │   ├── sketches.js      # 6 套 Canvas 2D 代码画布算法（window.Sketches）
│   │   └── main.js          # 统一渲染循环、导出 PNG/视频、复制按钮、目录高亮、光标
│   └── img/
│       └── avatar.jpg       # 钟翔本人真实头像（同时用作 favicon）
├── AGENTS.md                # 本协作规范
└── README.md                # 仓库说明与本地预览命令
```

## 3. 内容与隐私红线（必须遵守）

1. **真实不夸大**：钟翔定位为「真实行动者 / 会 AI 的外贸人」，**不要**包装成“AI 专家”“外贸导师”或“逆袭大佬”。
2. **禁止编造数据**：不要凭空添加未核实的工厂认证（CE / UN38.3 / IP67 等）、销量、年采购额或客户评价。
3. **隐私边界**：不要写入个人负债金额、家庭矛盾、微信群原文截图、未获书面同意的客户/供应商真实名称（如具体工厂或客户沟通细节）。
4. **头像边界**：只使用用户本人提供的真实照片（`assets/img/avatar.jpg`），不要用 AI 生成的虚构肖像替代本人照片。

## 4. 设计规范（修改样式时保持一致）

- **主色板**（定义在 `assets/css/style.css` `:root` 与 `assets/js/sketches.js` `C` 常量中，修改时保持两边同步）：
  - 暖米纸：`#EDE7DA` / 浅奶油纸：`#F5F1E8` / 深墨绿黑：`#131716`
  - 正文墨色：`#1B1F1D` / 次要灰：`#5E584B`
  - 建筑蓝图蓝：`#2747D6` / 电流朱橙：`#E8512A`
- **字体**：中文 `Noto Sans SC` + 系统无衬线回退；英文斜体展示字 `Instrument Serif`；编号/标签/坐标 `JetBrains Mono`。
- **无障碍与性能**：
  - 不用 Emoji 作为界面结构图标（使用线性 SVG）。
  - 保持 `prefers-reduced-motion: reduce` 支持与可见键盘焦点环。
  - 所有画布通过 `IntersectionObserver` 仅在视口内渲染。

## 5. 常见修改指南

- **改文字 / 经历 / 联系方式**：直接编辑 `index.html` 对应区块（`#top`、`#about`、`#trade`、`#ai`、`#code-art`、`#principles`、`#contact`）。
- **改代码画布内容**：编辑 `assets/js/sketches.js`：
  - 城市航线：`CITIES`
  - 数字员工岗位：`AGENTS`
  - 粒子规矩短句：`PHRASES`
- **新增一幅代码画布**：
  1. 在 `assets/js/sketches.js` 中按 `{ still, init(s, w, h), draw(ctx, w, h, t, s, dt) }` 接口新增对象并挂载到 `window.Sketches`。
  2. 在 `index.html` 中添加 `<canvas id="cv-xxx" data-sketch="xxx">` 与对应的 `data-action` 按钮组，`main.js` 会自动接管渲染、暂停、换版与导出。

## 6. 本地预览与提交

```powershell
# 本地启动预览
python -m http.server 4180 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:4180/
```

修改并确认无控制台报错、桌面与手机端（375px）排版正常后，提交并推送到 `main` 分支：

```powershell
git add -A
git commit -m "简述本次修改"
git push origin main
```
