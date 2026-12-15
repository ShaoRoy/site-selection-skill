/**
 * report-dashboard/spacesens.mjs —— 空间侧敏感度
 *
 * 引擎给出的字段：每个面积链参数（每座面积 / 厨房占比 / 常规翻台）±N% 时，
 * 座位数怎么变、隐含日营收怎么变、结论是否翻转。
 *
 * ⚠️ 无数据时**整段不渲染**，不显示空壳。
 * `capacity_mode=none` 的业态（茶饮/咖啡/包子铺等流量驱动型）没有座位概念，
 * 引擎永远不产出 space_sensitivity。以前这里会渲染一整屏
 * 「本次报告没有产出空间侧敏感度（该字段由较新版本引擎给出）」——
 * 读者点进去只看到「没有」，白占一屏。
 * 返回空串后 index.mjs 的导航也会跳过这一项（见那里的 secs 过滤）。
 */
export function renderSpaceSens(m, h) {
  const { esc, num } = h
  const ss = m.spaceSens ?? []
  if (!ss.length) return ''

  const delta = ss[0]?.delta_pct ?? 20
  const rows = ss.map((s) => {
    const seatRange = `${num(s.seats_low)} → ${num(s.seats_high)}`
    const revRange = `${num(s.rev_low)} → ${num(s.rev_high)}`
    const flag = s.flips
      ? '<span class="tag warn">结论翻转</span>'
      : '<span class="tag ok">未翻转</span>'
    return `<tr>
      <td>${esc(s.param)}<br><span class="mut">${esc(s.note)}</span></td>
      <td class="n">${seatRange}<br><span class="mut">基准 ${num(s.seats_base)}</span></td>
      <td class="n">${revRange}<br><span class="mut">基准 ${num(s.rev_base)}</span></td>
      <td>${flag}</td>
    </tr>`
  }).join('')

  return `<section id="s-dash-spacesens">
    <div class="sec-h"><h2>空间侧敏感度</h2><em>面积链参数 ±${num(delta)}% 对座位与隐含日营收的影响</em></div>
    <div class="card">
      <table><thead><tr><th>参数</th><th class="n">座位（低 → 高）</th>
        <th class="n">隐含日营收（低 → 高）</th><th>一致性</th></tr></thead>
        <tbody>${rows}</tbody></table>
      <div class="note">隐含日营收 = 该座位数下按业态翻台/客单推得的日营业额。
        「结论翻转」表示该参数变动会让「目标是否可达」的结论换向——对这类参数要现场实测再定。</div>
    </div>
  </section>`
}
