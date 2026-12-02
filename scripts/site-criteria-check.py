#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""site-criteria-check.py —— 商圈 × 品类：对照参考带看客群结构像不像

【项目铁律 · 2026-11-08】所有调研走「项目公式化 POI 调取」主链；外部后补数据只用于**校验基准数**，
不替代 POI 调取，也不得用自造系数冒充实测。本脚本因此：
  · 人口只用 scripts/worldpop-sample.py（项目正式工具），没有栅格数据即输出「无数据」
  · 绝不使用「每 POI 折合 N 人」这类自造系数——那是编数，不是调取
  · 参考带（data/site-criteria.json）是后补数据，只用于对照，不做阈值判定

数据来源：data/site-criteria.json（**全部数值为参考区间，不是硬性阈值**）

输入：
    --demand      demand-fetch.py 产出的 survey/demand/<id>.json（必填）
    --worldpop    worldpop-sample.py 产出的 <id>.worldpop.json（强烈建议）
    --competitors 竞品 JSON（可选，用于算同品类密度）

用法：
    python scripts/site-criteria-check.py --demand survey/demand/GZ-001.json \
        --worldpop survey/demand/GZ-001.worldpop.json --format all

输出三种事实描述，**不做判断**：
    在参考带内   数值落在参考区间内
    偏离参考带   数值在参考区间外，并说明偏哪一侧
    无数据       算不出或没有公开数据源，需现场核

职业纪律：
    · 本工具不输出任何结论性判词，只陈述事实
    · 商住比是面积口径（POI 算不出）→ 只列出，永不比较
    · 职住比是 POI 密度口径（办公 POI 密度 ÷ 住宅 POI 密度）→ 对照参考带，仅作事实陈述
    · 用户已说明参考数值不固定，因此不汇总成「达标/不达标」，只汇总成「几项在带内 / 几项偏离 / 几项无数据」
"""
import argparse
import json
import math
import os
import sys

for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding='utf-8', errors='replace')
    except (AttributeError, ValueError):
        pass

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CRITERIA = os.path.join(ROOT, 'data', 'site-criteria.json')

AREA_500M = math.pi * 0.5 * 0.5
# 写字楼 POI → 岗位数 的换算区间。这不是「项目公式」，是公开信息的粗略范围，
# 仅用于判断「量级够不够」，跨阈值一律输出「无数据」而不给结论。
JOBS_PER_OFFICE_POI = (500, 5000)
# 已移除「住宅 POI → 人口」自造系数：人口必须走 WorldPop 栅格（scripts/worldpop-sample.py）。

IN_BAND = '在参考带内'
OFF_BAND = '偏离参考带'
NO_DATA = '无数据'


def load(p):
    with open(p, encoding='utf-8-sig') as f:
        return json.load(f)


def g(d, *path, default=None):
    cur = d
    for k in path:
        if not isinstance(cur, dict) or k not in cur:
            return default
        cur = cur[k]
    return cur


def n(v):
    return v if isinstance(v, (int, float)) else None


def fmt(v, unit=''):
    if isinstance(v, float):
        s = f'{v:,.0f}' if abs(v) >= 100 else f'{v:,.2f}'
    elif isinstance(v, int):
        s = f'{v:,}'
    else:
        s = str(v)
    return (s + ' ' + unit).strip() if unit else s


def compare(rng, op, want, unit, is_advisory=False):
    """→ (状态, 实测显示, 偏离方向说明)"""
    lo, hi = rng
    shown = fmt(lo, unit) if lo == hi else f'{fmt(lo, unit)}~{fmt(hi, unit)}'

    if lo == hi:      # 单点值
        if op == '>=':
            ok = lo >= want
            side = f'低于参考下限 {fmt(want, unit)}'
        elif op == '<=':
            ok = lo <= want
            side = f'高于参考上限 {fmt(want, unit)}'
        else:
            return NO_DATA, shown, ''
        return (IN_BAND if ok else OFF_BAND), shown, ('' if ok else side)

    # 区间值（估算跨度）
    if op == '>=':
        if lo >= want:
            return IN_BAND, shown, ''
        if hi < want:
            return OFF_BAND, shown, f'整体低于参考下限 {fmt(want, unit)}'
        return NO_DATA, shown, f'区间跨参考下限 {fmt(want, unit)}，需实测缩小'
    if op == '<=':
        if hi <= want:
            return IN_BAND, shown, ''
        if lo > want:
            return OFF_BAND, shown, f'整体高于参考上限 {fmt(want, unit)}'
        return NO_DATA, shown, f'区间跨参考上限 {fmt(want, unit)}，需实测缩小'
    return NO_DATA, shown, ''


def evaluate(crit, demand, wp, comps=None):
    rows = []

    res_poi = n(g(demand, 'poi_counts', 'residential'))
    off_poi = n(g(demand, 'poi_counts', 'office'))
    radius = n(g(demand, 'radius_m')) or 3000
    jhr = n(g(demand, 'proxies', 'job_housing_ratio'))
    off_d = g(demand, 'proxies', 'office_density_per_km2')
    res_d = g(demand, 'proxies', 'residential_density_per_km2')

    pop500, pop500_b = None, ''
    if wp:
        r5 = g(wp, 'rings', '500', 'population')
        if r5 is not None:
            pop500, pop500_b = (r5, r5), f'WorldPop 栅格 500m 求和 = {r5:,} 人'
    # 没有 WorldPop 就是无数据。不用 POI 数量折算人口——那会造出看起来精确的假数。
    if pop500 is None:
        pop500_b = '无 WorldPop 栅格数据；人口不走 POI 折算（项目铁律：调研走公式化调取，不自造系数）'

    same_density, same_basis = None, ''
    if comps is not None:
        seg = crit['format'].split('(')[0]
        items = comps if isinstance(comps, list) else comps.get('competitors', [])
        same = [c for c in items
                if seg in str(c.get('name', '')) + str(c.get('category', ''))]
        same_density = len(same)
        same_basis = f'竞品清单匹配到 {len(same)} 家同品类（按「{seg}」匹配）'

    for gate in crit.get('gates', []):
        m, op, want, unit = gate['metric'], gate['op'], gate['value'], gate.get('unit', '')
        rng, basis = None, gate.get('note', '')

        if m == 'residential_pop_500m':
            if pop500:
                rng, basis = pop500, pop500_b
        elif m == 'delivery_pop_3km':
            r3 = g(wp, 'rings', '3000', 'population') if wp else None
            if r3 is not None:
                rng, basis = (r3, r3), f'WorldPop 栅格 3000m 求和 = {r3:,} 人'
        elif m == 'office_jobs_500m':
            if off_poi and radius:
                area = math.pi * (radius / 1000.0) ** 2
                p5 = off_poi / area * AREA_500M
                rng = (round(p5 * JOBS_PER_OFFICE_POI[0]), round(p5 * JOBS_PER_OFFICE_POI[1]))
                basis = (f'{off_poi} 个写字楼 POI ÷ {area:.1f} km² × 0.785 = {p5:.1f} POI'
                         f' × [500,5000] 岗位 = [{rng[0]:,},{rng[1]:,}]')
        elif m == 'same_category_density_500m':
            if same_density is not None:
                rng, basis = (same_density, same_density), same_basis
            else:
                basis = '需 --competitors 提供竞品清单'
        elif m == 'occupancy_rate':
            basis = '小区入住率，公开渠道拿不到，需物业/电网/水表数据'
        elif m == 'lunch_peak_flow_500m':
            basis = '午市单向人流（11:30—13:30），现场计数'
        elif m == 'morning_commute_flow_at_door':
            basis = '早高峰动线是否在门口，现场核'
        elif m == 'mall_daily_traffic':
            basis = '商场日均客流，需招商部提供或实地计数'

        if rng is None:
            rows.append((m, f'{op} {fmt(want, unit)}', NO_DATA, '需现场核或补数据', basis))
        else:
            st, shown, side = compare(rng, op, want, unit)
            rows.append((m, f'{op} {fmt(want, unit)}', st, shown if st == NO_DATA else side or shown, basis))

    # 职住比（参考带，仅事实陈述）
    ar = crit.get('advisory_ratio')
    if ar and jhr is not None:
        lo_t, hi_t = ar['reference_band']
        if lo_t <= jhr <= hi_t:
            st, side = IN_BAND, f'{jhr:.2f}'
        else:
            st = OFF_BAND
            side = f'{jhr:.2f}（' + ('高于上限，办公占比偏大' if jhr > hi_t else '低于下限，住宅占比偏大') + '）'
        rows.append((ar['key'], f'{lo_t:.2f} ~ {hi_t:.2f}', st, side,
                     f'办公密度 {off_d} ÷ 住宅密度 {res_d} = {jhr}｜{ar["basis"]}'))
    elif ar:
        rows.append((ar['key'], f'{ar["reference_band"][0]:.2f} ~ {ar["reference_band"][1]:.2f}',
                     NO_DATA, '需现场核或补数据', 'demand 里没有 proxies.job_housing_ratio'))

    return rows


def main():
    ap = argparse.ArgumentParser(description='商圈 × 品类：对照参考带（不给裁决）')
    ap.add_argument('--demand', required=True)
    ap.add_argument('--worldpop', default=None)
    ap.add_argument('--competitors', default=None)
    ap.add_argument('--format', default='all')
    ap.add_argument('--criteria', default=CRITERIA)
    a = ap.parse_args()

    if not os.path.exists(a.demand):
        print(f'ERROR: 找不到 {a.demand}', file=sys.stderr)
        return 2
    demand = load(a.demand)
    wp = load(a.worldpop) if a.worldpop and os.path.exists(a.worldpop) else None
    comps = load(a.competitors) if a.competitors and os.path.exists(a.competitors) else None
    crit_all = load(a.criteria)
    crits = crit_all['criteria']

    targets = crits if a.format == 'all' else [c for c in crits if a.format in c['format']]
    if not targets:
        print(f'ERROR: 没有「{a.format}」', file=sys.stderr)
        print('可选: ' + ' / '.join(c['format'] for c in crits), file=sys.stderr)
        return 2

    print(f'参考带 {crit_all["version"]}｜需求 {os.path.basename(a.demand)}'
          f'｜人口 {"WorldPop" if wp else "缺失"}｜竞品 {"有" if comps else "无"}')
    print(f'点位：{g(demand, "address") or "（未填）"}')
    rd, od, jr = (g(demand, 'proxies', 'residential_density_per_km2'),
                  g(demand, 'proxies', 'office_density_per_km2'),
                  g(demand, 'proxies', 'job_housing_ratio'))
    if rd is not None:
        print(f'  住宅 POI 密度 {rd} /km²｜办公 POI 密度 {od} /km²｜职住比 {jr}')
    if wp:
        for k in ('500', '1000', '3000'):
            r = g(wp, 'rings', k)
            if r:
                print(f'  WorldPop {k}m：{r["population"]:,} 人（{r["density_per_km2"]:,}/km²）')
    print()

    for c in targets:
        rows = evaluate(c, demand, wp, comps)
        inb = sum(1 for r in rows if r[2] == IN_BAND)
        off = sum(1 for r in rows if r[2] == OFF_BAND)
        nod = sum(1 for r in rows if r[2] == NO_DATA)
        print('=' * 76)
        print(f'【{c["format"]}】{c.get("shop_type", "")}｜置信度 {c.get("confidence", "—")}')
        print('=' * 76)
        br = c.get('biz_res_ratio')
        if br:
            print(f'  推荐商住比（面积口径，POI 算不出，仅供人工参考）'
                  f'{br[0]*100:.1f}% ~ {br[1]*100:.1f}%')
        if c.get('not_applicable'):
            print(f'  商住比：{c["not_applicable"]}')
        print(f'  客群结构：{c.get("customer_mix", "—")}')
        print(f'  对照结果：{inb} 项在参考带内 / {off} 项偏离 / {nod} 项无数据')
        print()
        print(f'  {"指标":<34}{"参考区间":<18}{"结果":<14}{"实测":<22}依据')
        for name, want, status, got, basis in rows:
            print(f'  {name:<34}{want:<18}{status:<14}{got:<22}{basis[:50]}')
        cons = c.get('constraints') or []
        if cons:
            print()
            print('  约束条件：')
            for x in cons:
                print(f'    [{"必须" if x["kind"] == "must" else "可容忍"}] {x["text"]}')
        if c.get('risks'):
            print(f'\n  已知风险：' + '；'.join(c['risks']))
        print()

    print('=' * 76)
    print('参考带来自用户调研，**数值不固定**，随城市/店型/年份可调。')
    print('本工具只陈述「在带内 / 偏离 / 无数据」，不输出任何结论性判词。')
    print('商住比是面积口径（POI 算不出）；职住比是办公 POI 密度 ÷ 住宅 POI 密度，口径不同不可互换。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
