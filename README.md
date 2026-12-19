# 极趣导航 · 在线工具箱

[在线使用](https://tools.jqnest.top/) · [下载 v2.5.0](https://github.com/hjq766/Toolbox/archive/refs/tags/v2.5.0.zip) · [查看更新日志](https://tools.jqnest.top/about.html#changelog) · [反馈问题](https://github.com/hjq766/Toolbox/issues)

jqnest Toolbox 将开发、设计、文件处理和日常查询工具放在一个工作台里。打开浏览器即可使用，也可以下载源码，在本地启动静态服务。

**v2.5.0** 收录 13 个分类、103 个可用入口，包括 101 个自有工具和 2 个第三方工具。大部分工具已支持跨工具协作，可把结果直接送到下一个工具。

## v2.5.0 更新亮点

- **继续处理**　裁剪完图片可以直接排版生成 PDF，图表和网格也能送到 SVG 代码编辑器继续修改，省去反复下载和上传。
- **工作台**　支持逐步返回上一个工具或工具列表，保留最近四个页面的编辑进度。
- **Dock 栏**　重新设计底栏和工具面板，可按分类浏览工具，在「已添加」中管理常用入口。
- **图片与 PDF**　支持多张图片排序后合成 PDF，也能在同一张图上框选多个区域，分别导出。
- **配色与渐变**　全站颜色选择器支持输入颜色代码和复用最近用色。多层渐变可以对照预览单独调整每个光斑，修改胶片配色时保留颗粒纹理。
- **代码与数据**　升级代码编辑器，支持补全、折叠和错误提示。代码格式化支持 JSONL，表格数据可按层级展开，文本对比可按词或字符查看差异。

### 工具入口调整

| 原入口 | 现在的位置 |
| --- | --- |
| JSON、XML、SQL 格式化 | [代码格式化](https://tools.jqnest.top/#/tool/code_format) |
| 图片转换、图片压缩 | [图片转换与压缩](https://tools.jqnest.top/#/tool/images_process) |
| Markdown 转 HTML | [Markdown 编辑器](https://tools.jqnest.top/#/tool/markdown_editor) 的 HTML 源码视图 |

## 工具分类

| 分类 | 数量 | 示例 |
|---|---:|---|
| 编码开发 | 12 | 进制转换、URL 编码、随机密码、哈希计算、Base64、HTML 实时预览、UUID、时间戳、正则、JWT |
| CSS 工具 | 7 | Grid 网格布局、CSS 阴影、裁剪形状、三角形、圆角、渐变生成、文字渐变 |
| 文本处理 | 13 | ASCII Art、文本分析、文本去重、大小写转换、文本对比、简繁转换、拼音转换、表格数据转换、文本加密 |
| 代码格式 | 5 | 代码格式化、Markdown 编辑器、HTML 转 Markdown、HTML/JS 转换、DESIGN.md 解析器 |
| 计算换算 | 10 | 单位换算、宽高比换算、黄金比例、人民币大写、日期计算、工时计算、年龄计算、汇率换算、百分比计算、房贷/贷款计算器 |
| 数据图表 | 10 | 柱状图、折线图、折柱组合图、饼图、热力图、散点图、雷达图、漏斗图、仪表盘、矩形树图 |
| 图片处理 | 15 | 图片转换与压缩、图片裁剪、图片多区域导出、图片色板提取、ICO 图标生成、图标转图片、在线 PS |
| 矢量文档 | 8 | SVG 代码编辑、SVG 压缩、图片转 PDF、PDF 转图片、PDF 合并/拆分、PDF 水印、PDF 批量专属水印、SVG 编辑 |
| 码制工具 | 4 | 二维码生成、二维码识别、条形码生成、公众号二维码 |
| 颜色工具 | 4 | 颜色工具箱、颜色混合、渐变色卡、颜色名称查询 |
| 生活查询 | 8 | 手机号归属地、身份证查询、行政区划、世界首都、世界时间、十二生肖、日历查询、亲戚关系计算 |
| 网络工具 | 4 | IP 地址查询、HTTP 状态码、User-Agent 解析、网站 Meta 抓取 |
| 符号速查 | 3 | HTML 符号、Emoji、特殊符号 |

工具清单的唯一数据源是 [`public/scripts/data/tools.js`](./public/scripts/data/tools.js)。

## 版本下载

`main` 提供最新代码。要复现本次发布，请下载 [v2.5.0 的源码压缩包](https://github.com/hjq766/Toolbox/archive/refs/tags/v2.5.0.zip)。

历史版本可下载 [v2.4.0 分支](https://github.com/hjq766/Toolbox/archive/refs/heads/v2.4.0.zip)、[v2.0](https://github.com/hjq766/Toolbox/archive/refs/tags/v2.0.zip) 和 [v1.0](https://github.com/hjq766/Toolbox/archive/refs/tags/v1.0.zip)。

## 本地运行

解压后进入包含 `index.html` 的目录，任选一条命令启动静态服务。浏览器需要通过 HTTP 加载 ES Modules，双击 HTML 文件无法正常运行。

```bash
# Python
python3 -m http.server 5173

# 或 Node
npx http-server . -p 5173 -c-1
```

在浏览器中打开 [本地工作台](http://localhost:5173/)。使用「继续处理」时，请从工作台进入工具。

```text
http://localhost:5173/                    # 工作台首页
http://localhost:5173/#/tool/hex_convert  # 工作台内打开指定工具
http://localhost:5173/tools/hex_convert/  # 独立访问指定工具
http://localhost:5173/#/page/about        # 关于页
```

多数图片、文本和文件操作在浏览器本地完成。部分工具会按需加载外部依赖或调用在线服务。TinyPNG 压缩需要 API Key 和同源 `/api/tinify/` 代理，单独启动静态服务时可使用本地压缩。

## 项目结构

```text
.
├─ index.html                    # 工作台首页
├─ about.html                    # 关于页
├─ version.json                  # 当前版本和发布日期
├─ NOTICE.md                     # 第三方组件与数据说明
├─ public/
│  ├─ styles/                    # tokens / themes / base / layout / components / utilities
│  ├─ scripts/
│  │  ├─ core/                   # app-init / theme / shell / tool-page
│  │  ├─ components/             # page-header / toast / dock / back-top
│  │  ├─ data/tools.js           # 工具注册表
│  │  ├─ data/changelog.js       # 对外更新日志
│  │  ├─ pages/home.js           # 首页逻辑
│  │  └─ utils/                  # DOM / clipboard / download
│  └─ vendor/                    # 本地第三方运行库
│     ├─ codemirror6/            # 编辑器核心及按需语言分包
│     ├─ libs/                   # 单文件运行库
│     ├─ versions.json           # 库版本、来源与文件哈希
│     └─ data/                   # 词库、符号表和地理数据
└─ tools/
   ├─ _shared/                   # 共享侧栏、上传区、预览网格、代码编辑器、水印模块
   ├─ _template.html             # 新工具模板
   └─ <slug>/                    # 单个工具
      ├─ index.html
      └─ page.js
```

## 开发规范

- 所有颜色、字号、间距、圆角、阴影和动效使用 `public/styles/tokens.css` 中的 CSS 变量。
- 页面头部统一通过 `mountPageHeader()` / `mountToolHeader()` 渲染。
- 新工具默认复用全局组件，尽量不写 `tool.css`。
- 工具页必须同时支持独立访问和工作台 iframe 嵌入。
- 新工具必须注册到 `public/scripts/data/tools.js`。
- 复制 `tools/_template.html` 起步。

## 新增工具流程

```bash
# 1. 将 my_tool 换成实际工具目录名
slug=my_tool
mkdir -p "tools/$slug"
cp tools/_template.html "tools/$slug/index.html"

# 2. 创建业务脚本
touch "tools/$slug/page.js"

# 3. 在 public/scripts/data/tools.js 注册工具

# 4. 本地启动验证
python3 -m http.server 5173
```

工具需同时支持以下入口。

- `http://localhost:5173/tools/<slug>/`
- `http://localhost:5173/#/tool/<slug>`
- `http://localhost:5173/` 搜索工具名

## 设计与架构原则

1. **单一数据源**　工具信息集中在 `tools.js`，首页、搜索、分类和工具头部都从这里读取。
2. **组件优先**　按钮、输入、面板、标签、表格、空状态等优先使用全局组件。
3. **渐进增强**　工具页保持独立可用，再由工作台提供搜索、导航、主题同步和 iframe 体验。
4. **少依赖外链**　核心运行依赖尽量落在仓库内，方便离线部署和长期维护。
5. 版本信息见 [version.json](./version.json)，各版本的变更见[更新日志](./public/scripts/data/changelog.js)。

## 许可

项目采用 MIT 许可证。第三方组件及数据的来源和许可见 [NOTICE.md](./NOTICE.md)。
