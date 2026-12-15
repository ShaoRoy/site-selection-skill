#!/usr/bin/env node
/**
 * check-benchmark-provenance.mjs —— 基准来源分层的一致性门禁
 *
 * 为什么需要：
 *   基准来源分层有三份数据，任何一份漂移都会让渲染与审计给出不同的判定：
 *     ① data/benchmarks.json 的行级字段（source_tier / source_ref / data_quality / anchored）
 *        —— 步骤 1 打标的快照，Python 侧直接读它
 *     ② dsh/benchmark-data.ts 的 BENCH_PROVENANCE（22 键业态级映射）
 *        —— TS 侧读它（BENCH_ROWS 是数字列数组，不能逐行塞字符串）
 *     ③ data/benchmark-provenance.json 的 formats（规则源）
 *
 *   Python 读 ①，TS 读 ②。若 ① 被改了而 ② 没重生成，两侧会静默分叉——
 *   parity 测试只比财务字段，不覆盖这四字段。所以必须有独立门禁。
 *
 * 另外校验 _payback_reference 的 bm_format 能否精确命中 benchmarks 的 format
 *   —— 否则步骤 3 的三口径并列会静默 fallback（查不到就显示不出券商参考）。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIELDS = ['source_tier', 'source_ref', 'data_quality', 'anchored']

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

// ── 2. TS BENCH_PROVENANCE 与行级字段一致
{
  const start = tsSrc.indexOf('export const BENCH_PROVENANCE: Readonly<Record<string, BenchProvenance>> = {')
  if (start < 0) {
    fail('benchmark-data.ts 缺 BENCH_PROVENANCE 导出')
  } else {
    const bodyStart = tsSrc.indexOf('{', start)
    let depth = 0
    let end = -1
    for (let i = bodyStart; i < tsSrc.length; i++) {
      if (tsSrc[i] === '{') depth++
      else if (tsSrc[i] === '}') { depth--; if (depth === 0) { end = i; break } }
    }
    const provText = tsSrc.slice(bodyStart, end + 1)
    const tsMap = {}
    for (const line of provText.split('\n')) {
      const m = line.match(/^\s*"((?:[^"\\]|\\.)*)":\s*(\{.*\}),?\s*$/)
      if (!m) continue
      try { tsMap[JSON.parse('"' + m[1] + '"')] = JSON.parse(m[2]) } catch { /* skip */ }
    }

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

console.log(problems === 0 ? '\n✅ 全部通过' : `\n❌ ${problems} 项不一致`)
process.exit(problems === 0 ? 0 : 1)