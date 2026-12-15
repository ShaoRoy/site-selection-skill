/**
 * report-dashboard/rent.mjs —— 租金红线与谈判锚点
 *
 * 图表：横向区间条（安全区 / 警戒区）+ markLine 标出当前租金。
 * 配置里不能有函数（微信 X5 内核不稳），格式化用声明式 fmt + labelRows。
 */
import { PALETTE } from './charts.mjs'

export function renderRent(m, h, ctx) {
  const { esc, num } = h
  const rec = m.rec
  const rp = m.rentPct

  const cur = Number(rec.current_rent ?? m.rc.current_rent)
  const target = Number(rec.target_rent)
  const ceiling = Number(rec.ceiling_rent)
  /* 没有财务参数的 probe（如只做了 POI 扫描的点位）整段不渲染——
     否则下面是 NaN 万元，报告里印出「月租 ≤NaN万」。 */
  if (!Number.isFinite(cur) || !Number.isFinite(ceiling)) return ''
  /* 两条租金尺子必须分开画，否则读者会看到「当前 21 万在绿色安全带里」，
     而同一张卡片的说明文字写「高于健康线 15%」——自相矛盾。
     · 租售比尺子（业态经验线）：健康线 / 警戒线 = 营收 × 百分比
     · 回本尺子（极限租金）：基准回本锚点 / 保本红线 = 绝对值
     色带用回本尺子（0→锚点→保本），租售比两条线用虚线叠上去。 */
  const rev = Number(m.rev) || 0
  const healthyPct = Number(rec.rent_ratio_healthy_max)
  const warnPct = Number(rec.rent_ratio_warning_max)
  const healthy = rev > 0 && Number.isFinite(healthyPct) && healthyPct > 0 ? rev * healthyPct : null
  const warn = rev > 0 && Number.isFinite(warnPct) && warnPct > 0 ? rev * warnPct : null
  const targetMonths = Number(m.sm.target_payback_months ?? m.rc.target_payback_months ?? m.lease.suggested_target_payback_months)
  const tgtMonthTxt = Number.isFinite(targetMonths) && targetMonths > 0 ? `${targetMonths} 个月` : '目标月数'

  /* 色带：0 到 target（回本可承受区），target 到 ceiling（保本区）。
     锚点不可达（target ≤ 0）时不存在「回本可承受区」，整条带子都是保本区。 */
  const unreachable = rec.anchor_unreachable === true || !(Number.isFinite(target) && target > 0)
  const seg1 = unreachable ? 0 : target
  const seg2 = Number.isFinite(ceiling) && ceiling > seg1 ? ceiling - seg1 : 0
  const maxX = Math.max(cur, ceiling, target, 1)
  // 万为单位、1 位小数（这个轴的量级都在万以上，写全数字会挤成一团）
  const wan = (v) => `${(Number(v) / 10000).toFixed(2)}万`
  const pct1 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : `${(Math.round(Number(v) * 10) / 10).toFixed(1)}%`)

  const chart = {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      /* 租金图只有一组 y 轴（「租金区间」），dataIndex 恒为 0，
         所以 tipRows 必须把三段租金合成**一条**文案 —— 给三条只会取到第一条。
         也正因为只有一条，不再给 fmt（末尾会多一个裸数字 0）。 */
      tipRows: [
        `当前 ${num(cur)}｜基准回本可承受 ${num(target)}｜保本可承受 ${num(ceiling)}（元/月）`,
      ],
    },
    /* top 留 3 行标签高度：当前 / 健康线 / 警戒线三条竖线挨得近（19.6万 21万 26.1万
       只差十几像素），同一行必重叠，只能错开成三行。 */
    grid: { left: 6, right: 20, top: 58, bottom: 24, containLabel: true },
    xAxis: {
      type: 'value', max: Math.ceil(maxX * 1.08),
      axisLine: { lineStyle: { color: PALETTE.line } },
      axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 11, fmt: ['wanShort'] },
      splitLine: { lineStyle: { color: PALETTE.grid } },
    },
    yAxis: {
      type: 'category', data: ['租金区间'],
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { show: false },
    },
    series: [
      {
        name: '回本可承受区', type: 'bar', stack: 'rent', barWidth: 40,
        // 把文案写进 data.name，label 用 ECharts 内置模板 '{b}' 取它。
        // 为什么不用 label.formatter 函数：配置要跨 Node→浏览器序列化，
        // 函数一律被丢掉；声明式 fmt 又要靠页面侧解释器，多一层就多一处出错。
        // 内置模板 '{b}' 是 ECharts 原生能力，零解释成本。
        data: [{ value: seg1, name: '' }],
        itemStyle: { color: '#d1fae5', borderRadius: [6, 0, 0, 6] },
        label: {
          // 条内不印文字：锚点很小（如面馆 2,900 元）时色带只有几像素宽，
          // 文字会溢出去撞到隔壁色带（实测重叠）。含义改由图下色块图例说明。
          show: false,
        },
      },
      {
        name: '保本区', type: 'bar', stack: 'rent', barWidth: 40,
        data: [{ value: seg2, name: '' }],
        itemStyle: { color: '#fde68a' },
        label: {
          show: false,
        },
      },
      {
        name: '当前租金', type: 'bar', stack: 'cur', barWidth: 40,
        data: [0],
        itemStyle: { color: 'transparent' },
        markLine: Number.isFinite(cur) && cur > 0 ? {
          silent: true, symbol: 'none',
          lineStyle: { color: PALETTE.ink, type: 'solid', width: 2 },
          label: {
            show: true, position: 'end', color: PALETTE.ink, fontSize: 10.5,
            fontWeight: 700, distance: 4,
            formatter: `当前 ${wan(cur)}`,
          },
          data: [
            { xAxis: cur },
            ...(healthy ? [{
              xAxis: healthy,
              lineStyle: { color: '#0f6b46', type: 'dashed', width: 1.2 },
              label: {
                show: true, position: 'end', distance: 20,
                color: '#0f6b46', fontSize: 10, fontWeight: 600,
                formatter: `健康线 ${wan(healthy)}`,
              },
            }] : []),
            ...(warn ? [{
              xAxis: warn,
              lineStyle: { color: '#b45309', type: 'dashed', width: 1.2 },
              label: {
                show: true, position: 'end', distance: 36,
                color: '#b45309', fontSize: 10, fontWeight: 600,
                formatter: `警戒线 ${wan(warn)}`,
              },
            }] : []),
          ],
        } : undefined,
      },
    ],
  }

  /* 图下注释：把色带含义与两条虚线讲清楚（图上只留数值标签）。 */
  const sw = (bg) => `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${bg};vertical-align:-1px;margin-right:4px"></span>`
  const bandNote = unreachable
    ? `${sw('#fde68a')}月租 ≤${wan(ceiling)} 只能保本（回本慢于 ${tgtMonthTxt}），超过 ${wan(ceiling)} 就是亏损。`
    : `${sw('#d1fae5')}月租 ≤${wan(seg1)} 能在${tgtMonthTxt}内回本。${sw('#fde68a')}${wan(seg1)}~${wan(ceiling)} 只能保本（回本慢于 ${tgtMonthTxt}）。超过 ${wan(ceiling)} 就是亏损。`
  const ratioLegend = (healthy || warn)
    ? [
      healthy ? `绿色虚线＝健康线 ${wan(healthy)}/月（占营收 ${pct1(healthyPct * 100)}）` : '',
      warn ? `橙色虚线＝警戒线 ${wan(warn)}/月（占营收 ${pct1(warnPct * 100)}）` : '',
    ].filter(Boolean).join('；')
    : ''

  const rentTable = `<table><thead><tr><th>租金刻度</th><th class="n">元/月</th><th class="n">占营收</th></tr></thead>
    <tbody>
      <tr><td>当前租金</td><td class="n">${num(cur)}</td>
        <td class="n">${pct1(rp.current)}</td></tr>
      <tr><td>基准回本可承受租金</td><td class="n">${unreachable ? '不可达' : num(target)}</td>
        <td class="n">${unreachable ? '—' : pct1(rp.target)}</td></tr>
      <tr><td>保本可承受租金</td><td class="n">${num(ceiling)}</td>
        <td class="n">${pct1(rp.ceiling)}</td></tr>
    </tbody></table>`

  /* 距锚点/距保本：引擎给的是「当前 − 锚点」，正数=需降、负数=尚有余量。 */
  const gapTxt = (gap, label) => {
    if (unreachable && label === '目标锚点') return '目标锚点不可达（零租金也达不到目标回本）'
    const g = Number(gap)
    if (!Number.isFinite(g)) return ''
    return g > 0
      ? `距${label} 需降 ${num(g)} 元/月`
      : `距${label} 尚有余量 ${num(Math.abs(g))} 元/月`
  }

  return `<section id="s-dash-rent">
    <div class="sec-h"><h2>租金红线与谈判锚点</h2><em>三个租金刻度：当前 / 基准回本可承受 / 保本可承受</em></div>
    <div class="g2">
      <div class="card"><h3>当前租金落在哪一段</h3>
        ${ctx.slot('rent', chart, 200)}
        <div class="note">${bandNote}<br>租售比（占营收）：${esc(String(rec.rent_ratio_hint ?? ''))}${ratioLegend ? `<br>${esc(ratioLegend)}` : ''}</div>
      </div>
      <div class="card"><h3>三个刻度</h3>${rentTable}
        <div class="note">${gapTxt(rec.gap_to_target, '目标锚点')}；${gapTxt(rec.gap_to_ceiling, '保本上限')}。
          锚点只作谈判参考，不是出价建议。</div>
      </div>
    </div>
  </section>`
}
