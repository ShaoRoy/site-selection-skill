#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""ci-finance-regression.py —— 财务口径回归（关键数字）

从 .github/workflows/ci.yml 的内联 heredoc 抽出，让 CI 与本地 preflight 共用同一份。
抽出的理由：内联断言无法本地单跑，改参数后只能等 CI 报红才知道断言语没同步
（v2.10.71~73、v2.10.78 都因此连续多轮 CI 红）。

**改物理锚（space-presets 的 seat / kitchen 等）必须同步这里的期望值。**

用法：python tools/ci-finance-regression.py
退出码：0 全过；1 有失败
"""
import sys

sys.path.insert(0, 'scripts')
import site_core as sc  # noqa: E402

p = {"daily_revenue": 30000, "gross_margin": 0.62, "monthly_rent": 120000,
     "monthly_labor": 150000, "monthly_other_fixed": 40000,
     "initial_investment": 3200000}
r = sc.finance(p, area=1200, space={"avg_ticket": 230},
               catchment="L2", code="large_yuecai")
b = r["per_scenario"]["base"]

checks = [
    ("营收 990000", abs(b["revenue"] - 990000) < 1),
    ("现金净流 259250", abs(b["monthly_cash_flow"] - 259250) < 1),
    ("会计净利 205916.67", abs(b["net_profit"] - 205916.67) < 1),
    ("现金回本 12.3 月", abs(b["payback_static_months"] - 12.3) < 0.05),
    ("会计回本 15.5 月", abs(b["accounting_payback_months"] - 15.5) < 0.05),
    ("极限租金保本 379250", abs(b["max_rent_breakeven"] - 379250) < 1),
    # v2.10.26 起锚点取基准档；186165.34 是保守档值，改由下一条断言保护
    ("锚点（基准档） 290361.11", abs(r["recommendation"]["target_rent"] - 290361.11) < 1),
    ("保守档压力下限 186165.34", abs(r["recommendation"]["target_rent_conservative"] - 186165.34) < 1),
    ("保本红线（基准档） 379250", abs(r["recommendation"]["ceiling_rent"] - 379250) < 1),
    # 座位由 data/space-presets.json 的 large_yuecai 决定（seat=2.6 ㎡/座、kitchen=0.32）：
    # 1200 × 商场铺实用率 0.57 → 套内 684 → ×(1−0.32) → 营业面积 465.12 → ÷2.6 = 178 座。
    # 2026-12-03：实用率改为按【铺面类型】（商场铺 0.57 / 街铺 0.80），不再按面积分档。
    #   未指定 property_type → 商场铺 0.57，座位从 266 变 178。
    # 对照：property_type='street' 时 1200×0.80 → 251 座（同用例 selftest 里验证）。
    # 改物理锚或实用率必须同步这个期望值——v2.10.71~73 就因断言未同步连续三版 CI 红。
    ("座位 178（商场铺 0.57）", r["space_model"]["seats"] == 178),
]

# 敏感度档位一致：四行 anchor_base 必须都等于 recommendation.target_rent（同走 base 档）。
# v2.10.36 之前两端扰动取 pessimistic、基准列取 base，同一张表混两个档，跨引擎比对才抓得到。
sens = r.get("sensitivity") or []
if not sens:
    print("FAIL  敏感度表缺失：finance().sensitivity 为空")
    sys.exit(1)
anchor_base_vals = [row.get("anchor_base") for row in sens]
tgt = r["recommendation"]["target_rent"]
checks.append(("敏感度 4 行 anchor_base 均等于 target_rent",
               all(v is not None and abs(v - tgt) < 0.01 for v in anchor_base_vals)))

fail = [n for n, ok in checks if not ok]
for n, ok in checks:
    print(('PASS  ' if ok else 'FAIL  ') + n)
sys.exit(1 if fail else 0)
