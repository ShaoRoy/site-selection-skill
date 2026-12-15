/**
 * report-dashboard/mix.mjs —— 月营业额如何分配
 *
 * 图表：环形饼图（各支出项 + 净利），中心显示营业额总额。
 * 配置里不能有函数（微信 X5 内核不稳）——用声明式 fmt + labelRows。
 */
import { PALETTE, fmtWan } from './charts.mjs'

export function renderMix(m, h, ctx) {
  const { num, n2 } = h
  const alloc = m.alloc ?? []
  if (!alloc.length) return ''

  const pieData = alloc.map((a) => ({
    name: a.label,
    value: Number(a.value.toFixed(2)),
    itemStyle: { color: a.color },
  }))

  const chart = {
    tooltip: {
      trigger: 'item',
      /* 只给 tipRows：扇区名由 ECharts 的 {b}（data.name）在标题行给出，
         金额与占比合成一行完整文案。再加 fmt 会在末尾多出裸数字「28000」。 */
      tipRows: alloc.map((a, i) =>
        `${num(a.value)} 元/月｜占营收 ${n2(a.pct)}%`),
    },
    // 图例不显示：下方表格已逐项列出金额与占比，图例重复占空间。
    legend: { show: false },
    series: [{
      type: 'pie',
      radius: ['44%', '68%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      minShowLabelAngle: 28,
      itemStyle: { borderColor: '#fff', borderWidth: 2 },
      label: { show: true, color: PALETTE.ink2, fontSize: 10.5 },
      // 每个扇区外标签：「名称 12.3%」
      labelRows: alloc.map((a) => `${a.label} ${n2(a.pct)}%`),
      labelLine: { length: 6, length2: 8, lineStyle: { color: PALETTE.ink3 } },
      emphasis: { scaleSize: 4 },
      data: pieData,
    }],
    graphic: [
      {
        type: 'text', left: 'center', top: '45%', style: {
          text: `${num(fmtWan(m.rev))} 万`, fontSize: 16, fontWeight: 700,
          fill: PALETTE.ink, textAlign: 'center',
        },
      },
      {
        type: 'text', left: 'center', top: '54%', style: {
          text: '月营业额', fontSize: 10, fill: PALETTE.ink3, textAlign: 'center',
        },
      },
    ],
  }

  const mixLegend = alloc.map((a) => `<tr>
      <td style="padding:5px 0;color:var(--dink2)">
        <i style="display:inline-block;width:9px;height:9px;border-radius:2px;
          background:${a.color};margin-right:7px;transform:translateY(1px)"></i>${a.label}</td>
      <td class="n" style="padding:5px 0">${num(a.value)}</td>
      <td class="n" style="padding:5px 0;color:var(--dink3)">${n2(a.pct)}%</td>
    </tr>`).join('')

  return `<section id="s-dash-mix">
    <div class="sec-h"><h2>月营业额如何分配</h2><em>基准档 ${num(m.rev)} 元</em></div>
    <div class="card">
      ${ctx.slot('mix', chart, 300)}
      <table style="margin-top:14px"><thead><tr>
        <th>分项</th><th class="n">金额（元/月）</th><th class="n">占营收</th>
      </tr></thead><tbody>${mixLegend}</tbody></table>
      <div class="note">各分项取自引擎输出：租金/人力/水电杂费来自假设台账，税费 = 营收 × 税率，
        装修摊销 = 初始投入 ÷ 摊销月数，净利为引擎给出的会计口径净利；
        「食材/物料及其他」是营收减去以上各项后的差额。${m.netProfit < 0
    ? '本档净利为负 —— 环图里没有「净利」段，这一档是每月在贴钱，缺口体现在差额项里。' : ''}</div>
    </div>
  </section>`
}
