// 更新日志数据源（关于页 / 首页对外展示，经 publicChangelog() 过滤 docs）
//
// 【迭代期】CHANGELOG[0].items 只在头部 prepend，不删不改。
// 【整理 / 发版】仅当明确说「整理更新日志」或「发版」时：
//   1. 先把当前版本全部 items 归档到 docs/CHANGELOG_DEV.md「原始流水」（见 DEVELOPMENT.md §Changelog 双轨）
//   2. 再合并删减 changelog.js 写成对外稿；已发布的历史版本勿再改动。
//
// type: 'tool' | 'feat' | 'improve' | 'fix' | 'style' | 'refactor' | 'breaking' | 'docs'（docs 仅对内）
// 版本号：发版时同步 /version.json 的 "v"（不带 v 前缀）
export const CHANGELOG = [
  {
    version: 'v2.5.0',
    date: '2026-12-20',
    items: [
      { type: 'feat', section: '全站功能与交互升级', title: '跨工具协作', text: '全站已有超过一半的工具支持跨工具协作。通过「继续处理」即可将结果带入下一个工具，省去反复下载、上传和复制粘贴。' },
      { type: 'feat', title: '悬浮编辑工具条', text: '常用操作集中在编辑区上方，形状、渐变等选项可直接预览效果，鼠标悬停即可查看操作说明。' },
      { type: 'feat', title: '颜色选择器', text: '全站采用统一的颜色选择器，支持拖动选色或直接输入 HEX、RGB、HSL 色值。' },
      { type: 'feat', title: '个性化外观', text: '六种主题色可自由搭配浅色和深色模式，网站图标也会随之换色。' },
      { type: 'improve', title: '工作台', text: '支持逐步返回上一个工具或工具列表。工作台会保留最近四个页面的编辑进度，方便回到上一步继续修改。' },
      { type: 'improve', title: 'Dock 栏', text: '重新设计底部悬浮栏和工具面板，按分类浏览工具更直观，还能在「已添加」里集中管理常用工具。' },
      { type: 'improve', title: '全站视觉与交互', text: '大屏下的编辑和预览区域更宽，优化了深色模式下的文字对比度和键盘操作，解决了底部内容被遮挡的问题。' },
      { type: 'breaking', title: '工具入口调整', text: '工具列表移除了 6 个独立入口。SQL、XML 和 JSON 格式化已并入「代码格式化」。「图片格式转换」和「图片压缩」合并为「图片转换与压缩」。「Markdown 转 HTML」移至「Markdown 编辑器」。' },
      { type: 'tool', section: '图片与设计工具', title: '图片转 PDF', text: '将多张图片合成一份 PDF，拖动缩略图即可调整页序。导出时可选 A4 或保留原图比例，也能按需平衡画质和文件大小。' },
      { type: 'tool', title: '图片转换与压缩', text: '批量转换格式时可同时调整尺寸、指定目标文件大小，也可单独处理其中一张。支持滑动对比画质，动图可同步播放对比或导出单帧。' },
      { type: 'improve', title: '图片裁剪与多区域导出', text: '可一次导出一张图中的多个区域，也可按相同位置批量裁剪多张图片。' },
      { type: 'improve', title: '图片色板提取', text: '可从整张图片或选定区域提取配色，过滤近白背景并查看各色占比。整理好的色板可导出为图片或直接复制为 CSS。' },
      { type: 'improve', title: '图片编辑工具', text: '滤镜、水印、拼接等工具采用统一布局，预览、缩放和导出方式保持一致。' },
      { type: 'improve', title: 'ICO 图标生成与图标转图片', text: '调整裁剪范围、圆角和底色时可实时预览图标，完成后可一次下载多种格式。图标转图片支持按缩略图选取图层导出。' },
      { type: 'improve', title: '二维码生成', text: '重新设计编辑页面，可自定义二维码轮廓、定位角、渐变配色和 Logo。修复中英文与表情混排时扫码内容不完整的问题。' },
      { type: 'improve', title: 'SVG 代码编辑', text: '优化页面布局，代码与实时预览并排显示。点选图形即可定位对应代码，也能单独调色或批量替换相同颜色。' },
      { type: 'improve', title: 'CSS 工具集', text: '统一预览布局，圆角和阴影可看图选预设，Grid 布局可转到 SVG 编辑器继续修改。' },
      { type: 'improve', title: 'CSS 渐变生成', text: '重新设计编辑界面，双列预设方便对比配色。图层列表与实时预览并排显示，点选缩略图即可单独调整光斑的颜色、位置和大小，或修改底色。' },
      { type: 'improve', title: '渐变色卡', text: '精选渐变库全新改版，新增氛围光、胶片颗粒等风格。悬停可查看渐变代码，点击即可复制。继续编辑时，氛围光可逐层调整，胶片换色也能保留颗粒纹理。' },
      { type: 'improve', title: '渐变编辑与颜色混合', text: '升级渐变解析算法，支持 OKLCH 等新语法，并兼容传统 CSS 渐变写法。' },
      { type: 'improve', section: '代码、文本与数据工具', title: '代码格式化', text: '代码编辑器已升级至新版本。新增 JSONL 支持，JSON 可与 YAML、JSONL 互转。可单独校验数据，也能对比格式化前后的代码，快速查看改动。' },
      { type: 'improve', title: '表格数据转换', text: '支持 JSONL 与表格互转，大表格可分页查看，多层数据可按需展开。导入 JSON 时可将长编号保留为文本，避免数字被改写。' },
      { type: 'improve', title: '文本对比', text: '两份文本按行对齐，分别显示原文和修改后的行号。可按词或按字符高亮差异，快速定位具体改动。' },
      { type: 'improve', title: 'Markdown 编辑器与 HTML 预览', text: '编辑 Markdown 时可随时切换到 HTML 源码视图，复制片段或导出完整网页。预览 HTML 时，脚本报错也有提示。' },
      { type: 'improve', title: '数据图表', text: '导入表格后可直接对照图表修改数据，调整标题和四周留白。同一份数据还可切换到其他适用的图表，比较不同的展示效果。' },
      { type: 'improve', title: '模拟数据生成', text: '生成的地址、公司所在地和电话区号相互匹配，示例数据更贴近实际。' },
      { type: 'improve', title: '中文转换与符号速查', text: '简繁转换可按地区调整字形和用语，单查多音字和常见多音词时可查看不同读法。查找符号或表情时，切换分类会保留搜索词。' },
      { type: 'improve', title: '行政区划与世界地理', text: '支持按名称或地区代码查询，重名地区会显示完整归属，区号和邮编可直接复制。查询世界首都时也可用旧称搜索。' },
      { type: 'improve', title: '数据更新与修复', text: '更新拼音词库和行政区划数据，修正部分词语读音和地区归属错误。扩充 Emoji 表情库，更新特殊符号和 HTML 符号库。' },
      { type: 'fix', title: '查询与数据处理', text: '修复身份证地区识别、世界时间和日历显示错误，解决复杂正则匹配时页面卡顿的问题。' },
    ]
  },
  {
    version: 'v2.4.7',
    date: '2026-11-08',
    items: [
      { type: 'feat', text: '图片裁剪：新增常用证件照尺寸预设，支持按指定像素导出' },
      { type: 'feat', text: '日历查询：新增 2027 年放假调休标记' },
      { type: 'tool', text: '工时计算器：自动推算下班时间，按放假调休统计周月工时，支持加班补贴、打车报销时间判断和薪资估算' },
      { type: 'improve', text: '宽高比换算：整理比例预设布局，常用比例直接显示换算尺寸' },
      { type: 'fix', text: '宽高比换算：统一预设换算，切换时保留最近输入的尺寸' },
    ]
  },
  {
    version: 'v2.4.6',
    date: '2026-08-02',
    items: [
      { type: 'fix', text: '图片多区域导出：修复多图切换后无法继续添加选区的问题，支持每张图片独立添加多个选区' },
      { type: 'improve', text: '图片压缩：新增文件命名方式，支持保留原名或添加 compressed_ 前缀，单张与批量下载均可使用' },
    ]
  },
  {
    version: 'v2.4.5',
    date: '2026-07-28',
    items: [
      { type: 'improve', text: '图片多区域导出：重构工作区，支持多图批量上传与切换；新增重复切图和整块切分，支持模板套用与覆盖控制；完善图片/选区删除、范围校验、同名文件分组导出，并提升预览清晰度' },
    ]
  },
  {
    version: 'v2.4.4',
    date: '2026-07-03',
    items: [
      { type: 'fix', text: '修复工作台最近使用弹窗层级与空白处关闭体验，并补充浮层标题' },
    ]
  },
  {
    version: 'v2.4.3',
    date: '2026-07-02',
    items: [
      { type: 'fix', text: 'Markdown 编辑器：优化文件导入、全页拖拽与本地草稿体验；刷新默认保持空白，草稿可手动恢复或删除' },
      { type: 'improve', text: 'DESIGN.md 解析器：增强规范文档识别与中文导读，支持 Light / Dark 双主题对比、P3 色值展示与双主题 CSS 导出' },
    ]
  },
  {
    version: 'v2.4.2',
    date: '2026-06-13',
    items: [
      { type: 'fix', text: '图片压缩 TinyPNG 云端：修复配置 API Key 后仍走本地压缩、云端模式未真正生效的问题' },
      { type: 'improve', text: '图片压缩 TinyPNG：API 逻辑收拢至工具内模块，配置弹窗复用全站 popover 样式' },
    ]
  },
  {
    version: 'v2.4.1',
    date: '2026-06-12',
    items: [
      { type: 'tool', text: '图片多区域导出：一张图自由框选多个区域，分别导出单张或 ZIP 打包' },
    ]
  },
  {
    version: 'v2.4.0',
    date: '2026-06-10',
    items: [
      { type: 'tool', text: '颜色名称查询：输入 HEX 自动匹配最接近的 CSS 命名色与中国传统色（各 Top 5）；744 色全量浏览（传统色 / CSS 分栏、全部色表搜索分页、色相分类完整展示）；OKLab 感知距离匹配、同义色合并；点击色块可复制并回填查询' },
      { type: 'tool', text: 'PDF 合并/拆分：多份 PDF 合并或按页 / 自定义范围拆分并 ZIP 打包，全程本地处理；加强加密 PDF、超大文件与页面范围校验' },
      { type: 'tool', text: '房贷/贷款计算器：等额还款与等额本金、两种方式对比、逐月还款明细与结果复制' },
      { type: 'tool', text: '折柱组合图：柱状与折线同图、专业双 Y 轴，按系列指定类型，支持轴名称、平滑曲线与柱圆角，导出 PNG / SVG' },
      { type: 'tool', text: '热力图：自定义颜色区间与数值范围，支持数据标签与色阶图例，导出 PNG / SVG' },
      { type: 'tool', text: '条形码生成：可自定义配色与尺寸，导出 PNG / SVG' },
      { type: 'tool', text: 'CSS 阴影生成器：多层与内阴影可视化调节，内置柔和 / 卡片 / 浮起 / 霓虹等预设，一键复制 CSS' },
      { type: 'tool', text: '亲戚关系计算器：正向 / 反向称谓、关系链反查与两人合称，点击构建关系链即时出结果' },
      { type: 'improve', text: '渐变色卡全面升级：精选库扩至 210 个并重组场景分类（含灵感抽卡与全库搜索），修复悬停显示异常；CSS 渐变生成器同步新版预设' },
      { type: 'improve', text: '符号速查、色卡、首都、HTTP 状态码等浏览工具统一搜索与分类 Tab 布局，查找更顺手' },
      { type: 'improve', text: '关于页改版：项目信息更清晰；更新日志按「新工具 / 新增 / 优化 / 修复」等标签分类与配色展示，条目表述更清晰；新增开源组件集中致谢' },
      { type: 'improve', text: '二维码生成优化：SVG 与复制图片、Wi-Fi / 名片转义、chip 选型、预览信息与默认填入当前页链接' },
      { type: 'improve', text: '模拟数据生成：词库扩充（含职位与 34 省级行政区地址），页脚增加合规声明' },
      { type: 'improve', text: 'DESIGN.md 解析器：新增颜色示例与 Token 对照预览，组件规范与颜色工具箱展示对齐' },
      { type: 'improve', text: '图表工具：CSV 导入更稳健，导出适配当前主题；饼图新增圆环 / 玫瑰组合模式' },
      { type: 'improve', text: '百分比计算器重设计：场景卡片式四种计算，修复打折联动与涨跌幅颜色语义，结果可点击复制' },
      { type: 'improve', text: '颜色工具箱配色方案新增「矩形配色」' },
      { type: 'improve', text: '全站工具页补齐分享卡片与站点地图，分享到微信 / 微博可正确显示标题与图标' },
      { type: 'improve', text: '全站「点击复制」交互与提示风格统一' },
      { type: 'style', text: '全站内容区最大宽度调整为 1280px，大屏布局更舒展' },
      { type: 'improve', text: '代码与 Markdown 类工具编辑器改为本地加载，首次打开更快' },
      { type: 'improve', text: '拼音、Emoji、汇率、HTTP 状态码、HTML 符号、日历等工具补充数据来源说明' },
      { type: 'fix', text: 'DESIGN.md：修复导出 HTML 样式不完整；预览与导出增加内容安全过滤' },
      { type: 'fix', text: 'Markdown 编辑器：修复拖入叠加、清空预览不同步、编辑区高度与预览排版样式等问题' },
      { type: 'fix', text: '公共上传与 PDF 处理：修复多上传区同时响应全页拖拽；兼容无 MIME 的 PDF 文件' },
      { type: 'fix', text: 'IP 查询：新增多路备用接口，修复快速连查时旧结果覆盖新结果' },
    ]
  },
  {
    version: 'v2.3.2',
    date: '2026-06-05',
    items: [
      { type: 'feat', text: '工作台新增最近使用入口：搜索框内与顶栏提供同一份最近使用记录，方便快速回到常用工具' },
    ]
  },
  {
    version: 'v2.3.1',
    date: '2026-06-03',
    items: [
      { type: 'fix', text: '公共上传组件：修复同时拖入多个文件夹时，只读取到其中一个文件夹内容的问题；影响图片转换、图片压缩、图片拼接、SVG 压缩等批量工具' },
    ]
  },
  {
    version: 'v2.3.0',
    date: '2026-05-30',
    items: [
      { type: 'feat', text: '新增 SQL 格式化：支持 MySQL、PostgreSQL、SQLite 等主流方言，一键格式化、压缩与移除注释' },
      { type: 'feat', text: '新增百分比计算器：支持求占比、涨跌幅、折扣、百分比值等常用计算场景，输入即出结果' },
      { type: 'feat', text: '新增「CSS 工具」分类：渐变生成、文字渐变、网格布局、圆角、三角形、裁剪形状等工具统一归类，查找更方便' },
      { type: 'feat', text: '新增 CSS 文字渐变：160+ 精选渐变预设，可视化调节颜色与方向，一键复制代码' },
      { type: 'feat', text: '新增 CSS 圆角、三角形、裁剪形状生成器：实时预览效果，一键生成对应 CSS 代码' },
      { type: 'feat', text: '新增 PDF 专属水印：按名单批量生成带姓名等信息的专属水印 PDF，支持 ZIP 一键打包下载' },
      { type: 'feat', text: '批量处理工具支持选择文件夹：可一次导入整个文件夹，无需逐个选择文件' },
      { type: 'improve', text: 'JSON 格式化升级：新增 YAML 自动识别与互转能力，并修复多格式切换时的兼容性问题' },
      { type: 'improve', text: '颜色工具箱升级：新增对比度检测、最近使用记录、分享链接与文件导出，支持 CSS 颜色名称及无 # 色值输入' },
      { type: 'improve', text: '图片色板提取升级：自动识别主色、辅色、背景色和文字色，支持导出 Tailwind 配置片段' },
      { type: 'improve', text: '图片压缩升级：新增「压到指定大小」模式，支持目标 KB / MB 自动压缩，并提升 JPEG / PNG 压缩质量' },
      { type: 'improve', text: '多宫格切图升级：新增三联图、长图三切预设，支持 PNG、JPG、WebP 导出及质量控制' },
      { type: 'improve', text: '图片圆角边框升级：新增 1×、2×、3× 导出倍率，并优化透明背景阴影效果' },
      { type: 'improve', text: 'EXIF 信息查看升级：新增文件摘要、GPS 坐标复制、地图跳转及 JSON 导出功能' },
      { type: 'improve', text: 'ICO 图标生成器优化：调整参数面板布局，并修复删除图片后预览残留的问题' },
      { type: 'improve', text: 'DESIGN.md 解析器重构：优化模块架构，修复普通 Markdown 误识别及部分颜色 Token 编辑异常问题' },
      { type: 'improve', text: '底层代码与样式体系优化：精简冗余代码，统一工具能力，提升整体稳定性与维护性' },
      { type: 'improve', text: '优化暗色模式下多处界面细节与交互反馈，体验更加统一' },
      { type: 'fix', text: 'IP 地址查询修复：解决 HTTPS 环境下查询失败问题，并新增备用接口自动切换机制' },
    ]
  },
  {
    version: 'v2.2.5',
    date: '2026-05-28',
    items: [
      { type: 'fix', text: '图片格式转换：修复 JPG / WebP 同格式转换时质量压缩失效的问题' },
      { type: 'fix', text: '图片压缩：修复部分情况下点击压缩后无响应或静默失败的问题；优化压缩库加载方式，稳定性更高' },
    ]
  },
  {
    version: 'v2.2.4',
    date: '2026-05-27',
    items: [
      { type: 'fix', text: '图片格式转换：修复同时上传多个文件夹时，同名文件在压缩包里互相覆盖只剩一个的问题；修复 Windows 系统下 HEIC 图片无法上传的问题；修复修改设置后点下载仍会得到旧结果的问题' },
      { type: 'improve', text: '图片格式转换：BMP / TIFF 格式增加兼容性说明，避免导出后格式不符预期；文件夹批量导入时图片卡片显示所在路径方便区分同名文件；支持直接拖拽文件夹上传，自动读取内部所有图片' },
    ]
  },
  {
    version: 'v2.2.3',
    date: '2026-05-25',
    items: [
      { type: 'improve', text: 'SVG 代码编辑：界面重构，新增颜色批量替换、一键优化、自动裁剪；导出分组更清晰' },
      { type: 'improve', text: 'SVG 压缩：新增安全 / 平衡 / 激进三档预设，新增代码粘贴入口' },
      { type: 'improve', text: '特殊符号：扩充符号库，新增交通地图、科学工程、颜文字、编程符号等多个分类' },
      { type: 'improve', text: '图片拼接：新增自定义标题，模板拼图改为横向选择并优化布局；优化滑块流畅度与大图预览缩放；修复拖拽排序、JPG 透明等问题' },
      { type: 'improve', text: '图片色板提取：新增预览缩放平移、色带预览、颜色详情面板、近似色合并、WCAG 对比度、CSS 变量导出等；重新设计颜色卡片样式' },
      { type: 'improve', text: '统一多个工具的上传区、按钮等界面细节，视觉风格更一致' },
      { type: 'fix', text: '修复数据图表工具导入 Excel 文件失败的问题' },
    ]
  },
  {
    version: 'v2.2.2',
    date: '2026-05-23',
    items: [
      { type: 'improve', text: 'ICO 图标生成：新增 SVG 输入支持；新增背景填充选项，解决透明图标导出变黑的问题；新增暗色预览；Favicon 模式附带 PWA 配置文件；Android 支持自适应图标' },
      { type: 'improve', text: 'ICO 图标生成：优化了界面布局，尺寸选择更直观；新增单独下载任意尺寸、放大预览、清空重置等功能；修复裁剪框偏移及 ZIP 下载性能问题' },
      { type: 'improve', text: '大小写转换：界面全面重构，所有格式转换功能平铺一屏；编程命名方式按钮改为中文标注，更易读' },
      { type: 'improve', text: '日历：节气单独以绿色显示，与节日红色区分；同一天有多个节日/节气时全部展示；修复农历转公历日期未同步刷新的问题' },
      { type: 'improve', text: '图标转图片：界面重构，层次更清晰；新增图层预览放大查看、批量导出进度条；修复文件类型校验缺失的问题' },
      { type: 'improve', text: '图片水印：新增「复制到剪贴板」功能；侧栏布局精简，未上传图片时自动禁用' },
      { type: 'fix',     text: 'PDF 水印：修复自定义页面范围时，未选中页面在导出结果中被丢失的问题' },
      { type: 'fix',     text: '图片裁剪：修复工具栏文字颜色显示异常的问题' },
      { type: 'improve', text: '统一了部分图片工具的操作按钮样式与交互' },
    ]
  },
  {
    version: 'v2.2.1',
    date: '2026-05-21',
    items: [
      { type: 'improve', text: '人民币大写：新增转换历史记录与书写规范速查，修复部分金额转换错误' },
      { type: 'improve', text: '数据图表优化：PNG 导出支持 1× / 2× / 3× 高清倍率；修复矩形树图深色主题下文字不可读的问题' },
      { type: 'improve', text: '图片工具优化：格式转换重构操作流程，体验更流畅；压缩工具修复多项统计与下载问题' },
      { type: 'feat', text: '首页新增「最近更新」入口，快速浏览近期上线工具；新工具卡片自动显示角标提示' },
    ]
  },
  {
    version: 'v2.2.0',
    date: '2026-05-20',
    items: [
      { type: 'feat', text: '新增 DESIGN.md 解析器：把设计规范文件变成可视化设计文档，色彩对比度评级、点击色板直接改色，支持导出 CSS / Tailwind / HTML' },
      { type: 'feat', text: '新增 ASCII Art 生成器：支持图片转字符画 + 文字转艺术字' },
      { type: 'feat', text: '新增数据图表工具（柱状图、折线图、饼图等 8 种），支持多系列数据编辑与导出' },
      { type: 'improve', text: '移动端全局优化：精简顶栏、适配底部安全区、优化触屏交互体验' },
      { type: 'improve', text: '多个文本工具重构：去重、排序、加密、简繁转换、拼音转换、HTML 转文本等均改为实时处理，新增双面板布局' },
      { type: 'improve', text: '编码工具优化：Base64、URL 编码改为双向实时互转；表格数据转换新增 Excel / JSON 互转' },
      { type: 'improve', text: '代码工具优化：格式化新增 SQL 支持，HTML/JS 转换改为实时，Markdown 编辑器 PDF 导出样式修复' },
      { type: 'fix', text: '修复多个工具的功能异常：JSON 工具视图切换报错、Grid 布局预览报错、数据图表导出问题等' },
      { type: 'improve', text: '统一全站工具的 UI 样式与交互规范' },
    ]
  },
  {
    version: 'v2.1.1',
    date: '2026-05-15',
    items: [
      { type: 'fix', text: '图片格式转换工具：修复 HEIC 上传失败、批量转换中断等 Bug，移除无意义的预设，新增限制长边模式' },
      { type: 'fix', text: '图片拼接工具：修复模板拼图格子尺寸失控问题，新增单格尺寸控制；修复自由拼接多分辨率图片默认显示混乱；修复对齐面板在填满裁切模式下错误显示等 Bug' },
      { type: 'improve', text: '宽高比换算工具：重组布局、精简预设分类（5类→3类）、修复小数比例显示与预设高亮同步问题' },
      { type: 'improve', text: '日期计算器：结果展示从列表改为卡片网格布局，数据层级更清晰' },
      { type: 'feat', text: '新增图片工具：图片滤镜，可视化调整亮度/对比度/饱和度等 8 项参数，支持预设风格一键套用、实时预览、下载成品图及复制 CSS 代码' },
      { type: 'feat', text: '新增计算工具：年龄计算器，输入生日即时显示精确年龄、已活天数、下次生日倒计时、星座及生肖' },
    ]
  },
  {
    version: 'v2.1.0',
    date: '2026-05-10',
    items: [
      { type: 'feat', text: '新增开发工具：UUID 生成器、时间戳转换、正则表达式测试、JWT 解析' },
      { type: 'feat', text: '新增文本工具：假数据生成、文本排序、CSV/TSV 转换、文本加密' },
      { type: 'feat', text: '新增单位换算：时间换算、速度换算、日期计算器、汇率换算' },
      { type: 'feat', text: '新增图片工具：图片拼接、图片圆角边框、图片马赛克/模糊、EXIF 信息查看、ICO 图标转图片' },
      { type: 'feat', text: '新增网络工具：HTTP 状态码速查、User-Agent 解析、网站 Meta 抓取、IP 地址查询' },
      { type: 'feat', text: '新增全站版本更新日志，支持查看历史版本变更记录' },
      { type: 'feat', text: '新增静态资源版本检测与自动刷新机制，部署后用户无感知获取最新版本' },
      { type: 'improve', text: '合并 11 类单位换算为统一工具，数据驱动 + Tab 切换' },
      { type: 'improve', text: 'Dock 快捷栏优化：在添加工具面板中集成移除功能，替代原右键移除方式' },
      { type: 'improve', text: '优化全站工具操作区布局与按钮层级，提升视觉一致性与交互体验' },
      { type: 'fix', text: '修复页面滚动后鼠标悬停底部无法唤出 Dock 栏及悬停闪烁的问题' },
    ]
  },
  {
    version: 'v2.0.0',
    date: '2025-05-05',
    items: [
      { type: 'breaking', text: '全站架构升级为 v2，ES Modules + 组件化重写，旧版工具全部迁移' },
      { type: 'breaking', text: 'Dock 快捷栏重构：改为自定义模式，支持拖拽排序与移除' },
      { type: 'breaking', text: '全站 CSS 架构重建：Design Token + 主题系统 + 组件库 + 工具类，替代原有零散样式' },
      { type: 'breaking', text: '第三方库统一管理：移除内嵌依赖，改为 vendor 本地托管 + CDN 按需加载' },
      { type: 'breaking', text: '全站改为工作台模式：侧栏分类导航 + iframe 无缝加载，替代原工具列表跳转' },
      { type: 'improve', text: '图标系统从 Iconify 切换至 Lucide，统一全站图标风格' },
      { type: 'improve', text: '统一页面 Header 组件，优化响应式布局，改善移动端浏览体验' },
      { type: 'improve', text: '部分工具重命名与整理，移除过时工具' },
      { type: 'improve', text: '全站多数工具功能优化与增强，提升易用性与输出质量' },
    ]
  },
];

/** 对外展示的更新日志（过滤 docs 等仅对内条目） */
export const publicChangelog = () =>
  CHANGELOG
    .map(v => ({ ...v, items: v.items.filter(i => i.type !== 'docs') }))
    .filter(v => v.items.length > 0);
