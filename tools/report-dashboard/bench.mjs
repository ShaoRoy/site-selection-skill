/**
 * report-dashboard/bench.mjs —— 行业对标
 *
 * 图表：正负对称偏离条形（0 居中），偏离大的标红/标橙。
 * 配置里不能有函数（微信 X5 内核不稳）——用声明式 fmt + tipRows。
 *
 * 基准来源分层（步骤 2）：
 *   读 provenance.mjs 的解析结果，四类呈现全部由字段派生，不在模板里写业态名判断。
 *   · 表格「基准来源」列每行都带限定词（association → 协会基数×城市系数）
 *   · base_error 行的偏离数值标灰并加「不可用」，不输出结论
 *   · gap_decomposition 有值就渲染归因块（通用判断，不写死便利店）
 */
import { PALETTE } from './charts.mjs'
import { resolveProvenance } from './provenance.mjs'

export function renderBench(m, h, ctx) {
  const { esc, num } = h
  const { bmk, comps } = m

  /* 单源原则：benchmark 对象若带行级 source_tier / data_quality（步骤 1 打标后
     probe 会把它们带上来），resolveProvenance 优先读行级字段；
     映射表只作 fallback + 提供业态级元数据（gap_decomposition 等）。 */
  const pv = resolveProvenance(bmk.matched_format, bmk)
  const srcCol = pv.sourceColumn
  const q = pv.quality
  // 结论许可：下游（租金反推、租售比判读）读这个标志，不是自己再判一次
  const conclusionAllowed = q.conclusionAllowed

  const sorted = [...comps].sort((a, b) =>
    Math.abs(Number(b.deviation_pct)) - Math.abs(Number(a.deviation_pct)))
  const cats = sorted.map((c) => c.item)
  const devs = sorted.map((c) => Number(Number(c.deviation_pct).toFixed(2)))
  const maxAbs = Math.max(...devs.map(Math.abs), 30)

  const colorOf = (v) => Math.abs(v) > 100 ? PALETTE.brick
    : Math.abs(v) > 30 ? PALETTE.amber : PALETTE.teal2

  const chart = {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      /* 只给 tipRows，不给 fmt：tipRows 已含「本项目 / 基准」两组值，
         偏离百分比补进同一行，避免末尾多出一个没单位没符号的裸数字。 */
      tipRows: sorted.map((c) => {
        const u = c.unit != null ? c.unit : ''
        const dev = Number(c.deviation_pct)
        const tail = conclusionAllowed ? '' : '｜基准不可靠，此偏离不可用'
        return `本项目 ${num(c.ours)} ${u}｜基准 ${num(c.benchmark)} ${u}`
          + `｜偏离 ${dev > 0 ? '+' : ''}${num(dev)}%${tail}`
      }),
    },
    grid: { left: 6, right: 56, top: 10, bottom: 10, containLabel: true },
    xAxis: {
      type: 'value', min: -maxAbs * 1.15, max: maxAbs * 1.15,
      axisLine: { lineStyle: { color: PALETTE.line } },
      axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 10.5, formatter: '{value}%' },
      splitLine: { lineStyle: { color: PALETTE.grid } },
    },
    yAxis: {
      type: 'category', data: cats, inverse: true,
      axisLine: { lineStyle: { color: PALETTE.line } },
      axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 11.5, width: 120, overflow: 'truncate' },
    },
    series: [{
      type: 'bar', barWidth: 13,
      data: devs.map((v) => ({ value: v, itemStyle: { color: colorOf(v) } })),
      itemStyle: { borderRadius: 4 },
      label: { show: true, position: 'right', color: PALETTE.ink2, fontSize: 10.5,
        fmt: ['signedPct', 1] },
      markLine: {
        silent: true, symbol: 'none',
        lineStyle: { color: PALETTE.ink3, type: 'solid', width: 1 },
        label: { show: false },
        data: [{ xAxis: 0 }],
      },
    }],
  }

  /* 明细表：基准来源列每行带限定词，不靠表头注释。
     base_error 时偏离列标灰加「不可用」——因为基数错了一个量级，
     偏离百分比本身没有意义（不是「偏低」而是「无意义」）。 */
  const benchTable = `<table><thead><tr><th>指标</th><th class="n">本项目</th>
      <th class="n">行业基准</th><th class="n">偏离</th><th>基准来源</th></tr></thead><tbody>${comps.map((c) => {
    const dev = Number(c.deviation_pct)
    const devCell = conclusionAllowed
      ? `<td class="n">${dev > 0 ? '+' : ''}${num(dev)}%</td>`
      : `<td class="n mut">${dev > 0 ? '+' : ''}${num(dev)}%<br><span style="font-size:10px">不可用</span></td>`
    return `
      <tr><td>${esc(c.item)}</td><td class="n">${num(c.ours)} ${esc(c.unit ?? '')}</td>
      <td class="n">${num(c.benchmark)} ${esc(c.unit ?? '')}</td>
      ${devCell}
      <td><span class="mut" style="font-size:10.5px">${esc(srcCol)}</span></td></tr>`
  }).join('')}
      </tbody></table>`

  /* 分层说明块已移出看板（v2026-12-16 用户要求）：放到「完整报告」的行业基准对标段内，
     与相关数据相邻。看板只保留「基准来源」列与明细对照表下的口径注释。 */

  /* 差距归因块：有 gap_decomposition 就渲染（通用判断，不写死业态名）。
     后续给其他业态补这个字段时不用改模板。

     反推子块（步骤 5）：模板化。
       踩过的坑（用户核实）：初版把 CCFA 反推文本写死了广州的数
       （「40 万 ÷ 3,570 = 112.0 月」「不修改 benchmarks.json 的 60.6」），
       但便利店 49 城的投资/营收/回本**各不相同**（投资 22~67 万、回本 33~102 月），
       两档（standard/chain）也不同（40 vs 58 万、60.6 vs 87.9 月）。
       写死的文本对 48 城 + chain 档全部是错的。
       现在 JSON 只留常量（CCFA 坪效/净利率/面积）与带占位符的模板，
       具体数字由本函数从 matched 行的真实数值代入。 */
  const gap = pv.gapDecomposition
  /* 从 benchmark 对象（matched 行的实际值）取数——它来自 probe.benchmark.benchmark，
     是本次报告对标的那一行，不是硬编码的广州值。 */
  const gb = bmk.benchmark ?? {}
  const numOr = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb)

  /* 代入模板：{key} → 值。未定义的占位符保留原样（便于发现漏项）。 */
  const fill = (tpl, vars) => String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) =>
    vars[k] !== undefined ? String(vars[k]) : m)

  const gapVars = (() => {
    if (!gap || !gb.revenue_wan) return null
    const rps = numOr(gap.ccfa_benchmark_rps, 55.1)
    const margin = numOr(gap.ccfa_benchmark_net_margin, 0.027)
    /* 反推用的面积：优先取映射表常量（80），fallback 取本行 area_sqm。
       实测便利店 98 行 area 全是 80，所以两者等价。但若将来某城店型不同
       （如 100㎡），应改成读 gb.area_sqm —— 让反推营收与本行面积一致。
       这里保留 gap.ccfa_benchmark_area_sqm 优先，是因为 CCFA 的 55.1 坪效是
       「80㎡ 标准店」的样本均值，用别的面积套它就不是同一口径。 */
    const area = numOr(gap.ccfa_benchmark_area_sqm, numOr(gb.area_sqm, 80))
    /* CCFA 反推的营收用「坪效 × 面积 × 30」算（这是反推公式本身的左端），
       不是直接取项目行的 revenue_wan —— 否则文字里的算式与结果对不上
       （55.1×80×30 = 132,240，而项目行 13.22 万显示成 132,200）。 */
    const ccfaRevYuan = rps * area * 30
    const ccfaRevWan = ccfaRevYuan / 10000
    const revenue = numOr(gb.revenue_wan, 0)           // 万/月（项目行）
    const npWan = ccfaRevWan * margin                  // 万/月（按 CCFA 净利率）
    const invest = numOr(gb.investment_wan, 0)         // 万
    const ccfaPayback = npWan > 0 ? invest / npWan : NaN
    const projectPayback = numOr(gb.payback_months, NaN)
    const nm = numOr(gb.net_margin, NaN)
    const rentRatio = revenue > 0 ? numOr(gb.rent_wan, 0) / revenue : NaN
    const multiple = Number.isFinite(nm) && margin > 0 ? nm / margin : NaN
    const ccfaRent = numOr(gap.ccfa_rent_ratio, 0.056)
    const projectRps = revenue * 10000 / area / 30     // 项目坪效 元/㎡/天
    const revDiff = Math.abs(ccfaRevWan - revenue) / revenue
    /* 旧的 revMatch = revDiff < 0.01 只用来生成 rev_factor_note；
       现在用 revTier（三档）—— 见下面。 */
    /* 矛盾揭示的「按街铺基准重算」：新租金 = 城市街铺基准单价 × 30 × 面积，
       净利 = 原净利 + 省下的租金差。不能写成 (revenue − rent) × nm —— 那是
       把租金当营收扣减再乘净利率，口径不对（净利率是扣完所有成本后的结果）。
       街铺单价取 city_baseline.street_shop_rent_per_sqm_day（各城不同）。 */
    const streetDay = numOr(bmk.city_baseline?.street_shop_rent_per_sqm_day, NaN)
    const rentAtStreet = Number.isFinite(streetDay)
      ? streetDay * 30 * area / 10000 : NaN
    /* net_profit_wan 不在 probe.benchmark.benchmark 里（TS 侧只输出 8 个字段），
       用 revenue_wan × net_margin 反推——这就是净利的定义，不是再推导。 */
    const npOrig = Number.isFinite(revenue) && Number.isFinite(nm) ? revenue * nm : NaN
    const rentOrig = numOr(gb.rent_wan, NaN)
    const rentPerSqm = Number.isFinite(rentOrig) && area > 0 ? rentOrig * 10000 / area : NaN
    const rentMult = Number.isFinite(rentPerSqm) && Number.isFinite(streetDay) && streetDay > 0
      ? rentPerSqm / (streetDay * 30) : NaN
    const rentSaved = Number.isFinite(rentOrig) && Number.isFinite(rentAtStreet)
      ? rentOrig - rentAtStreet : NaN
    const npAtBench = Number.isFinite(rentAtStreet) && Number.isFinite(npOrig) && Number.isFinite(rentOrig)
      ? npOrig + (rentOrig - rentAtStreet) : NaN
    const recalcNm = revenue > 0 && Number.isFinite(npAtBench) ? npAtBench / revenue : NaN
    const paybackMult = Number.isFinite(ccfaPayback) && Number.isFinite(projectPayback) && projectPayback > 0
      ? ccfaPayback / projectPayback : NaN
    /* 营收倍数：CCFA 反推营收 ÷ 项目营收。49 城里 56 行差 >5%，
       所以这一项不能写死 1×（石家庄 1.63×、大连 0.91×）。 */
    const revenueMult = revenue > 0 ? ccfaRevWan / revenue : NaN
    /* 差异分档（用户 2026-12-15 要求）：
       <5% 吻合 / 5–20% 偏离 X% / >20% 显著偏离 X%
       原来只有「吻合 / 差 X%」两档，且 5% 以下一律叫「吻合」——
       石家庄差 63% 也叫「差 63%」没区分严重程度。 */
    const revTier = revDiff < 0.05 ? '吻合'
      : revDiff < 0.20 ? `偏离 ${(revDiff * 100).toFixed(0)}%`
        : `显著偏离 ${(revDiff * 100).toFixed(0)}%`
    return {
      rps, area, margin: (margin * 100).toFixed(1),
      /* role 动态化：净利率倍数接近 1（<1.2）时，净利率不再是主因，
         「进归因链，解释回本差距」这句会误导。当前 98 行最小 1.81，
         都成立；但留着动态判断，将来若某城净利率接近 2.7% 就不会说错。 */
      role_nm: Number.isFinite(multiple) && multiple >= 1.2
        ? '进归因链，解释回本差距'
        : '净利率接近 CCFA 口径，非主因',
      revenue_multiple: Number.isFinite(revenueMult) ? revenueMult.toFixed(2) : '—',
      ccfa_revenue: Math.round(ccfaRevYuan).toLocaleString('en-US'),
      project_revenue: revenue.toFixed(2),
      rev_match: revTier === '吻合' ? '，吻合' : `，${revTier}`,
      rev_match_desc: revTier,
      ccfa_np: Math.round(npWan * 10000).toLocaleString('en-US'),
      np: Math.round(npWan * 10000).toLocaleString('en-US'),
      invest,
      payback: Number.isFinite(ccfaPayback) ? ccfaPayback.toFixed(1) : '—',
      project_payback: Number.isFinite(projectPayback) ? projectPayback.toFixed(1) : '—',
      ccfa_payback: Number.isFinite(ccfaPayback) ? ccfaPayback.toFixed(1) : '—',
      multiple: Number.isFinite(multiple) ? multiple.toFixed(2) : '—',
      payback_multiple: Number.isFinite(paybackMult) ? paybackMult.toFixed(2) : '—',
      net_margin_multiple: Number.isFinite(multiple) ? multiple.toFixed(2) : '—',
      net_margin_pct: Number.isFinite(nm) ? (nm * 100).toFixed(1) + '%' : '—',
      ccfa_nm_pct: (margin * 100).toFixed(1) + '%',
      project_rps: projectRps.toFixed(1),
      rent_ratio_pct: Number.isFinite(rentRatio) ? (rentRatio * 100).toFixed(1) + '%' : '—',
      rent_ratio: Number.isFinite(rentRatio) ? (rentRatio * 100).toFixed(1) : '—',
      ccfa_rent_pct: (ccfaRent * 100).toFixed(1) + '%',
      ccfa_rent_ratio: (ccfaRent * 100).toFixed(1),
      rent_ratio_multiple: Number.isFinite(rentRatio) ? (rentRatio / ccfaRent).toFixed(1) : '—',
      ccfa_area: numOr(gap.ccfa_reference_area_sqm, 30),
      street_rent: Number.isFinite(streetDay) ? streetDay : '—',
      rent: Number.isFinite(rentOrig) ? rentOrig.toFixed(2) : '—',
      rent_per_sqm: Number.isFinite(rentPerSqm) ? rentPerSqm.toFixed(0) : '—',
      rent_multiplier: Number.isFinite(rentMult) ? rentMult.toFixed(2) : '—',
      rent_at_street: Number.isFinite(rentAtStreet) ? rentAtStreet.toFixed(2) : '—',
      rent_saved: Number.isFinite(rentSaved) ? rentSaved.toFixed(2) : '—',
      recalc_nm: Number.isFinite(recalcNm) ? (recalcNm * 100).toFixed(1) : '—',
      recalc_mult: Number.isFinite(recalcNm) && margin > 0 ? (recalcNm / margin).toFixed(1) : '—',
      /* 差异来源（动态）：回本差 = 净利率差 × 营收差（投资同口径时约掉）。
         三个因子谁在起作用，按大小判断：
           回本倍 ≈ 净利率倍 且 营收吻合 → 纯净利率
           回本倍 ≠ 净利率倍          → 净利率 + 营收（营收端差太多）
         原来写死「净利率假设 / 净利率与投资假设」两档，石家庄（营收差 63%）
         会得到「净利率与投资假设」这个错归因 —— 投资是共用的，不是差异源。 */
      diff_source: (() => {
        if (!Number.isFinite(paybackMult) || !Number.isFinite(multiple)) return '假设差异'
        if (Math.abs(paybackMult - multiple) < 0.05 && revTier === '吻合') return '净利率假设'
        if (Math.abs(paybackMult - multiple) < 0.05) return '净利率与营收假设'
        return revTier === '吻合' ? '净利率假设' : '净利率与营收假设'
      })(),
      rev_factor_note: revTier === '吻合' ? '' : '（营收端亦有差异）',
    }
  })()

  /* 归因链表格（动态）：原来直接用 JSON 里写死的 revenue_multiple=1 /
     net_margin_multiple=1.85 / payback_multiple=1.85 —— 那是广州值。
     石家庄营收差 63%，表格却显示「营收 1×」，是错的。
     另外「初始投资」这一行删掉：CCFA 没有独立投资额数据，反推用的就是
     项目行的 investment_wan（40 万 ÷ 3,570 = 112 月），所以「投资 vs 投资
     = 1.00」是恒等于 1 的废话，读者会误以为 CCFA 也有一个 40 万的投资额。 */
  const gapBlock = gap ? `<div class="card" style="margin-top:12px">
      <h3>基准差距归因<em>项目值与外部反推值的差在哪</em></h3>
      <table><thead><tr><th>项</th><th class="n">倍数</th></tr></thead><tbody>
        ${gapVars ? `<tr><td>营收（坪效口径）</td><td class="n">${gapVars.revenue_multiple}×</td></tr>` : ''}
        ${gapVars ? `<tr><td>净利率</td><td class="n">${gapVars.net_margin_multiple}×</td></tr>` : ''}
        ${gapVars ? `<tr><td>房租占比</td><td class="n">${gapVars.rent_ratio_multiple}×</td></tr>` : ''}
        ${gapVars ? `<tr><td><b>回本周期</b></td><td class="n"><b>${gapVars.payback_multiple}×</b></td></tr>` : ''}
      </tbody></table>
      <div class="note">${esc(gap.conclusion_template && gapVars
        ? fill(gap.conclusion_template, gapVars)
        : (gap.conclusion ?? ''))}</div>
      ${pv.rentAssumptionTemplate && gapVars
    ? `<div class="note">${esc(fill(pv.rentAssumptionTemplate, gapVars))}</div>`
    : (pv.rentAssumptionMultiplier
      ? `<div class="note">单方租金假设为基准的 <b>${num(pv.rentAssumptionMultiplier)}×</b>：${esc(pv.rentAssumptionNote)}</div>`
      : '')}
      ${gapVars && gap.derivation_template ? `
      <h3 style="margin-top:14px">外部反推过程<em>协会硬数据反推回本，与估算基准对照</em></h3>
      <div class="note" style="background:#f8fafb;padding:10px 12px;border-radius:8px">
        ${esc(fill(gap.derivation_template, gapVars))}</div>
      ${Array.isArray(gap.difference_breakdown_template) && gap.difference_breakdown_template.length ? `
      <table style="margin-top:10px"><thead><tr><th>项</th><th class="n">本项目</th>
        <th class="n">外部口径</th><th class="n">倍数</th><th>角色</th></tr></thead><tbody>
        ${gap.difference_breakdown_template.map((d) => `<tr>
          <td>${esc(d.item ?? '')}</td>
          <td class="n">${esc(fill(d.project ?? '—', gapVars))}</td>
          <td class="n">${esc(fill(d.ccfa ?? '—', gapVars))}</td>
          <td class="n">${d.ratio != null ? esc(fill(String(d.ratio), gapVars)) + '×' : '—'}</td>
          <td><span class="mut" style="font-size:11px">${esc(
            d.item === '净利率' ? gapVars.role_nm : (d.role ?? '')
          )}</span></td></tr>`).join('')}
      </tbody></table>` : ''}
      ${gap.contradiction_template ? `<div class="note" style="color:#8a5a00;margin-top:10px">
        <b>成本结构矛盾</b>：${esc(fill(gap.contradiction_template, gapVars))}</div>` : ''}
      ${gap.boundary_template ? `<div class="note" style="color:#475467;margin-top:10px">
        <b>边界</b>：${esc(fill(gap.boundary_template, gapVars))}</div>` : ''}
      ` : ''}
    </div>` : ''

  const medOk = Number(bmk.payback_median) > 0
  const tierHint = bmk.resolution_method && bmk.resolution_method !== 'exact_map'
    ? (bmk.resolution_method === 'default_standard_fallback'
      ? `输入含「连锁」但库内无对应连锁业态键，已按标准档（${bmk.tier_resolved}）解析（method=default_standard_fallback）`
      : `输入未精确命中库内业态名，按 ${bmk.tier_resolved} 档模糊匹配（method=${bmk.resolution_method}）`)
    : ''
  return `<section id="s-dash-bench">
    <div class="sec-h"><h2>行业对标</h2>
      <em>${esc(bmk.matched_format ?? '未匹配')}｜样本 ${num(bmk.sample_size)} 城｜${medOk ? `该业态中位回本 ${num(bmk.payback_median)} 月` : '该业态基准行 data_quality=base_error，不输出回本中位'}</em></div>
    ${tierHint ? `<p class="note" style="color:#8a5a00">⚠️ 档位解析：${esc(tierHint)}</p>` : ''}
    <div class="g2">
      <div class="card"><h3>各项偏离<em>0 = 与基准一致，越靠两端偏得越多</em></h3>
        ${comps.length ? ctx.slot('bench', chart, Math.max(180, comps.length * 30)) : '<div class="mut">未匹配到基准行</div>'}
        <div class="note">${conclusionAllowed
    ? '偏离只表示与基准的差，不代表好坏——店型不同的偏离（面积、投资）属正常。'
    : '<b>本业态基准不可靠</b>，偏离数值仅列出不作判读；结论段不引用该基准。'}</div>
      </div>
      <div class="card"><h3>明细对照</h3>${comps.length ? benchTable : '<div class="mut">无对标数据</div>'}
        <div class="note">基准来源：${esc(srcCol)}。${esc(q.disclosure)}</div>
      </div>
    </div>
    ${gapBlock}
  </section>`
}
