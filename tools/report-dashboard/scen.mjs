/**
 * report-dashboard/scen.mjs —— 三档情景（基准 / 保守 / 乐观）
 *
 * 图表：月营业额柱 + 保本线 markLine；净利与现金流双系列柱（正负分色）。
 *
 * ⚠️ 配置里不能有函数（微信 X5 内核对 new Function / 新语法支持不稳，
 * 曾导致图表、视图切换全线失效）。格式化改用声明式 fmt 描述，
 * 需要逐行不同文案时用 labelRows（字符串数组）。
 */
import { PALETTE, GRID, catAxis, valAxis, fmtWan } from './charts.mjs'

export function renderScen(m, h, ctx) {
  const { esc, num, scenLabel } = h
  const rows = m.scenRows ?? []
  if (!rows.length) return ''

  const sf = m.scenarioFactors ?? null
  const factorOf = (k) => {
    const f = sf?.[k]
    if (!f) return ''
    return `×${f.revenue} / ×${f.cost}`
  }

  const names = rows.map((s) => scenLabel(s.key))
  const revWan = rows.map((s) => Number(fmtWan(s.revenue).toFixed(2)))
  const colors = rows.map((s) => (s.key === 'base' ? PALETTE.teal
    : s.key === 'pessimistic' ? '#c98b4b' : '#4a7f9c'))

  /* ── 图 1：月营业额 + 保本线 ── */
  const breakevenWan = Number(m.base?.breakeven_revenue_daily) > 0
    ? Number(((Number(m.base.breakeven_revenue_daily) * 30) / 10000).toFixed(2))
    : null
  const maxRev = Math.max(...revWan, breakevenWan ?? 0, 1)
  const chartRev = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, fmt: ['fixed', 2, ' 万元'] },
    grid: GRID,
    xAxis: catAxis(names, { axisLabel: { color: PALETTE.ink2, fontSize: 12 } }),
    yAxis: valAxis({
      min: 0,
      max: Math.ceil(maxRev * 1.25),
      name: '万元',
      nameTextStyle: { color: PALETTE.ink3, fontSize: 11, align: 'left' },
    }),
    series: [{
      type: 'bar',
      barWidth: '38%',
      data: revWan.map((v, i) => ({ value: v, itemStyle: { color: colors[i] } })),
      itemStyle: { borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', color: PALETTE.ink, fontSize: 12,
        fontWeight: 600, fmt: ['fixed', 1] },
      // 保本线：低于这条线的档位是亏的
      markLine: breakevenWan ? {
        silent: true,
        symbol: 'none',
        lineStyle: { color: PALETTE.brick, type: 'dashed', width: 1.4 },
        label: {
          show: true, position: 'insideEndTop', color: PALETTE.brick, fontSize: 10.5,
          // 固定文案：markLine 的 formatter 支持直接给字符串（不带模板变量时原样显示）。
          // 不要用 fmt 声明式 —— 那要靠页面侧解释器，多一层就多一处出错（实测丢过）。
          formatter: `保本 ${breakevenWan} 万`,
        },
        data: [{ yAxis: breakevenWan }],
      } : undefined,
    }],
  }

  /* ── 图 2：净利与现金流（正负分色） ── */
  const np = rows.map((s) => Number((s.net_profit / 10000).toFixed(2)))
  const cf = rows.map((s) => Number((s.monthly_cash_flow / 10000).toFixed(2)))
  const allVals = [...np, ...cf]
  const yMin = Math.min(0, Math.floor(Math.min(...allVals) * 1.15))
  const yMax = Math.ceil(Math.max(...allVals, 1) * 1.2)
  const chartProfit = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, fmt: ['fixed', 2, ' 万元'] },
    legend: { top: 0, itemWidth: 12, itemHeight: 8,
      textStyle: { color: PALETTE.ink2, fontSize: 11 } },
    grid: { ...GRID, top: 52 },
    xAxis: catAxis(names, { axisLabel: { color: PALETTE.ink2, fontSize: 12 } }),
    yAxis: valAxis({
      min: yMin, max: yMax,
      name: '万元', nameTextStyle: { color: PALETTE.ink3, fontSize: 11, align: 'left' },
    }),
    series: [
      { name: '会计净利', type: 'bar', barWidth: '26%',
        data: np.map((v) => ({ value: v, itemStyle: { color: v < 0 ? PALETTE.brick : '#4a8f88' } })),
        itemStyle: { borderRadius: [3, 3, 0, 0] },
        label: { show: true, position: 'top', color: PALETTE.ink2, fontSize: 10.5,
          fmt: ['fixed', 1] } },
      { name: '月现金净流', type: 'bar', barWidth: '26%',
        data: cf.map((v) => ({ value: v, itemStyle: { color: v < 0 ? '#d97706' : PALETTE.teal2 } })),
        itemStyle: { borderRadius: [3, 3, 0, 0] },
        label: { show: true, position: 'top', color: PALETTE.ink2, fontSize: 10.5,
          fmt: ['fixed', 1] } },
    ],
  }

  const scenTable = `<table><thead><tr>
      <th>情景（营收× / 成本×）</th><th class="n">月营业额</th><th class="n">会计净利</th>
      <th class="n">现金流</th><th class="n">会计回本</th><th class="n">年 ROI</th>
    </tr></thead><tbody>${rows.map((s) => {
    const f = factorOf(s.key)
    return `<tr><td>${esc(scenLabel(s.key))}${f ? `<br><span class="mut">${esc(f)}</span>` : ''}</td>
      <td class="n">${num(s.revenue)}</td>
      <td class="n">${num(s.net_profit)}</td><td class="n">${num(s.monthly_cash_flow)}</td>
      <td class="n">${esc(s.pbText)}</td>
      <td class="n">${num(s.roiPct)}%</td></tr>`
  }).join('')}</tbody></table>`

  const em = sf?.pessimistic && sf?.optimistic
    ? `保守 = 营收 ×${sf.pessimistic.revenue}、成本 ×${sf.pessimistic.cost}；`
      + `乐观 = 营收 ×${sf.optimistic.revenue}、成本 ×${sf.optimistic.cost}`
    : ''

  return `<section id="s-dash-scen">
    <div class="sec-h"><h2>三档情景</h2>${em ? `<em>${esc(em)}</em>` : ''}</div>
    <div class="g2">
      <div class="card"><h3>月营业额与保本线<em>万元</em></h3>
        ${ctx.slot('scen-rev', chartRev, 240)}</div>
      <div class="card"><h3>净利与现金流<em>万元</em></h3>
        ${ctx.slot('scen-profit', chartProfit, 240)}</div>
    </div>
    <div class="card" style="margin-top:14px"><h3>关键指标</h3>${scenTable}</div>
  </section>`
}
