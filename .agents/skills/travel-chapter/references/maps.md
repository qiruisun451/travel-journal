# 路线图

## 2026-12-17 维护记录

大地图的拍摄点、照片条和分组在 js/atlas.js，地图绘制在 js/chapter.js 的 makeMap。新增章节别漏掉 data/<id>-places.js。先按英文名和 also 精确匹配，再从右到左按「 · 」分段匹配。底图请求等待封面或首次滚动，直达链接跳过等待。检查日本第 8、15 日、西藏第 9 日和窗口窄宽往返，核对遮罩、数字、走一遍按钮及返回原位。


> 2026.12.04 起章节页的地图由 `js/chapter.js` 画（深色配色、按天飞过去、路线带小圆点慢慢画出），数据仍读 `data/<id>-map.js` 的 `window.CHAPTER_MAP`。下文提到的 `js/map.js` / `css/map.css` 是旧版，2026.12.04 已删除（要看可以从 git 历史取）；其中关于数据格式、找路、核对直线的部分仍然有效。

## 早期日本篇数据与旧版经验（当前交互见 map-experience）

- Leaflet（本地 vendor 在 `js/vendor/leaflet/`），不用在线瓦片；底图是本地 GeoJSON（水系、海岸线、铁路、主干道、河流），用 canvas 渲染。
- 每个区域一个面板（日本篇：关西 Days I–IX、关东 Days X–XV），两个面板之间有一条"连接条"（D9 夜巴 Osaka → Tokyo）。
- 面板下方有 Day 按钮，点了只高亮当天的路段、站点和说明；说明下面列出当天的站点（来自 `CHAPTER.days[n].stops`）。
- 配置在 `js/map.js` 的 `REGIONS`：`bounds`、`days`、`local`（城市内活动的虚线圈）、`stops`（站点：中英名、Day 标签、坐标、标签方位 `pos`、属于哪几天）、`segments`（路段：属于哪几天、是否巴士虚线 `bus`、路径点，可带 Day 徽章）、`captions`（每天一句说明，含距离）。
- 路线和距离来自用户的 Timeline 定位记录，只到"区域"级别，示意用途，不是导航精度。住处坐标绝不进地图。

## 做新章节的地图

国内（或任何没有谷歌时间线）的行程，完整流程见 **route-map** skill，下面是要点：

1. **先问要不要做**：城市步行为主的行程，可以只做一个面板，或者不做。
2. **底图数据**：GSI 只覆盖日本。其他地区用 OpenStreetMap 数据（通过 Overpass 导出水系、海岸线、铁路、主干道）或 Natural Earth（大范围、低精度），转成和 `data/map/kansai.json` 一样的结构（按图层分组的 Feature 列表），再用 `tools/slim_basemap.py` 瘦身。署名要跟着数据源改（OSM 是 "© OpenStreetMap contributors"）。在 `data/map/README.md` 记下数据来源、范围和处理步骤。
3. **配置挪进章节数据**：把这一章的区域配置写进 `data/<id>.js`（例如 `CHAPTER.maps`），让 `map.js` 读取，不要再往 `map.js` 里堆国家专属的内容。面板标题、连接条、版权行也一起参数化。
4. **路线沿真实公路**（用户要求"像导航那样"，西藏篇起）：从 Overpass 下载该地区的公路网（只发一个矩形范围，不发任何行程信息；请求要带 `-A` 和 `Accept: application/json`，服务器忙时退避重试），主干道 `motorway|trunk|primary|secondary|tertiary` 全区一份，局部缺路的地方再补 `unclassified|track|...`，然后 `python3 tools/route_from_photos.py <元数据.tsv> <首日> <末日> [终点] --raw > wp.json`、`python3 tools/snap_routes.py roads.json,minor.json:1.5 wp.json out.json`，把 `out.json` 每天的 `path` 和 `km` 写进 `data/<id>-map.js`（说明末尾加"约 X km"），再导出 GeoJSON。找不到路的短途会退回直线，脚本会列出来；某天明显绕远（比如西藏 D12 一开始绕了 160 km），通常是那段路在 OSM 里是小路，补上那一片的小路即可。公路数据只放在临时目录，不进仓库。
5. **交代"这一圈在哪"**（用户要求"稍微显示一下，不要喧宾夺主"，西藏篇起）：区域配置里可以加
   - `labels`：周边地区名（邻国、所在省区、山脉、高原），很淡、不可点击，窄屏时隐藏；`cls` 可选 `big`（区域大字）、`country`、`range`（山脉，斜体）。
   - `inset`：左下角的小位置图（SVG），整个国家的轮廓 + 所在省区染色 + 路线 + 主图范围的虚线框；用 `python3 tools/build_inset.py <NE文件夹> <章节> <区域key> <省区英文名> data/map/<名>-inset.svg 西 南 东 北` 生成（需要 Natural Earth 的 `ne_50m_admin_0_countries` 和 `ne_10m_admin_1_states_provinces`）。路线改了要重新生成。
6. **站点和路段**：从 Timeline 推出每天的移动，路径点不用太密，`smooth()` 会做平滑。站点标签方位 `pos`（t/r/b/l）要逐个调，避免和别的标签、路线重叠。

## 修过的坑（改地图样式或加图层时要重新确认）

- `css/style.css` 里全局的 `img, svg { max-width: 100% }` 会把 Leaflet 自定义 pane 里的 SVG 压成 0 宽，路线全部消失。旧版 `css/map.css` 里有覆盖规则；新的 `css/chapter.css` 只给 `img` 加了 `max-width`，不碰 `svg`，以后也别给 `svg` 加。
- 站点坐标要核对，日本篇的强罗一度被放在了箱根汤本的位置。
- 地图容器尺寸变化（字体加载、窗口缩放）后，`ResizeObserver` 会重新 `fitBounds`，直到用户自己拖动或缩放为止（`userMoved` 标记）。
- 底图 JSON 先瘦身再提交：日本篇从 5.3 MB 降到 2.3 MB，缩放到 12 级也看不出差别。
- 底图两种数据拼在一起时，疏密要一致（2026.12.05 用户："关西关东像两个方框，画面割裂"）：日本篇两块是国土地理院（只有主干道和大河），外面是 OSM，原来河流密了几十倍、道路约三倍。量法：在陆地上取几个经纬度窗口，比"每平方度的线长"，按图层调到差不多；坏数据（一条线里有很长的直段，画出来呈扇形）先删掉。具体阈值见 `data/map/README.md`。
- 飞行中变糊、一格一格跳（2026.12.05 用户："放大到一半非常糊"；2026.12.07："细节一帧一帧跳出来，不丝滑"）：Leaflet 的 canvas / svg 渲染器飞行时不重画，只把旧画面用 CSS 拉大，飞完才重画。先试过每 0.6 级 `_reset()` 一次——每次 30–50ms（要重新投影所有点），看起来就是一格一格跳，已废弃。现在底图和全程的奶白细线不用 Leaflet 的图层，`makeMap` 里自己画两块 canvas（`cvBase` 在图版下面、`cvRoute` 在图版和地名上面）：载入时每个要素投影一次存成 Path2D（参考比例 Z0=10 的像素坐标、原点取区域中心，坐标小、float32 够准），每个 `move/zoom` 事件用 microtask 合并后只换 `setTransform` 和线宽（线宽 ÷ 比例），按要素外框裁掉画面外的。实测一帧（含 Leaflet 自己的移动 + GPU 提交）日本约 5ms、西藏约 2ms。当天朱线和悬停用的隐形粗线仍是 svg。只有一份底图，没有大小两份。
- 因为底图是自己按事件画的，Leaflet 自带的 CSS 缩放动画（`zoomanim`）它跟不上：两张地图都设了 `zoomAnimation: false`，右边地图的加减号、双击改成 0.4 秒的 `flyTo`（`map.zoomIn/zoomOut/setZoomAround` 被替换）。以后加新的底图图层，要加进 `baseLayers`，不要再用 `L.geoJSON` 加到地图上，否则飞行中又会被拉大。
- 天与天之间的平移（`glide()`）：逐帧挪 `map._mapPane` 并发 `move`，结束发 `moveend`，跟 Leaflet 自己的 panBy 一样；底图每帧自己重画（见上一条），不会露白；挪过 0.35 屏时 `redrawAll()` 只重画路线的 svg。路线的 svg 渲染器显式建成 padding 0.6（`rr(pane)`），默认 0.1 平移一点就把线截掉。
- 镜头会"冲出去再弹回来"：旧版主图设了 `maxBounds`，当前 atlas 走 leanIn，Leaflet 在每次 `moveend` 后自动 `panInsideBounds`（0.25 秒的小平移）。所以自己算的镜头目标都要先过 `map._limitCenter(c, z, maxBounds)`（`clampC()`）。测法：换天时数 `moveend`，出现两次就是被弹回了。
