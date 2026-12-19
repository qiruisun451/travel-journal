/* 西藏：大地图上的拍摄地。一行一个地方，照片按"说明里的英文地名"自动归到这里。
   zh    地图上显示的中文名
   en    英文名，要和照片说明（data/tibet-photos.js 里 CAPTIONS 的第一项）一致；
         说明写成 "Chiu Gompa · Lake Manasarovar" 这种两段的，只要有一段对得上就行
   at    [纬度, 经度]，大致位置就够了（在地图软件里右键 / 长按可以看到）
   area  所在片区；几处挤在一起时，圆圈旁边显示这个名字。可以写两级："小片区/大片区"
   also  说明里还有哪些写法也算这里（可省略）
   road  1 = 路上随手拍的，只放一个小点、平时不显示名字（可省略）
   不要写住处的位置。 */
window.PLACES = {
  snapKm: 40,   // 照片多是在路边拍的：离当天路线 40 公里以内的点，自动贴到路线上
  list: [
    { zh: "拉萨", en: "Lhasa", at: [29.65, 91.12], area: "拉萨" },
    { zh: "曲水", en: "Qushui", at: [29.37, 90.73], area: "拉萨" },
    { zh: "岗巴拉", en: "Kamba La", at: [29.13, 90.64], area: "羊卓雍措" },
    { zh: "羊卓雍措", en: "Yamdrok Tso", at: [29.06, 90.40], area: "羊卓雍措" },
    { zh: "卡若拉冰川", en: "Karola Glacier", at: [28.89, 90.21], area: "江孜" },
    { zh: "满拉水库", en: "Manla Reservoir", at: [28.86, 89.80], area: "江孜" },

    { zh: "日喀则往拉孜", en: "Shigatse → Lhatse", at: [29.12, 88.30], area: "日喀则", road: 1 },
    { zh: "嘉措拉山口", en: "Gyatso La", at: [28.95, 87.44], area: "定日" },
    { zh: "定日", en: "Tingri", at: [28.66, 87.12], area: "定日" },
    { zh: "老定日", en: "Old Tingri", at: [28.59, 86.62], area: "定日" },
    { zh: "加乌拉山口", en: "Gawu La", at: [28.43, 87.05], area: "定日" },
    { zh: "去佩枯错的路上", en: "Road to Paiku Co", at: [28.70, 86.10], area: "佩枯错", road: 1 },
    { zh: "佩枯错", en: "Paiku Co", at: [28.85, 85.62], area: "佩枯错" },

    { zh: "宗嘎", en: "Dzongka", at: [28.86, 85.30], area: "吉隆" },
    { zh: "吉隆沟", en: "Gyirong Valley", at: [28.56, 85.32], area: "吉隆" },
    { zh: "吉隆镇", en: "Gyirong", at: [28.40, 85.32], area: "吉隆" },
    { zh: "吉隆口岸", en: "Gyirong Port", at: [28.28, 85.38], area: "吉隆" },

    { zh: "国王峰", en: "King Peak", at: [29.82, 84.69], area: "仲巴", also: ["King Peak, 5,550 m"] },
    { zh: "帕羊", en: "Paryang", at: [29.94, 83.66], area: "仲巴" },
    { zh: "玛旁雍错", en: "Lake Manasarovar", at: [30.69, 81.47], area: "冈仁波齐" },
    { zh: "塔尔钦", en: "Darchen", at: [30.97, 81.28], area: "冈仁波齐" },

    { zh: "穹窿银城", en: "Khyunglung", at: [31.13, 80.64], area: "札达" },
    { zh: "象泉河谷", en: "Sutlej Valley", at: [31.30, 80.10], area: "札达" },
    { zh: "去札达的路上", en: "Road to Zanda", at: [31.25, 80.30], area: "札达", road: 1 },
    { zh: "喜马拉雅大转崖", en: "Himalaya Turning Cliff", at: [31.40, 79.95], area: "札达" },
    { zh: "札达土林", en: "Zanda Earth Forest", at: [31.43, 79.80], area: "札达" },
    { zh: "札达", en: "Zanda", at: [31.48, 79.80], area: "札达" },

    { zh: "去昂拉仁错的路上", en: "Road to Ngangla Ringco", at: [31.90, 82.00], area: "昂拉仁错", road: 1 },
    { zh: "昂拉仁错", en: "Ngangla Ringco", at: [31.55, 83.09], area: "昂拉仁错" },
    { zh: "扎布耶茶卡", en: "Zabuye Caka", at: [31.38, 84.04], area: "措勤" },
    { zh: "彩色山", en: "Coloured Hills", at: [31.15, 84.80], area: "措勤" },
    { zh: "扎日南木错", en: "Zhari Namco", at: [30.93, 85.62], area: "措勤" },
    { zh: "去当穹错的路上", en: "Road to Dangqiong Co", at: [31.35, 86.65], area: "当穹错", road: 1 },
    { zh: "当穹错", en: "Dangqiong Co", at: [31.62, 86.72], area: "当穹错" },
    { zh: "羌塘", en: "Changtang", at: [31.85, 88.20], area: "羌塘" },
    { zh: "色林错", en: "Siling Co", at: [31.78, 88.99], area: "羌塘" }
  ]
};
