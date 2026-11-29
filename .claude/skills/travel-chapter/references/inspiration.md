# 设计参考（大改版前的调研记录）

这里存放"大改版前的参考调研"的结果（做法见 `SKILL.md` 的同名一节）。
**这是参考资料，不是规范**：网站唯一的标准仍然是 `site-conventions.md`。用户认可的借鉴点，才写进规范。

## 怎么填

每次调研新起一节，写明日期和目的；每个参考网站一条，按下面的格式。只学方法，不照搬某个网站的具体样子。

```
### <网站名>（<网址>）
- 类型：个人旅行记录 / 摄影日志 / 编辑型杂志 / 旅行 App ……
- 好在哪：版式、字体、配色、留白，各用一两句说清楚（截图存 `preview/inspiration/`，该目录已 gitignore，不提交）。
- 我们可以借鉴：具体到哪个页面、哪个元素。
- 和现有规范冲突、不能照搬：对照 site-conventions.md 写。
- 用户决定：采纳 / 不采纳 / 以后再说（采纳的写进 site-conventions.md 或 ideas.md，并注明日期）。
```

## 已有的调研

### 2026.11 · 首页背景：可交互的世界地图
- 看过的方向：地形晕渲图（Natural Earth / shadedrelief.com）、3D 地球（Stripe、GitHub 官网）、真实瓦片地图 + flyTo（Polarsteps、Mapbox / MapLibre 示例）、水彩地图（Stamen Watercolor）。
- 用户决定：采纳"真实瓦片地图 + flyTo"，以后实施，详见 `ideas.md`；其余三种不采纳（"效果一般"）。
