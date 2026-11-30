---
name: route-map
description: 为旅行手记网站的章节做"国内路线图"（以西藏 · 阿里大环线为样板）：在没有谷歌时间线的情况下，从手机照片的定位还原每天走过的地点，沿真实公路（像导航那样）连成每天的路线并算出里程，配上 Natural Earth 底图、淡淡的周边地名和左下角的小位置图，最后导出 GeoJSON 备份。只要用户说"做路线图""画一下这趟走的路线""路线要沿公路/像高德导航那样""地图上看不出这一圈在哪""国内的行程没有时间线"，或者在新章节里需要地图，都应使用这个 skill——即使用户只是丢来一批照片说"看看我走了哪"。
---

# 国内路线图（Route map）

这是西藏篇（`tibet.html`）路线图的做法，用户看过后很满意，以后国内（以及其他没有谷歌时间线的地方）的章节都照这个来。日本篇后来也按同样的思路改成了一张大图（关西 + 关东），区别是路线来自谷歌时间线、按交通方式分别贴铁路和公路，见下面"有谷歌时间线时"。两章用同一种 GeoJSON 备份，以后可以合成一张大地图。

整体思路：**照片定位 → 每天的途经点 → 沿公路连线 → 底图 + 周边 + 小位置图 → 写进 `data/<id>-map.js` → 导出 GeoJSON**。全部在本地完成，对外只下载公开的地理数据（Natural Earth、OpenStreetMap 的一个矩形范围），不上传任何行程信息。

## 用户的要求（为什么这么做）

- **路线要真实**：最早直接用直线连照片点，用户说"地点之间的路线不真实，按高德导航的路线来连"。高德接口要用户注册开发者、申请密钥，还会把行程点发给他们，所以改成下载 OpenStreetMap 公路网、在本地按最短路走公路。
- **要看得出这一圈在哪**：用户说"不知道这一圈走到哪了，稍微显示一下，不要喧宾夺主"。所以加的是很淡的周边地名和一个小位置图，不是大面积的底色或粗边界。
- **隐私**：路线坐标在照片定位基础上取整（约 1–2 km），再贴到公路上；住处、精确坐标不出现在网站上。照片元数据表（含精确定位）只放临时目录，绝不进仓库。

## 第 1 步：拿到照片的拍摄时间和定位

国内行程通常没有谷歌时间线，但**手机照片几乎都带定位**（西藏篇 476 张手机照片里 450 多张有 GPS）；相机（Nikon Z7II）一般没有定位，不用它来定路线。

1. **把手机照片弄到 Mac 上**（读 iPhone 的坑见下面"踩过的坑"）：数据线连接、手机解锁并点"信任"，用系统自带的「图像捕捉」在列表视图里按日期找到这段旅程，点第一张、按住 Shift 点最后一张（这一步需要全屏控制），"下载"到「图片」，再整体移进 `~/Pictures/<旅程文件夹>/phone-import/`。范围可以比旅程前后各多一两天，后面按日期筛。
2. **读出时间和定位**：
   ```bash
   swiftc -O tools/photo_meta.swift -o <临时目录>/photo_meta
   cd ~/Pictures/<旅程>/phone-import && ls | grep -E "\.(HEIC|JPG)$" | grep -v "^DSC_" | tr '\n' '\0' | xargs -0 <临时目录>/photo_meta > <临时目录>/meta.tsv
   ```
   `DSC_` 开头的是相机通过 SnapBridge 同步到手机的小图，排除掉。
3. **还原每天去了哪**：按天把定位点去重（相距 8 km 内算同一处），每处取一张照片做缩略图总览，看画面认地点（路牌、石碑、湖、寺庙），再结合坐标判断。认不准的列出来问用户——西藏篇里"国王峰""喜马拉雅大转崖"是用户告诉的，"Wonarong Lake"按坐标和读音对上了昂拉仁错（Natural Earth 里的 Ngangla Ringco 也证实了）。把每天的路线、景点、起止日期整理成表给用户核对后再往下做。

## 第 2 步：沿公路连成每天的路线

```bash
python3 tools/route_from_photos.py <临时目录>/meta.tsv <首日 YYYY-MM-DD> <末日> [终点纬度,经度] --raw > <临时目录>/wp.json
tools/fetch_osm_roads.sh <南> <西> <北> <东> <临时目录>/roads.json            # 主干道，整个区域
python3 tools/snap_routes.py <临时目录>/roads.json <临时目录>/wp.json <临时目录>/out.json
```

- `route_from_photos.py --raw`：每天的途经点（取整到 0.01°，相距 3 km 内合并），每天从前一天的终点出发；最后一天没照片的返程（西藏篇最后开回拉萨）用"终点"参数补上。
- `fetch_osm_roads.sh`：从 Overpass 下载 motorway/trunk/primary/secondary/tertiary。服务器常忙，脚本会退避重试并换备用服务器。西藏全区约 130 MB。
- `snap_routes.py`：把途经点吸附到 8 km 内最近的公路，相邻两点之间走最短路（A*），算出沿路里程；找不到路或绕路超过直线 3 倍的退回直线，并逐段打印出来。

**检查每天的结果**，有两种常见问题：
- **某天明显绕远**（西藏 D12 一开始算出 508 km、往西绕到措勤）：那段实际走的路在 OSM 里是小路。给那一片补下小路再算，小路按 1.5 倍距离计，只在大路不通的地方才走：
  ```bash
  tools/fetch_osm_roads.sh <南> <西> <北> <东> <临时目录>/minor.json minor
  python3 tools/snap_routes.py <临时目录>/roads.json,<临时目录>/minor.json:1.5 <临时目录>/wp.json <临时目录>/out.json
  ```
- **少量直线段**：拍照点在观景台、湖边、盐湖这种没有登记公路的地方，6–17 km 的直线在地图上看不出来，可以接受。

全程里程要和常识对得上（西藏阿里大环线约 4200 km）。

### 有谷歌时间线时（日本篇的做法）：按交通方式分别贴线

有 `Timeline.json`（谷歌地图时间线导出，已 gitignore）时，它记录了每一段交通的方式（火车、地铁、巴士、汽车、步行）和沿途轨迹点，比照片定位更准，用它：

```bash
python3 tools/legs_from_timeline.py Timeline.json <首日> <末日> <临时目录>/legs 2 --fine
tools/fetch_osm_roads.sh <南> <西> <北> <东> <临时目录>/rail_X.json rail        # 每个去过的片区一份
tools/fetch_osm_roads.sh <南> <西> <北> <东> <临时目录>/road_X.json main        # 同上
tools/fetch_osm_roads.sh <南> <西> <北> <东> <临时目录>/expressway.json expressway   # 长途走廊（夜巴）
python3 tools/snap_routes.py rail_A.json,rail_B.json legs/rail.json legs/rail_out.json --link 0.3 --detour 1.8
python3 tools/snap_routes.py road_A.json,road_B.json,expressway.json legs/road.json legs/road_out.json --detour 1.8
```

然后每一段交通是一条线（`bus: true` 的巴士/汽车段画虚线），每天的里程是当天各段之和，徽章放在当天最长那段的中点。日本篇的组装脚本思路：读 `legs.json` + 两个 `*_out.json`，合并原来的地名、说明（去掉旧的"/ x km"，加"约 X km"），写回 `data/japan-map.js`。

日本这种**铁路、公路很密的地方**，和西藏不同的几点（都是踩出来的）：
- **只下载去过的片区**，不要下一整块大矩形：日本关西–关东整块的铁路/公路各一百多 MB，服务器会在 10 分钟时把连接掐断，只留下半个文件（脚本现在会整份解析校验）。按片区（大阪–京都–奈良–神户；东京–江之岛–箱根–富士五湖）+ 一条只含高速的长途走廊，几分钟就下完。
- **`--fine`**：途经点保留原始精度、每 3 km 取一个。取整到 1 km 会被吸附到并行的另一条线上，路线来回折返，日本第一次算出来比实际多一半。
- **`--link 0.3`**（铁路）：OSM 里不同线路在车站不共用节点，不连起来就"换不了乘"，关西机场 → 大阪成了 31 km 直线。
- **`--detour 1.8`** + 自动剪掉小环：密集路网里一个点吸附到街对面就会绕一圈。
- **Timeline 的距离偏短**（它是轨迹点之间的直线和），对照时别把它当真值：大阪 → 东京夜巴 Timeline 记 375 km，实际高速约 520 km。日本全程约 1435 km。
- 缆车（如箱根早云山 → 大涌谷）在铁路数据里没有，会退回直线，这是对的。
- 同一天两段交通之间超过 2 km 的空档（步行、没记录到）会自动补一段，免得当天的线断开。

### 多块底图拼一张大图（日本篇）

日本原有关西、关东两块国土地理院的细节底图，中间（名古屋、静冈）是空的。做法：`data` 写成数组，`js/map.js` 会把几个文件按图层合并；中间用 `python3 tools/build_fill_ne.py <NE文件夹> data/map/<名>-fill.json 整图范围 细节框1 细节框2` 补上 Natural Earth 的海和湖（只补细节框以外的部分）。水面不描边（`baseStyle: {"water": {"stroke": false}}`），否则细节框的矩形边会被画出来。小位置图挡住路线时用 `inset.position: "bottomright"` 放到空的海面上。

细节框以外如果只有海和湖，整图会一块有路网、一块空白，看起来割裂。再用 OSM 补一层淡淡的道路、铁路、河流：先 `tools/fetch_osm_roads.sh primary|railmain|river` 按几个小框分别下载（大框容易被截断），再 `python3 tools/build_fill_osm.py data/map/<名>-fill-lines.json 整图范围 --skip 细节框1 --skip 细节框2 --tol 0.0015 --min 0.015 road=… rail=… river=…`，加到 `data` 数组最后。日本篇这层约 1.4 MB。小位置图的大小用 `inset.width`（像素）调。

## 第 3 步：写进地图配置

`data/<id>-map.js` 里的 `window.CHAPTER_MAP`（`js/map.js` 只负责画，结构参考 `data/tibet-map.js`）：

- `panels`：一圈环线用**一个大面板**（`route-panels single`），比两个小图好读。
- `regions.<key>.segments`：每天一段，`path` 用 `out.json` 的路线，`km` 是沿路里程，`badge` 放在路线中点；`captions` 每天一句"D12 · A → B → C · 约 349 km"。
- `stops`：地名点，中英文名 + `D` 标签 + 所属天数。地名多时把次要的标 `minor: true`，手机上只在选中当天时显示。标签方位 `pos`（t/r/b/l）逐个调，靠地图边缘的往里放。
- `minZoom`/`maxZoom`：大范围用 4–9；`bounds` 包住整圈。
- `credit`/`attribution`：写清数据来源（"© Natural Earth · © OpenStreetMap"）。

## 第 4 步：底图、周边地名、小位置图

先下载 Natural Earth 的 GeoJSON（https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson ）到临时目录：`ne_10m_lakes`、`ne_10m_glaciated_areas`、`ne_10m_rivers_lake_centerlines`、`ne_10m_roads`、`ne_10m_admin_0_boundary_lines_land`、`ne_10m_admin_1_states_provinces`、`ne_50m_admin_0_countries`。

- **底图**：`python3 tools/build_basemap_ne.py <NE文件夹> data/map/<名>.json 西 南 东 北` → 湖（黄绿）、冰川（更白的纸）、河、路、国界（虚线），西藏全区只有约 256 KB。
- **周边地名** `labels`：邻国、所在省区（大字、最淡）、高原、山脉（斜体）。透明度 0.18–0.32，手机上隐藏。地名放在路线之间的空白处，别压在路线和地名点上。
- **小位置图** `inset`：`python3 tools/build_inset.py <NE文件夹> <章节> <区域key> <省区英文名，可逗号分隔多个，如 Xizang 或 Ōsaka,Kyōto,Tokyo> data/map/<名>-inset.svg 西 南 东 北 [--label 文字]`（日本：128 30 146 46，`--label ""` 不写字）。范围取整个国家（中国用 72 17 136 54），省区染网站的黄绿、路线细黑线、主图范围虚线框，放在地图左下角，桌面 150px、手机 92px。路线改了要重新生成。

## 第 5 步：备份与校验

- `node tools/export_routes.mjs <id>` → `data/routes/<id>.geojson`（地名点 + 每天路线 + 里程 + 说明）。每改一次路线都重新导出。
- 浏览器里看：整圈是否闭合、点每个 Day 是否高亮对、说明里的里程、手机宽度下标签是否拥挤、小位置图是否在角落里不挡路线。地图是滚动到才加载的（IntersectionObserver），浏览器面板隐藏时不会触发，验证时让面板可见或在可见的标签页里看。

## 踩过的坑

- **读 iPhone**：自己写的 ImageCaptureCore 小程序（哪怕打包成签名的 App）都会被 macOS 拦下、一直报"请解锁"；读 Mac「照片」图库的数据库被权限检查拦下；用户的 iCloud 也没同步到这台 Mac。最后能用的只有「图像捕捉」+ 数据线。手机要关掉自动锁定或保持亮屏。
- **Overpass 请求**：必须带 `User-Agent` 和 `Accept: application/json`，否则 406；忙时返回 502/504 的说明文字（不是 JSON），脚本会识别并重试。
- **临时目录会被清空**（日期变化后）：下载的公路网、`meta.tsv` 都在临时目录，丢了就按上面的命令重新生成；不要把它们放进项目。
- **桌面开了 iCloud 同步**：大文件（照片原件、公路网）不要放桌面。
