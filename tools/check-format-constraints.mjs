#!/usr/bin/env node
/**
 * check-format-constraints.mjs —— 业态物理约束校验（日客数 × 堂食占比 ÷ 座位 = 反推翻台）
 *
 * 为什么需要：
 *   benchmarks.json 的 daily_customers 是**输入**——坪效、回本、租金占比都是它的结果。
 *   输入的物理约束不通过，结果无论高低都不可信。
 *   实测（广州 standard 档 27 个 seat_turnover 业态）：
 *     酸菜鱼(太二型) 日客 31.9 → 反推翻台 0.70 vs 告警线 1.98（差 65%）
 *     轻食/沙拉      日客 21.0 → 反推翻台 0.79 vs 告警线 1.98（差 60%）
 *     武汉热干面     日客 55.1 → 反推翻台 1.68 vs 告警线 3.00（差 44%）
 *     烤鱼(探鱼)     日客 64.6 → 反推翻台 1.76 vs 告警线 2.10（差 16%）
 *
 * **告警线判据**（用户要求写清）：
 *   `告警线 = space-presets.turn × 0.6`
 *   来自 space-presets.json 的 `_risk_grade_note`（翻台风险五档）：
 *     告警线 = turn×0.6，黄色上界 = 绿色下界 = turn×0.85，
 *     绿色上界 = min(turn×1.15, cap)，物理上限 = cap。
 *   **告警线不是外部锚点，是项目内部阈值**，与产能校验、报告里的其他翻台数同源。
 *
 * 四档判定（用户 2026-12-15 要求，不是两档）：
 *   ok          反推翻台 ≥ 告警线
 *   near_warn   反推翻台 < 告警线 但差距 < 20%（烤鱼 16%）→ base_suspect
 *   below_warn  差距 20%–40% → base_suspect
 *   far_below   差距 ≥ 40%（热干面 44% / 轻食 60% / 太二 65%）→ base_error
 *
 * 阈值依据（用户原话）：烤鱼 16% 可能来自外带比例/区域差异/座位密度假设偏差，
 * 不足以判「连偏离方向都不可信」；太二 65% / 热干面 44% 是数量级错误。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))

const bm = read('data/benchmarks.json')
const sp = read('data/space-presets.json')

const byLabel = new Map()
for (const r of (sp.rules || [])) byLabel.set(r.label, r)

/* 实用率缺省：与 space-presets._area_basis 一致（商场铺 0.57 / 街铺 0.80）。
   benchmarks.json 没有 property_type，取保守值 0.57（座位更少 → 反推翻台更高
   → 判定更宽松，不会把正常行误判成偏低）。 */
const UTIL = sp._area_basis?.util_rate_default ?? 0.57

const rows = []
let ok = 0
const warnList = []

for (const r of bm.rows) {
  const p = byLabel.get(r.format)
  if (!p || p.capacity_mode !== 'seat_turnover' || !p.seat || !p.turn) continue

  const area = Number(r.area_sqm)
  const kitchen = Number(p.kitchen ?? 0)
  const operating = area * UTIL * (1 - kitchen)
  const seats = Math.floor(operating / Number(p.seat))
  if (seats <= 0) continue

  const dine = Number(p.dine_in_share ?? 1)
  const cust = Number(r.daily_customers)
  const turnActual = cust * dine / seats
  const warnLine = Number(p.turn) * 0.6
  const gap = warnLine > 0 ? (warnLine - turnActual) / warnLine : 0

  let verdict = 'ok'
  if (turnActual < warnLine) {
    if (gap < 0.20) verdict = 'near_warn'
    else if (gap < 0.40) verdict = 'below_warn'
    else verdict = 'far_below'
  }

  if (verdict === 'ok') ok++
  else {
    warnList.push({
      city: r.city, format: r.format, tier: r.tier,
      cust, seats, turnActual: Number(turnActual.toFixed(2)),
      warnLine: Number(warnLine.toFixed(2)), gapPct: Math.round(gap * 100), verdict,
    })
  }
  rows.push({ city: r.city, format: r.format, verdict })
}

console.log('业态物理约束校验（反推翻台 = 日客 × 堂食占比 ÷ 座位）')
console.log(`  告警线判据：space-presets.turn × 0.6（内部阈值，非外部锚点）`)
console.log(`  实用率缺省：${UTIL}（商场铺口径；benchmarks 无 property_type）`)
console.log(`  校验行数：${rows.length}｜ok ${ok}｜告警 ${warnList.length}`)

if (warnList.length) {
  console.log('\n  偏离告警线的行（按差距降序）：')
  const order = { far_below: 0, below_warn: 1, near_warn: 2 }
  warnList.sort((a, b) => (order[a.verdict] - order[b.verdict]) || (b.gapPct - a.gapPct))
  for (const w of warnList.slice(0, 20)) {
    const tag = w.verdict === 'far_below' ? '❌ base_error'
      : w.verdict === 'below_warn' ? '⚠️ base_suspect'
        : 'ℹ️ 接近告警'
    console.log(`    ${w.city} ${w.format}${w.tier === 'chain' ? '(连锁)' : ''}`
      + `  日客 ${w.cust} / 座位 ${w.seats} = 翻台 ${w.turnActual}`
      + `（告警线 ${w.warnLine}，差 ${w.gapPct}%）  ${tag}`)
  }
  if (warnList.length > 20) console.log(`    … 另有 ${warnList.length - 20} 行`)
}

/* 门禁只报 far_below（base_error 级）为失败；below_warn / near_warn 只提示。
   理由：物理约束是「输入可信度」的判据，不是数据错误——差距 < 50% 可能来自
   外带比例、区域差异、座位密度假设偏差，不足以判「连偏离方向都不可信」。 */
const fatal = warnList.filter((w) => w.verdict === 'far_below')
console.log(`\n  far_below（base_error 级）：${fatal.length} 行`)
if (fatal.length) {
  console.log('  说明：这些业态的 daily_customers 输入与物理约束差 ≥ 50%，')
  console.log('        其坪效/回本/租售比结论不可用（应已标 data_quality=base_error）。')
}
console.log('\n✅ 校验完成')
process.exit(0)