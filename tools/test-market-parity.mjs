#!/usr/bin/env node
/** JS / Python / TS 市场事实取值契约。 */
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLocalData, resolveMarketValue } from './local-data.mjs'
import { GUANGZHOU_CORE_FORMATS } from './market-config.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const checks = []
const check = (label, ok, detail = '') => checks.push({ label, ok: Boolean(ok), detail })
const { records, errors } = loadLocalData()
check('JS 本地数据可读', errors.length === 0, errors.join('；'))

for (const code of GUANGZHOU_CORE_FORMATS) {
  const js = resolveMarketValue(records, {
    city: '广州', metric: 'avg_ticket', formatCode: code,
  })
  const py = spawnSync(process.env.PYTHON || 'python', [
    'scripts/market_data.py', '--resolve', '--city', '广州',
    '--metric', 'avg_ticket', '--format-code', code,
  ], { cwd: ROOT, encoding: 'utf8' })
  if (py.status !== 0) {
    check(`Python 取值失败：${code}`, false, (py.stderr || py.stdout).trim())
    continue
  }
  const pyValue = JSON.parse(py.stdout)
  const jv = js?.record?.value ?? null
  check(`JS/Python 客单一致：${code}`, Object.is(jv, pyValue?.value ?? null),
    `JS=${jv} Python=${pyValue?.value ?? null}`)
}

const siteToolsPath = resolve(ROOT, 'dsh', 'site-tools.ts')
const siteTools = await import(`file://${siteToolsPath.replace(/\\/g, '/')}`)
const registered = []
siteTools.apply({ tools: { register: (tool) => { registered.push(tool); return () => {} } } })
const benchmarkTool = registered.find((tool) => tool.name === 'benchmark_check')
const ts = await benchmarkTool.execute({
  city: '广州',
  format: '市井小火锅(粤陈记型)',
  market_format_code: 'hotpot_small',
  avg_ticket: 100,
  monthly_rent_wan: 3.6,
  initial_investment_wan: 45,
  area_sqm: 120,
})
check('TS 对标命中 A 级来源', ts.source_grade === 'A', ts.source_grade)
check('TS 对标使用 A 级客单 100', ts.benchmark.avg_ticket === 100, String(ts.benchmark.avg_ticket))
check('TS 对标使用 A 级回本 19', ts.benchmark.payback_months === 19, String(ts.benchmark.payback_months))

const financeTool = registered.find((tool) => tool.name === 'financial_calc')
const financeArgs = {
  store_id: 'MARKET-PARITY-001',
  format_code: 'hotpot_small',
  city: '广州',
  property_type: 'mall',
  area_sqm: 120,
  params: {
    monthly_rent: { value: 36000, source: 'fixture', confidence: 1 },
    monthly_labor: { value: 52000, source: 'fixture', confidence: 1 },
    monthly_other_fixed: { value: 18000, source: 'fixture', confidence: 1 },
    initial_investment: { value: 450000, source: 'fixture', confidence: 1 },
  },
}
const tsFinance = await financeTool.execute(financeArgs)
const pyFinance = spawnSync(process.env.PYTHON || 'python', [
  'scripts/site_core.py', 'finance', '--city', '广州', '--format', 'hotpot_small',
  '--property-type', 'mall', '--area', '120', '--params',
  JSON.stringify({
    monthly_rent: 36000, monthly_labor: 52000, monthly_other_fixed: 18000,
    initial_investment: 450000,
  }),
], { cwd: ROOT, encoding: 'utf8' })
if (pyFinance.status !== 0) {
  check('Python finance 失败', false, (pyFinance.stderr || pyFinance.stdout).trim())
} else {
  const pyFin = JSON.parse(pyFinance.stdout)
  check('财务 A 级客单：TS = Python', tsFinance.space_model.avg_ticket === pyFin.space_model.avg_ticket,
    `TS=${tsFinance.space_model.avg_ticket} Python=${pyFin.space_model.avg_ticket}`)
  check('财务 A 级回本：TS = Python',
    tsFinance.recommendation.target_rent !== undefined
      && tsFinance.lease_model.suggested_target_payback_months === pyFin.lease_model.suggested_target_payback_months,
    `TS=${tsFinance.lease_model.suggested_target_payback_months} Python=${pyFin.lease_model.suggested_target_payback_months}`)
  check('商场实用率：TS = Python', Math.abs(tsFinance.space_model.util_rate - pyFin.space_model.util_rate) < 1e-6,
    `TS=${tsFinance.space_model.util_rate} Python=${pyFin.space_model.util_rate}`)
  check('常规翻台：TS = Python',
    Math.abs(tsFinance.space_model.normal_turnover_per_day - pyFin.space_model.normal_turnover_per_day) < 1e-6,
    `TS=${tsFinance.space_model.normal_turnover_per_day} Python=${pyFin.space_model.normal_turnover_per_day}`)
}

const pyBench = spawnSync(process.env.PYTHON || 'python', [
  'scripts/site_core.py', 'benchmark', '--city', '广州',
  '--format', '市井小火锅(粤陈记型)', '--market-format-code', 'hotpot_small',
  '--ticket', '100', '--rent-wan', '3.6', '--investment-wan', '45', '--area', '120',
], { cwd: ROOT, encoding: 'utf8' })
if (pyBench.status !== 0) {
  check('Python benchmark 失败', false, (pyBench.stderr || pyBench.stdout).trim())
} else {
  const result = JSON.parse(pyBench.stdout)
  check('Python 对标命 A 级来源', result.source_grade === 'A', result.source_grade)
  check('Python 对标客单 = TS', result.benchmark.avg_ticket === ts.benchmark.avg_ticket)
  check('Python 对标回本 = TS', result.benchmark.payback_months === ts.benchmark.payback_months)
}

let failed = 0
for (const c of checks) {
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label}${c.ok || !c.detail ? '' : `｜${c.detail}`}`)
  if (!c.ok) failed++
}
console.log(`\n${checks.length - failed}/${checks.length} 通过`)
process.exit(failed > 0 ? 1 : 0)
