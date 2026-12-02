#!/usr/bin/env node
/** 本地 A 级市场数据与 Web 补参护栏。 */
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  loadLocalData, resolveMarketValue, validateRecords,
} from './local-data.mjs'
import { buildMarketContext, defaultsFromMarketContext } from './market-defaults.mjs'
import { BENCH_FORMAT_MAP, GUANGZHOU_CORE_FORMATS } from './market-config.mjs'
import { deriveParams } from '../web/derive-params.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const checks = []
const check = (label, ok, detail = '') => checks.push({ label, ok: Boolean(ok), detail })
const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol

const { records, errors, documents } = loadLocalData()
check('广州数据 schema v2', documents.some((d) => d.file === 'guangzhou.json' && d.schema_version === 2))
check('广州数据结构无错误', errors.length === 0, errors.join('；'))
check('广州 A 级记录已迁移', records.length >= 30, `实际 ${records.length}`)

const mallRatio = resolveMarketValue(records, {
  city: '广州', metric: 'usable_ratio', formatCode: 'hotpot_small', propertyType: 'mall',
})
check('商场实用率命中', near(mallRatio?.record?.value, 0.641))
const streetRatio = resolveMarketValue(records, {
  city: '广州', metric: 'usable_ratio', formatCode: 'hotpot_small', propertyType: 'street',
})
check('街铺不套商场实用率', streetRatio === null)

const hotpotTicket = resolveMarketValue(records, {
  city: '广州', metric: 'avg_ticket', formatCode: 'hotpot_small',
})
check('市井小火锅 A 级客单 = 100', near(hotpotTicket?.record?.value, 100))
check('A 级记录带来源与样本量', hotpotTicket?.record?.sample_n === 1 && /现场菜单/.test(hotpotTicket?.record?.source ?? ''))

const context = buildMarketContext(records, {
  city: '广州', formatCode: 'hotpot_small', propertyType: 'mall',
})
const defaults = defaultsFromMarketContext(context)
check('A 级客单进入测算默认值', near(defaults.space.avg_ticket, 100))
check('A 级回本进入测算默认值', near(defaults.targetPaybackMonths, 19))
// 0.30：v2.10.78 后厨比按行业基准校准（原 0.315），预设与 A 级事实已同步
check('A 级空间参数进入覆盖', near(defaults.overrides.kitchen_ratio, 0.30))
check('A 级商场实用率进入空间参数', near(defaults.space.util_rate, 0.641))

let forbidden = false
try {
  buildMarketContext(records, {
    city: '广州', formatCode: 'hotpot_small', metrics: ['monthly_rent'],
  })
} catch {
  forbidden = true
}
check('月租禁止自动补齐', forbidden)

const synthetic = [
  {
    city: '广州', format_code: 'hotpot_small', metric: 'avg_ticket', scope: 'citywide',
    value: 90, unit: '元', source: 'B1', source_kind: 'field_survey', published_at: '2026-01',
    collected_at: '2026-01-01', confidence: 0.6, sample_n: 5, eligible_as_default: true,
    primary: false, source_grade: 'A', expires_at: '2099-01-01',
  },
  {
    city: '广州', format_code: 'hotpot_small', metric: 'avg_ticket', scope: 'business_area',
    value: 110, unit: '元', source: 'B2', source_kind: 'field_survey', published_at: '2026-01',
    collected_at: '2026-01-01', confidence: 0.6, sample_n: 5, eligible_as_default: true,
    primary: true, source_grade: 'A', expires_at: '2099-01-01',
  },
]
const scopeHit = resolveMarketValue(synthetic, {
  city: '广州', metric: 'avg_ticket', formatCode: 'hotpot_small',
})
check('范围优先级 business_area > citywide', near(scopeHit?.record?.value, 110))

const expired = [{ ...synthetic[1], expires_at: '2000-01-01' }]
check('过期记录不参与默认值', resolveMarketValue(expired, {
  city: '广州', metric: 'avg_ticket', formatCode: 'hotpot_small',
}) === null)

const duplicate = [
  { ...synthetic[0], primary: true, scope_name: 'A' },
  { ...synthetic[0], primary: true, scope_name: 'A' },
]
check('重复 primary 被拦截', validateRecords(duplicate).length > 0)

for (const code of GUANGZHOU_CORE_FORMATS) {
  check(`核心业态有基准映射：${code}`, typeof BENCH_FORMAT_MAP[code] === 'string')
}

const webHotpot = deriveParams({
  profile: 'hotpot-small', city: '广州', address: '广州正佳广场',
  rent: 36000, investment: 450000,
}, { root: ROOT, records })
check('Web 补参使用 A 级市井小火锅客单', webHotpot.avg_ticket?.v === '100')
check('Web 补参使用 A 级回本目标', webHotpot.target_payback_months?.v === '19')

const webTea = deriveParams({
  profile: 'tea', city: '广州', address: '广州某商场',
  rent: 25000, investment: 350000,
}, { root: ROOT, records })
check('茶饮档案不再走茶楼基准', webTea.avg_ticket?.v === '18')

let failed = 0
for (const c of checks) {
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label}${c.ok || !c.detail ? '' : `｜${c.detail}`}`)
  if (!c.ok) failed++
}
console.log(`\n${checks.length - failed}/${checks.length} 通过`)
process.exit(failed > 0 ? 1 : 0)
