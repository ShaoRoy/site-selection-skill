#!/usr/bin/env python3
"""空间参数自洽性门禁（space-presets.json）。

为什么需要它：`seat`（前厅每座面积）、`rps`（坪效）、`turn_cap`（翻台上限）
三者受同一条恒等式约束——

    坪效 = 30 × 翻台 × 客单价 ÷ 单座面积
    → 派生翻台 turn_derived = rps × seat_indoor ÷ (30 × 客单价中位)

历史事故：参数在「旺店翻台」和「全样本坪效」之间硬凑，把火锅的座位压到
11 座（120㎡ 建筑面积）——代数上成立，物理上不可能。所以要有一条
「前厅每座面积」的物理密度锁，它比翻台校验更底层。

用法：
    python tools/check-space-params.py              # 只告警（默认），永远 exit 0
    python tools/check-space-params.py --enforce    # 有越界就 exit 1（2.10.67 参数标定后再开）
    python tools/check-space-params.py --write-baseline   # 把本次结果写进 docs/space-param-baseline.md
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRESETS = os.path.join(ROOT, "data", "space-presets.json")
BASELINE = os.path.join(ROOT, "docs", "space-param-baseline.md")

# 前厅每座面积的物理区间（㎡/座，含过道）。
# 下限 .8 是档口/吧台极限；上限 3.0 是包间为主的大店。
SEAT_MIN, SEAT_MAX = 0.8, 3.0
# 派生翻台相对 cap 的下限：低于 cap×0.3 说明参数离谱（不是"经营差"）
CAP_LOW_RATIO = 0.3


def load_presets(path=PRESETS):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def label_of(pattern):
    """给规则起个短名：取 pattern 里第一个中文字段，没有就用原文。"""
    for part in pattern.split("|"):
        if re.search(r"[\u4e00-\u9fff]", part):
            return part.strip()
    return pattern


def evaluate(rule):
    """返回一条规则的校验结果。per_sqm 规则跳过（没有座位/翻台概念）。"""
    pattern = rule.get("pattern", "")
    name = label_of(pattern)
    if (rule.get("capacity_mode") or "seat_turnover") != "seat_turnover":
        return {"name": name, "pattern": pattern, "mode": "per_sqm", "skipped": True, "issues": []}

    seat = float(rule.get("seat") or 0)
    kitchen = float(rule.get("kitchen") or 0)
    rps = float(rule.get("rps") or 0)
    cap = float(rule.get("cap") or 0)
    tmin = float(rule.get("tmin") or 0)
    tmax = float(rule.get("tmax") or 0)
    price = (tmin + tmax) / 2 if tmax > 0 else 0

    issues = []
    if not (SEAT_MIN <= seat <= SEAT_MAX):
        issues.append(f"座位密度越界：seat={seat:g}，应在 {SEAT_MIN}~{SEAT_MAX} ㎡/座")

    if price <= 0 or rps <= 0 or cap <= 0:
        issues.append("参数缺失：rps/客单区间/turn_cap 必须为正")
        return {"name": name, "pattern": pattern, "mode": "seat_turnover",
                "seat": seat, "seat_indoor": None, "turn_derived": None,
                "cap": cap, "issues": issues}

    seat_indoor = seat / (1 - kitchen) if kitchen < 1 else seat
    turn = rps * seat_indoor / (30 * price)
    if turn > cap:
        issues.append(f"派生翻台 {turn:.2f} 超过上限 {cap:g}：达到基准坪效在物理上做不到")
    elif turn < cap * CAP_LOW_RATIO:
        issues.append(f"派生翻台 {turn:.2f} 低于上限的 {CAP_LOW_RATIO:.0%}（{cap * CAP_LOW_RATIO:.2f}）：参数大概率有错")

    return {
        "name": name, "pattern": pattern, "mode": "seat_turnover",
        "seat": seat, "seat_indoor": seat_indoor, "turn_derived": turn,
        "cap": cap, "issues": issues,
    }


def duplicates(rules):
    """完全相同的 pattern 出现两次 → 后者是死规则，改顺序会静默改变行为。"""
    seen, dups = {}, []
    for r in rules:
        p = r.get("pattern", "")
        if p in seen:
            dups.append(p)
        seen[p] = True
    return dups


def render(rows, dups):
    lines = []
    lines.append("| 业态 | seat（前厅㎡/座） | seat 套内（㎡/座） | 派生翻台 | 上限 | 判定 |")
    lines.append("| --- | --- | --- | --- | --- | --- |")
    for r in rows:
        if r.get("skipped"):
            continue
        seat = f"{r['seat']:g}"
        indoor = "—" if r["seat_indoor"] is None else f"{r['seat_indoor']:.2f}"
        turn = "—" if r["turn_derived"] is None else f"{r['turn_derived']:.2f}"
        verdict = "✅" if not r["issues"] else "❌"
        lines.append(f"| {r['name']} | {seat} | {indoor} | {turn} | {r['cap']:g} | {verdict} |")
    bad = [r for r in rows if r["issues"]]
    lines.append("")
    lines.append(f"合计 {len([r for r in rows if not r.get('skipped')])} 条座位模型规则，"
                 f"{len(bad)} 条越界。")
    if dups:
        lines.append("")
        lines.append("重复规则（同 pattern 出现多次，后者永远匹配不到）："
                     + "、".join(f"`{d}`" for d in dups))
    return lines


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--enforce", action="store_true", help="有越界时 exit 1（默认只告警）")
    ap.add_argument("--write-baseline", action="store_true", help="把结果写入 docs/space-param-baseline.md")
    args = ap.parse_args(argv)

    rules = load_presets().get("rules", [])
    rows = [evaluate(r) for r in rules]
    dups = duplicates(rules)
    body = render(rows, dups)
    print("\n".join(body))

    if args.write_baseline:
        head = [
            "# 空间参数基线（`data/space-presets.json`）",
            "",
            "> 由 `python tools/check-space-params.py --write-baseline` 生成，**不要手改**。",
            "> 用途：记录「参数自洽性门禁」上线时的存量越界；2.10.67 参数重标定后应全部转 ✅。",
            "",
            "口径：`派生翻台 = rps × seat ÷ (1−kitchen) ÷ (30 × 客单价中位)`，",
            "`seat` 是前厅每座面积（㎡/座，含过道），上限 `turn_cap` 是业态旺店极限。",
            "",
        ]
        os.makedirs(os.path.dirname(BASELINE), exist_ok=True)
        with open(BASELINE, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("\n".join(head + body) + "\n")
        print(f"\n已写入 {os.path.relpath(BASELINE, ROOT)}")

    bad = [r for r in rows if r["issues"]]
    if args.enforce and bad:
        print(f"\n❌ {len(bad)} 条参数越界，拒绝入库（--enforce）")
        return 1
    if bad:
        print(f"\n⚠️ {len(bad)} 条参数越界（--warn-only，不阻断）")
    else:
        print("\n✅ 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
