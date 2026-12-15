/**
 * report-dashboard/sections/kpi.mjs —— 经营概览：8 张 KPI 卡
 */
export function renderKpi(m, h) {
  const { esc, num } = h
  const { base, sm, rec, rc, lease, ded } = m
  // 截流乘数透明化：读者看到 L2 不知道意味着什么。
  // 引擎给了 catchment_multiplier 就摆出来（×1.10 = 营业额乘数）。
  const cm = m.catchMultiplier
  const catchSub = Number.isFinite(cm) && cm > 0
    ? `×${cm.toFixed(2)} 客流乘数（现场判定）`
    : '点位动线判定（现场）'

  const cards = [
    { lab: '月营业额（基准档）', num: `${num(m.rev)}<small>元</small>`,
      sub: `保本线 ${num(base.breakeven_revenue_daily)} 元/日`, cls: '' },
    { lab: '会计口径净利', num: `${num(base.net_profit)}<small>元</small>`,
      sub: `现金流 ${num(base.monthly_cash_flow)} 元/月`, cls: Number(base.net_profit) < 0 ? 'bad' : '' },
    { lab: '会计口径回本', num: m.paybackText,
      // 「基准」而非「目标」：这个月数是行业实际观测中位（space-presets.payback_months），
      // 用来反推可承受租金。叫「目标」会读成「我们希望几个月回本」，与实际口径不符。
      sub: `基准 ${num(sm.target_payback_months ?? rc.target_payback_months ?? lease.suggested_target_payback_months)} 个月`,
      cls: m.kpiPay },
    { lab: '年化 ROI', num: m.roiText, sub: '净利 × 12 ÷ 初始投入', cls: m.kpiRoiC },
    { lab: '租售比', num: m.ratioText,
      sub: `健康线 ${num((Number(rec.rent_ratio_healthy_max) || 0.15) * 100)}%｜警戒 ${num((Number(rec.rent_ratio_warning_max) || 0.2) * 100)}%`,
      cls: m.kpiRatioC },
    { lab: '当前月租金', num: `${num(Number(rec.current_rent ?? rc.current_rent))}<small>元</small>`,
      sub: `保本上限 ${num(rec.ceiling_rent)} 元`, cls: '' },
    { lab: '截流定级', num: `${esc(m.catchCode)}<small>${esc(m.catchLabel)}</small>`,
      sub: catchSub, cls: '' },
    { lab: '去重后竞品', num: `${num(ded.same_type_count)}<small>家同类</small>`,
      sub: `原始 ${num(ded.raw)} 家｜最近 ${num(ded.nearest?.distance_m)} m`, cls: '' },
  ]
  const html = cards.map((k) => `<div class="kpi ${k.cls}"><div class="lab">${k.lab}</div>
    <div class="num">${k.num}</div><div class="sub">${k.sub}</div></div>`).join('')
  return `<section id="s-dash-kpi"><div class="kpis">${html}</div></section>`
}
