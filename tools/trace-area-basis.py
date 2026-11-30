#!/usr/bin/env python3
"""溯源 `data/benchmarks.json` 的面积口径（建筑面积 vs 套内）。

为什么必须查清：v2.10.67 之前，引擎把「后厨占比」乘在**建筑面积**上，
而行业口径（JGJ 64-2017 餐厨比、用户实操参数表）都是**占套内**。
同一个 0.35，乘在建筑面积上等于后厨占了近一半；座位数再按营业面积算，
两处口径混用 → 1200㎡ 酒楼算出 278 座（实际约 190 座，虚高 45%）。

而 `rps`（坪效基准）是从基准库反推的：
    rps = median(月营收 ÷ 基准库 area_sqm)
基准库的 area 到底是什么口径，直接决定 rps 是什么口径——
搞错的话，整套参数平移全是错的。

本脚本用**三条互相独立的证据**判定口径，每条都可复算：

    证据 A（最强） 租金单价交叉验证
        基准库 rent ÷ area 的中位，与广州 48 条真实谈铺记录的两种口径单价对照。
        租金按建筑面积收，所以只有「基准库 area 是建筑面积」时，
        基准库单价 ÷ 实用率 才等于实测的「实用面积口径单价」。

    证据 B 单方造价量级
        基准库 investment ÷ area 的分位数，应落在 data/formats.json
        给出的各业态装修+设备单方造价区间内。

    证据 C 物理翻台区间反证
        用基准库的日客流 ÷ 按两种口径推的座位数，看哪种解释落在
        用户实操参数表的翻台区间内。

用法：
    python tools/trace-area-basis.py            # 打印三条证据与结论
    python tools/trace-area-basis.py --json     # 机器可读输出
"""
import argparse
import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BENCH = os.path.join(ROOT, "data", "benchmarks.json")
CALIB = os.path.join(ROOT, "data", "calibration", "guangzhou-2024q4.json")
FORMATS = os.path.join(ROOT, "data", "formats.json")

# 用户实操参数表：业态 → (前厅每座㎡, 后厨占套内, 翻台区间)
OPS = {
    "中式正餐(川湘粤家常)": (2.6, 0.35, 1.2, 2.2),
    "粤式茶楼早茶": (2.6, 0.32, 1.2, 2.2),
    "重庆火锅(社区店)": (2.0, 0.315, 2.5, 4.0),
    "串串香/冷锅串串": (1.9, 0.315, 2.8, 4.2),
    "韩式烤肉": (2.1, 0.285, 2.2, 3.5),
    "面馆/粉面夫妻店": (1.3, 0.29, 4.0, 6.0),
    "西餐厅/牛排馆": (2.4, 0.26, 1.8, 3.0),
    "新式茶饮(霸王茶姬/茶百道)": (0.9, 0.185, 3.0, 5.0),
    "独立精品咖啡店": (2.1, 0.15, 1.5, 2.8),
    "烘焙面包房": (2.6, 0.35, 1.6, 2.6),
    "日料(中小/回转寿司)": (2.4, 0.285, 1.8, 2.8),
    "团餐/企事业食堂": (1.3, 0.35, 4.0, 6.0),
}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    with open(BENCH, encoding="utf-8-sig") as fh:
        bench = json.load(fh)
    with open(CALIB, encoding="utf-8-sig") as fh:
        calib = json.load(fh)
    with open(FORMATS, encoding="utf-8-sig") as fh:
        formats = json.load(fh)

    rows = bench["rows"]
    util = float(calib["usable_ratio"]["median"])
    out = {"util_rate": util, "rows": len(rows), "data_basis": bench.get("data_basis")}

    # ── 证据 A：租金单价交叉验证 ────────────────────────────────────────
    gz = [r for r in rows if r["city"] == "广州" and r.get("rent_wan") and r.get("area_sqm")]
    unit = sorted(r["rent_wan"] * 10000 / r["area_sqm"] for r in gz)
    bench_unit = statistics.median(unit)
    nfa_med = float(calib["unit_price_by_basis"]["nfa"]["median"])
    quoted_med = float(calib["unit_price_by_basis"]["quoted_unspecified"]["median"])
    a_as_building = abs(bench_unit / util - nfa_med) / nfa_med
    a_as_indoor = abs(bench_unit - nfa_med) / nfa_med
    out["evidence_a"] = {
        "bench_unit_price_median": round(bench_unit, 1),
        "calib_nfa_median": nfa_med,
        "calib_quoted_median": quoted_med,
        "if_area_is_building": {"implied_unit": round(bench_unit / util, 1), "rel_diff": round(a_as_building, 4)},
        "if_area_is_indoor": {"implied_unit": round(bench_unit, 1), "rel_diff": round(a_as_indoor, 4)},
        "verdict": "building" if a_as_building < a_as_indoor else "indoor",
    }

    # ── 证据 B：单方造价量级 ────────────────────────────────────────────
    ranges = {}
    for f in formats.get("formats", []):
        r = (f.get("ratios") or {}).get("investment_per_sqm")
        if r:
            ranges[f["label"]] = r
    inv = sorted(r["investment_wan"] * 10000 / r["area_sqm"]
                 for r in rows if r.get("investment_wan") is not None and r.get("area_sqm"))
    lo_all = min(v[0] for v in ranges.values())
    hi_all = max(v[1] for v in ranges.values())
    out["evidence_b"] = {
        "formats_range": [lo_all, hi_all],
        "bench_p25": round(inv[len(inv) // 4], 1),
        "bench_median": round(statistics.median(inv), 1),
        "bench_p75": round(inv[len(inv) * 3 // 4], 1),
        "inside_range": bool(inv[len(inv) // 4] >= lo_all * 0.6 and inv[len(inv) * 3 // 4] <= hi_all * 1.2),
    }

    # ── 证据 C：物理翻台区间反证 ────────────────────────────────────────
    hits = {"indoor": 0, "building": 0}
    total = 0
    detail = []
    for fmt, (seat, k, lo, hi) in OPS.items():
        r = next((x for x in rows if x["city"] == "广州" and x["format"] == fmt), None)
        if not r:
            continue
        total += 1
        dc = r["daily_customers"]
        row = {"format": fmt}
        for label, mul in (("indoor", 1.0), ("building", util)):
            dining = r["area_sqm"] * mul * (1 - k)
            seats = dining / seat
            t = dc / seats
            row[label] = {"seats": round(seats), "turnover": round(t, 2)}
            if lo <= t <= hi:
                hits[label] += 1
        detail.append(row)
    out["evidence_c"] = {"hits": hits, "total": total, "detail": detail}

    # ── 结论 ───────────────────────────────────────────────────────────
    a = out["evidence_a"]
    c = out["evidence_c"]
    votes = {"building": 0, "indoor": 0}
    if a["verdict"] == "building":
        votes["building"] += 1
    else:
        votes["indoor"] += 1
    votes["building" if c["hits"]["building"] > c["hits"]["indoor"] else "indoor"] += 1
    if out["evidence_b"]["inside_range"]:
        votes["building" if out["evidence_b"]["bench_median"] < hi_all else "indoor"] += 1
    out["votes"] = votes
    out["conclusion"] = "building" if votes["building"] > votes["indoor"] else "indoor"

    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    print("=" * 78)
    print("基准库面积口径溯源（data/benchmarks.json）")
    print("=" * 78)
    print(f"样本 {out['rows']} 行，data_basis = {out['data_basis']}")
    print(f"实用率（广州实测中位）= {util}")
    print()
    print("【证据 A】租金单价交叉验证（最强判据）")
    print(f"  基准库广州 rent÷area 中位        : {a['bench_unit_price_median']:.0f} 元/㎡/月")
    print(f"  校准样本「实用面积口径」单价中位  : {a['calib_nfa_median']:.0f} 元/㎡/月")
    print(f"  若 area=建筑面积 → 折实用面积口径  : {a['if_area_is_building']['implied_unit']:.0f}"
          f"（与实测差 {a['if_area_is_building']['rel_diff']*100:.1f}%）")
    print(f"  若 area=套内    → 直接等于单价    : {a['if_area_is_indoor']['implied_unit']:.0f}"
          f"（与实测差 {a['if_area_is_indoor']['rel_diff']*100:.1f}%）")
    print(f"  → 判定：{a['verdict']}")
    print()
    print("【证据 B】单方造价量级")
    e = out["evidence_b"]
    print(f"  formats.json 各业态区间          : {e['formats_range'][0]}~{e['formats_range'][1]} 元/㎡")
    print(f"  基准库 investment÷area 分位      : p25 {e['bench_p25']:.0f} / 中位 {e['bench_median']:.0f}"
          f" / p75 {e['bench_p75']:.0f}")
    print(f"  → 落在合理区间内：{'是' if e['inside_range'] else '否'}")
    print()
    print("【证据 C】物理翻台区间反证（用实操单座+后厨）")
    for row in detail:
        print(f"  {row['format'][:18]:<20} 套内解释 {row['indoor']['seats']:>4} 座 {row['indoor']['turnover']:>5.2f} 次"
              f" ｜ 建筑解释 {row['building']['seats']:>4} 座 {row['building']['turnover']:>5.2f} 次")
    print(f"  → 落在实操翻台区间：套内解释 {c['hits']['indoor']}/{c['total']}，建筑解释 {c['hits']['building']}/{c['total']}")
    print()
    print("-" * 78)
    print(f"投票：{votes}  →  结论：基准库 area_sqm 是【{out['conclusion']}】口径")
    print(f"推论：rps = median(月营收 ÷ area) 天然就是【{out['conclusion']}口径】坪效，")
    print(f"      口径迁移对 rps 是零数值改动；需要改的是引擎把它当成了另一种口径来用。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
