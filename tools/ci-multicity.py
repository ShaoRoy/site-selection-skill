#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""ci-multicity.py —— 多城市支持（无数据时不静默兜底）

从 .github/workflows/ci.yml 的内联 heredoc 抽出，让 CI 与本地 preflight 共用同一份。

用法：python tools/ci-multicity.py
退出码：0 全过；1 有失败
"""
import sys

sys.path.insert(0, 'scripts')
import site_core as sc  # noqa: E402

fail = 0

# 有基准的城市
ok = sc.benchmark("上海", "本帮菜", area=600, rent_wan=9, ticket=120)
if ok.get("matched") is True:
    print("PASS  上海可对标")
else:
    print("FAIL  上海应能对标")
    fail += 1

# 无基准的城市：必须明确报错，不得套用其他城市
miss = sc.benchmark("济南", "鲁菜", area=800)
if miss.get("city_in_benchmark") is False:
    print("PASS  济南正确报无基准")
else:
    print("FAIL  济南应报无基准，实际套用了其他城市")
    fail += 1
if miss.get("available_cities"):
    print("PASS  无基准时列出可用城市")
else:
    print("FAIL  无基准时应列出可用城市")
    fail += 1

sys.exit(1 if fail else 0)
