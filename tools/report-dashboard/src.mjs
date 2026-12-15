/**
 * report-dashboard/src.mjs —— 数据来源与性质（关键假设 + 重要声明摘要）
 * 另导出顶部「重要声明」折叠块的渲染（与正文 disclaimerLines 同源）。
 */

/** 顶部折叠的「重要声明」（与正文同源，disclaimerLines 由 report.mjs 传入） */
export function buildDisclaimerBlock(disclaimerLines, esc) {
  if (!Array.isArray(disclaimerLines) || disclaimerLines.length === 0) return ''
  return `<details class="dash-disclaimer" style="margin:0 0 14px;border:1px solid #e0b4b4;
        border-radius:12px;background:#fff8f8">
        <summary style="cursor:pointer;padding:11px 16px;font-weight:600;color:#8a2f2f;
          font-size:13px;list-style:none;display:flex;align-items:center;gap:8px">
          <span style="font-size:14px">⚠️</span>
          <span>重要声明（请先读这一段再用本报告）</span>
          <span class="mut" style="margin-left:auto;font-size:11px;font-weight:400">点击展开</span>
        </summary>
        <div style="padding:0 16px 13px;font-size:12.5px;line-height:1.75;color:var(--dink2)">
          ${disclaimerLines.map((l) => `<p style="margin:0 0 8px">${
    esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('')}
        </div>
      </details>`
}

export function renderSrc(m, h) {
  const { esc } = h
  const ledgerCards = (m.ledgerUser ?? []).map((r) => `<div style="display:flex;flex-direction:column;
      gap:2px;padding:9px 0;border-bottom:1px dashed var(--dline)">
      <div style="display:flex;align-items:baseline;gap:10px">
        <span style="font-size:12px;color:var(--dink2)">${esc(r.name)}</span>
        <b style="margin-left:auto;font-variant-numeric:tabular-nums;font-size:13px">${r.text}</b>
      </div>
      <div class="mut" style="font-size:10.5px;line-height:1.45">${esc(r.src.slice(0, 60))}</div>
    </div>`).join('')

  return `<section id="s-dash-src">
    <div class="sec-h"><h2>数据来源与性质</h2><em>与正文一致</em></div>
    <div class="g2">
      <div class="card"><h3>关键假设<em>你能核实、能改的输入</em></h3>
        ${ledgerCards || '<div class="mut">无台账数据</div>'}
        <div class="note">只列你能直接核实的输入项。税费率、摊销年限、翻新周期等内置口径，
          以及全部 20+ 项明细，在「完整报告」视图的「待确认的假设」一节里逐项可查。</div>
      </div>
      <div class="card"><h3>重要声明</h3>
        <div style="font-size:12px;color:var(--dink2);line-height:1.75">
          <p><b>性质</b>：本报告是基于公开数据与您录入的参数推算出的估算结果，不构成经营、投资、法律或税务建议。</p>
          <p><b>数据不担保</b>：数据源存在滞后、遗漏与错误，本工具不对结果的准确性、完整性、时效性作任何担保。</p>
          <p><b>决策责任</b>：你基于本报告任何内容做出的商业决策及其后果，由你自行承担。</p>
          <p><b>第三方数据</b>：本工具仅作检索与计算，不转售、不再分发原始数据。</p>
          <p><b>使用许可</b>：报告仅供收到它的人自用。</p>
          <p class="mut" style="margin-top:8px">完整五条声明见「完整报告」视图末尾，此处为摘要；两处口径一致。</p>
        </div>
      </div>
    </div>
  </section>`
}
