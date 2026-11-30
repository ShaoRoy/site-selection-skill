#!/usr/bin/env node
/**
 * check-trace-self.mjs —— 附录「本次代入」自证门禁
 *
 * 存在原因：v2.10.72 的正佳广场报告里，附录写着
 *   | 月营业额（基准档） | 7180.8 × 1.1 × 30 | 215424 |
 * 而 7180.8 已含 ×1.1，真实算式是 7180.8 × 30 = 215424。
 * 客户照着「本次代入」复算永远对不上。同类还有「71.8 ÷ 27 = -1」（应为 2.66）。
 *
 * 这类错误人盯必漏（28 条 trace 逐条手算不现实），只能机器验：
 * 取 substituted 里的**纯算式**求值，与 result 比对，不一致就 fail。
 *
 * 用法：
 *   node tools/check-trace-self.mjs <probe.json> [--warn-only]
 *   node tools/check-trace-self.mjs out/<点位>/probe.json
 *
 * 退出码：0 全过 / 1 有违规
 */

import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const WARN_ONLY = args.includes('--warn-only')
const file = args.find((a) => !a.startsWith('--'))

if (!file) {
  console.error('用法：node tools/check-trace-self.mjs <probe.json> [--warn-only]')
  process.exit(2)
}

/** 只校验「纯算式」：只含数字、小数点、运算符、空格、括号 */
const PURE = /^[\s\d.,()×÷+\-−*/ ]+$/

/** 把中文运算符写法转成可求值的 JS 表达式 */
function toExpr(s) {
  return s
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/,/g, '')
}

/** 安全求值：只允许数字与四则运算，禁止任何标识符 */
function evalExpr(expr) {
  if (!/^[\d.+\-*/()\s]+$/.test(expr)) return null
  try {
    // eslint-disable-next-line no-new-func
    const v = Function(`"use strict";return (${expr})`)()
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
const probe = JSON.parse(raw)
const trace = probe?.finance?.formula_trace

if (!Array.isArray(trace) || trace.length === 0) {
  console.log('附录自证：该 probe 没有 formula_trace，跳过')
  process.exit(0)
}

const violations = []
const skipped = []

for (const row of trace) {
  const metric = String(row?.metric ?? '(未命名)')
  const sub = String(row?.substituted ?? '').trim()
  const res = String(row?.result ?? '').trim()

  // 跳过规则：不是纯算式 / 结果是文字 / 占位符
  if (!sub || sub === '—' || /见上|未计算|调研表|租期/.test(sub) || !PURE.test(sub)) {
    skipped.push(metric)
    continue
  }
  if (!/^-?[\d.]+$/.test(res)) {
    skipped.push(metric)
    continue
  }

  const expr = toExpr(sub)
  const computed = evalExpr(expr)
  const expect = Number(res)
  if (computed === null || !Number.isFinite(expect)) {
    skipped.push(metric)
    continue
  }

  // 整数结果是「向下取整」的正常场景（如座位数 27.73 → 27），不算自证失败
  const isFloor = Number.isInteger(expect) && computed > expect && computed - expect < 1
  if (isFloor) {
    skipped.push(metric + '（向下取整）')
    continue
  }

  const scale = Math.max(Math.abs(expect), Math.abs(computed), 1)
  const drift = Math.abs(computed - expect) / scale
  if (drift > 0.005) {
    violations.push({
      metric,
      substituted: sub,
      result: res,
      computed: Math.round(computed * 10000) / 10000,
      driftPct: Math.round(drift * 1000) / 10,
    })
  }
}

console.log('附录自证（本次代入 vs 结果）')
console.log(`  文件 ${file}`)
console.log(`  校验 ${trace.length - skipped.length} 条 / 跳过 ${skipped.length} 条（带文字说明、占位符或非数值结果）`)
console.log('')

if (violations.length === 0) {
  console.log('✅ 每条「本次代入」算出来都等于「结果」列')
  process.exit(0)
}

const tag = WARN_ONLY ? '⚠️ ' : '❌ '
console.log(`${tag}发现 ${violations.length} 条自证不一致：`)
for (const v of violations) {
  console.log(`   ${v.metric}`)
  console.log(`     本次代入 ${v.substituted}  → 实算 ${v.computed}`)
  console.log(`     结果列   ${v.result}            → 偏差 ${v.driftPct}%`)
}
console.log('')
console.log('修法：substituted 必须与 result 是同一套算式——')
console.log('      要么补上漏掉的乘数（如截流系数），要么去掉重复的乘数。')
process.exit(WARN_ONLY ? 0 : 1)
