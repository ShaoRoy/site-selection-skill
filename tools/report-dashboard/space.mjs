/**
 * report-dashboard/space.mjs —— 空间容量与运营校验
 */
export function renderSpace(m, h) {
  const { esc, num } = h
  const { sm, mode, modeLabel, chain, chainEmpty, ratioChecks } = m

  /* 引擎用 -1 当「该值不存在」的哨兵（capacity_mode=none 的业态没有座位、
     后厨、坪效这些概念）。直接印出来就是「-1 元/㎡/月」，客户看得莫名其妙。
     统一转成「不适用」并说明原因。 */
  const NA = '<span class="mut">不适用</span>'
  const val = (v, suffix = '', digits) => {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) return NA
    const shown = digits === undefined ? num(n) : Number(n).toFixed(digits)
    return `${shown}${suffix}`
  }

  // 三种产能模型各给各的字段：座位链只在 seat_turnover 下有意义；
  // per_sqm / none 都只看坪效；mode 为空（早期 probe）按坪效显示并注明未标注。
  const spaceExtra = mode === 'seat_turnover'
    ? `<div class="kv" style="margin-top:10px">
        <div class="k">日均客流</div><div class="v">${val(sm.daily_customers, ' 人')}</div>
        <div class="k">堂食占比</div><div class="v">${val((Number(sm.dine_in_share) || 0) * 100, '%', 1)}</div>
        <div class="k">翻台率（测算）</div><div class="v">${val(sm.turnover_per_day, ' 次/日')}</div>
        <div class="k">保本翻台</div><div class="v">${val(sm.breakeven_turnover_per_day, ' 次/日')}</div>
        <div class="k">业态常态翻台</div><div class="v">${val(sm.normal_turnover_per_day, ' 次/日')}</div>
        <div class="k">物理上限</div><div class="v">${val(sm.turnover_cap_per_day, ' 次/日')}</div>
        <div class="k">座位利用率</div><div class="v">${val(sm.utilization_pct, '%')}</div>
       </div>`
    : `<div class="kv" style="margin-top:10px">
        <div class="k">产能模型</div><div class="v">${esc(modeLabel)}</div>
        <div class="k">坪效（测算）</div><div class="v">${val(sm.revenue_per_sqm_month, ' 元/㎡/月')}</div>
        <div class="k">坪效基准</div><div class="v">${val(sm.revenue_per_sqm_benchmark, ' 元/㎡/月')}</div>
        <div class="k">保本坪效</div><div class="v">${val(sm.breakeven_revenue_per_sqm_month, ' 元/㎡/月')}</div>
        ${mode === 'none' ? '<div class="k">说明</div><div class="v" style="font-weight:400;font-size:11.5px">'
      + '该业态营业额由动线截流量与出单能力决定，坪效仅作旁证</div>' : ''}
       </div>`

  /* 面积链的「缺项说明」：capacity_mode=none 的业态没有后厨与座位，
     引擎用 -1 表示，链条里这些项会被过滤掉。
     结果是三个 30 平方米的格子看起来一样 —— 读者会以为算错了。
     所以显式列出「本次不适用」的项目和原因。 */
  const chainNote = (() => {
    const missing = []
    if (!(Number(sm.kitchen_area_sqm) > 0)) missing.push('后厨（该业态无独立厨房）')
    if (!(Number(sm.seats) > 0)) missing.push('座位（该业态不按座位计产能）')
    if (!missing.length) return ''
    const why = '建筑面积、套内、营业三者在无厨房/无隔断的情形下数值相同，属正常。'
    return `<div class="note">链条里没有 ${missing.join('、')}。${why}</div>`
  })()

  return `<section id="s-dash-space">
    <div class="sec-h"><h2>空间容量与运营校验</h2><em>${esc(mode === 'seat_turnover' ? '座位 × 翻台链'
    : mode === 'per_sqm' ? '坪效对账链'
      : mode === 'none' ? '流量驱动：不按座位也不按坪效'
        : '本次报告没有产能模型字段（早期数据）')}</em></div>
    <div class="g2">
      <div class="card"><h3>面积口径链</h3>
        ${chainEmpty
    ? `<div class="mut" style="line-height:1.7">
            本次报告没有记录可用面积，面积链（建筑→套内→后厨→营业→座位）未计算。
            ${sm.available === false ? '引擎标记该业态不参与空间产能评估。' : '补录建筑面积与实用率后重跑即可得到完整链条。'}
          </div>`
    : `<div class="chain">${chain.map(([l, v, u]) => `<div class="st"><b>${num(v)}</b><span>${l}（${u}）</span></div>`).join('')}</div>
          ${chainNote}
          ${spaceExtra}`}
      </div>
      <div class="card"><h3>内部比值校验<em>与同业常规区间对照</em></h3>
        <table><thead><tr><th>指标</th><th class="n">本项目</th><th class="n">常规区间</th><th>状态</th></tr></thead>
        <tbody>${(ratioChecks ?? []).map((r) => {
    const cls = r.status === 'ok' ? 'ok' : r.status === 'high' || r.status === 'low' ? 'warn' : 'bad'
    return `<tr><td>${esc(r.item)}</td><td class="n">${num(r.value)}${esc(r.unit ?? '')}</td>
        <td class="n">${num(r.healthy_min)}~${num(r.healthy_max)}${r.warning_max ? ' / 警戒 ' + num(r.warning_max) : ''}</td>
        <td><span class="tag ${cls}">${esc(r.note ?? r.status)}</span></td></tr>`
  }).join('')}</tbody></table>
        <div class="note">比值只作对照，不输出判词。</div>
      </div>
    </div>
  </section>`
}
