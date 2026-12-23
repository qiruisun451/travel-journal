---
name: travel-chapter
description: 为双语旅行手记新增或编排章节、撰写每日小记、设计封面插画，或规划首页与章节的大改版。
---

# 编排旅行章节

以仓库根目录的 AGENTS.md 为准，先对照 docs/architecture.md 和日本、西藏的实页。按本次范围选用以下内容。

- 从已有资料确认日期、目的地、每日停留、照片来源和是否需要地图。只问关键缺口。定位可支撑行程，无法证明心情或见闻。推断的文字标为草稿，保留作者自己的声音。
- 新章优先复用本地编辑器。手工接线时核对页面标题、分享元数据、data 脚本、首页加载列表与下一章顺序。封面选 coverShot，首页 highlights 兼顾横竖构图。核对 introZh、introEn、stats 与 days。依 references/site-conventions.md 的双语、日期、品牌与分享卡片约定校验。
- 选片与导入用 travel-photos。制作路线数据用 route-map，同时核对拍摄地关联。地图体验用 map-experience。无地图时实测降级页面。
- 首页章节插画按 references/illustration.md 取材。整体改版先读 references/inspiration.md，调研与目标相关的真实案例，说明可取处与冲突，做可比较的小样。未采用的构想放 docs/ideas.md。
- 按 docs/quality.md 核对成品，尤其检查从首页进入、按日浏览、打开照片、关闭返回及切换章节的完整路径。
