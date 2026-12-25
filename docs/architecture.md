# 当前实现

| 页面或数据 | 入口与关联 |
| --- | --- |
| 首页 | index.html、js/site.js、css/style.css。data/chapters.js 管顺序，首页还要载入章节清单与内容 |
| 章节 | japan.html、tibet.html 采用 plate + map。图版封面 → 01 地图 → 02 全部照片 → 下一章。旧 full 和 days 仍可回退，编辑器也能建无地图章节 |
| 内容 | data/<id>.js 管每日文字、照片引用与封面。data/<id>-photos.js 由导入工具生成。图片在 photos/<id>/ |
| 地图 | data/<id>-map.js 管范围、线路、封面取景，-places.js 关联拍摄地。data/map/ 是底图，data/routes/ 是备份 |
| 渲染 | js/chapter.js 负责章节、镜头、Canvas 底图及全程线、SVG 单日高亮。js/atlas.js 负责全程入口、分组、选日、照片条与播放。样式对应 css/chapter.css 和 css/atlas.css |
| 本地工作流 | 先看使用说明.md。tools/edit.py 与 edit.html 用于编辑，tools/photolib.py 处理照片，tools/serve.py 预览，tools/publish.py 负责发布检查 |

读现行模板核对脚本顺序、分享图和字体。旧版说明只在相应开关下适用。改路线后运行 node tools/export_routes.mjs <id> 并核对结果。只改视觉无需重导。

规范在 Git 中单独维护。编辑器发布白名单不覆盖全部规范文件，不能依赖它同步规范。个人技能与本机配置不随网站发布。

## 手机预览（待连接 Cloudflare Pages）

正式站继续由 GitHub Pages 跟随 main。计划只让 Cloudflare Pages 跟随 codex/preview，构建命令为 `python3 tools/build_preview.py`，输出目录为 `dist`。构建仅读取 Git 当前提交中的网页资源，要求输出目录不存在。预览默认按公开链接处理，禁止索引不能替代访问控制。推送前核对全部新增提交与公开素材，正式发布仍需用户明确授权。
