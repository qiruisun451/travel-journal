// 京华老宋按字分成很多文件。先让封面和章节脚本用带宽，再启用已预取的字体样式表。
// defer 保证首页轮播和章节脚本已经选好了首图，也适用于编辑器生成的无照片章节。
(function () {
  var font = document.getElementById("song-font");
  if (!font) return;
  var img = document.querySelector("#cover-img, .hero-slide.first");
  function enable() {
    clearTimeout(timer);
    font.media = "all";
    if (img) {
      img.removeEventListener("load", enable);
      img.removeEventListener("error", enable);
    }
  }
  var timer = setTimeout(enable, 5000);
  if (!img || img.complete) return enable();
  img.addEventListener("load", enable);
  img.addEventListener("error", enable);
})();
