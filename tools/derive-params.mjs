/**
 * 表单缺参自动补：A 级广州事实优先，缺口再走 B 级行业估算。
 *
 * 与 F:\Claude Roy\site-web\derive-params.mjs 是同一份逻辑的两个副本：
 *   · 本文件（tools/）——引擎侧自包含，用同目录相对 import，供 test-market 护栏测试
 *   · site-web/ 那份——独立部署的 web 服务用，通过 SITE_ENGINE_ROOT 动态加载
 * 改逻辑时两处都要改；本文件的 market-* 依赖与 web 那份完全相同，行为一致。
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BENCH_FORMAT_MAP } from './market-config.mjs'
import { loadLocalData } from './local-data.mjs'
import { buildMarketContext, defaultsFromMarketContext } from './market-defaults.mjs'

const RATIO_BENCH = [
  [/tea_drink|milk_tea|奶茶|茶饮|咖啡/, [0.55, 0.72], [0.15, 0.25]],
  [/convenience|便利店/, [0.20, 0.32], [0.08, 0.15]],
  [/fast_food|快餐|粉面|小吃/, [0.55, 0.68], [0.15, 0.22]],
  [/tea_house|yumcha|早茶|茶楼|茶居|点心/, [0.58, 0.70], [0.22, 0.30]],
  [/large_|大型|酒楼|宴会/, [0.55, 0.65], [0.22, 0.30]],
  [/mid_|中型/, [0.55, 0.65], [0.20, 0.28]],
]
const RATIO_FALLBACK = [[0.50, 0.70], [0.18, 0.28]]

function ratioIntervals(code) {
  for (const [pat, gm, lr] of RATIO_BENCH) {
    if (pat.test(code || '')) return { gm, lr }
  }
  return { gm: RATIO_FALLBACK[0], lr: RATIO_FALLBACK[1] }
}

export function getBenchmarkRow(root, city, formatName) {
  const p = join(root, 'data', 'benchmarks.json')
  if (!existsSync(p)) return null
  const rows = JSON.parse(readFileSync(p, 'utf8')).rows || []
  return rows.find((r) => r.city === city && r.format === formatName)
    || rows.find((r) => r.format === formatName)
    || null
}

export function deriveParams(x, options = {}) {
  const root = options.root
  if (!root) throw new Error('deriveParams 需要 root')
  const records = options.records ?? (() => {
    const local = loadLocalData(join(root, 'local'))
    if (local.errors.length > 0) throw new Error(local.errors.join('；'))
    return local.records
  })()
  const fmt = x.profile.replace(/-/g, '_')
  const { gm, lr } = ratioIntervals(fmt)
  const profPath = join(root, 'profiles', x.profile + '.json')
  let prof = null
  try { prof = JSON.parse(readFileSync(profPath, 'utf8')) } catch { /* 档案缺失时按 slug 处理 */ }
  const arch = prof?.archetype || fmt
  const benchFmt = BENCH_FORMAT_MAP[arch] || null
  const city = x.city || '广州'
  const row = benchFmt ? getBenchmarkRow(root, city, benchFmt) : null
  const market = buildMarketContext(records, {
    city,
    formatCode: arch,
    propertyType: /商场|广场|购物中心|mall/i.test(String(x.address || '')) ? 'mall' : '',
  })
  const marketDefaults = defaultsFromMarketContext(market)
  const marketTicket = Number(marketDefaults.space.avg_ticket)
  const marketGross = Number(marketDefaults.params.gross_margin?.value)
  const marketPayback = Number(marketDefaults.targetPaybackMonths)
  const out = {}

  let revDaily = x.revenue
  if (!revDaily && row) {
    const ticket = x.ticket || (Number.isFinite(marketTicket) ? marketTicket : row.avg_ticket)
    revDaily = Math.round(ticket * row.daily_customers)
    out.daily_revenue = {
      v: String(revDaily),
      src: Number.isFinite(marketTicket)
        ? '广州 A 级客单价 × B 级日均客流（用户未提供营业额）'
        : '行业基准反推（用户未提供，客单×日均客流）',
      conf: Number.isFinite(marketTicket) ? '0.55' : '0.4',
    }
  }
  if (!x.ticket && Number.isFinite(marketTicket)) {
    out.avg_ticket = {
      v: String(marketTicket),
      src: market.items.find((i) => i.metric === 'avg_ticket')?.source || '广州 A 级市场数据',
      conf: '0.65',
    }
  } else if (!x.ticket && row) {
    out.avg_ticket = { v: String(row.avg_ticket), src: '行业基准反推（用户未提供）', conf: '0.4' }
  }
  if (!x.margin) {
    if (Number.isFinite(marketGross)) {
      out.gross_margin = {
        v: marketGross.toFixed(2),
        src: marketDefaults.params.gross_margin.source,
        conf: String(marketDefaults.params.gross_margin.confidence ?? 0.6),
      }
    } else {
      const mid = (gm[0] + gm[1]) / 2
      out.gross_margin = { v: mid.toFixed(2), src: '行业基准反推（用户未提供，取区间中位）', conf: '0.4' }
    }
  }
  if (!x.labor && revDaily) {
    const mid = (lr[0] + lr[1]) / 2
    out.monthly_labor = { v: String(Math.round(revDaily * 30 * mid)), src: '行业基准反推（用户未提供，取区间中位）', conf: '0.4' }
  }
  if (!x.payback) {
    if (Number.isFinite(marketPayback)) {
      out.target_payback_months = {
        v: String(Math.round(marketPayback)),
        src: market.items.find((i) => i.metric === 'payback_months')?.source || '广州 A 级市场数据',
        conf: '0.65',
      }
    } else if (row) {
      out.target_payback_months = { v: String(Math.round(row.payback_months)), src: '行业基准反推（用户未提供）', conf: '0.4' }
    }
  }
  return out
}
