/**
 * report-dashboard/map.mjs —— 地图与竞品分布
 *
 * 图表：竞争分段 / 品牌集中度横条。
 * 配置里不能有函数（微信 X5 内核不稳）——格式化用声明式 fmt。
 * tooltip 的逐行附加信息用 tipRows（字符串数组，按 dataIndex 取）。
 */
import { PALETTE } from './charts.mjs'

export function renderMap(m, h, ctx) {
  const { esc, num, n2 } = h
  const { ring0, ded } = m

  const rowHtml = (list) => list.map((t) => {
    const pctv = Number(t.share_pct) || 0
    return `<div class="brow poi-row" data-poi="${esc(t.name)}" role="button" tabindex="0"
        title="点击在地图上定位：${esc(t.name)}">
        <div class="bl">${esc(t.name)}</div>
        <div class="bt"><i style="width:${Math.min(100, pctv).toFixed(2)}%;background:var(--dteal2)"></i></div>
        <div class="bv">${n2(pctv)}%</div></div>`
  }).join('')

  const fold = m.topRest.length > 0
    ? `<details class="poi-more">
        <summary>显示全部 ${num(m.allTop.length)} 家（另外 ${num(m.topRest.length)} 家）</summary>
        <div class="barwrap">${rowHtml(m.topRest)}</div>
      </details>`
    : ''

  /* ── 竞争分段图 ── */
  const segSorted = [...m.segRows].sort((a, b) => Number(b.value) - Number(a.value))
  const chartSeg = {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      /* 只给 tipRows，不给 fmt。
         tipRows 是「人均/有价率/评分」三段说明，家数由 y 轴标签名体现；
         再加 fmt:['num',0,' 家'] 会让 tooltip 末尾多出孤零零的「50」。
         想让家数也进 tooltip 就写进 tipRows，不要靠 fmt 补。 */
      tipRows: segSorted.map((s) => `${s.title ?? ''}｜共 ${s.value} 家`),
    },
    grid: { left: 6, right: 46, top: 10, bottom: 10, containLabel: true },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category', data: segSorted.map((s) => s.label), inverse: true,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 11.5, width: 150, overflow: 'truncate' },
    },
    series: [{
      type: 'bar', barWidth: 13,
      data: segSorted.map((s) => ({
        value: Number(s.value) || 0,
        itemStyle: { color: s.color === 'var(--dteal)' ? PALETTE.teal : PALETTE.grey },
      })),
      itemStyle: { borderRadius: [0, 6, 6, 0] },
      label: { show: true, position: 'right', color: PALETTE.ink2, fontSize: 10.5,
        fmt: ['num', 0, ' 家'] },
    }],
  }

  /* ── 品牌集中度图 ── */
  const brandSorted = [...m.brandRows].sort((a, b) => Number(b.value) - Number(a.value))
  const chartBrand = {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      /* 只给 tipRows，不给 fmt：
         tipRows 里已经是「6 家 / 最近 306 m」这种完整文案，
         再加 fmt:['num',0,' 家'] 会在 tooltip 末尾多出一行孤零零的「6」
         —— 实测截图确认。两者只能选一个，选信息更全的 tipRows。 */
      tipRows: brandSorted.map((b) => b.text ?? ''),
    },
    grid: { left: 6, right: 76, top: 10, bottom: 10, containLabel: true },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category', data: brandSorted.map((b) => b.label), inverse: true,
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: PALETTE.ink2, fontSize: 11.5, width: 150, overflow: 'truncate' },
    },
    series: [{
      type: 'bar', barWidth: 13,
      data: brandSorted.map((b) => Number(b.value) || 0),
      itemStyle: { color: PALETTE.violet, borderRadius: [0, 6, 6, 0] },
      label: { show: true, position: 'right', color: PALETTE.ink2, fontSize: 10.5,
        fmt: ['num', 0, ' 家'] },
    }],
  }

  /* 圈内同段竞品（v2026-12-16）：ring0.inside 是等时圈内全部品类 POI 数，
     不能当「同段竞品」用。引擎新增 inside_same_type；老 probe 没有该字段时
     退回 ded.same_type_count（全扫描范围同段），文案里标明口径。 */
  const sameInRing = Number(ring0.inside_same_type)
  const hasSameInRing = Number.isFinite(sameInRing)
  const ringCountText = hasSameInRing
    ? `圈内同段 ${num(sameInRing)} 家（全品类 POI ${num(ring0.inside)} 家）`
    : `圈内 POI ${num(ring0.inside ?? ded.same_type_count)} 家（未区分同段）`
  return `<section id="s-dash-map">
    <div class="sec-h"><h2>地图与竞品分布</h2>
      <em>${esc(ring0.label ?? '主圈')}｜${ringCountText}｜最近 ${num(ded.nearest?.distance_m)} m（${esc(ded.nearest?.name ?? '—')}）</em></div>
    <div class="maprow">
      <div class="card" style="flex:1 1 56%;min-width:0">${m.mapSvg}
        <div class="note">底图为静态瓦片内联，等比圈为实际线路等时圈（非直线圆）。</div>
      </div>
      <div class="card" style="flex:1 1 40%;min-width:0"><h3>内圈竞品（覆盖范围占比，全品类）<em>点一行 → 地图上标出来</em></h3>
        ${m.topShown.length
    ? `<div class="barwrap" id="dash-poi-list">${rowHtml(m.topShown)}${fold}</div>
  <div class="note" id="dash-poi-hint">点任一名称，地图上对应门店会放大描边并标注。</div>`
    : '<div class="mut">内圈无 POI 覆盖记录</div>'}
        <div class="note">「覆盖范围占比」＝ 圈内网格中该店为最近店的比例，不是营业额份额。占比高只说明离得近、覆盖范围最广。</div>
      </div>
    </div>
    <div class="g2" style="margin-top:14px">
      <div class="card"><h3>竞争分段<em>同段才是直接竞品</em></h3>
        ${segSorted.length ? ctx.slot('map-seg', chartSeg, Math.max(150, segSorted.length * 28)) : '<div class="mut">无分段数据</div>'}
        <div class="note">同段 = 品类与规模都相近；异段是协同或弱竞争。原始 ${num(ded.raw)} 家去重后有效 ${num(ded.effective)} 家。</div>
      </div>
      <div class="card"><h3>品牌集中度<em>同品牌多店 = 连锁占领</em></h3>
        ${brandSorted.length ? ctx.slot('map-brand', chartBrand, Math.max(150, brandSorted.length * 28)) : '<div class="mut">无品牌聚合数据</div>'}
        <div class="note">同一品牌在扫描范围内出现 2 家以上，说明这个商圈已被该品牌覆盖；新进入者要面对品牌认知差。统计范围是去重后有效 ${num(ded.effective)} 家（扫描半径，不是等时圈内）。</div>
      </div>
    </div>
  </section>`
}
