/**
 * report-dashboard/demand.mjs —— 需求侧：人口、需求强度、周边 POI
 *
 * 图表：三圈人口 / 需求强度分项 / 周边 POI，全部横向条形。
 * 配置里不能有函数（微信 X5 内核不稳）——用声明式 fmt + tipRows。
 */
import { PALETTE } from './charts.mjs'

/** 横向条形通用配置（无函数）
 *
 * fmt / suffix 与 tipRows 的关系：
 *   tipRows 是「写好的整行文案」，调了 tipRows 就**不要再给 suffix/fmt**，
 *   否则 tooltip 会多出一行孤零零的裸数字（实测：人口图多出「50968」）。
 *   需要数值就把它写进 tipRows。 */
function hbar(cats, values, { color = PALETTE.teal2, suffix = '', tipRows = [] } = {}) {
  return {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      ...(tipRows.length ? { tipRows } : { fmt: ['num', 0, suffix] }),
    },
    grid: { left: 6, right: 56, top: 10, bottom: 10, containLabel: true },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category', data: cats, inverse: true,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 11.5, width: 120, overflow: 'truncate' },
    },
    series: [{
      type: 'bar', barWidth: 13,
      data: values.map((v) => ({ value: Number(Number(v).toFixed(2)) })),
      itemStyle: { color, borderRadius: [0, 6, 6, 0] },
      label: { show: true, position: 'right', color: PALETTE.ink2, fontSize: 10.5,
        fmt: ['num', 0, suffix] },
    }],
  }
}

export function renderDemand(m, h, ctx) {
  const { num } = h
  const { ds } = m

  /* ── 三圈人口 ──
   * 横条而不是竖柱：三圈人口差 1~2 个数量级（500m 约 1.5k、3000m 约 86k），
   * 竖柱会让小圈矮得看不见标签。 */
  const popNames = m.popRings.map((r) => `${r.key} m 圈`)
  const chartPop = hbar(
    popNames,
    m.popRings.map((r) => r.population),
    {
      color: PALETTE.blue,
      suffix: ' 人',
      tipRows: m.popRings.map((r) =>
        `常住 ${num(r.population)} 人｜密度 ${num(r.density)} 人/km²`),
    },
  )
  chartPop.grid = { left: 6, right: 72, top: 8, bottom: 8, containLabel: true }
  chartPop.yAxis = {
    type: 'category', data: popNames, inverse: true,
    axisLine: { show: false }, axisTick: { show: false },
    axisLabel: { color: PALETTE.ink2, fontSize: 11.5 },
  }

  /* ── 需求强度分项 ── */
  const dsItems = [...m.dsDetail].sort((a, b) =>
    (b.normalized * b.weight) - (a.normalized * a.weight))
  const chartDs = hbar(
    dsItems.map((d) => d.label),
    dsItems.map((d) => Number((d.normalized * d.weight * 100).toFixed(2))),
    {
      color: PALETTE.violet,
      tipRows: dsItems.map((d) =>
        `原值 ${num(d.value)}（上限 ${num(d.cap)}）｜归一 ${num(d.normPct)}%`
        + ` × 权重 ${num(d.weightPct)}% ｜ 加权 ${num(d.normalized * d.weight * 100)}`),
    },
  )

  /* ── 周边 POI ── */
  const chartPoi = hbar(
    m.poiRows.map(([k]) => k),
    m.poiRows.map(([, v]) => Number(v) || 0),
    { color: PALETTE.teal2, suffix: ' 个' },
  )

  return `<section id="s-dash-demand">
    <div class="sec-h"><h2>需求侧：人口与代理指标</h2><em>人口取自 WorldPop 栅格；密度为 POI 代理</em></div>
    <div class="g3">
      <div class="card"><h3>三圈常住人口<em>人</em></h3>
        ${popNames.length ? ctx.slot('demand-pop', chartPop, 220) : '<div class="mut">无人口栅格数据</div>'}
        <div class="note">${m.popRings.length
    ? `密度 ${m.popRings.map((r) => num(r.density)).join(' / ')} 人/km²` : ''}</div>
      </div>
      <div class="card"><h3>综合需求强度<em>满分 100</em></h3>
        <div class="big">${num(ds.score)}</div>
        <div class="mut">加权后总分（各分项 × 权重）</div>
        ${dsItems.length ? ctx.slot('demand-score', chartDs, Math.max(160, dsItems.length * 26)) : '<div class="mut">无数据</div>'}
      </div>
      <div class="card"><h3>周边业态 POI<em>扫描半径内，按数量降序</em></h3>
        ${m.poiRows.length ? ctx.slot('demand-poi', chartPoi, Math.max(160, m.poiRows.length * 24)) : '<div class="mut">无 POI 数据</div>'}
        <div class="note">POI 数量只作需求代理，不等同人口或消费力。</div>
      </div>
    </div>
  </section>`
}
