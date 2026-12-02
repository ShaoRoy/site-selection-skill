/**
 * A 级市场事实 → 测算默认值。
 *
 * 这里只处理“业务模型默认值”。月租、面积、初始投入属于点位输入，
 * 禁止从城市中位、行业基准或 A 级市场事实自动补齐。
 */
import { resolveMarketValue } from './local-data.mjs'

export const MARKET_DEFAULT_METRICS = Object.freeze([
  'avg_ticket',
  'payback_months',
  'gross_margin',
  'labor_ratio',
  'kitchen_ratio',
  'seat_area_sqm',
  'normal_turnover',
  'turnover_cap',
  'revenue_per_sqm',
  'usable_ratio',
  'lease_term_years',
  'rent_escalation_pct',
])

const OVERRIDE_MAP = Object.freeze({
  payback_months: 'payback_months',
  gross_margin: 'gross_margin',
  kitchen_ratio: 'kitchen_ratio',
  seat_area_sqm: 'seat_area_sqm',
  normal_turnover: 'normal_turnover',
  turnover_cap: 'turnover_cap',
  revenue_per_sqm: 'revenue_per_sqm_benchmark',
  lease_term_years: 'term_years',
  rent_escalation_pct: 'rent_escalation_pct',
})

const FORBIDDEN_SITE_INPUTS = new Set([
  'monthly_rent', 'area_sqm', 'initial_investment',
])

export function buildMarketContext(records, {
  city,
  formatCode,
  propertyType,
  scope,
  scopeName,
  metrics = MARKET_DEFAULT_METRICS,
}) {
  const items = []
  const unresolved = []
  for (const metric of metrics) {
    if (FORBIDDEN_SITE_INPUTS.has(metric)) {
      throw new Error(`点位输入 ${metric} 禁止从市场数据库自动补齐`)
    }
    const hit = resolveMarketValue(records, {
      city, metric, formatCode, propertyType, scope, scopeName,
      requireEligible: true,
    })
    if (hit) {
      const r = hit.record
      items.push({
        metric,
        value: r.value,
        grade: r.source_grade || 'A',
        scope: r.scope,
        scope_name: r.scope_name || '',
        sample_n: r.sample_n,
        source: r.source,
        source_kind: r.source_kind || '',
        published_at: r.published_at,
        collected_at: r.collected_at,
        confidence: r.confidence,
        eligible_as_default: r.eligible_as_default === true,
        note: r.note || '',
      })
    } else {
      unresolved.push({
        metric,
        grade: 'B/C',
        fallback_reason: '无可用、未过期且已审核的 A 级记录，沿用行业估算或模型默认值',
      })
    }
  }
  return {
    schema_version: 2,
    city,
    format_code: formatCode,
    property_type: propertyType || '',
    items,
    unresolved,
  }
}

export function defaultsFromMarketContext(context) {
  const params = {}
  const overrides = {}
  const space = {}
  let targetPaybackMonths

  for (const item of context?.items ?? []) {
    if (item.grade !== 'A' || item.eligible_as_default !== true) continue
    if (item.metric === 'avg_ticket') space.avg_ticket = item.value
    if (item.metric === 'usable_ratio' && context.property_type === 'mall') {
      space.util_rate = item.value
    }
    if (item.metric === 'gross_margin') {
      params.gross_margin = {
        value: item.value,
        source: `广州 A 级市场数据 · ${item.source}`,
        confidence: item.confidence ?? 0.6,
      }
    }
    const overrideKey = OVERRIDE_MAP[item.metric]
    if (overrideKey) overrides[overrideKey] = item.value
    if (item.metric === 'payback_months') targetPaybackMonths = item.value
  }

  return { params, overrides, space, targetPaybackMonths }
}
