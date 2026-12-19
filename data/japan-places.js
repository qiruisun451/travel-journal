/* 日本：大地图上的拍摄地。一行一个地方，照片按"说明里的英文地名"自动归到这里。
   zh    地图上显示的中文名
   en    英文名，要和照片说明（data/japan-photos.js 里 CAPTIONS 的第一项）一致；
         说明写成 "Sanmon · Nanzen-ji" 这种两段的，只要有一段对得上就行
   at    [纬度, 经度]，景点或城镇的大致位置就够了（在地图软件里右键 / 长按可以看到）
   area  所在片区；几处挤在一起时，圆圈旁边显示这个名字。可以写两级："岚山/京都"
   also  说明里还有哪些写法也算这里（可省略）
   road  1 = 路上随手拍的，只放一个小点、平时不显示名字（可省略）
   不要写住处的位置。 */
window.PLACES = {
  snapKm: 0,   // 0 = 点就放在 at 的位置
  list: [
    { zh: "新世界", en: "Shinsekai", at: [34.652, 135.506], area: "大阪" },
    { zh: "道顿堀", en: "Dotonbori", at: [34.669, 135.502], area: "大阪" },
    { zh: "难波", en: "Namba", at: [34.664, 135.500], area: "大阪" },
    { zh: "心斋桥", en: "Shinsaibashi", at: [34.675, 135.501], area: "大阪" },
    { zh: "梅田", en: "Umeda", at: [34.705, 135.498], area: "大阪" },
    { zh: "大阪站", en: "Osaka Station", at: [34.702, 135.495], area: "大阪", also: ["Osaka Station City"] },
    { zh: "大阪", en: "Osaka", at: [34.687, 135.520], area: "大阪", also: ["Osaka → Tokyo"] },

    { zh: "奈良公园", en: "Nara Park", at: [34.685, 135.843], area: "奈良" },
    { zh: "东大寺", en: "Todai-ji", at: [34.689, 135.840], area: "奈良" },
    { zh: "若草山", en: "Mt. Wakakusa", at: [34.692, 135.853], area: "奈良", also: ["Wakakusa"] },

    { zh: "三十三间堂", en: "Sanjusangendo", at: [34.988, 135.772], area: "东山/京都" },
    { zh: "清水寺", en: "Kiyomizu-dera", at: [34.995, 135.785], area: "东山/京都" },
    { zh: "东山", en: "Higashiyama", at: [34.998, 135.779], area: "东山/京都" },
    { zh: "伏见稻荷", en: "Fushimi Inari", at: [34.967, 135.773], area: "伏见/京都" },
    { zh: "化野念佛寺", en: "Adashino Nenbutsu-ji", at: [35.027, 135.665], area: "岚山/京都" },
    { zh: "祇王寺", en: "Gio-ji", at: [35.023, 135.669], area: "岚山/京都" },
    { zh: "常寂光寺", en: "Jojakko-ji", at: [35.019, 135.672], area: "岚山/京都" },
    { zh: "岚山", en: "Arashiyama", at: [35.013, 135.677], area: "岚山/京都" },
    { zh: "南禅寺", en: "Nanzen-ji", at: [35.011, 135.794], area: "东山/京都" },
    { zh: "永观堂", en: "Eikan-do", at: [35.015, 135.795], area: "东山/京都" },
    { zh: "泉屋博古馆", en: "Sen-oku Hakukokan", at: [35.018, 135.792], area: "东山/京都" },

    { zh: "浅草", en: "Asakusa", at: [35.714, 139.797], area: "东京" },
    { zh: "秋叶原", en: "Akihabara", at: [35.698, 139.773], area: "东京" },
    { zh: "银座", en: "Ginza", at: [35.671, 139.765], area: "东京" },
    { zh: "涩谷", en: "Shibuya", at: [35.659, 139.700], area: "东京", also: ["Shibuya Crossing"] },
    { zh: "新宿", en: "Shinjuku", at: [35.690, 139.700], area: "东京" },

    { zh: "七里滨", en: "Shichirigahama", at: [35.303, 139.507], area: "湘南" },
    { zh: "湘南海岸", en: "Shonan", at: [35.308, 139.490], area: "湘南" },
    { zh: "江之岛", en: "Enoshima", at: [35.299, 139.480], area: "湘南" },

    { zh: "山中湖", en: "Lake Yamanaka", at: [35.421, 138.876], area: "富士山" },
    { zh: "河口湖", en: "Lake Kawaguchi", at: [35.517, 138.751], area: "富士山" },
    { zh: "大涌谷", en: "Owakudani", at: [35.243, 139.021], area: "箱根" },
    { zh: "芦之湖", en: "Lake Ashi", at: [35.204, 139.026], area: "箱根" }
  ]
};
