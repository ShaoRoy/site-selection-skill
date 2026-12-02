#!/usr/bin/env node
/**
 * audit-formulas.mjs —— 全字段独立反算审计
 *
 * 目的：`check-trace-self.mjs` 只校验 `formula_trace` 里那 28 条 metric 的算式，
 * 但引擎输出的数值字段有 100+ 个。**没进 trace 的字段等于没人校验过**。
 * 本脚本对每个数值字段用「独立重算」的方式验证——不调用引擎内部函数，
 * 全部按教科书公式从输入参数重新算一遍，与引擎输出逐位比对。
 *
 * 覆盖：
 *   · per_scenario（三档 × 11 字段）
 *   · space_model（面积链 / 座位 / 翻台 / 坪效 / 利用率 / 产能）
 *   · ratio_checks（4 条内部比值）
 *   · lease_model（租期现金流逐年）
 *   · recommendation（锚点 / 红线 / 距锚点 / 租售比）
 *
 * 用法：node tools/audit-formulas.mjs [--verbose]
 * 退出码：0 = 全部一致；1 = 有偏差
 */
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const VERBOSE = process.argv.includes('--verbose')

const TS_CANDIDATES = [
  join(ROOT, 'dsh', 'site-tools.ts'),
  join(ROOT, 'src', 'site-tools.ts'),
]

const checks = []
const rec = (label, engine, hand, tol) => {
  const ok = typeof engine === 'number' && typeof hand === 'number'
    ? Math.abs(engine - hand) <= tol
    : engine === hand
  checks.push({ label, ok, engine, hand, diff: typeof engine === 'number' && typeof hand === 'number' ? engine - hand : null })
}

/**
 * 空间侧敏感度审计：扰动每座面积 / 厨房占比 / 翻台，反算座位数与应有营收。
 *
 * 历史上这里漏乘实用率：厨房占比那行用「建筑面积」而非「套内面积」做分母，
 * 250㎡×0.85 的店算出 71 座（实际 60 座），座位链被放大约 1/utilRate 倍。
 * 座位数是报告里最显眼的数，错一格整页结论都会跟着偏。
 */
function auditSpaceSensitivity(out, INPUT, AREA, TICKET) {
  const sp = out.space_model
  const indoor = sp.indoor_area_sqm
  const kitchenRatio = sp.kitchen_ratio
  const seatArea = sp.seat_area_sqm
  const norm = sp.normal_turnover_per_day
  const baseSeats = sp.seats
  const implied = (seats, turn) => seats * turn * TICKET
  const rows = out.space_sensitivity ?? []
  const byParam = Object.fromEntries(rows.map((x) => [x.param, x]))

  // ① 每座面积 ±20%：营业面积不变，每座面积变了 → 座位反比变化
  const seatRow = byParam['每座面积']
  if (seatRow) {
    const expLow = Math.floor((sp.operating_area_sqm / (seatArea * 0.8)) + 1e-9)
    const expHigh = Math.floor((sp.operating_area_sqm / (seatArea * 1.2)) + 1e-9)
    rec('[空间敏感度] 每座面积 座位低', seatRow.seats_low, expLow, 0)
    rec('[空间敏感度] 每座面积 座位高', seatRow.seats_high, expHigh, 0)
    rec('[空间敏感度] 每座面积 应有营收低', seatRow.implied_revenue_low,
      r(implied(expLow, norm), 2), 0.05)
  }
  // ② 厨房占比 ±20%：套内面积不变，后厨变了 → 营业面积变 → 座位变
  const kitchenRow = byParam['厨房占比']
  if (kitchenRow) {
    const expLow = Math.floor((Math.max(0, indoor * (1 - kitchenRatio * 0.8)) / seatArea) + 1e-9)
    const expHigh = Math.floor((Math.max(0, indoor * (1 - kitchenRatio * 1.2)) / seatArea) + 1e-9)
    rec('[空间敏感度] 厨房占比 座位低', kitchenRow.seats_low, expLow, 0)
    rec('[空间敏感度] 厨房占比 座位高', kitchenRow.seats_high, expHigh, 0)
    rec('[空间敏感度] 厨房占比 应有营收低', kitchenRow.implied_revenue_low,
      r(implied(expLow, norm), 2), 0.05)
  }
  // ③ 常规翻台 ±20%：座位不变，翻台基准变 → 应有营收变
  const turnRow = byParam['常规翻台']
  if (turnRow) {
    rec('[空间敏感度] 常规翻台 座位不变', turnRow.seats_low, baseSeats, 0)
    rec('[空间敏感度] 常规翻台 应有营收低', turnRow.implied_revenue_low,
      r(implied(baseSeats, norm * 0.8), 2), 0.05)
    rec('[空间敏感度] 常规翻台 应有营收高', turnRow.implied_revenue_high,
      r(implied(baseSeats, norm * 1.2), 2), 0.05)
  }
}

/** 四舍五入（与引擎同口径） */
const r = (v, d = 2) => {
  if (!Number.isFinite(v)) return v
  const sign = v < 0 ? -1 : 1
  const shifted = Math.abs(v) * 10 ** d
  const snapped = Math.round(shifted + 1e-9 * Math.max(1, shifted))
  return sign * Number((snapped / 10 ** d).toFixed(d))
}

/**
 * 另三种场景的审计：
 *  ① capacity_mode = none（茶饮）—— 只做财务门槛，不产出座位/坪效
 *  ② capacity_mode = per_sqm（便利店）—— 只做坪效对账
 *  ③ 带截流等级 —— 营业额要乘截流系数
 * 这些分支各自有独立的 return 语句，字段集与正餐不同，
 * **历史上出过「none 分支不跑客单价校验」「哨兵值两侧不一致」的 bug**，必须单独验。
 */
async function auditOtherModes(tool) {
  const w = (v) => ({ value: v, source: 'audit', confidence: 1 })

  // ── ① 茶饮（none 模式）──
  {
    const P = {
      daily_revenue: w(2400), gross_margin: w(0.62), monthly_rent: w(18000),
      monthly_labor: w(12000), monthly_other_fixed: w(4000), initial_investment: w(280000),
      tax_rate: w(0.045), amortization_months: w(60),
    }
    const o = await tool.execute({
      store_id: 'AUDIT-NONE', format_code: 'tea_drink', params: P,
      area_sqm: 40, space: { avg_ticket: 22 }, city: '广州', target_payback_months: 14,
    })
    const s = o.space_model
    const mr = 2400 * 30
    rec('[none] capacity_mode', s.capacity_mode, 'none', 0)
    rec('[none] revenue_per_sqm（应为 -1 哨兵）', s.revenue_per_sqm_month, -1, 0)
    rec('[none] seats（应为 -1 哨兵）', s.seats, -1, 0)
    rec('[none] turnover（应为 -1 哨兵）', s.turnover_per_day, -1, 0)
    rec('[none] kitchen_ratio（应为 -1 哨兵）', s.kitchen_ratio, -1, 0)
    rec('[none] investment_per_sqm', s.investment_per_sqm, r(280000 / 40, 2), 0.02)
    rec('[none] breakeven_revenue_monthly', s.breakeven_revenue_monthly,
      o.per_scenario.base.breakeven_revenue_daily * 30, 0.05)
    // 客单价三态：22 应落在茶饮参考带内
    rec('[none] avg_ticket', s.avg_ticket, 22, 0.02)
    rec('[none] ticket_matches_format 有结论（非 null）', s.ticket_matches_format !== null, true, 0)
    // 财务字段与产能模型无关，必须照常算
    rec('[none] 月营业收入', o.per_scenario.base.revenue, r(mr, 2), 0.02)
    rec('[none] 租售比', (o.ratio_checks ?? []).find((c) => c.item === '租售比')?.value,
      r((18000 / mr) * 100, 1), 0.15)
  }

  // ── ② 便利店（per_sqm 模式）──
  {
    const P = {
      daily_revenue: w(5500), gross_margin: w(0.28), monthly_rent: w(20000),
      monthly_labor: w(15000), monthly_other_fixed: w(5000), initial_investment: w(400000),
      tax_rate: w(0.045), amortization_months: w(60),
    }
    const o = await tool.execute({
      store_id: 'AUDIT-PSQM', format_code: 'convenience', params: P,
      area_sqm: 120, city: '广州', target_payback_months: 24,
    })
    const s = o.space_model
    const mr = 5500 * 30
    rec('[per_sqm] capacity_mode', s.capacity_mode, 'per_sqm', 0)
    rec('[per_sqm] revenue_per_sqm_month', s.revenue_per_sqm_month, r(mr / 120, 2), 0.02)
    rec('[per_sqm] breakeven_revenue_per_sqm_month', s.breakeven_revenue_per_sqm_month,
      r((o.per_scenario.base.breakeven_revenue_daily * 30) / 120, 2), 0.05)
    rec('[per_sqm] investment_per_sqm', s.investment_per_sqm, r(400000 / 120, 2), 0.02)
    rec('[per_sqm] seats（应为 -1）', s.seats, -1, 0)
    rec('[per_sqm] turnover（应为 -1）', s.turnover_per_day, -1, 0)
  }

  // ── ③ 截流等级：营业额应 × 乘数 ──
  {
    const base = {
      daily_revenue: w(8000), gross_margin: w(0.6), monthly_rent: w(40000),
      monthly_labor: w(30000), monthly_other_fixed: w(10000), initial_investment: w(600000),
      tax_rate: w(0.045), amortization_months: w(60),
    }
    const mk = (code) => tool.execute({
      store_id: `AUDIT-CM-${code}`, format_code: 'noodle', params: base,
      area_sqm: 60, space: { avg_ticket: 26 }, city: '广州',
      target_payback_months: 18,
      // 输入参数名是 catchment_level（枚举）；catchment_code 是**输出**字段，别混
      catchment_level: code,
    })
    const L1 = await mk('L1')
    const L3 = await mk('L3')
    const L5 = await mk('L5')
    rec('[截流] L1 multiplier', L1.catchment_multiplier, 1.3, 0.001)
    rec('[截流] L5 multiplier', L5.catchment_multiplier, 0.15, 0.001)
    rec('[截流] L1 营收 = 8000×1.3×30', L1.per_scenario.base.revenue, r(8000 * 1.3 * 30, 2), 0.1)
    rec('[截流] L5 营收 = 8000×0.15×30', L5.per_scenario.base.revenue, r(8000 * 0.15 * 30, 2), 0.1)
    rec('[截流] L3 营收 = 基准（乘数 1.0）', L3.per_scenario.base.revenue, r(8000 * 30, 2), 0.1)
    // 保本营收不受截流影响（保本只由成本决定）
    rec('[截流] 保本日营收与截流无关', L1.per_scenario.base.breakeven_revenue_daily,
      L3.per_scenario.base.breakeven_revenue_daily, 0.05)
  }
}

async function main() {
  const entry = TS_CANDIDATES.find((p) => existsSync(p))
  if (!entry) { console.error('❌ 找不到 site-tools.ts'); process.exit(1) }
  const mod = await import(pathToFileURL(entry).href)
  const registered = []
  mod.apply({ tools: { register: (d) => { registered.push(d); return () => {} } } })
  const tool = registered.find((t) => t.name === 'financial_calc')
  if (!tool) { console.error('❌ 找不到 financial_calc'); process.exit(1) }

  // ── 测试夹具：广州 250㎡ 中餐，参数全部显式给出（不留缺省，便于手算）──
  const INPUT = {
    daily_revenue: 7500, gross_margin: 0.62, monthly_rent: 80000,
    monthly_labor: 60000, monthly_other_fixed: 20000, initial_investment: 800000,
    tax_rate: 0.045, amortization_months: 60,
  }
  const AREA = 250
  const TICKET = 75
  const TARGET = 24
  const P = Object.fromEntries(Object.entries(INPUT).map(([k, v]) => [k, { value: v, source: 'audit', confidence: 1 }]))

  const out = await tool.execute({
    store_id: 'AUDIT', format_code: 'traditional_chinese', params: P,
    area_sqm: AREA, space: { avg_ticket: TICKET }, city: '广州', target_payback_months: TARGET,
  })

  // ═══════════════ 1. per_scenario（三档）═══════════════
  const FACTORS = { base: [1.0, 1.0], pessimistic: [0.85, 1.05], optimistic: [1.15, 0.97] }
  for (const [key, [fRev, fCost]] of Object.entries(FACTORS)) {
    const s = out.per_scenario[key]
    if (!s) continue
    const rev = INPUT.daily_revenue * 30 * fRev
    const tax = rev * INPUT.tax_rate
    const amort = INPUT.initial_investment / INPUT.amortization_months
    const fixed = (INPUT.monthly_rent + INPUT.monthly_labor + INPUT.monthly_other_fixed) * fCost
    const gp = rev * INPUT.gross_margin
    const cash = gp - tax - fixed
    const net = cash - amort
    const contrib = INPUT.gross_margin - INPUT.tax_rate
    const beRev = contrib > 0 ? fixed / contrib : 0
    const tag = `[${key}]`
    rec(`${tag} revenue`, s.revenue, r(rev, 2), 0.02)
    rec(`${tag} net_profit`, s.net_profit, r(net, 2), 0.02)
    rec(`${tag} monthly_cash_flow`, s.monthly_cash_flow, r(cash, 2), 0.02)
    rec(`${tag} roi`, s.roi, r(INPUT.initial_investment > 0 ? (net * 12) / INPUT.initial_investment : 0, 4), 0.0002)
    rec(`${tag} breakeven_revenue_daily`, s.breakeven_revenue_daily, r(beRev / 30, 2), 0.02)
    rec(`${tag} payback_static_months`, s.payback_static_months, r(cash > 0 ? INPUT.initial_investment / cash : -1, 1), 0.15)
    rec(`${tag} accounting_payback_months`, s.accounting_payback_months, r(net > 0 ? INPUT.initial_investment / net : -1, 1), 0.15)
    // 极限租金
    const varc = INPUT.monthly_labor + INPUT.monthly_other_fixed
    rec(`${tag} max_rent_breakeven`, s.max_rent_breakeven, r((gp - tax) / fCost - varc, 2), 0.05)
    rec(`${tag} max_rent_target`, s.max_rent_target, r((gp - tax - INPUT.initial_investment / TARGET) / fCost - varc, 2), 0.05)
    rec(`${tag} max_rent_ratio`, s.max_rent_ratio, r(rev > 0 ? ((gp - tax) / fCost - varc) / rev : 0, 4), 0.0002)
  }

  // ═══════════════ 2. space_model ═══════════════
  const sp = out.space_model
  const util = sp.util_rate
  const indoor = r(AREA * util, 2)
  const kitchen = r(indoor * sp.kitchen_ratio, 2)
  const oper = r(indoor - kitchen, 2)
  const seats = Math.floor(oper / sp.seat_area_sqm + 1e-9)
  const cust = INPUT.daily_revenue / TICKET
  const dineCust = cust * sp.dine_in_share
  const capCust = seats * sp.turnover_cap_per_day
  rec('space indoor_area_sqm', sp.indoor_area_sqm, indoor, 0.02)
  rec('space kitchen_area_sqm', sp.kitchen_area_sqm, kitchen, 0.02)
  rec('space operating_area_sqm', sp.operating_area_sqm, oper, 0.02)
  rec('space seats', sp.seats, seats, 0)
  rec('space daily_customers', sp.daily_customers, r(cust, 1), 0.1)
  rec('space dine_in_customers', sp.dine_in_customers, r(dineCust, 1), 0.1)
  rec('space turnover_per_day', sp.turnover_per_day, r(dineCust / seats, 3), 0.002)
  rec('space capacity_customers_per_day', sp.capacity_customers_per_day, r(capCust, 1), 0.1)
  rec('space utilization_pct', sp.utilization_pct, r((dineCust / capCust) * 100, 1), 0.1)
  const implied = seats * sp.normal_turnover_per_day * TICKET
  rec('space implied_daily_revenue_normal', sp.implied_daily_revenue_normal, r(implied, 2), 0.05)
  rec('space revenue_vs_normal_ratio', sp.revenue_vs_normal_ratio, r((INPUT.daily_revenue * sp.dine_in_share) / implied, 4), 0.0002)
  rec('space revenue_per_sqm_month', sp.revenue_per_sqm_month, r((INPUT.daily_revenue * 30) / AREA, 2), 0.02)
  rec('space investment_per_sqm', sp.investment_per_sqm, r(INPUT.initial_investment / AREA, 2), 0.02)
  // 保本/目标翻台
  const beDaily = out.per_scenario.base.breakeven_revenue_daily
  rec('space breakeven_turnover_per_day', sp.breakeven_turnover_per_day,
    r((beDaily * sp.dine_in_share) / TICKET / seats, 2), 0.02)
  // 保本坪效：用基准档保本月营收 ÷ 建筑面积
  rec('space breakeven_revenue_monthly', sp.breakeven_revenue_monthly, r(beDaily * 30, 2), 0.05)
  rec('space breakeven_revenue_per_sqm_month', sp.breakeven_revenue_per_sqm_month, r((beDaily * 30) / AREA, 2), 0.05)

  // ═══════════════ 3. ratio_checks ═══════════════
  const mr = INPUT.daily_revenue * 30
  const expect = {
    '人力占营收': (INPUT.monthly_labor / mr) * 100,
    '租售比': (INPUT.monthly_rent / mr) * 100,
    '毛利率': INPUT.gross_margin * 100,
    '单方造价': INPUT.initial_investment / AREA,
  }
  for (const c of out.ratio_checks ?? []) {
    const exp = expect[c.item]
    if (exp !== undefined) rec(`ratio ${c.item}`, c.value, r(exp, 1), 0.15)
  }

  // ═══════════════ 4. recommendation ═══════════════
  const rc = out.recommendation
  rec('rec current_rent_ratio', rc.current_rent_ratio, r(INPUT.monthly_rent / mr, 4), 0.0002)
  const baseAnchor = out.per_scenario.base.max_rent_target
  rec('rec target_rent == base.max_rent_target', rc.target_rent, baseAnchor, 0.05)
  rec('rec ceiling_rent == base.max_rent_breakeven', rc.ceiling_rent, out.per_scenario.base.max_rent_breakeven, 0.05)
  rec('rec gap_to_target', rc.gap_to_target, r(INPUT.monthly_rent - rc.target_rent, 2), 0.05)

  // ═══════════════ 5. lease_model ═══════════════
  const lm = out.lease_model
  if (lm && Array.isArray(lm.yearly)) {
    const term = lm.term_years
    const esc = lm.rent_escalation_pct
    const baseRent = INPUT.monthly_rent
    for (const y of lm.yearly) {
      const expectRent = r(baseRent * (1 + esc) ** (y.year - 1), 2)
      rec(`lease year${y.year} rent_monthly`, y.rent_monthly, expectRent, 0.05)
    }
    if (lm.yearly.length > 0) {
      rec('lease base_rent', lm.base_rent, r(baseRent, 2), 0.05)
      rec('lease payback_year 一致性', lm.payback_year, lm.payback_month > 0 ? r(lm.payback_month / 12, 1) : -1, 0.055)
    }
  }

  // ═══════════════ 汇总 ═══════════════
  auditSpaceSensitivity(out, INPUT, AREA, TICKET)
  await auditOtherModes(tool)

  const failed = checks.filter((c) => !c.ok)
  console.log(`全字段独立反算：${checks.length} 项 / 偏差 ${failed.length} 项\n`)
  if (VERBOSE) {
    for (const c of checks) {
      console.log(`${c.ok ? '✓' : '✗'} ${c.label.padEnd(46)} 引擎=${String(c.engine).padStart(12)}  手算=${String(c.hand).padStart(12)}`)
    }
    console.log()
  }
  if (failed.length === 0) {
    console.log('✅ 所有字段的引擎值 = 独立手算值')
    process.exit(0)
  }
  console.error('❌ 以下字段与独立手算不符：\n')
  console.error('字段'.padEnd(48) + '引擎'.padStart(14) + '手算'.padStart(14) + '差'.padStart(10))
  console.error('-'.repeat(88))
  for (const f of failed) {
    console.error(f.label.padEnd(48) + String(f.engine).padStart(14) + String(f.hand).padStart(14)
      + (f.diff === null ? '' : f.diff.toFixed(4)).padStart(10))
  }
  console.error('\n公式错误会让整份报告失真，必须查清是「引擎算错」还是「本审计的手算口径错」。')
  process.exit(1)
}

main()
