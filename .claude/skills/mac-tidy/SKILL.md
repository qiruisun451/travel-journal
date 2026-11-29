---
name: mac-tidy
description: 整理这台 Mac 的桌面、「下载」和 iCloud 云盘：盘点并按类别归档，清理装完软件留下的安装包（.dmg/.pkg/.app 安装器），找出完全重复的文件，把证件（护照、身份证、签证、居留卡、学生证、证件照等）集中到「文稿/证件」并去重。所有删除先列清单、等用户确认，再移到废纸篓，并留下可撤销的日志。只要用户说"整理一下电脑/桌面/下载/iCloud""桌面太乱了""清理安装包""找重复文件""把证件放一起""腾点空间"，或者又攒了一堆截屏和下载，都应使用这个 skill——即使没提"整理"两个字。
---

# 整理 Mac（mac-tidy）

2026 年 11 月第一次整理桌面、「下载」和 iCloud 云盘时定下了这套做法，用户认可了。以后再整理就照这个来：**先盘点 → 列方案、提问 → 只移动 → 列待删清单、等确认 → 移到废纸篓 → 复查**。

## 铁律

- **回复用中文，少用术语。** 说"文件指纹"不说"哈希"，说"只在云端"不说"dataless"。
- **不碰 `~/Desktop/japan travel website`**（这个网站项目本身）。盘点和移动都跳过它，脚本用 `--skip` 排除。
- **删除 = 先列清单 → 用户明确说可以 → 移到 `~/.Trash`。** 绝不 `rm`，也不替用户清空废纸篓。用户说"按方案来"，只算同意了方案里**写明**的那几项；新冒出来的文件要再问。
- **只移动不覆盖**：目标已存在就跳过并报告。每次移动和删除都记日志，日志统一放在 `~/Documents/整理记录/`（`移动记录.tsv`、`废纸篓记录.tsv`，追加写）。
- **证件是敏感信息**：不上传、不发给任何外部服务，回复里不打证件号码。判断是不是证件、是否重复，只用文件名、尺寸、文件指纹和本机的图片相似度比较（`similar_images.py`）。**不要用 Read 打开证件图片**，那会把内容发给模型；确实要看内容，先问用户，或者请用户在「访达」里选中文件按空格自己看。
- **`IMG_` 开头的文件不能只凭文件名批量处理**："下载"里混着普通照片和证件照。
- 别的会话或用户可能同时在改文件，动手前重新列一遍目录，不要凭上次的记忆。

## 这台 Mac 的特殊情况

- **桌面和「文稿」开了 iCloud 同步**，所以 `~/Documents/证件` 本身也在 iCloud 上。iCloud 云盘的真实路径是 `~/Library/Mobile Documents/com~apple~CloudDocs`（里面的 `Desktop`、`Documents` 只是指向本机的快捷方式，别重复处理）。
- **很多文件只在云端**（文件标志带 `0x40000000`）。读取它们会触发下载，可能很慢甚至卡住。所以：盘点只看元数据；找重复默认跳过这些文件，需要比对时先告诉用户大约要下载多少、征得同意，再加 `--download`，并且放到后台跑。
- 用「访达」删 iCloud 文件可能失败（提示"需要下载该项目"），用 `mv` 移到 `~/.Trash/` 就行。
- 命令行列不出 `~/.Trash` 的内容，也读不了「照片」图库（系统权限）。
- 没有 `timeout` 命令；耗时长的命令用后台运行。
- **截屏**：用户双击右 Shift 截屏，这是 Karabiner 把它映射成 ⌘⌃⇧4，**截图只进剪贴板、不存成文件**。想让存档用的截图进固定文件夹，请用户自己按 ⌘⇧5 →「选项」→「存储位置」去改，属于系统设置，不替用户改。

## 第 1 步：盘点（只读）

```bash
S=<会话的 scratchpad>; K="$HOME/Desktop/japan travel website/.claude/skills/mac-tidy/scripts"
python3 -I "$K/inventory.py" ~/Desktop ~/Downloads --skip "$HOME/Desktop/japan travel website"
python3 -I "$K/inventory.py" "$HOME/Library/Mobile Documents/com~apple~CloudDocs"
python3 -I "$K/find_dups.py" ~/Desktop ~/Downloads ~/Documents "$HOME/Library/Mobile Documents/com~apple~CloudDocs" --skip "$HOME/Desktop/japan travel website"
python3 -I "$K/similar_images.py" "$S" ~/Desktop ~/Downloads ~/Documents/证件
```

**安装包能不能删**：对照 `ls /Applications ~/Applications` 和 `/Library/Input Methods`（输入法）。下载来源可以用 `mdls -name kMDItemWhereFroms <文件>` 查（例如 `dsh-*.dmg` 来自 DeepSeek，对应 DeepSeek Harness）。分三类：已装好的可以删；没装的让用户决定；Windows 的 `.exe` 在 Mac 上用不了。

**找证件**：先用文件名找（护照、護照、passport、身份证、身分證、签证、簽證、visa、evisa、brp、居留、驾照、学生证、National-Insurance……），也可以用 Spotlight：
`mdfind -onlyin ~ 'kMDItemFSName == "*护照*"c || kMDItemFSName == "*passport*"c || ...'`。
再用 `similar_images.py` 把和已知证件长得像的图片找出来，例如学生证的原始照片、证件照的缩小版。

## 第 2 步：列方案和问题

方案写成一个 markdown 文件（盘点表、安装包分类、完全重复的文件、证件清单、建议的文件夹结构、待删清单）。发给用户时先说结论，再提需要确认的问题。

**重复的标准（用户选的）**：只有**内容一模一样**（文件指纹相同）才算重复，留一份，其余移到废纸篓。缩小版、裁剪版、不同次扫描的 PDF 都不算重复，全部保留。保留哪一份：优先留名字清楚的、留在分类文件夹里的、留在 iCloud 里的那份。

## 第 3 步：移动

把清单写成 TSV（`源路径<TAB>目标文件夹`，都相对 `~`），用：

```bash
python3 -I "$K/move_with_log.py" 清单.tsv ~/Documents/整理记录/移动记录.tsv
```

撤销：`python3 -I "$K/move_with_log.py" --undo ~/Documents/整理记录/移动记录.tsv`（按日志倒序移回）。

### 已经定下来的文件夹结构

```
~/Documents/证件/      护照  身份证  学生证  签证  英国居留卡  证件照  其他
~/Desktop/             截图/2025 截图/2026  学习与项目  图片  视频  个人资料
                       （「个人资料/7 ~BNM,.:」是一整套英国签证申请材料，别拆开）
~/Downloads/           电子书  照片  图片与截图  学习资料  待确认-可能是证件
                       个人资料/{学历与证明, 财务, 旅行, 简历}
iCloud 云盘/           照片  视频  旅行/{2024-12 西班牙, 其他}  财务  个人资料
                       求职  学习  电子书  待确认
```

新文件按这个结构归档，不要另起一套。证明类材料（在读证明、学位证书、成绩单、学信网报告、六级准考证、英国身份证明）**不算证件**，放「个人资料/学历与证明」或 iCloud「个人资料」。看不出是什么的文件放「待确认」，让用户自己看。

## 第 4 步：待删清单 → 确认 → 废纸篓

清单尽量写成 `待删路径<TAB>保留的那份路径`，脚本删之前会重新比对两者，不同就不删：

```bash
python3 -I "$K/trash_with_log.py" 待删清单.txt ~/Documents/整理记录/废纸篓记录.tsv
```

告诉用户：废纸篓还没清空，右键「放回原处」就能找回；iCloud 里删掉的文件，在 iCloud 网页版的「最近删除」里也能找回。

## 第 5 步：复查

重新列出桌面、「下载」、iCloud 最外层和 `~/Documents/证件` 的内容，在网站项目里跑一次 `git status --short`，确认整理没有改到项目，再如实汇报：做了什么、还剩哪些等用户决定。

## 一直留给用户决定、不要自作主张删的

- 来源不明或没装的安装包（上次是 Codex.dmg、盈透 TWS `ntws-*.dmg`、Meta-AI.dmg，还有一个 203MB 的 `claude` 程序）
- 敏感文本：`github-recovery-codes.txt`（建议存进密码管理器后再删）、`users.json`、`Timeline.json`、`Shadowrocket.json`
- 桌面上的 App 替身（哔哩哔哩、抖音、播客）、`Old_Homebrew`（属于系统管理员）、「权限全开成功.txt」
- 「待确认」类文件夹里的东西

## 推荐给用户的习惯

- 装完软件就把 .dmg 推出并删掉
- 桌面右键「使用叠放」
- 恢复码、密码不要放在「下载」里
- 「系统设置 → 通用 → 储存空间」可以打开"自动清倒废纸篓"
- 想用现成插件：Shipshape（整理文件夹，能撤销）、mac-disk-cleaner（找大文件、清缓存）
