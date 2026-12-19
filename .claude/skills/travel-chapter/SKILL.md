---
name: travel-chapter
description: 为这个中英双语旅行手记网站新增或完善一个旅行章节（一个目的地 = 一个章节页）的完整流程：整理每日行程、挑选和导入照片（相机卡或 iPhone 经 Cowork 导出）、做路线图、写章节插画的提示词、按网站既定版式校验并提交。只要用户说"开始下一章""做法国/冰岛/阿勒泰/西藏那一章""给某天加/换照片""补照片""写每天的小记""做路线图""章节插画/封面图提示词"，或想检查某一章是否符合网站规范，或要给首页、新页面类型做大改版（先做参考调研），都应使用这个 skill——即使没有提到"章节"两个字。
---

# 旅行章节（Travel chapter）

## 2026-12-17 维护记录

当前入口为「编辑网站.command」及 tools/edit.py、edit.html。先读使用说明.md。首页用 site.js，章节默认 plate + map，先看 js/chapter.js、js/atlas.js，再看对应 CSS。旧版 full / days 仍保留。新版封面之后是地图、印样、下一章。照片和地图流程见 references。发布只在明确要求时进行，tools/publish.py 会核对 main 和可发布文件。不要全量暂存。以下历史流程与实文件冲突时按最新代码复核。


这个网站是一本中英双语的旅行手记：首页是章节目录，每段旅程一个章节页。第一章「日本 · 十五日」已经完成，它就是所有后续章节的样板。做新章节时，先读一遍日本篇的实际文件，照着它的结构做，而不是凭记忆重造。用户有时会在两次会话之间用别的工具（如 DeepSeek）改代码，所以动手前先重新读文件。

## 项目结构

| 文件 | 作用 |
|---|---|
| `index.html` | 首页（暗房版）：首屏背景随机轮换各章精选、章节卷、关于、页脚 |
| `<id>.html` | 章节页外壳（如 `japan.html`），内容由脚本生成 |
| `data/chapters.js` | 首页章节列表：`id / href / en / zh / metaEn / metaZh / cover` |
| `data/<id>.js` | 章节内容 `window.CHAPTER`：标题、日期、路线文字、`highlights`（拼贴）、`days`（每天） |
| `data/<id>-photos.js` | 由导入脚本生成的照片清单（文件 → 宽高），不要手改 |
| `photos/<id>/DD-K.jpg` | 第 DD 天第 K 张，长边 1800px，无 EXIF |
| `assets/chapters/<id>.jpg` | 章节插画，显示在首页章节列表那一行 |
| `js/site.js` + `css/style.css` | 渲染首页（章节页 2026.12.04 起不再用它们） |
| `js/chapter.js` + `css/chapter.css` | 章节页（深色框架）：封面 → 01 全部照片（印样）→ 02 路线与每一天（右边地图钉住、按天飞过去慢慢画路线）→ 下一章；点照片进看图页（`#d<天>-<张>`）。地图也在这里画，读 `data/<id>-map.js` |
| `references/ideas.md` | 已认可、待以后实施的想法（如首页真实世界地图） |
| `references/inspiration.md` | 大改版前的参考调研记录（参考资料，不是规范） |
| `data/<id>-map.js` + `data/map/*.json` | 路线图数据（Leaflet + 本地矢量底图），由 `js/chapter.js` 画；路线备份在 `data/routes/<id>.geojson`。旧的 `js/map.js` + `css/map.css` 2026.12.04 已删除（在 git 历史里） |
| `tools/import_photos.py` + `tools/picks/<id>.json` | 选片清单 → 压缩（日本 JPEG，第二章起 AVIF）→ 写清单 |
| `打开旅行网站.command` | 用户双击打开本地网站（不用开 Claude）：调用 `serve.py --open`，上次双击起的还在就直接打开，否则新起一个并避开会话预览占着的端口 |
| `打开旅行网站（手机）.command` | 同上，但 `serve.py --open --lan`：同一 Wi-Fi 的手机也能看；电脑上打开 `/__phone` 地址页（大字地址 + 二维码，二维码由 `tools/qr.swift` 用系统自带 CoreImage 生成）。电脑版和手机版的服务器靠 `X-Travel-Launcher: local / lan` 分开认 |
| `tools/make_og.py` | 生成分享卡片大图 `assets/og/<章节>.jpg`（1200×630，取 `coverShot`）和首页的拼图 `index.jpg`；换封面或加新章节后跑一次（用 `/usr/local/bin/python3`，它装了 Pillow），新章节页 `<head>` 里照抄 og 标签 |
| `tools/day_colors.py` | 从每天的照片提取主色（如实比例 `palette` 和突出鲜艳色 `vivid` 两套）；小样在 `_sample-colors.html`，正式放哪还没定 |
| `tools/serve.py` | 本地预览服务器（不缓存），`.claude/launch.json` 里名为 `travel-site`，默认端口 8765，被别的会话占着时自动换 8766、8767…… |
| `Timeline.json` | 用户的定位记录，已 gitignore，只在本地读，绝不发布 |

## 开工前要问清楚的

一次问完，别边做边零碎地问。能从文件里查到的就自己查。

1. **目的地和日期**：每一天的日期（日期格式见规范）、大致去了哪里。`~/Pictures/` 下有按旅程命名的文件夹（如 `20250416🇫🇷`、`20250710🇮🇸`、`20260206altay`、`20260801tibet`），可以先看看用户指的是哪一个。
2. **照片来源**：相机卡（`/Volumes/.../DCIM`）、`~/Pictures/` 里的文件夹，还是 iPhone（需要用户在 Cowork 里导出，见 `references/photos.md`）。
3. **定位记录**：有没有这段旅程的 Timeline 导出？有的话行程骨架和路线图都能从它推出来。
4. **要不要路线图**：城市步行为主的行程，地图意义不大；跨城、跨区域的才值得做。要做的话分几个区域面板。
5. **插画**：要不要给这一章做首页插画（见 `references/illustration.md`）。

## 流程

按顺序做，每一步做完在浏览器里看一眼再往下走。

1. **行程骨架**：写 `data/<id>.js`，每一天的 `date / en / zh / stops / noteEn / noteZh`。小记（note）如果是根据定位数据推出来的，就在文件里注明"草稿，请换成你自己的话"，并在回复里提醒用户。小记最影响质感，最好让用户口述，再由你整理成中英两版。
2. **页面接线**：复制 `japan.html` 为 `<id>.html`，换掉 title、description 和 `data/` 脚本；在 `data/chapters.js` 加一项。第一次做第二章时，还要先处理下面"写死成日本的地方"。
3. **照片**：按 `references/photos.md` 选片、导入。
4. **路线图**（可选）：国内、没有谷歌时间线的行程用 **route-map** skill（照片定位 → 沿公路连线 → 底图 + 周边地名 + 小位置图，西藏篇的做法）；地图代码的通用说明和修过的坑见 `references/maps.md`。
5. **插画**（可选）：按 `references/illustration.md` 写提示词，用户生成后存到 `assets/chapters/<id>.jpg`，在 `chapters.js` 里填 `cover`。
6. **校验**：按 `references/site-conventions.md` 的清单逐项检查，在手机宽度（375）和桌面宽度（1400）下都截图看。
7. **提交与发布**：只在用户要求时提交。网站发布在 GitHub Pages：仓库 `qiruisun451/travel-journal`（公开），网址 https://qiruisun451.github.io/travel-journal/ ，推送到 `main` 后一两分钟自动更新。仓库是公开的，推送前确认没有住处照片、`Timeline.json`、真实邮箱等私人内容；提交作者邮箱用 GitHub 匿名邮箱（已在仓库本地配置）。用 `gh` 命令行操作 GitHub（GitHub 插件连不上）。

## 大改版前的参考调研

**只在大设计时做**：首页改版、新的页面类型（比如地图页、相册页）、整体换风格。日常的章节工作（补照片、写小记、做路线图、新增章节）不做调研，直接按 `site-conventions.md` 来。

1. **先和用户对齐目的**：这次要解决什么（比如"首页更有探索感"），以及哪些现有规范不能动。
2. **找参考**：同类网站，约 5–10 个——个人旅行记录、摄影日志、编辑型杂志网站、旅行 App。截图看版式、字体、配色、留白；截不到图（网络受限）就如实说明，凭能读到的页面内容分析，不编造。
3. **记录**：写进 `references/inspiration.md`，每个网站写"好在哪 / 可以借鉴什么 / 和现有规范冲突的地方"。只学方法，不照搬某个网站的具体样子。
4. **让用户挑**：给出 2–3 个可借鉴的方向，最好配画布小样（见"和用户协作的方式"里的"先出小样再改"）。
5. **落地**：用户认可的点写进 `site-conventions.md`（马上做的）或 `ideas.md`（以后做的），注明日期；`inspiration.md` 里同步写上用户的决定。

## 新章节要碰的文件（第二章西藏时已全部改成按章节读取）

- `tools/picks/<id>.json`：选片清单（来源文件夹 + 每天的照片），`python3 tools/import_photos.py <id>` 导入；已导入的默认跳过，换图或全部重做加 `--force`。第二章起 `format: "avif"`。
- `data/<id>-map.js`：`window.CHAPTER_MAP`（面板、地名、每天路线、说明、图例、版权、可选的连接条）；`js/chapter.js` 只负责画。地名可加 `minor: true`，窄屏时只在选中当天才显示。
- `data/routes/<id>.geojson`：每章路线的通用格式备份（`node tools/export_routes.mjs <id>` 从 `<id>-map.js` 导出），以后做"所有旅程的大地图"直接读它。改了路线就重新导出。
- 底图：日本用国土地理院数据（`data/map/kansai.json`、`kanto.json`）；其他地区用 Natural Earth，`python3 tools/build_basemap_ne.py <下载文件夹> data/map/<名>.json 西 南 东 北`。
- 没有 Timeline 时，路线从手机照片的定位生成：`python3 tools/route_from_photos.py <元数据.tsv> <首日> <末日> [终点坐标]`（坐标取整到约 2 km）。
- 首页：`index.html` 每章加载 `data/<id>-photos.js`、`data/<id>.js`，再一行 `ALL_CHAPTERS.push`；`data/chapters.js` 加一项。首屏轮播汇总各章 `highlights`（宽屏只轮换横图、手机只轮换竖图，所以每章横竖都要有）；章节页顶部拼贴只用前 8 张。
- 章节首屏（2026-12 定）：一张代表照片铺满一屏，标题、日期、一句导语、三个数字压在左下，右下"路线 ↓"。在 `data/<id>.js` 填 `coverShot: {day, shot}`、`introEn/introZh`（一句话概括这趟旅行，先写草稿请用户改）、`stats: [["13", "days", "天"], ...]`（天数、路线总里程可从 `<id>-map.js` 各段 `km` 相加、再加一个这趟特有的数字）。首屏不再放照片拼贴和路线地名串（与逐日、路线图重复）。
- 章节页：复制 `japan.html` 为 `<id>.html`，换 title、description、og 标签和三个 `data/` 脚本（`-photos.js`、`.js`、`-map.js`）；`data/chapters.js` 的顺序决定“下一章”（最后一章接回第一章）。
- 首页 `js/site.js` 用 `"一二三四五六七八九十"[c.number - 1]` 生成"第几章"，超过十章时要改（章节页的 `js/chapter.js` 用 `zhNum`，不受限）。

## 读 iPhone 照片的经验（西藏篇）

- 自己写的小程序（ImageCaptureCore）读 iPhone 会被 macOS 拦下（一直报"请解锁"），打包成 App 也不行；读 Mac「照片」图库的索引被权限检查拦下。
- 能用的办法：数据线连上、手机解锁并"信任"，用系统自带的「图像捕捉」按日期选中一段（先点第一张，再 Shift+点最后一张，需要全屏控制），下载到「图片」，再移进 `~/Pictures/<旅程>/phone-import/`。下载下来的是原件，带定位，用 ImageIO（Swift 小工具）读时间和坐标。
- 手机里还会有相机通过 SnapBridge 同步过来的 `DSC_` 小图，选片时排除，用相机卡原图。

## 和用户协作的方式

这些是在日本篇里用户明确表达过的偏好：

- **先出小样再改**：涉及审美的决定（字体、版式、插画风格），先做一个测试页或几个方案让用户比较，问清楚再动网站。测试页用完就删。做好后**自己在浏览器面板里打开**给用户看（`preview_start` travel-site → 导航到那一页），不要让用户自己拼网址或去本地找文件，也不要用文件卡片发依赖本地服务器的 html（照片会显示不出来）。经常有几个会话同时开着：预览端口自动避让，哪个服务器都服务同一个文件夹，开不了就查端口重试，别把问题交给用户。
- **说人话**：用户读中文，回复用中文，少用术语；需要用户做的事要写清楚在哪里点、点什么。
- **删除要谨慎**：删东西前先说清楚删什么、为什么、能不能找回，等用户确认。优先移到废纸篓（`mv` 到 `~/.Trash/`）。桌面开了 iCloud 同步，用"访达"删除可能失败，这时用 `mv`。清理「下载」时只认按日期能确定属于这次的文件，不按文件名批量删。
- **隐私**：住处（民宿门口、庭院、室内）、门牌、自拍、截图（签证、付款）、陌生人正脸近景都不上网站；照片的 GPS 和设备信息在导入时去掉；Timeline 只用到"区域"级别。
