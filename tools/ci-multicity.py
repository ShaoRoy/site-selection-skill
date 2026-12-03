#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""ci-multicity.py —— 多城市支持（无数据时不静默兜底）

从 .github/workflows/ci.yml 的内联 heredoc 抽出，让 CI 与本地 preflight 共用同一份。

2026-12-03 改：城市从 20 扩到 49。「济南」原被用作「无基准城市」的测试用例，
但扩充后济南已有基准，该断言失效。改用真正不在基准库的城市
（LIBRARIES 里没有的城市，如三线城市）。

用法：python tools/ci-multicity.py
退出码：0 全过；1 有失败
"""
import sys

sys.path.insert(0, 'scripts')
import site_core as sc  # noqa: E402

fail = 0

# ① 有基准的城市：必须能对标
ok = sc.benchmark("上海", "本帮菜", area=600, rent_wan=9, ticket=120)
if ok.get("matched") is True:
    print("PASS  上海可对标")
else:
    print(f"FAIL  上海应能对标（实际 matched={ok.get('matched')}）")
    fail += 1

# ② 新增城市也要能对标（验证扩容真的生效）
for city, fmt in [("济南", "鲁菜"), ("无锡", "本帮菜"), ("泉州", "本帮菜")]:
    r = sc.benchmark(city, fmt, area=600)
    if r.get("matched") is True:
        print(f"PASS  {city}可对标（扩容后已入库）")
    else:
        print(f"FAIL  {city}应能对标（实际 matched={r.get('matched')}）")
        fail += 1

# ③ 无基准的城市：必须明确报错，不得套用其他城市
#    用三线城市（不在本轮 49 城清单），且业态必须是库里有的
#    —— 否则会先卡在「业态未匹配」，测不到城市检查这条路径
MISS_CITY = "拉萨"
MISS_FMT = "本帮菜"
miss = sc.benchmark(MISS_CITY, MISS_FMT, area=800)
if miss.get("city_in_benchmark") is False:
    print(f"PASS  {MISS_CITY}正确报无基准（业态已匹配，卡在城市维度）")
else:
    print(f"FAIL  {MISS_CITY}应报无基准，实际 city_in_benchmark={miss.get('city_in_benchmark')}")
    fail += 1
if miss.get("available_cities"):
    cities = miss["available_cities"]
    print(f"PASS  无基准时列出可用城市（{len(cities)} 个）")
else:
    print(f"FAIL  无基准时应列出可用城市（实际 {miss.get('available_cities')}）")
    fail += 1

sys.exit(1 if fail else 0)
