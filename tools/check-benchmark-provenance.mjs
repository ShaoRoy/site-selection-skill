#!/usr/bin/env node
/**
 * check-benchmark-provenance.mjs —— 基准来源分层的一致性门禁
 *
 * 为什么需要：
 *   基准来源分层有三份数据，任何一份漂移都会让渲染与审计给出不同的判定：
 *     ① data/benchmarks.json 的行级字段（source_tier / source_ref / data_quality / anchored）
 *        —— 步骤 1 打标的快照，Python 侧直接读它
 *     ② dsh/benchmark-data.ts 的 BENCH_PROVENANCE（业态级映射）
 *        —— TS 侧读它（BENCH_ROWS 是数字列数组，不能逐行塞字符串）
 *     ③ data/benchmark-provenance.json 的 formats（规则源）
 *
 *   Python 读 ①，TS 读 ②。若 ① 被改了而 ② 没重生成，两侧会静默分叉——
 *   parity 测试只比财务字段，不覆盖这四字段。所以必须有独立门禁。
 *
 * 另外校验 _payback_reference 的 bm_format 能否精确命中 benchmarks 的 format
 *   —— 否则步骤 3 的三口径并列会静默 fallback（查不到就显示不出券商参考）。
 *
 * v2026-12-16 加固（审查 P1/P2）：
 *   · TS 解析改为字符串感知的括号配对，不再逐行正则（多行条目会被静默跳过）
 *   · 新增「pv.formats ↔ benchmarks 行级四字段」校验
 *     —— 烤鱼两键曾出现 pv=base_suspect / 行级=base_ok 的分叉而无人发现
 *   · 新增「TS 键集合 == pv.formats 键集合」校验（键数不等即报）
 *   · 新增 gap_decomposition 内部校验：
 *       - 不允许同时存在静态 conclusion 与 conclusion_template（双文本源）
 *       - 不允许残留静态倍数（渲染层已改为从 matched 行动态计算）
 *       - 模板占位符必须都能在 bench.mjs 的 gapVars 里找到
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIELDS = ['source_tier', 'source_ref', 'data_quality', 'anchored']
/* 渲染层已改为动态计算的字段：静态副本会与 matched 行脱节 */
const STALE_GAP_FIELDS = [
  'revenue_multiple', 'investment_multiple', 'net_margin_multiple',
  'payback_multiple', 'rent_ratio_multiple',
]

function loadJson(p) {
  return JSON.parse(readFileSync(join(ROOT, p), 'utf8'))
}

let problems = 0
const fail = (msg) => { console.log(`  ❌ ${msg}`); problems++ }
const ok = (msg) => console.log(`  ✅ ${msg}`)

const bm = loadJson('data/benchmarks.json')
const pv = loadJson('data/benchmark-provenance.json')
const sp = loadJson('data/space-presets.json')
const tsSrc = readFileSync(join(ROOT, 'dsh/benchmark-data.ts'), 'utf8')

console.log('基准来源分层一致性')

// ── 1. benchmarks.json 行级字段完整性
{
  let missing = 0
  for (const r of bm.rows) for (const k of FIELDS) if (!(k in r)) missing++
  if (missing) fail(`benchmarks.json 行级字段缺失 ${missing} 处（应 6174 行 × 4 字段齐全）`)
  else ok(`benchmarks.json 行级字段齐全（${bm.rows.length} 行 × ${FIELDS.length} 字段）`)
}

/** 从 TS 源码里取对象字面量的键 → 值（字符串感知的括号配对，支持多行）。
 *  用法：parseObjectEntries(text, startBraceIdx) 返回 [key, rawValue] 数组。 */
function scanObject(text, openIdx) {
  const out = []
  let i = openIdx + 1
  const n = text.length
  let depth = 0
  let inStr = false
  let esc = false
  const skipWs = () => { while (i < n && /\s/.test(text[i])) i++ }

  while (i < n) {
    skipWs()
    if (text[i] === '}') break
    if (text[i] === ',') { i++; continue }

    // 键：必须是字符串
    if (text[i] !== '"') {
      // 非字符串键：跳过到下一个逗号（容错）
      while (i < n && text[i] !== ',') i++
      continue
    }
    let j = i + 1
    let key = ''
    while (j < n) {
      if (text[j] === '\\') { key += text[j] + text[j + 1]; j += 2; continue }
      if (text[j] === '"') break
      key += text[j]; j++
    }
    i = j + 1
    skipWs()
    if (text[i] !== ':') { continue }
    i++
    skipWs()

    // 值：从当前位置扫到深度 0 的逗号或闭合花括号
    const vStart = i
    depth = 0; inStr = false; esc = false
    while (i < n) {
      const ch = text[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
        i++
        continue
      }
      if (ch === '"') { inStr = true; i++; continue }
      if (ch === '{' || ch === '[') { depth++; i++; continue }
      if (ch === '}' || ch === ']') {
        if (depth === 0) break
        depth--; i++; continue
      }
      if (ch === ',' && depth === 0) break
      i++
    }
    out.push([key, text.slice(vStart, i).trim()])
  }
  return out
}

function parseJsonLiteral(raw) {
  try { return JSON.parse(raw) } catch { return null }
}

// ── 2. TS BENCH_PROVENANCE 与行级字段一致
{
  const start = tsSrc.indexOf('export const BENCH_PROVENANCE: Readonly<Record<string, BenchProvenance>> = {')
  if (start < 0) {
    fail('benchmark-data.ts 缺 BENCH_PROVENANCE 导出')
  } else {
    const bodyStart = tsSrc.indexOf('{', start)
    const entries = scanObject(tsSrc, bodyStart)
    const tsMap = {}
    let unparsed = 0
    for (const [key, raw] of entries) {
      const val = parseJsonLiteral(raw)
      if (val === null) { unparsed++; fail(`TS BENCH_PROVENANCE 条目无法解析：${key}`); continue }
      tsMap[key] = val
    }
    if (unparsed === 0) ok(`TS BENCH_PROVENANCE 解析成功（${Object.keys(tsMap).length} 个业态）`)

    const byFormat = {}
    for (const r of bm.rows) {
      const f = String(r.format || '')
      if (!byFormat[f]) byFormat[f] = r
    }

    let mism = 0
    for (const [fmt, tv] of Object.entries(tsMap)) {
      const row = byFormat[fmt]
      if (!row) { fail(`TS 有 "${fmt}" 但 benchmarks.json 无此 format`); mism++; continue }
      for (const k of ['source_tier', 'source_ref', 'data_quality']) {
        if (tv[k] !== row[k]) {
          fail(`${fmt} ${k}: TS=${JSON.stringify(tv[k])} vs JSON=${JSON.stringify(row[k])}`)
          mism++
        }
      }
      if (String(tv.anchored) !== String(row.anchored)) {
        fail(`${fmt} anchored: TS=${tv.anchored} vs JSON=${row.anchored}`)
        mism++
      }
    }
    if (mism === 0) ok(`TS BENCH_PROVENANCE 与行级字段一致（${Object.keys(tsMap).length} 个业态）`)

    // 反向：行级有非默认 tier 但 TS 缺该键
    const bmNonDefault = new Set(
      bm.rows.filter((r) => r.source_tier && r.source_tier !== 'project_estimate').map((r) => r.format))
    const missingInTs = [...bmNonDefault].filter((f) => !tsMap[f])
    if (missingInTs.length) {
      fail(`benchmarks 有非默认 tier 但 TS 映射表缺键：${missingInTs.join(', ')}`)
    } else if (mism === 0) {
      ok('无「行级非默认 tier 但 TS 缺键」的 format')
    }

    // 键集合：TS 必须与 pv.formats 完全一致（缺键 = 生成脚本没重跑）
    const pvKeys = Object.keys(pv.formats || {})
    const tsKeys = Object.keys(tsMap)
    const pvOnly = pvKeys.filter((k) => !tsKeys.includes(k))
    const tsOnly = tsKeys.filter((k) => !pvKeys.includes(k))
    if (pvOnly.length || tsOnly.length) {
      fail(`TS 与 pv.formats 键集合不一致：pv 有 TS 无 [${pvOnly.join(', ')}]，TS 有 pv 无 [${tsOnly.join(', ')}]`)
    } else {
      ok(`TS 与 pv.formats 键集合一致（${pvKeys.length} 个）`)
    }
  }
}

// ── 3. _payback_reference 的 bm_format 必须精确命中 benchmarks format
{
  const pref = sp._payback_reference || {}
  const keys = Object.keys(pref).filter((k) => !k.startsWith('_'))
  const fmts = new Set(bm.rows.map((r) => String(r.format)))
  let bad = 0
  for (const k of keys) {
    const bmf = pref[k].bm_format
    if (!bmf) { fail(`_payback_reference.${k} 缺 bm_format（渲染层按 matched_format 查表，没有它必然查不到）`); bad++; continue }
    if (!fmts.has(bmf)) { fail(`_payback_reference.${k}.bm_format="${bmf}" 不在 benchmarks format 里`); bad++ }
  }
  if (!bad) ok(`_payback_reference ${keys.length} 个键的 bm_format 全部命中 benchmarks format`)
}

// ── 4. 映射表 formats 键全部是真实 format
{
  const fmts = new Set(bm.rows.map((r) => String(r.format)))
  const miss = Object.keys(pv.formats || {}).filter((k) => !fmts.has(k))
  if (miss.length) fail(`benchmark-provenance.json 有 ${miss.length} 个键不在 benchmarks format 里：${miss.slice(0, 5).join(', ')}`)
  else ok(`benchmark-provenance.json ${Object.keys(pv.formats || {}).length} 个键全部命中 benchmarks format`)
}

// ── 5. pv.formats ↔ benchmarks 行级四字段一致
{
  const byFormat = {}
  for (const r of bm.rows) {
    const f = String(r.format || '')
    if (!byFormat[f]) byFormat[f] = r
  }
  let mism = 0
  for (const [fmt, e] of Object.entries(pv.formats || {})) {
    const row = byFormat[fmt]
    if (!row) continue
    for (const k of ['source_tier', 'source_ref', 'data_quality', 'anchored']) {
      if (String(e[k]) !== String(row[k])) {
        fail(`${fmt} ${k}: provenance=${JSON.stringify(e[k])} vs benchmarks 行级=${JSON.stringify(row[k])}`)
        mism++
      }
    }
  }
  if (mism === 0) ok('provenance.json 与 benchmarks 行级四字段一致')
}

// ── 6. gap_decomposition 内部一致性
{
  const benchSrc = readFileSync(join(ROOT, 'tools/report-dashboard/bench.mjs'), 'utf8')
  const gvIdx = benchSrc.indexOf('const gapVars = (() => {')
  const gapVarsKeys = new Set()
  if (gvIdx >= 0) {
    // 找 gapVars 里的 return { ... }（第一个在 gapVars 之后的 return {）
    const retIdx = benchSrc.indexOf('return {', gvIdx)
    if (retIdx > 0) {
      const close = benchSrc.indexOf('\n    }\n  })()', retIdx)
      const block = benchSrc.slice(retIdx, close > 0 ? close : retIdx + 6000)
      // 收集顶层键：6 空格缩进的 `key:` 或裸 `key,`（简写）
      for (const m of block.matchAll(/^\s{6}([A-Za-z_]\w*)\s*[:,]/gm)) gapVarsKeys.add(m[1])
      // 简写同行多个：如 `rps, area, margin: ...`
      for (const m of block.matchAll(/^\s{6}([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)/gm)) {
        for (const part of m[1].split(',')) gapVarsKeys.add(part.trim())
      }
    }
  }
  let bad = 0
  for (const [fmt, e] of Object.entries(pv.formats || {})) {
    const gap = e.gap_decomposition
    if (!gap) continue
    if (gap.conclusion != null && gap.conclusion_template != null) {
      fail(`${fmt}.gap_decomposition 同时有静态 conclusion 与 conclusion_template（双文本源，静态副本会与 matched 行脱节）`)
      bad++
    }
    for (const k of STALE_GAP_FIELDS) {
      if (k in gap) { fail(`${fmt}.gap_decomposition.${k} 是静态副本（渲染层已改为从 matched 行动态计算，应删除）`); bad++ }
    }
    // 占位符：必须都能在 gapVars 里找到
    const tpls = [
      gap.conclusion_template, gap.derivation_template,
      gap.boundary_template, gap.contradiction_template,
    ].filter(Boolean)
    for (const row of gap.difference_breakdown_template || []) {
      for (const k of ['project', 'ccfa', 'ratio']) {
        if (typeof row[k] === 'string') tpls.push(row[k])
      }
    }
    const ph = new Set()
    for (const t of tpls) for (const m of String(t).matchAll(/\{(\w+)\}/g)) ph.add(m[1])
    const missing = [...ph].filter((x) => !gapVarsKeys.has(x))
    if (missing.length) {
      fail(`${fmt}.gap_decomposition 模板占位符在 bench.mjs gapVars 里找不到：${missing.join(', ')}`)
      bad++
    }
  }
  if (bad === 0) ok('gap_decomposition 无静态副本残留，模板占位符全部可解析')
}

// ── 7. 腾讯品类基准映射：by_format_category 必须覆盖 benchmarks 全部 category
{
  const t = sp._payback_reference_tencent || {}
  const cats = new Set(bm.rows.map((r) => String(r.category)))
  const mapped = new Set(Object.keys(t.by_format_category || {}))
  const unmapped = [...cats].filter((c) => !mapped.has(c))
  const extra = [...mapped].filter((c) => !cats.has(c))
  if (unmapped.length) fail(`腾讯品类基准 by_format_category 未覆盖 category：${unmapped.join(', ')}`)
  else if (extra.length) fail(`腾讯品类基准 by_format_category 有 benchmarks 不存在的 category：${extra.join(', ')}`)
  else ok(`腾讯品类基准 by_format_category 覆盖全部 ${cats.size} 个 category`)

  // _payback_reference 的 bm_format 必须能经 category 映射到腾讯组
  const pref = sp._payback_reference || {}
  let bad2 = 0
  for (const [k, v] of Object.entries(pref)) {
    if (k.startsWith('_')) continue
    const row = bm.rows.find((r) => String(r.format) === v.bm_format)
    if (!row) { bad2++; continue }
    const grp = t.by_format_category?.[row.category]
    if (!grp || t.by_category?.[grp] === undefined) {
      fail(`_payback_reference.${k} 的 bm_format="${v.bm_format}" category="${row.category}" 映射不到腾讯品类组`)
      bad2++
    }
  }
  if (!bad2) ok('_payback_reference 的 bm_format 经 category 可命中腾讯品类组')
}

// ── 8. data_quality 计数声明与实际一致（anchored_true / anchored_false）
{
  const fmts = Object.entries(pv.formats || {})
  const baseOk = fmts.filter(([, v]) => v.data_quality === 'base_ok')
  const aTrue = baseOk.filter(([, v]) => v.anchored === true).length
  const aFalse = baseOk.filter(([, v]) => v.anchored === false).length
  const declaredTrue = pv.data_quality?.base_ok?.anchored_true?.count_formats
  const declaredFalse = pv.data_quality?.base_ok?.anchored_false?.count_formats
  if (declaredTrue !== aTrue || declaredFalse !== aFalse) {
    fail(`data_quality.base_ok 计数声明与实际不符：声明 true=${declaredTrue}/false=${declaredFalse}，实际 true=${aTrue}/false=${aFalse}`)
  } else {
    ok(`data_quality.base_ok 计数一致（anchored_true ${aTrue} / anchored_false ${aFalse}）`)
  }
  // _default 的 anchored 必须是 false（其余 100+ 业态都落这里）
  if (pv._default?.anchored !== false) {
    fail(`_default.anchored=${JSON.stringify(pv._default?.anchored)}（应为 false：无锚点业态落 _default）`)
  } else {
    ok('_default.anchored = false（无锚点业态落 _default）')
  }
}

// ── 9. 口径字段与过滤规则（v2.10.82）
{
  if (bm.revenue_basis !== 'monthly') {
    fail(`benchmarks.json 缺 revenue_basis=monthly（实际 ${JSON.stringify(bm.revenue_basis)}）——revenue_wan 是万元/月口径`)
  } else {
    ok('benchmarks.json revenue_basis=monthly（revenue_wan 为万元/月）')
  }
  // daily_customers 口径（v2.10.83）：全口径日均单量，不是路过客流
  if (bm.daily_customers_basis !== 'all_channel_daily_orders') {
    fail(`benchmarks.json 缺 daily_customers_basis=all_channel_daily_orders（实际 ${JSON.stringify(bm.daily_customers_basis)}）`)
  } else if (!String(bm.daily_customers_basis_note || '').includes('路过客流')) {
    fail('daily_customers_basis_note 须写明「不是路过客流」口径（防止与商圈报表直接比较）')
  } else {
    ok('benchmarks.json daily_customers_basis=all_channel_daily_orders（全口径日均单量，非路过客流）')
  }
  // chain 行必须带 tier_caveat（头部/理想口径标注）
  const chainMissing = bm.rows.filter((r) => r.tier === 'chain' && !r.tier_caveat)
  if (chainMissing.length) fail(`chain 行缺 tier_caveat：${chainMissing.length} 行`)
  else ok('chain 行 tier_caveat 齐全（头部/理想口径标注）')
  // base_error 业态的行级 quality 必须与 TS 一致（防止只改一边导致过滤失效）
  const errFmts = [...new Set(bm.rows.filter((r) => r.data_quality === 'base_error').map((r) => r.format))]
  let errMismatch = 0
  for (const f of errFmts) {
    const q = (pv.formats || {})[f]?.data_quality
    if (q !== 'base_error') { fail(`${f} 行级 base_error 但 pv.data_quality=${q}`); errMismatch++ }
  }
  if (!errMismatch) ok(`base_error 业态 ${errFmts.length} 个在 pv 中一致（引擎按它过滤中位/偏离）`)
}

console.log(problems === 0 ? '\n✅ 全部通过' : `\n❌ ${problems} 项不一致`)
process.exit(problems === 0 ? 0 : 1)
