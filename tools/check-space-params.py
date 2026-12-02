#!/usr/bin/env python3
"""空间参数自洽性门禁（data/space-presets.json）。

为什么需要它：空间参数一旦互不自洽，报出来的是**看起来有依据的错数字**——
比明显报错更难发现。历史上踩过两次：

1. 把「旺店翻台」和「全样本坪效」硬凑进一条恒等式，火锅被压成 11 座
   （120㎡ 建筑面积），代数上成立、物理上不可能。
2. 后厨占比乘在建筑面积上、座位又按营业面积算，两次口径混用，
   座位数虚高 45%（1200㎡ 酒楼给 278 座，实际约 190 座）。

所以门禁校验的不是「数好不好看」，而是**几组参数之间必须成立的关系**。

v2.10.67 起的模型（口径已统一，见 data/space-presets.json 的 _area_basis）：

    套内 = 建筑面积 × util_rate
    后厨 = 套内 × kitchen          （kitchen 是「占套内」比）
    前厅 = 套内 − 后厨
    座位 = 前厅 ÷ seat             （seat 是前厅每座面积，物理锚）
    翻台 = 日客流 ÷ 座位
    风险五档 = 由 turn 与 cap 派生（不另存第二张阈值表）

校验项：

    A 座位密度    0.8 ≤ seat ≤ 3.0 ㎡/座（前厅口径）
    B 后厨占比    0.05 ≤ kitchen ≤ 0.70（占套内）
    C 翻台自洽    0.2 ≤ turn ≤ cap 且 turn ≥ cap × 0.3
    D 座位规模    120㎡ 建筑面积下的座位数落在 4~80
    E 风险档位    告警线 ≤ 绿色下界 ≤ 绿色上界 ≤ 物理上限（派生量必须单调）
    F 客单区间    0 < tmin < tmax
    G 产能模式    per_sqm 规则不得带 seat/turn/cap（非餐饮没有座位概念）
    H 路由        无重复 pattern；每条规则的 label 首次命中自己；内置业态码可达

用法：
    python tools/check-space-params.py              # 校验（默认 --enforce，越界 exit 1）
    python tools/check-space-params.py --warn-only  # 只告警不阻断
    python tools/check-space-params.py --write-baseline  # 把结果写进 docs/space-param-baseline.md
"""
import argparse
import json
import os
import re
import sys

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRESETS = os.path.join(ROOT, "data", "space-presets.json")
BASELINE = os.path.join(ROOT, "docs", "space-param-baseline.md")
FORMATS = os.path.join(ROOT, "data", "formats.json")

# 前厅每座面积的物理区间（㎡/座，含过道与动线）。
# 下限 0.8 是吧台/档口极限；上限 3.0 是包间为主的大店。
SEAT_MIN, SEAT_MAX = 0.8, 3.0
# 后厨占套内面积的合理区间：下限 0.05（纯零售/纯外带），上限 0.70（纯外卖店）
KITCHEN_MIN, KITCHEN_MAX = 0.05, 0.70
# 翻台绝对下限（次/日）：低于此不是「经营差」，是参数有误
TURN_ABS_MIN = 0.2
# 常规翻台相对旺店上限的下限
CAP_LOW_RATIO = 0.3
# 座位规模合理性校验用的样例建筑面积（㎡）
SAMPLE_BUILDING_AREA = 120
SEATS_MIN, SEATS_MAX = 4, 80

# 必须能被某条规则命中的内置业态码（漏一个 → 空间模型落空 → missing_benchmark）
BUILTIN_CODES = [
    "mid_dining", "large_yuecai", "large_dining", "tea_house",
    "tea_drink", "fast_food", "convenience",
]


def load_presets(path=PRESETS):
    with open(path, encoding="utf-8-sig") as fh:
        return json.load(fh)


def derive_band(normal_turnover, turnover_cap):
    """翻台风险五档的派生式——必须与两侧引擎逐字一致（site-tools.ts / site_core.py）。"""
    if not (normal_turnover and normal_turnover > 0):
        return None
    if not (turnover_cap and turnover_cap > 0):
        return None
    return {
        "alert_below": normal_turnover * 0.6,
        "warn_low": normal_turnover * 0.6,
        "warn_high": normal_turnover * 0.85,
        "normal_low": normal_turnover * 0.85,
        "normal_high": min(normal_turnover * 1.15, turnover_cap),
        "max_real": turnover_cap,
    }


def evaluate(rule, util_rate):
    """返回一条规则的校验结果。per_sqm 规则只做 G/H 类校验。"""
    label = rule.get("label") or rule.get("key") or rule.get("pattern", "")
    mode = rule.get("capacity_mode") or "seat_turnover"
    issues = []

    seat = rule.get("seat")
    kitchen = rule.get("kitchen")
    turn = rule.get("turn")
    cap = rule.get("cap")
    tmin = rule.get("tmin")
    tmax = rule.get("tmax")

    row = {
        "key": rule.get("key"), "label": label, "pattern": rule.get("pattern", ""),
        "mode": mode, "issues": issues,
        "seat": seat, "kitchen": kitchen, "turn": turn, "cap": cap,
        "seats_sample": None, "band": None,
    }

    # I：堂食营收占比（v2.10.68），必须在 [0,1]；座位模型规则必须有该字段
    dine = rule.get("dine_in_share")
    if mode == "seat_turnover":
        if dine is None:
            issues.append("座位模型规则缺少 dine_in_share（堂食营收占比）")
        else:
            try:
                d = float(dine)
                if not (0 <= d <= 1):
                    issues.append(f"dine_in_share={d:g} 越界，应在 [0,1]")
            except (TypeError, ValueError):
                issues.append(f"dine_in_share={dine!r} 不是数字")

    if mode != "seat_turnover":
        # G：非餐饮不得带座位/翻台概念
        for k in ("seat", "turn", "cap"):
            if rule.get(k) is not None:
                issues.append(f"per_sqm 规则不应带 {k}={rule.get(k)!r}（非餐饮没有座位产能概念）")
        return row

    if seat is None or turn is None or cap is None:
        issues.append("座位模型规则缺少 seat / turn / cap")
        return row

    seat = float(seat)
    kitchen = float(kitchen or 0)
    turn = float(turn)
    cap = float(cap)

    # A 座位密度
    if not (SEAT_MIN <= seat <= SEAT_MAX):
        issues.append(f"座位密度越界：seat={seat:g}，应在 {SEAT_MIN}~{SEAT_MAX} ㎡/座（前厅口径）")

    # B 后厨占比
    if not (KITCHEN_MIN <= kitchen <= KITCHEN_MAX):
        issues.append(f"后厨占比越界：kitchen={kitchen:g}，应在 {KITCHEN_MIN}~{KITCHEN_MAX}（占套内）")

    # C 翻台自洽
    if turn > cap:
        issues.append(f"常规翻台 {turn:g} 超过旺店上限 {cap:g}")
    elif turn < cap * CAP_LOW_RATIO:
        issues.append(f"常规翻台 {turn:g} 低于上限的 {CAP_LOW_RATIO:.0%}（{cap * CAP_LOW_RATIO:.2f}）：参数大概率有误")
    if turn < TURN_ABS_MIN:
        issues.append(f"常规翻台 {turn:g} 低于绝对下限 {TURN_ABS_MIN}：不是经营差，是参数有误")

    # D 座位规模（用默认实用率做样例）
    if seat > 0:
        indoor = SAMPLE_BUILDING_AREA * util_rate
        seats = indoor * (1 - kitchen) / seat
        row["seats_sample"] = seats
        if not (SEATS_MIN <= seats <= SEATS_MAX):
            issues.append(f"{SAMPLE_BUILDING_AREA}㎡ 建筑面积下算得 {seats:.0f} 座（应在 {SEATS_MIN}~{SEATS_MAX}）")

    # E 风险档位单调
    band = derive_band(turn, cap)
    row["band"] = band
    if band is None:
        issues.append("turn/cap 不足，无法派生风险档位")
    else:
        seq = [band["alert_below"], band["warn_low"], band["warn_high"],
               band["normal_low"], band["normal_high"], band["max_real"]]
        if any(seq[i] > seq[i + 1] for i in range(len(seq) - 1)):
            issues.append("派生风险档位非单调：" + " ≤ ".join(f"{v:.4f}" for v in seq))

    # F 客单区间
    if tmin is None or tmax is None or not (0 < float(tmin) < float(tmax)):
        issues.append(f"客单价区间非法：tmin={tmin!r} tmax={tmax!r}")

    return row


def formats_fold_issues(rules):
    """F 类：data/formats.json 里带 space 覆盖的业态，必须已折进参数源。

    v2.10.67 起，业态专属空间参数由 _patches/build-space-presets-v2.py
    统一折进 data/space-presets.json（优先级最高的规则），两侧引擎只读这一份。
    如果 formats.json 加了新的 space 覆盖却忘了重新生成参数源，
    该业态的参数会被静默忽略——所以这里做交叉检查。
    """
    issues = []
    try:
        with open(FORMATS, encoding="utf-8-sig") as fh:
            fmts = json.load(fh).get("formats") or []
    except (OSError, ValueError):
        return ["读不到 data/formats.json"]
    pats = [r.get("pattern", "") for r in rules]
    for f in fmts:
        if not f.get("space"):
            continue
        pat = f.get("pattern")
        if pat not in pats:
            issues.append(f"formats.json 的「{f.get('label')}」带 space 覆盖，"
                          f"但参数源里没有同 pattern 的规则 → 该业态参数会被静默忽略")
    return issues


def routing_issues(rules):
    """H 类：路由检查（重复 pattern / 遮蔽 / 内置码不可达）。"""
    issues = []
    seen = {}
    for r in rules:
        p = r.get("pattern", "")
        if p in seen:
            issues.append(f"重复 pattern：{p}（后者永远匹配不到）")
        seen[p] = True

    for i, r in enumerate(rules):
        label = r.get("label") or ""
        if not label:
            continue
        if not re.search(r["pattern"], label):
            issues.append(f"规则 {r.get('key')} 的 pattern 命中不了自己的 label「{label}」→ 这条规则走不到")
            continue
        first = next((j for j, other in enumerate(rules)
                      if re.search(other["pattern"], label)), i)
        if first != i:
            issues.append(f"规则 {r.get('key')} 被前面的规则 {rules[first].get('key')} 抢走"
                          f"（label「{label}」实际走的是后者）")

    for code in BUILTIN_CODES:
        hit = [r.get("key") for r in rules if re.search(r.get("pattern", ""), code)]
        if not hit:
            issues.append(f"内置业态码 {code} 未命中任何规则 → 空间模型落空")
        elif len(hit) > 1:
            issues.append(f"内置业态码 {code} 命中多条规则 {hit} → 路由不确定")
    return issues


def render(rows, routing):
    lines = []
    lines.append("| 业态 | seat（前厅㎡/座） | k（占套内） | turn（常规） | cap（上限） | "
                 "120㎡→座位 | 五档（告警/黄/绿/上限） | 判定 |")
    lines.append("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in rows:
        if r["mode"] != "seat_turnover":
            lines.append(f"| {r['label']} | — | {r['kitchen'] if r['kitchen'] is not None else '—'} | — | — | — | per_sqm（不做座位产能） | "
                         f"{'✅' if not r['issues'] else '❌'} |")
            continue
        band = r.get("band")
        band_txt = "—" if band is None else (
            f"{band['alert_below']:.2f} / {band['normal_low']:.2f}–{band['normal_high']:.2f} / {band['max_real']:.2f}")
        seats = r.get("seats_sample")
        lines.append(
            f"| {r['label']} | {r['seat']:g} | {r['kitchen']:g} | {r['turn']:g} | {r['cap']:g} | "
            f"{'—' if seats is None else f'{seats:.0f}'} | {band_txt} | "
            f"{'✅' if not r['issues'] else '❌'} |")
    bad = [r for r in rows if r["issues"]]
    lines.append("")
    lines.append(f"合计 {len(rows)} 条规则（其中座位模型 "
                 f"{len([r for r in rows if r['mode'] == 'seat_turnover'])} 条），"
                 f"{len(bad)} 条越界；路由问题 {len(routing)} 项。")
    if routing:
        lines.append("")
        lines.append("路由问题：")
        lines.extend("- " + x for x in routing)
    if bad:
        lines.append("")
        lines.append("越界明细：")
        for r in bad:
            lines.append(f"- **{r['label']}**：")
            lines.extend("  - " + x for x in r["issues"])
    return lines


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--enforce", action="store_true",
                    help="有越界时 exit 1（默认即 enforce；--warn-only 可关闭阻断）")
    ap.add_argument("--warn-only", action="store_true", help="只告警不阻断")
    ap.add_argument("--write-baseline", action="store_true",
                    help="把结果写入 docs/space-param-baseline.md")
    args = ap.parse_args(argv)
    enforce = not args.warn_only

    data = load_presets()
    rules = data.get("rules", [])
    util_rate = float(data.get("util_rate_default") or 0.641)

    rows = [evaluate(r, util_rate) for r in rules]
    routing = routing_issues(rules)
    fold = formats_fold_issues(rules)
    routing = routing + fold
    body = render(rows, routing)
    print("\n".join(body))

    if args.write_baseline:
        head = [
            "# 空间参数基线（`data/space-presets.json`）",
            "",
            "> 由 `python tools/check-space-params.py --write-baseline` 生成，**不要手改**。",
            "> v2.10.67 参数重标定后基线应为 **0 条越界**；此后任何新增越界都会阻断发布。",
            "",
            "口径（与 data/space-presets.json 的 `_area_basis` 一致）：",
            "",
            "```",
            "套内 = 建筑面积 × util_rate",
            "后厨 = 套内 × kitchen",
            "前厅 = 套内 − 后厨",
            "座位 = 前厅 ÷ seat",
            "风险五档 = 由 turn（常规翻台）与 cap（旺店上限）派生",
            "```",
            "",
        ]
        os.makedirs(os.path.dirname(BASELINE), exist_ok=True)
        with open(BASELINE, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("\n".join(head + body) + "\n")
        print(f"\n已写入 {os.path.relpath(BASELINE, ROOT)}")

    bad = [r for r in rows if r["issues"]]
    total_bad = len(bad) + len(routing)
    if total_bad and enforce:
        print(f"\n❌ {len(bad)} 条参数越界 + {len(routing)} 项路由问题，拒绝入库（--enforce）")
        return 1
    if total_bad:
        print(f"\n⚠️ {len(bad)} 条参数越界 + {len(routing)} 项路由问题（--warn-only，不阻断）")
    else:
        print("\n✅ 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
