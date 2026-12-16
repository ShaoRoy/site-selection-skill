#!/usr/bin/env node
/**
 * audit-benchmarks.mjs —— 基准库数据质量审计（只报告，不自动改值）
 *
 * 用法：node tools/audit-benchmarks.mjs [--json]
 *
 * 检查项：
 *   1. 三条恒等式：revenue = ticket × daily × 30 / 10000
 *                  net_profit = revenue × net_margin
 *                  payback = investment / net_profit
 *   2. data_quality 分布（base_ok / base_suspect / base_error）
 *   3. 离群行标记（只标记，不删、不进任何均值）：
 *        payback_months > 48、rent_wan / revenue_wan > 30%、坪效 < 20 元/㎡/天
 *   4. note / source_ref 矛盾行：
 *        · note 里写「N 个月回本」/「N-M月」与 payback_months 差 > 30%
 *        · note/source_ref 里出现非本行的城市名 + 数字（复制粘贴残留，如东莞行写「上海川菜7500+家」）
 *   5. 口径标注：note 含「未扣平台抽成」/「未扣…折旧」的行数（与已扣行混算会低估回本）
 *   6. 连锁档净利率：chain 行 net_margin 中位与 standard 行中位对比（只披露，不收缩）
 *
 * 退出码：恒为 0（审计只告警；预检接入时按告警处理，不阻断发布）。
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const JSON_OUT = process.argv.includes('--json')
const doc = JSON.parse(readFileSync(join(ROOT, 'data', 'benchmarks.json'), 'utf8'))
const rows = doc.rows

const issues = []
const add = (kind, row, detail) => issues.push({ kind, city: row.city, format: row.format, detail })
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d

// ── 1. 三条恒等式 ──
let identityBad = 0
for (const r of rows) {
  const rev = r.avg_ticket * r.daily_customers * 30 / 10000
  if (r.revenue_wan && Math.abs(rev - r.revenue_wan) > 0.011) {
    identityBad++; add('identity', r, `revenue_wan=${r.revenue_wan} vs ticket×daily×30/10000=${round(rev)}`)
  }
  if (r.revenue_wan && r.net_margin != null) {
    const np = r.revenue_wan * r.net_margin
    if (Math.abs(np - r.net_profit_wan) > 0.011) {
      identityBad++; add('identity', r, `net_profit_wan=${r.net_profit_wan} vs revenue×margin=${round(np)}`)
    }
  }
  if (r.net_profit_wan > 0) {
    const pb = r.investment_wan / r.net_profit_wan
    if (Math.abs(pb - r.payback_months) > 0.25) {
      identityBad++; add('identity', r, `payback_months=${r.payback_months} vs investment/net_profit=${round(pb, 1)}`)
    }
  }
}

// ── 2. data_quality 分布 ──
const qCount = { base_ok: 0, base_suspect: 0, base_error: 0 }
for (const r of rows) qCount[r.data_quality] = (qCount[r.data_quality] ?? 0) + 1

// ── 3. 离群行（只标记） ──
const outliers = { payback_gt_48: [], rent_ratio_gt_30: [], rps_lt_20: [] }
for (const r of rows) {
  if (r.payback_months > 48) outliers.payback_gt_48.push(r)
  if (r.revenue_wan > 0 && r.rent_wan / r.revenue_wan > 0.30) outliers.rent_ratio_gt_30.push(r)
  if (r.area_sqm > 0 && r.revenue_wan > 0 && (r.revenue_wan * 10000 / (r.area_sqm * 30)) < 20) outliers.rps_lt_20.push(r)
}
const outlierCount = {
  payback_gt_48: outliers.payback_gt_48.length,
  rent_ratio_gt_30: outliers.rent_ratio_gt_30.length,
  rps_lt_20: outliers.rps_lt_20.length,
}

// ── 4. note / source_ref 矛盾 ──
// 4a. note 里的回本月数 vs payback_months
const pbNoteRe = /(\d+(?:\.\d+)?)\s*(?:[-–~至]\s*(\d+(?:\.\d+)?)\s*)?个?月(?:可)?回本|回本(?:可达|约|在|至|周期)?\s*(\d+(?:\.\d+)?)\s*(?:[-–~至]\s*(\d+(?:\.\d+)?)\s*)?月/
let pbNoteConflict = 0
for (const r of rows) {
  const m = pbNoteRe.exec(r.note || '')
  if (!m) continue
  const lo = Number(m[1] ?? m[3]), hi = Number(m[2] ?? m[4] ?? lo)
  if (!(lo > 0)) continue
  const mid = (lo + hi) / 2
  if (Math.abs(mid - r.payback_months) / r.payback_months > 0.30) {
    pbNoteConflict++
    add('note_conflict', r, `note 写回本 ${m[0]} vs payback_months=${r.payback_months}`)
  }
}
// 4b. 非本行城市名 + 数字（复制粘贴残留）
const cities = [...new Set(rows.map((r) => r.city))].sort((a, b) => b.length - a.length)
let cityLeak = 0
for (const r of rows) {
  const txt = `${r.note || ''} ${r.source_ref || ''}`
  for (const c of cities) {
    if (c === r.city) continue
    const re = new RegExp(`${c}[^，。；]{0,8}\\d{2,}`)
    if (re.test(txt)) {
      cityLeak++
      add('city_leak', r, `note/source_ref 出现「${c}…数字」片段`)
      break
    }
  }
}

// ── 5. 口径标注（未扣平台抽成/折旧） ──
const noPlatformRows = rows.filter((r) => /未扣/.test(`${r.note || ''} ${r.source_ref || ''}`))
const noPlatformByFormat = [...new Set(noPlatformRows.map((r) => r.format))]

// ── 6. 连锁档净利率对比（只披露） ──
const median = (xs) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const byTier = { standard: [], chain: [] }
for (const r of rows) if (r.net_margin != null && byTier[r.tier]) byTier[r.tier].push(r.net_margin)
const marginMedian = { standard: round(median(byTier.standard), 4), chain: round(median(byTier.chain), 4) }
const chainCaveatRows = rows.filter((r) => r.tier === 'chain' && r.tier_caveat).length

// ── 输出 ──
const report = {
  rows: rows.length,
  identity_bad: identityBad,
  quality: qCount,
  outliers: outlierCount,
  outlier_formats_payback_gt_48: [...new Set(outliers.payback_gt_48.map((r) => r.format))],
  note_conflicts: pbNoteConflict,
  city_leaks: cityLeak,
  unadjusted_rows: noPlatformRows.length,
  unadjusted_formats: noPlatformByFormat,
  chain_margin_median: marginMedian,
  chain_caveat_rows: chainCaveatRows,
  issues_sample: issues.slice(0, 30),
}

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log('基准库数据质量审计（只报告，不改值）\n')
  console.log(`总行数 ${rows.length}`)
  console.log(`恒等式不成立 ${identityBad} 行`)
  console.log(`data_quality：base_ok ${qCount.base_ok} / base_suspect ${qCount.base_suspect} / base_error ${qCount.base_error}`)
  console.log(`离群标记（只标记）：回本>48月 ${outlierCount.payback_gt_48} / 租售比>30% ${outlierCount.rent_ratio_gt_30} / 坪效<20元 ${outlierCount.rps_lt_20}`)
  console.log(`note 回本月数与数据矛盾 ${pbNoteConflict} 行`)
  console.log(`note/source_ref 出现非本城城市名+数字 ${cityLeak} 行`)
  console.log(`含「未扣平台抽成/折旧」口径 ${noPlatformRows.length} 行（${noPlatformByFormat.length} 个业态）`)
  console.log(`净利率中位：standard ${marginMedian.standard} / chain ${marginMedian.chain}（chain 为头部/理想口径，不收缩）`)
  console.log(`chain 行已标 tier_caveat ${chainCaveatRows} 行`)
  if (issues.length) {
    console.log('\n样例（前 30 条）：')
    for (const it of issues.slice(0, 30)) console.log(`  [${it.kind}] ${it.city} · ${it.format}：${it.detail}`)
  }
}
process.exit(0)
