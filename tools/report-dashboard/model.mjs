/**
 * report-dashboard/model.mjs —— 从 probe.json 抽出的看板模型
 *
 * 所有派生量（含百分比）都在这里算一次，各区块只读不重算。
 * 以前百分比在模板里各算各的（租金占比、收入分配、ROI、需求权重），
 * 同一数字出现两处算法就有漂移风险；集中后单一来源。
 *
 * 渲染层不做业务重算：这里的每个数都是引擎给的值或对它做的一次单位换算。
 */
import { POI_LABEL, segmentLabel, formatDisplayName } from '../report-labels.mjs'

export function buildModel(data, profile, helpers) {
  const { num } = helpers
  const fin = data.finance ?? {}
  const sm = fin.space_model ?? {}
  const ps = fin.per_scenario ?? {}
  const base = ps.base ?? {}
  const pes = ps.pessimistic ?? {}
  const opt = ps.optimistic ?? {}
  const rec = fin.recommendation ?? {}
  const rc = fin.rent_ceiling ?? {}
  const lease = fin.lease_model ?? {}
  const bmk = data.benchmark ?? {}
  const dm = data.demand ?? {}
  const dq = data.data_quality ?? {}
  const ded = data.dedupe ?? {}
  const pop = data.population ?? {}
  const catchCode = fin.catchment_code ?? data.catchment?.code ?? '—'
  const catchLabel = fin.catchment_label ?? data.catchment?.label ?? ''
  const catchMultiplier = Number(fin.catchment_multiplier)

  // capacity_mode 是后来的字段，早期 probe 没有。此时按已有字段反推展示形态：
  // 有 turnover_per_day 与 seats = 座位链；有 revenue_per_sqm_month = 坪效；都没有则如实标未记录。
  const modeRaw = sm.capacity_mode ?? ''
  const mode = modeRaw || (
    (Number(sm.seats) > 0 && Number(sm.turnover_per_day) > 0) ? 'seat_turnover'
      : Number(sm.revenue_per_sqm_month) > 0 ? 'per_sqm'
        : ''
  )
  const modeInferred = !modeRaw && !!mode
  const modeLabel = mode === 'seat_turnover' ? `座位 × 翻台${modeInferred ? '（按字段推断）' : ''}`
    : mode === 'per_sqm' ? `坪效对账${modeInferred ? '（按字段推断）' : ''}`
      : mode === 'none' ? '流量驱动（不按座位）'
        : '未记录'
  const addr = data.address ?? '—'
  // 业态展示名：绝不用 scene（那是档案 slug，机器标识）。
  // 单独跑 report.mjs 不带 --profile 时 profile 为 null，靠 scene_label /
  // benchmark.matched_format / 非 slug 的 scene 兜底，见 report-labels.mjs。
  const fmtName = formatDisplayName(data, profile)
  const nowText = new Date().toLocaleString('zh-CN')

  /* 台账取数（引擎给的原值，字符串 → 数字） */
  const led = {}
  for (const r of (fin.assumption_ledger ?? [])) {
    const v = Number(r?.value)
    if (Number.isFinite(v)) led[r.item] = v
  }

  const rev = Number(base.revenue) || 0
  const netProfit = Number(base.net_profit) || 0

  /* ── KPI 判读色 ── */
  const payback = Number(base.accounting_payback_months)
  const kpiPay = !Number.isFinite(payback) || payback <= 0 ? 'bad'
    : payback <= 18 ? '' : payback <= 36 ? 'warn' : 'bad'
  const kpiRoi = Number(base.roi)
  const kpiRoiC = !Number.isFinite(kpiRoi) ? '' : kpiRoi <= 0 ? 'bad' : kpiRoi < 0.15 ? 'warn' : ''
  const ratioVal = Number(rec.current_rent_ratio)
  const kpiRatioC = !Number.isFinite(ratioVal) ? ''
    : ratioVal <= (Number(rec.rent_ratio_healthy_max) || 0.15) ? ''
      : ratioVal <= (Number(rec.rent_ratio_warning_max) || 0.2) ? 'warn' : 'bad'

  const paybackText = !Number.isFinite(payback) || payback <= 0
    ? '<span style="font-size:15px">无法回本</span>'
    : `${num(payback)}<small>个月</small>`
  const roiText = Number.isFinite(kpiRoi) ? `${num(kpiRoi * 100)}<small>%</small>` : '—'
  const ratioText = Number.isFinite(ratioVal) ? `${num(ratioVal * 100)}<small>%</small>` : '—'

  /* ── 收入分配 ────────────────────────────────────────────────────
   * 口径必须与引擎一致，不能自己拼一套：
   *   营收 −（租金 + 人力 + 水电杂费 + 税费 + 装修摊销）= 会计净利
   * 其中「毛利率」覆盖的是食材/物料，它已经包含在净利推导里，
   * 但引擎的固定成本只有租金/人力/其他三项 —— 所以这里把食材单独成段
   * 会让各段之和超过营收（毛利率 + 固定成本 + 税金 + 摊销 > 1 的情况存在）。
   * 正确画法：只画「引擎明确列出的支出项」+ 净利，差额命名为「其他」，
   * 保证各段之和 == 营收，读者不会看到 116% 的环图。
   * ──────────────────────────────────────────────────────────────── */
  const taxRate = led.tax_rate
  const amortMonths = led.amortization_months
  const inv = led.initial_investment
  const alloc = []
  if (led.monthly_rent) alloc.push({ label: '租金', value: led.monthly_rent, color: '#b45309' })
  if (led.monthly_labor) alloc.push({ label: '人力', value: led.monthly_labor, color: '#1d4ed8' })
  if (led.monthly_other_fixed) alloc.push({ label: '水电杂费', value: led.monthly_other_fixed, color: '#7c3aed' })
  if (rev > 0 && Number.isFinite(taxRate)) alloc.push({ label: '税费', value: rev * taxRate, color: '#0f766e' })
  if (Number.isFinite(inv) && Number.isFinite(amortMonths) && amortMonths > 0) {
    alloc.push({ label: '装修摊销', value: inv / amortMonths, color: '#64748b' })
  }
  const namedSum = alloc.reduce((s, a) => s + a.value, 0)
  // 净利为正：差额就是净利；净利为负：差额是「食材/物料 + 亏损」，用引擎净利拆开
  if (rev > 0) {
    if (netProfit >= 0) {
      const rest = rev - namedSum - netProfit
      if (rest > 0) alloc.push({ label: '食材/物料及其他', value: rest, color: '#94a3b8' })
      alloc.push({ label: '净利', value: netProfit, color: '#14b8a6' })
    } else {
      // 亏损档：食材及变动成本 = 营收 − 已列支出（此时净利为负，差额全部归入变动成本）
      const varCost = rev - namedSum
      if (varCost > 0) alloc.push({ label: '食材/物料及其他', value: varCost, color: '#94a3b8' })
    }
  }
  for (const a of alloc) a.pct = rev > 0 ? (a.value / rev) * 100 : 0

  /* ── 三档情景 ── */
  const scenRows = [
    ['base', base], ['pessimistic', pes], ['optimistic', opt],
  ].filter(([, s]) => s && Object.keys(s).length > 0).map(([k, s]) => {
    const pb = Number(s.accounting_payback_months)
    return {
      key: k,
      revenue: Number(s.revenue) || 0,
      net_profit: Number(s.net_profit) || 0,
      monthly_cash_flow: Number(s.monthly_cash_flow) || 0,
      pbText: !Number.isFinite(pb) || pb <= 0 ? '无法回本' : `${num(pb)} 月`,
      roiPct: (Number(s.roi) || 0) * 100,
    }
  })
  const scenarioFactors = fin.scenario_factors ?? null

  /* ── 租金三刻度（label 只放名称，数值走 valueText 由 rentScale 右对齐显示） ── */
  const rentMarks = []
  {
    const cur = Number(rec.current_rent ?? rc.current_rent)
    if (cur > 0) {
      rentMarks.push({ label: '当前租金', value: cur, valueText: `${num(cur)} 元/月`, color: '#101828' })
    }
    if (Number(rec.target_rent) > 0) {
      rentMarks.push({ label: '基准回本可承受', value: rec.target_rent,
        valueText: `${num(rec.target_rent)} 元/月`, color: '#b45309' })
    }
    if (Number(rec.ceiling_rent) > 0) {
      rentMarks.push({ label: '保本可承受', value: rec.ceiling_rent,
        valueText: `${num(rec.ceiling_rent)} 元/月`, color: '#b42318' })
    }
  }
  /* 租金占营收百分比集中算一次（KPI 的租售比、租金表、红线刻度共用） */
  const rentPct = {
    current: Number.isFinite(ratioVal) ? ratioVal * 100 : null,
    target: rev > 0 && Number.isFinite(Number(rec.target_rent)) ? (Number(rec.target_rent) / rev) * 100 : null,
    ceiling: rev > 0 && Number.isFinite(Number(rec.ceiling_rent)) ? (Number(rec.ceiling_rent) / rev) * 100 : null,
  }

  /* ── 空间侧敏感度（seats / 隐含日营收随面积链参数变化） ── */
  const spaceSens = (fin.space_sensitivity ?? []).map((s) => ({
    param: s.param,
    delta_pct: Number(s.delta_pct) || 20,
    seats_low: s.seats_low,
    seats_base: s.seats_base,
    seats_high: s.seats_high,
    rev_low: s.implied_revenue_low,
    rev_base: s.implied_revenue_base,
    rev_high: s.implied_revenue_high,
    flips: s.consistency_flips === true,
    note: s.note ?? '',
  }))

  /* ── 人口三圈 ── */
  const popRings = []
  for (const key of ['500', '1000', '3000']) {
    const r = pop?.rings?.[key]
    if (r && Number.isFinite(Number(r.population))) {
      popRings.push({ key, population: Number(r.population), density: Number(r.density_per_km2) })
    }
  }

  /* ── 需求分项 ── */
  const ds = dm?.demand_score ?? {}
  const dsDetail = Object.entries(ds.detail ?? {}).map(([k, v]) => {
    const normalized = Number(v.normalized) || 0
    const weight = Number(v.weight) || 0
    return {
      label: k, normalized, weight, value: v.value, cap: v.cap,
      normPct: normalized * 100, weightPct: weight * 100,
    }
  })

  /* ── 对标偏离 ── */
  const comps = (bmk.compares ?? []).filter((c) => Number.isFinite(Number(c.deviation_pct)))

  /* ── 面积链 ──
   * 早期 probe 没有 util_rate / indoor_area_sqm，面积链算不出来。
   * 这种情况下不能把 0 当成真实面积印出来 ——「建筑面积 0 ㎡」会让读者
   * 以为这是一家 0 平米的店，而实际是「本次没有记录」。所以过滤掉 0 值，
   * 全空时整段换成结论式提示（chainEmpty）。
   */
  const rawChain = [
    ['建筑面积', sm.area_sqm, '㎡'],
    ['套内', sm.indoor_area_sqm, '㎡'],
    ['后厨', sm.kitchen_area_sqm, '㎡'],
    ['营业', sm.operating_area_sqm, '㎡'],
    ['座位', sm.seats, '个'],
  ]
  const chain = rawChain.filter(([, v]) => {
    const n = Number(v)
    return v !== undefined && v !== null && v !== -1 && Number.isFinite(n) && n > 0
  })
  const chainEmpty = chain.length === 0

  /* ── 竞品名单（内圈；第 11 家起折叠） ── */
  const ring0 = data.rings?.[0] ?? {}
  const allTop = ring0.top ?? []
  const topShown = allTop.slice(0, 10)
  const topRest = allTop.slice(10)

  const segRows = (ded.segments ?? []).map((s) => ({
    // v2026-12-16：用共享的 segmentLabel（含按 key 拆分菜系/规模），
    // 原来只查 SEG_FALLBACK_LABEL 会让 yuecai_mid / other_large 等英文 key 直接上屏
    label: segmentLabel(s),
    value: s.count,
    text: `${num(s.count)} 家`,
    title: `人均 ${Number(s.avg_cost) > 0 ? num(s.avg_cost) + ' 元' : '无价数据'}`
      + `｜有价率 ${num(s.cost_coverage)}%`
      + `｜评分 ${Number(s.avg_rating) > 0 ? num(s.avg_rating) : '无评分'}`,
    color: s.is_self ? 'var(--dteal)' : '#94a3b8',
  }))

  const brandRows = (ded.brands ?? []).slice(0, 8).map((b) => ({
    label: b.brand,
    value: b.count,
    text: `${num(b.count)} 家 / 最近 ${num(b.nearest_m)} m`,
  }))

  // 地图 SVG 有 380KB+，在正文已内联一份；看板这里不复制第二份，
  // 只放占位符，切到看板时把正文那份克隆过来（见下方 script）。
  // 否则同一份 SVG 出现两次，报告体积直接翻倍。
  const mapSvg = data._staticMapSvg
    ? '<div class="staticmap" id="dash-map-slot" style="overflow:hidden;border-radius:10px;'
      + 'width:100%;min-height:200px;max-height:340px;display:flex;align-items:center;'
      + 'justify-content:center;background:#f8fafb;color:#98a2b3;font-size:12px">地图加载中…</div>'
    // 不打命令行参数名（--no-map 客户看不懂）：说清楚「没底图」和「怎么办」即可
    : '<div class="mut">本次报告未加载底图（生成时跳过了地图，或底图瓦片缺失）。'
      + '竞品名单与份额仍照常可用。</div>'

  /* POI 计数：数据文件用的是英文键（demand-fetch.py 的 poi_counts），
     报告里必须显示中文；译名表已抽到 report-labels.mjs，与正文共用。 */
  const poiRows = Object.entries(dm.poi_counts ?? {})
    .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
    .slice(0, 10)
    .map(([k, v]) => [POI_LABEL[k] ?? k, v])

  /**
   * 关键假设：只列「你能核实、能改」的输入项。
   *
   * 为什么不列全量台账：引擎的 assumption_ledger 有 20+ 项，含 tax_rate /
   * amortization_months / renovation_cycle_years 这类内置口径，以及 daily_revenue
   * 这种技术键名。看板是给决策人扫读的，平铺等于没披露——他在一堆看不懂的
   * 行里找不到自己能动的那个数。全量台账仍在「完整报告」视图里，逐项可查。
   */
  const LEDGER_USER = [
    ['monthly_rent', '月租金'],
    ['daily_revenue', '日营业额（含截流后）'],
    ['monthly_labor', '月人力成本'],
    ['monthly_other_fixed', '月其他固定开支'],
    ['initial_investment', '初始投入'],
    ['gross_margin', '毛利率'],
  ]
  const ledByItem = {}
  for (const r of (fin.assumption_ledger ?? [])) ledByItem[r.item] = r
  const ledgerUser = LEDGER_USER
    .map(([k, name]) => {
      const row = ledByItem[k]
      if (!row) return null
      const v = Number(row.value)
      if (!Number.isFinite(v)) return null
      const pct = k === 'gross_margin' ? `${num(v * 100)}%` : `${num(v)} 元`
      // 台账的 source 里会出现数据文件名（「无锡 benchmarks 反推」），
      // 客户看不懂 benchmarks 是什么。换成中文说法，其余原样保留。
      return {
        name,
        text: pct,
        src: String(row.source ?? '')
          .replace(/\bbenchmarks\b/gi, '行业基准库')
          .replace(/\bspace-presets\b/gi, '业态参数库')
          .replace(/\bcities\b/gi, '城市基准库')
          .replace(/\bmarket-data\b/gi, '市场事实库'),
      }
    })
    .filter(Boolean)

  return {
    data, fin, sm, base, ps, rec, rc, lease, bmk, dm, dq, ded, pop,
    addr, fmtName, nowText,
    catchCode, catchLabel, catchMultiplier,
    mode, modeLabel,
    led,
    rev, netProfit,
    payback, kpiPay, kpiRoi, kpiRoiC, ratioVal, kpiRatioC,
    paybackText, roiText, ratioText,
    alloc, scenRows, scenarioFactors, rentMarks, rentPct,
    spaceSens, popRings, ds, dsDetail, comps,
    chain, chainEmpty,
    ring0, allTop, topShown, topRest,
    segRows, brandRows, mapSvg, poiRows, ledgerUser,
    taxRate, amortMonths, inv, ratioChecks: fin.ratio_checks ?? [],
  }
}
