/* 自动生成，请勿手改。来源：_patches/build-space-presets.py */
/* 真相源：data/space-presets.json（坪效反推自 benchmarks.json） */

export const SPACE_PRESETS = {
  "version": "1.0",
  "_doc": "单一业态空间参数源。两套引擎（site_core.py / site-tools.ts）均从此读取。",
  "_priority": "用户 overrides > data/formats.json 外部规则 > 本文件 > 兜底",
  "_rps_source": "坪效由 benchmarks.json 的「月营收 ÷ 面积」反推，取代原硬编码值",
  "_merged_from": {
    "python": {
      "rules": [
        "large_|大型|酒楼",
        "tea_house|茶楼",
        "tea_drink|茶饮|咖啡",
        "convenience|便利店"
      ],
      "fallback": {
        "kitchen": 0.3,
        "seat": 2.4,
        "turn": 2.5,
        "cap": 3.5,
        "rps": 900,
        "tmin": 40,
        "tmax": 200
      }
    },
    "typescript": {
      "rules": [
        "tea_drink|milk_tea|奶茶|茶饮|咖啡",
        "convenience|便利店",
        "fast_food|fastfood|快餐|粉面|小吃",
        "tea_house|yumcha|早茶|茶楼|茶居|点心",
        "large_dining|large_yuecai|large_|酒楼|正餐大店|宴会",
        "mid_dining|dinner|正餐|餐厅"
      ],
      "fallback": {
        "kitchen": 0.3,
        "seat": 2.4,
        "turn": 2.5,
        "cap": 3.5,
        "rps": 900,
        "tmin": 40,
        "tmax": 200
      }
    }
  },
  "fallback": {
    "kitchen": 0.3,
    "seat": 2.4,
    "turn": 2.5,
    "cap": 3.5,
    "rps": 900,
    "tmin": 40,
    "tmax": 200
  },
  "rules": [
    {
      "kitchen": 0.18,
      "seat": 1.2,
      "turn": 6.0,
      "cap": 10.0,
      "rps": 2184,
      "tmin": 10,
      "tmax": 35,
      "pattern": "tea_drink|milk_tea|奶茶|茶饮|咖啡",
      "rps_source": "benchmarks.json 反推（6 业态中位）"
    },
    {
      "kitchen": 0.1,
      "seat": 0.0,
      "turn": 0.0,
      "cap": 0.0,
      "rps": 3000,
      "tmin": 5,
      "tmax": 25,
      "pattern": "convenience|便利店",
      "rps_source": "TS 硬编码（基准库无命中）"
    },
    {
      "kitchen": 0.25,
      "seat": 1.5,
      "turn": 4.0,
      "cap": 6.0,
      "rps": 1540,
      "tmin": 15,
      "tmax": 45,
      "pattern": "fast_food|fastfood|快餐|粉面|小吃",
      "rps_source": "benchmarks.json 反推（3 业态中位）"
    },
    {
      "kitchen": 0.32,
      "seat": 3.2,
      "turn": 2.5,
      "cap": 3.5,
      "rps": 734,
      "tmin": 60,
      "tmax": 130,
      "pattern": "tea_house|yumcha|早茶|茶楼|茶居|点心",
      "rps_source": "benchmarks.json 反推（1 业态中位）"
    },
    {
      "kitchen": 0.35,
      "seat": 2.8,
      "turn": 2.0,
      "cap": 3.0,
      "rps": 653,
      "tmin": 150,
      "tmax": 400,
      "pattern": "large_dining|large_yuecai|large_|酒楼|正餐大店|宴会",
      "rps_source": "benchmarks.json 反推（1 业态中位）"
    },
    {
      "kitchen": 0.3,
      "seat": 2.2,
      "turn": 2.5,
      "cap": 3.5,
      "rps": 810,
      "tmin": 60,
      "tmax": 150,
      "pattern": "mid_dining|dinner|正餐|餐厅",
      "rps_source": "benchmarks.json 反推（2 业态中位）"
    },
    {
      "kitchen": 0.35,
      "seat": 2.8,
      "turn": 2.0,
      "cap": 3.0,
      "rps": 653,
      "tmin": 150,
      "tmax": 400,
      "pattern": "large_|大型|酒楼",
      "rps_source": "benchmarks.json 反推（1 业态中位）"
    },
    {
      "kitchen": 0.32,
      "seat": 2.6,
      "turn": 2.5,
      "cap": 3.5,
      "rps": 734,
      "tmin": 50,
      "tmax": 110,
      "pattern": "tea_house|茶楼",
      "rps_source": "benchmarks.json 反推（1 业态中位）"
    },
    {
      "kitchen": 0.25,
      "seat": 1.6,
      "turn": 4.0,
      "cap": 6.0,
      "rps": 2184,
      "tmin": 10,
      "tmax": 40,
      "pattern": "tea_drink|茶饮|咖啡",
      "rps_source": "benchmarks.json 反推（6 业态中位）"
    }
  ],
  "rps_by_format": {
    "早餐包子铺档口(15-30㎡)": 1836,
    "煎饼/手抓饼/臭豆腐档口": 3070,
    "卤味凉菜熟食档口": 2855,
    "外卖纯店/幽灵厨房": 2550,
    "中式快餐档口(黄焖鸡/沙县)": 1920,
    "面馆/粉面夫妻店": 1223,
    "炸鸡汉堡(华莱士式)": 1836,
    "平价茶饮(蜜雪冰城型)": 2448,
    "新式茶饮(霸王茶姬/茶百道)": 2225,
    "高端直营茶饮(奈雪型)": 1785,
    "瑞幸/库迪咖啡联营": 2142,
    "独立精品咖啡店": 952,
    "重庆火锅(社区店)": 979,
    "海底捞式大火锅": 1402,
    "椰子鸡/粤式打边炉": 918,
    "市井小火锅(粤陈记型)": 1632,
    "烧烤堂食店": 973,
    "小龙虾夜宵店": 1320,
    "中式正餐(川湘粤家常)": 612,
    "高端中餐酒楼": 653,
    "粤式茶楼早茶": 734,
    "顺德私房菜": 979,
    "日料(中小/回转寿司)": 1530,
    "高端日料/Omakase": 2520,
    "西餐厅/牛排馆": 1008,
    "比萨快餐(达美乐式)": 1540,
    "韩式烤肉": 960,
    "居酒屋": 1224,
    "烘焙面包房": 1071,
    "蛋糕/甜品专门店": 1135,
    "轻食/沙拉健康餐": 1088,
    "自助餐": 799,
    "酒吧/清吧/Livehouse": 807,
    "团餐/企事业食堂": 680,
    "螺蛳粉专门店(柳州/好欢螺型)": 1835,
    "酸菜鱼专门店(太二型)": 1222,
    "烤鱼店(探鱼/江边城外)": 973,
    "串串香/冷锅串串": 1402,
    "鸭脖卤味(绝味/周黑鸭档口)": 6120,
    "肠粉店/粥铺早市": 1633,
    "隆江猪脚饭/海南鸡饭": 2303,
    "烧腊店/烧鹅饭": 1980,
    "广式糖水铺": 1190,
    "精品咖啡(Manner/M Stand档口)": 4080,
    "冰淇淋/酸奶专门店": 2040,
    "越南河粉PHO/东南亚餐": 907,
    "社区食堂/长者饭堂": 536,
    "预制菜体验店": 1088,
    "武汉热干面": 1263,
    "小笼包(24小时营业)": 1530,
    "馄饨店": 1708
  }
} as const
