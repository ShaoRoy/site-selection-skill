/**
 * report-dashboard/provenance.mjs —— 基准来源分层的读取与判定
 *
 * 数据源：data/benchmark-provenance.json（0-B 产物，含 source_tier / data_quality / anchored）
 *
 * 为什么单独成模块：
 *   报告有四处需要这层判定（行业对标段的表格列、分层说明块、租金反推段的结论许可、
 *   明细表的行级标注）。如果每处各写一份 if-else，规则一变就要改四处，
 *   而且很容易出现「表格说不可靠、结论段照样算偏离」这种自相矛盾。
 *   这里集中判定，其余地方只读结果。
 *
 * 判定不硬编码业态名，全部读字段：
 *   data_quality  → 含量级可信度
 *   anchored      → 是否有外部锚点验证
 *   source_tier   → 来源层级（决定措辞）
 *
 * 匹配失败时的行为：
 *   matched_format 在映射表里找不到 → 用 _default（project_estimate + base_ok + anchored=false）。
 *   这条路径**必须被记录**（returned.matched=false），否则 5 个有锚点的业态静默落回默认，
 *   读者会把「仅内部自洽」误当成验证过。
 */

import { readFileSync } from 'node:fs'

let CACHE = null

/** 读映射表（进程内缓存；构建期只读一次）。找不到文件时返回 null，调用方降级。 */
function loadProvenance() {
  if (CACHE !== undefined && CACHE !== null) return CACHE
  const candidates = [
    new URL('../../data/benchmark-provenance.json', import.meta.url),
    new URL('../data/benchmark-provenance.json', import.meta.url),
  ]
  for (const url of candidates) {
    try {
      CACHE = JSON.parse(readFileSync(url, 'utf8'))
      return CACHE
    } catch { /* 试下一个 */ }
  }
  CACHE = null
  return null
}

/** 来源层级 → 表格「基准来源」列的中文写法。
 *
 *  association 必须带「基数×城市系数」——因为它的数值仍是缩放后的估算值。
 *  只在表头写一句限定不够：读者扫到具体行时不会回头读表头。
 *
 *  project_estimate 但有外部锚点时（如面馆/粉面的基数是估算、但坪效与单体餐饮 52 吻合），
 *  不能写「只看方向」——那个后缀是给无锚点的行的。anchored=true 时写「项目估算（已对锚）」。
 */
function sourceColumn(tier, scaled, anchored) {
  if (tier === 'association') {
    return scaled ? '协会基数×城市系数' : '协会统计'
  }
  if (tier === 'listed_company') return '上市公司披露'
  if (tier === 'broker_model') return '券商单模（方向参考）'
  // project_estimate
  return anchored === true ? '项目估算（已对锚）' : '项目估算（只看方向）'
}

/** data_quality → 结论许可 + 措辞。四类呈现全部从这里派生。 */
function qualityOf(dataQuality, anchored, tier) {
  if (dataQuality === 'base_error') {
    return {
      cls: 'bad',
      label: '基准不可靠',
      sourceSuffix: '基准不可靠',
      disclosure: '该业态基准不可靠，连偏离方向都不可信；回本、坪效、房租占比的对标结论均不可用',
      conclusionAllowed: false,
    }
  }
  if (dataQuality === 'base_suspect') {
    return {
      cls: 'warn',
      label: '量级可疑',
      sourceSuffix: '量级可疑',
      disclosure: '日客数可能低估，坪效仅供参考，建议现场客流校核后再用',
      conclusionAllowed: true,
      conclusionCaveat: '仅供参考',
    }
  }
  // base_ok：按 anchored 再拆
  if (anchored === true) {
    return {
      cls: 'ok',
      label: '外部锚点验证',
      sourceSuffix: null,
      disclosure: '该业态与外部基准吻合，偏离可直接对标',
      conclusionAllowed: true,
    }
  }
  /* anchored=false 但来源是券商模型：不能说「仅内部自洽」——
     它有券商模型背书，只是缺一个可直接比对的**坪效**锚点
     （如瑞幸的锚点是回本周期 9.3–11.2 月，不是坪效）。
     两类的可信度不同，措辞必须分开。 */
  if (tier === 'broker_model' || tier === 'association' || tier === 'listed_company') {
    return {
      cls: 'ok',
      label: '有外部来源·无坪效锚点',
      sourceSuffix: '方向可参考',
      disclosure: '基数有外部来源（券商/协会/上市公司），但缺可直接比对的坪效锚点，偏离只作方向参考',
      conclusionAllowed: true,
      conclusionCaveat: '方向参考',
    }
  }
  return {
    cls: 'mut',
    label: '仅内部自洽',
    sourceSuffix: '只看方向',
    disclosure: '无外部锚点，偏离只表示与估算基准的差，不作绝对水位',
    conclusionAllowed: true,
    conclusionCaveat: '只看方向',
  }
}

/**
 * 为指定业态解析来源分层。
 *
 * **单源原则（v2026-12-15）**：
 *   步骤 1 会把 source_tier / source_ref / data_quality / anchored 打进
 *   benchmarks.json 的每一行。那之后**行级字段是权威来源**，
 *   本映射表降级为「打标时的规则源」——只在以下两种情况使用：
 *     ① 行级字段缺失（打标前的旧数据、或 probe 只带了 matched_format）
 *     ② 需要 gap_decomposition / rent_assumption_multiplier 这类
 *        不适合逐行重复存储的业态级元数据
 *   这样渲染与审计读同一份数据，不会出现「映射表改了但没重打标」的不一致。
 *
 * @param {string} matchedFormat probe 里的 benchmark.matched_format
 * @param {object} [row] 可选：benchmarks.json 里的行（或等价的 benchmark 对象）。
 *                       给了就优先读它的行级字段。
 */
export function resolveProvenance(matchedFormat, row) {
  const pv = loadProvenance()
  const key = String(matchedFormat ?? '').trim()

  const def = pv?._default ?? {}
  const hit = pv?.formats?.[key]

  const mapEntry = hit ?? def
  const matched = Boolean(hit)

  /* 行级字段优先。打标后 benchmarks.json 的每一行都有这四个字段，
     它们才是渲染与审计的共同真相源。 */
  const rowTier = row?.source_tier
  const rowRef = row?.source_ref
  const rowQ = row?.data_quality
  const rowAnchored = Object.prototype.hasOwnProperty.call(row ?? {}, 'anchored')
    ? row.anchored : undefined

  const sourceTier = rowTier ?? mapEntry.source_tier ?? 'project_estimate'
  const dataQuality = rowQ ?? mapEntry.data_quality ?? 'base_ok'
  // anchored 用 hasOwnProperty 判定：false 是有效值，不能用 truthy 兜底
  const anchored = rowAnchored !== undefined ? rowAnchored : (mapEntry.anchored ?? null)
  const scaled = mapEntry.scaled !== false

  return {
    matched,
    // 来源：行级 > 映射表 > 默认；明确标出本次用的是哪一层
    sourceFrom: rowTier ? 'row' : (hit ? 'map' : 'default'),
    sourceTier,
    sourceRef: rowRef ?? mapEntry.source_ref ?? '底稿 Excel 基数 × 城市系数缩放',
    scaled,
    dataQuality,
    anchored,
    anchorNote: mapEntry.anchor ?? mapEntry.quality_note ?? '',
    qualityNote: mapEntry.quality_note ?? row?.quality_note ?? '',
    sourceColumn: sourceColumn(sourceTier, scaled, anchored),
    quality: qualityOf(dataQuality, anchored, sourceTier),
    /* 业态级元数据（不适合逐行重复存储）仍读映射表 */
    gapDecomposition: mapEntry.gap_decomposition ?? null,
    /* 租金假设倍率与说明（v2026-12-15 模板化）：
       原来 multiplier/note 是写死的广州值（4.8 万 / 600 元/㎡/月 / 街铺 360 / 19.5%），
       北京实际是 6.44 万 / 805 / 街铺 405 / 29.2%。所以改为模板 + 渲染层代入。 */
    rentAssumptionMultiplier: mapEntry.rent_assumption_multiplier ?? null,
    rentAssumptionNote: mapEntry.rent_assumption_note ?? '',
    rentAssumptionTemplate: mapEntry.rent_assumption_template ?? '',
  }
}

/** 供分层说明块用的汇总：四类各覆盖多少业态。映射表 + _default 合计。 */
export function provenanceSummary() {
  const pv = loadProvenance()
  if (!pv) return null

  const buckets = {
    anchored: { n: 0, tiers: new Set() },
    internal: { n: 0, tiers: new Set() },
    suspect: { n: 0, tiers: new Set() },
    error: { n: 0, tiers: new Set(), names: [] },
  }

  for (const [fmt, o] of Object.entries(pv.formats ?? {})) {
    const q = o.data_quality ?? 'base_ok'
    if (q === 'base_error') {
      buckets.error.n++
      buckets.error.names.push(fmt)
    } else if (q === 'base_suspect') {
      buckets.suspect.n++
      buckets.suspect.tiers.add(o.source_tier)
    } else if (o.anchored === true) {
      buckets.anchored.n++
      buckets.anchored.tiers.add(o.source_tier)
    } else {
      buckets.internal.n++
      buckets.internal.tiers.add(o.source_tier)
    }
  }

  return {
    buckets: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, {
      n: v.n,
      tiers: [...v.tiers],
      names: v.names ?? [],
    }])),
    defaultCount: pv._default ? 1 : 0,
    defaultAnchored: pv._default?.anchored ?? false,
  }
}

export { loadProvenance }
