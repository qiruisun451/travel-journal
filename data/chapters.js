// 首页的章节目录。新增目的地时：在这里加一项，并新建对应的 data/<id>.js 和 <id>.html。
window.CHAPTERS = [
  {
    id: "japan",
    href: "japan.html",
    en: "Japan",
    zh: "日本",
    metaEn: "15 days · 2026.10.05 – 2026.10.19",
    metaZh: "十五日",
    cover: "assets/chapters/japan.jpg",  // 章节插画，显示在首页章节列表里
    paper: "#f9e9d3",                    // 手绘插画才写：画的纸色，插画完整显示、四周用这个颜色补齐。照片类封面不写，直接铺满
  },
  {
    id: "tibet",
    href: "tibet.html",
    en: "Tibet",
    zh: "西藏",
    metaEn: "13 days · 2026.08.15 – 2026.08.27",
    metaZh: "阿里大环线 · 十三日",
    cover: "assets/chapters/tibet.jpg",  // 章节封面：照片质感的生成图（Figma AI，非实拍）
  },
];
