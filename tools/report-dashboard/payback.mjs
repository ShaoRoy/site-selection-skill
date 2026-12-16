/**
 * report-dashboard/payback.mjs —— 回本周期三口径对照（步骤 3，2026-12-15）
 *
 * 为什么独立成小节而不是塞进行业对标段：
 *   对标段已经有「基准来源」列 + 来源分层块 + 差距归因块，再往里加三口径并列
 *   会让读者在同一段读到四层信息。三口径的差异需要展开解释，独立小节才放得下。
 *
 * 三套口径（数字来源不同、分母与假设都不同，不能混用）：
 *   ① 本项目 · 会计口径   —— 报告实时算：初始投入 ÷ 月净利（扣装修摊销）
 *   ② 本项目 · 现金口径   —— 初始投入 ÷ 月现金流（不扣摊销，永远比会计短）
 *   ③ 估算基准中位        —— benchmarks.json 该业态 49 城中位（source_tier 标注来源层级）
 *   ④ 券商单店模型参考    —— _payback_reference（头部品牌理想条件，非行业普遍）
 *
 * 关键设计：
 *   · **继承步骤 2 的 conclusionAllowed**，不自己再判一次。base_error 业态
 *     （如太二型、轻食、武汉热干面）三口径照列但不做「快于/慢于」判读。
 *   · 券商参考按 bm_format 查 _payback_reference，查不到就不渲染那一行
 *     （不是显示空值）——该字段只覆盖 3 个业态。
 *   · 每个数字都配一句「这个数怎么来的」，不只列数字。
 */
import { readFileSync } from 'node:fs'
import { resolveProvenance } from './provenance.mjs'

/** 读 space-presets.json（进程内缓存）。只取 _payback_reference。 */
let SP_CACHE
function loadSpacePresets() {
  if (SP_CACHE !== undefined) return SP_CACHE
  const candidates = [
    new URL('../../data/space-presets.json', import.meta.url),
    new URL('../data/space-presets.json', import.meta.url),
  ]
  for (const url of candidates) {
    try {
      SP_CACHE = JSON.parse(readFileSync(url, 'utf8'))
      return SP_CACHE
    } catch { /* 试下一个 */ }
  }
  SP_CACHE = null
  return null
}

/** 从 space-presets.json 的 _payback_reference 里按 benchmarks format 找券商参考。
 *  匹配用 bm_format 字段（不是 key——key 是 space-presets 的业态码）。 */
function findBrokerReference(sp, matchedFormat) {
  const pref = sp?._payback_reference ?? {}
  for (const [key, v] of Object.entries(pref)) {
    if (key.startsWith('_')) continue
    if (v.bm_format === matchedFormat) {
      return { key, ...v }
    }
  }
  return null
}

export function renderPayback(m, h, ctx, spacePresets) {
  const sp = spacePresets ?? loadSpacePresets()
  const { esc, num } = h
  const { bmk, base, sm, rc } = m

  const acct = Number(base?.accounting_payback_months)
  const cash = Number(base?.payback_static_months)
  const med = Number(bmk?.payback_median)
  const medOk = Number.isFinite(med) && med > 0
  const tierHint = bmk?.resolution_method && bmk.resolution_method !== 'exact_map'
    ? (bmk.resolution_method === 'default_standard_fallback'
      ? `输入含「连锁」但库内无对应连锁业态键，已按标准档（${bmk.tier_resolved}）解析（method=default_standard_fallback）`
      : `输入未精确命中库内业态名，按 ${bmk.tier_resolved} 档模糊匹配（method=${bmk.resolution_method}）`)
    : ''
  const matchedFormat = bmk?.matched_format ?? ''

  // 若三口径全都没有数字，整段不渲染（空壳区块的原则）
  if (!Number.isFinite(acct) && !Number.isFinite(med)) return ''

  const pv = resolveProvenance(matchedFormat, bmk)
  const allowed = pv.quality.conclusionAllowed
  const broker = findBrokerReference(sp, matchedFormat)

  /* 腾讯品类回本基准（v2026-12-15 步骤 5）：按 bmk.category 查 _payback_reference_tencent。
     只并列披露，不替代估算基准中位——项目值来自 49 城中位（广泛样本），
     腾讯是品类基准。茶饮/咖啡项目值偏长（保守方向），快餐/火锅接近。 */
  const tencentRef = (() => {
    const t = sp?._payback_reference_tencent
    if (!t) return null
    const cat = bmk?.category ?? ''
    const group = t.by_format_category?.[cat]
    const months = group ? t.by_category?.[group] : undefined
    if (!group || months === undefined) return null
    return { group, months, source: t.source ?? '' }
  })()

  const fmtMonths = (v) => {
    const n = Number(v)
    if (!Number.isFinite(n) || n <= 0) return '—'
    return `${num(n)} 月`
  }

  /* 三口径的「差异说明」——不是只摆数字，每行都说清它为什么是这个数。 */
  const rows = []

  rows.push({
    label: '本项目 · 会计口径',
    value: fmtMonths(acct),
    how: '初始投入 ÷ 月净利（扣装修摊销）。基于你录入的营收、成本与租约假设。',
    tier: '本项目',
    cls: '',
  })
  rows.push({
    label: '本项目 · 现金口径',
    value: fmtMonths(cash),
    how: '初始投入 ÷ 月现金流（不扣摊销）。同一门生意，现金口径永远比会计口径短。',
    tier: '本项目',
    cls: '',
  })
  rows.push({
    label: '估算基准中位',
    value: fmtMonths(med),
    how: medOk
      ? `${esc(bmk?.sample_size ?? '—')} 城中位（区间 ${num(bmk?.payback_min)}~${num(bmk?.payback_max)} 月）。`
        + `来源层级：${esc(pv.sourceColumn)}。`
      : '该业态基准行 data_quality=base_error，不输出回本中位/区间。',
    tier: pv.quality.label,
    cls: pv.quality.cls === 'ok' ? 'ok' : pv.quality.cls === 'warn' ? 'warn' : 'bad',
  })

  if (broker) {
    const lo = Number(broker.months?.[0])
    const hi = Number(broker.months?.[1])
    rows.push({
      label: `券商单模参考（${esc(broker.label ?? broker.bm_format ?? '')}）`,
      value: Number.isFinite(lo) && Number.isFinite(hi) ? `${num(lo)}~${num(hi)} 月` : '—',
      how: `${esc(broker.source ?? '')}。${esc(broker.caveat ?? '')}`,
      tier: '头部品牌口径',
      cls: 'mut',
    })
  }

  if (tencentRef) {
    rows.push({
      label: `腾讯品类基准（${esc(tencentRef.group)}）`,
      value: `${num(tencentRef.months)} 月`,
      how: `${esc(tencentRef.source)}。品类口径，非广泛样本中位。`,
      tier: '品类基准',
      cls: 'mut',
    })
  }

  /* 差异解释：只有当结论被允许（base_ok / base_suspect）时才做「本项目 vs 基准」的
     比较判读。base_error 时只列数字，说明为什么不判读。 */
  let verdict = ''
  if (!allowed) {
    verdict = `<div class="note" style="color:#b42318">
        <b>本业态基准不可靠</b>，三套口径照列但不作「快于 / 慢于」判读——
        该业态的估算基准基数与外部实测差一个量级（详见行业对标段的来源分层）。
        只看本项目两个口径的差即可。</div>`
  } else if (Number.isFinite(acct) && Number.isFinite(med) && med > 0) {
    const ratio = acct / med
    let cmp
    if (ratio < 0.8) cmp = `比估算基准中位快 ${((1 - ratio) * 100).toFixed(0)}%`
    else if (ratio > 1.25) cmp = `比估算基准中位慢 ${((ratio - 1) * 100).toFixed(0)}%`
    else cmp = '与估算基准中位接近'
    const caveat = pv.quality.conclusionCaveat
      ? `（${esc(pv.quality.conclusionCaveat)}）` : ''
    verdict = `<div class="note"><b>本项目会计口径 ${esc(fmtMonths(acct))}，${esc(cmp)}${caveat}。</b>
      三套口径的差来自假设不同，不是谁算错：本项目用的是你录入的营收与成本，
      估算基准是 ${num(bmk?.sample_size ?? 0)} 城同业态的中位（${esc(pv.sourceColumn)}），
      券商参考是头部品牌在理想条件下的极限。
      回本差多少，取决于哪一套假设更接近这家店的真实经营。</div>`
  }

  const table = `<table><thead><tr><th>口径</th><th class="n">回本周期</th><th>怎么算的</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td>${r.label}</td>
      <td class="n">${r.value}</td>
      <td><span class="mut" style="font-size:11px">${r.how}</span></td>
    </tr>`).join('')}</tbody></table>`

  return `<section id="s-dash-payback">
    <div class="sec-h"><h2>回本周期口径对照</h2>
      <em>各口径来自不同假设，不能互相替代</em></div>
    <div class="card">${tierHint ? `<p class="note" style="color:#8a5a00">⚠️ 档位解析：${esc(tierHint)}</p>` : ''}${table}${verdict}</div>
  </section>`
}