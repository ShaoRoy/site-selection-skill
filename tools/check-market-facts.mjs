#!/usr/bin/env node
/**
 * check-market-facts.mjs —— 「业态预设 ↔ A 级市场事实」一致性门禁
 *
 * 背景（2026-12-03 踩坑）：
 *   `dsh/market-data.ts` 里的 A 级市场事实，在调用 `financial_calc` 时会被
 *   `marketContextFor()` 转成 overrides，**优先级高于** `dsh/space-presets.ts`
 *   的业态预设。于是同一个参数存了两份，谁新谁旧没人管：
 *     · space-presets.ts   53 条业态规则（由 build-space-presets-v2.py 生成）
 *     · market-data.ts     34 条 A 级事实（其中 19 条针对具体业态）
 *   实测症状：粤式茶楼 turn 预设 1.7 / A 级事实 2.5，传不传 city 得两套翻台
 *   风险判读（yellow↔red、green↔yellow、high↔yellow），同一家店四种结论。
 *
 * 本门禁做三件事：
 *   1. 凡 A 级事实里出现的「业态 + 参数」，在预设里必须能查到同业态记录；
 *   2. 两边数值必须相等（浮点按 1e-9 比，不做容差——这是同一份数据的两份抄本）；
 *   3. A 级事实的 format_code 必须是预设认得的业态码（防拼错导致事实永远不生效）。
 *
 * 例外：`format_code = 'ALL'` 的是城市级参数（租期年数、免租期天数等），
 * 不针对具体业态，预设里对应的是全局默认，不在本门禁比对范围。
 *
 * 用法：node tools/check-market-facts.mjs [--warn-only]
 * 退出码：0 = 全部一致（或 --warn-only）；1 = 有不一致
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const WARN_ONLY = process.argv.includes('--warn-only')

/**
 * A 级事实与预设的口径分两类，判据必须不同：
 *
 * 【点值 vs 点值】kitchen_ratio / seat_area_sqm / normal_turnover / turnover_cap /
 *   payback_months —— 两处都只存一个数，描述同一件物理事实。必须**严格相等**，
 *   否则传不传 city 会得到两套结论（这正是本门禁要防的）。
 *
 * 【点值 vs 区间】avg_ticket —— 预设存的是「业态典型客单价区间」tmin~tmax（用于
 *   标签校验：客单落在区间内即视为该业态），A 级事实是「同城同业态市场实测中位」。
 *   两者本来就不是同一个数：一个定义「什么算这个业态」，一个记录「这条街卖多少钱」。
 *   实测中位完全可以在区间外——那说明该城该业态比全国典型更便宜/更贵，是有价值的
 *   信息，不是错误。所以这里只做**量级合理性**校验（差 3 倍以上才报），不放 1e-9 严判。
 *
 * 例外：如果 A 级事实与预设区间的偏离超过 3 倍，说明有一方录错了，仍要报出来。
 */
const METRIC_TO_FIELD = {
  kitchen_ratio: 'kitchen',
  seat_area_sqm: 'seat',
  normal_turnover: 'turn',
  turnover_cap: 'cap',
  payback_months: 'payback_months',
  revenue_per_sqm: 'rps',
  avg_ticket: null, // 区间口径，走 RANGE_FIELDS 单独判
  lease_term_years: null,
  rent_escalation_pct: null,
  gross_margin: null,
}

/** 预设里用 tmin/tmax 区间表达的 metric：A 级点值按量级合理性校验，不要求落在区间内 */
const RANGE_FIELDS = { avg_ticket: ['tmin', 'tmax'] }

/** 区间口径的容忍倍数：超出这个倍数视为有一方录错 */
const RANGE_MAGNITUDE_LIMIT = 3

const checks = []
const record = (label, ok, detail) => checks.push({ label, ok: Boolean(ok), detail })

async function loadMods() {
  const presetsPath = join(ROOT, 'dsh', 'space-presets.ts')
  const factsPath = join(ROOT, 'dsh', 'market-data.ts')
  for (const p of [presetsPath, factsPath]) {
    if (!existsSync(p)) {
      console.error(`❌ 找不到 ${p}`)
      process.exit(1)
    }
  }
  const presets = await import(pathToFileURL(presetsPath).href)
  const facts = await import(pathToFileURL(factsPath).href)
  return { SPACE_PRESETS: presets.SPACE_PRESETS, MARKET_FACTS: facts.MARKET_FACTS }
}

/**
 * 按引擎同一套规则解析业态码 → 预设规则。
 *
 * 引擎（site-tools.ts 的 spaceProfile / _hitRule）用的是「全局取最长命中」：
 * 把 aliases 与 pattern 的命中文本放一起比长度，取最长的那条。
 * 门禁必须复刻这个算法，否则会拿错规则去比对（例如「市井小火锅」5 字
 * 赢过 hotpot_sichuan 的裸别名「火锅」2 字）。
 */
function resolveRule(rules, formatCode) {
  const hitLen = (r) => {
    let best = 0
    for (const src of [r.aliases, r.pattern]) {
      if (!src) continue
      let m
      try { m = new RegExp(src).exec(formatCode) } catch { continue }
      if (m && m[0].length > best) best = m[0].length
    }
    return best
  }
  return rules
    .map((r) => ({ r, len: hitLen(r) }))
    .filter((x) => x.len > 0)
    .sort((a, b) => b.len - a.len)[0]?.r
}

const { SPACE_PRESETS, MARKET_FACTS } = await loadMods()
const rules = SPACE_PRESETS.rules ?? []

// ── 1. metric 必须都有映射，新增 metric 时逼着回来补 ──
const formatScoped = MARKET_FACTS.filter((f) => f.format_code !== 'ALL')
const metricsSeen = [...new Set(formatScoped.map((f) => f.metric))]
for (const metric of metricsSeen) {
  record(`metric「${metric}」已登记映射关系`, metric in METRIC_TO_FIELD,
    { detail: metric in METRIC_TO_FIELD ? 'ok' : '未登记 → 新增 A 级事实时必须补 METRIC_TO_FIELD' })
}

// ── 2. 逐条比对 ──
let compared = 0
/** 区间口径落在区间外的条目：不判失败，汇总后作提示输出 */
const rangeOutside = []
for (const fact of formatScoped) {
  const { format_code: code, metric, value, source_kind: kind } = fact
  if (!(metric in METRIC_TO_FIELD)) continue // 已由第 1 项报错

  const rule = resolveRule(rules, code)
  if (rule === undefined) {
    record(`${code}.${metric} 能在预设里找到对应业态`, false,
      { detail: `A 级事实 ${code} 解析不到任何预设规则，这条事实永远不会生效` })
    continue
  }

  const range = RANGE_FIELDS[metric]
  if (range) {
    const [lo, hi] = range.map((k) => rule[k])
    if (lo === undefined || hi === undefined) {
      record(`${code}.${metric} 预设已登记区间`, false,
        { detail: `${rule.key} 缺 ${range.join('/')}` })
      continue
    }
    // 区间口径：只校验量级（3 倍内视为同一档生意），不要求点值落在区间内。
    // 落在区间外是正常的：区间定义「什么算这个业态」，点值是「这条街卖多少钱」。
    const mid = (lo + hi) / 2
    const ratio = mid > 0 ? value / mid : 0
    const sane = ratio >= 1 / RANGE_MAGNITUDE_LIMIT && ratio <= RANGE_MAGNITUDE_LIMIT
    const inside = value >= lo && value <= hi
    record(`${code}.${metric} = ${value} 与预设区间 ${lo}~${hi} 量级相符`,
      sane, {
        detail: sane
          ? (inside ? `ok（落在区间内，${rule.key}）` : `ok（区间外但量级相符 ×${ratio.toFixed(2)}，${rule.key}）`)
          : `相差 ${ratio.toFixed(2)} 倍，超出 ${RANGE_MAGNITUDE_LIMIT} 倍合理带（预设 ${rule.key} ${lo}~${hi}）`,
      })
    compared += 1
    if (!inside && sane) rangeOutside.push(`${code}.${metric}: 实测 ${value} 在预设区间 ${lo}~${hi} 外`)
    continue
  }

  const field = METRIC_TO_FIELD[metric]
  if (field == null) continue // 城市级/无对应字段：不参与比对
  const presetValue = rule[field]
  if (presetValue === undefined || presetValue === null) {
    // 该业态不做座位产能评估时，seat/turn/cap 天然是 null；此时 A 级事实若存在反而说明配错了
    record(`${code}.${metric} 预设已登记 ${field}`, false,
      { detail: `${rule.key} 的 ${field} 为空，但 A 级事实给了 ${value}` })
    continue
  }
  const same = Math.abs(Number(presetValue) - Number(value)) < 1e-9
  record(`${code}.${metric}：预设 ${presetValue} = A级 ${value}`, same,
    { detail: same ? `ok（${rule.key}）` : `不一致：预设 ${rule.key}.${field} = ${presetValue}，A 级 ${code}.${metric} = ${value}` })
  compared += 1
}

// ── 3. 汇总 ──
const failed = checks.filter((c) => !c.ok)
console.log(`预设 ↔ A 级事实一致性（${RULES_NOTE()}）`)
console.log(`  预设规则 ${rules.length} 条｜A 级事实 ${MARKET_FACTS.length} 条（业态级 ${formatScoped.length} 条）`)
console.log(`  实际比对 ${compared} 组`)

if (failed.length === 0) {
  if (rangeOutside.length > 0) {
    console.log(`\nℹ️ ${rangeOutside.length} 条客单价实测落在预设区间外（量级相符，不判失败）：`)
    for (const r of rangeOutside) console.log(`   ${r}`)
    console.log('   区间定义「什么算这个业态」，实测点值是「这条街卖多少钱」——两者不必相等。')
  }
  console.log(`\n✅ ${checks.length} 项全部一致`)
  process.exit(0)
}

console.error(`\n❌ ${failed.length}/${checks.length} 项不一致\n`)
for (const f of failed) {
  console.error(`  ${f.label}`)
  const d = typeof f.detail === 'string' ? f.detail : (f.detail?.detail ?? '')
  if (d && !d.startsWith('ok')) console.error(`     ${d}`)
}
console.error(
  '\n这两份数据描述的是同一件事，必有一份是旧的。'
  + '\n改哪个的判据：看 source_kind ——'
  + '\n  user_expert（用户实操参数表）与预设的 param_source 同源，应以后者为准同步；'
  + '\n  field_survey / third_party_public 级别更高（实测/公开数据），应反过来更新预设。'
  + '\n修完记得跑 python _patches/sync-scratch-from-work.py --force。',
)
process.exit(WARN_ONLY ? 0 : 1)

function RULES_NOTE() {
  return 'space-presets.ts ↔ market-data.ts'
}
