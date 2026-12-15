/**
 * report-labels.mjs —— 报告里用到的中文译名表（正文与看板共用一份）
 *
 * 为什么抽出来：同一批英文键名在三处各自维护过一份翻译
 * （正文 CUISINE_LABEL / SCALE_LABEL、看板 POI_LABEL / SEG_FALLBACK_LABEL），
 * 改一处漏两处 —— 「other」段漏译成英文就是从这里漏的。
 * 统一到这一个模块后，两个渲染器 import 同一张表。
 *
 * 约束：只放「展示名映射」，不放业务逻辑；未登记的 key 由调用方原样透传
 * （新增类目不会静默消失，只是暂时没有译名 —— 审查工具会告警）。
 */

/** 需求侧 POI 计数：demand-fetch.py 输出的 poi_counts 键名 → 中文 */
export const POI_LABEL = {
  residential: '住宅小区',
  office: '写字楼',
  mall: '商场购物中心',
  school: '中小学及高校',
  hospital: '医院诊所',
  metro: '地铁站',
  bus: '公交站',
  parking: '停车场',
  bank: '银行网点',
  restaurant: '餐饮门店',
  cafe: '咖啡馆',
  supermarket: '超市',
  convenience: '便利店',
  hotel: '酒店宾馆',
  cinema: '影剧院',
  gym: '健身房',
  park: '公园绿地',
  kindergarten: '幼儿园',
}

/** 竞争分段兜底段（引擎未匹配任何分段时只有裸 key，没有 label） */
export const SEG_FALLBACK_LABEL = {
  other: '未归类餐饮（弱竞争）',
  self: '本业态',
  same: '同段竞品',
}

/** 分段 key 的菜系部分（如 yuecai_large → 粤菜 · 高端） */
export const CUISINE_LABEL = {
  yuecai: '粤菜',
  chaoshan: '潮汕',
  other: '其他菜系',
  snack: '小吃',
}

/** 分段 key 的规模部分 */
export const SCALE_LABEL = {
  small: '小吃快餐（人均<60）',
  mid: '中端（人均 60–120）',
  large: '高端（人均>120）',
}

/**
 * 一段话里用的中文名（优先自带 label，其次查表，最后原样透传）。
 * 正文与看板都用它，避免两边各写一套 fallback 顺序。
 *
 * v2026-12-16：补上「按 key 拆分」——看板原来只查 SEG_FALLBACK_LABEL，
 * 结果 yuecai_mid / yuecai_small / other_large 这些没有显式 label 的分段
 * 直接印出英文 key（截图实测）。现在与正文 segLabel 同逻辑：
 * 先 label，再兜底表，再按 `<菜系>_<规模>` 拆开查 CUISINE_LABEL / SCALE_LABEL。
 */
export function segmentLabel(seg) {
  if (!seg) return ''
  if (seg.label) return String(seg.label)
  if (SEG_FALLBACK_LABEL[seg.key]) return SEG_FALLBACK_LABEL[seg.key]
  const parts = String(seg.key ?? '').split('_')
  const scale = parts.length > 1 ? parts[parts.length - 1] : ''
  const cuisine = parts.length > 1 ? parts.slice(0, -1).join('_') : parts[0]
  const c = CUISINE_LABEL[cuisine] ?? cuisine
  const s = SCALE_LABEL[scale]
  if (s) return `${c} · ${s}`
  if (CUISINE_LABEL[seg.key]) return CUISINE_LABEL[seg.key]
  return String(seg.key ?? '')
}

/**
 * 报告抬头里显示的业态名。
 *
 * 为什么需要这一层：`probe.scene` 存的是档案 slug（如 `hotpot-small`），
 * 是给程序看的机器标识，不是给客户看的名字。单独跑
 * `node tools/report.mjs --in=probe.json`（不带 --profile）时，
 * 渲染层拿不到 profile，就会退到 `data.scene`，抬头直接印出 `hotpot-small`。
 *
 * 取值顺序：档案中文名 → 采集时写入的 scene_label → 基准库匹配到的业态名
 * →（仅当 scene 不像 slug 时）scene 本身 → 破折号。
 *
 * slug 判据：**整串都是小写 ASCII 标识字符**（a-z 0-9 . _ -），
 * 不管有没有连字符。不用「必须含连字符」是因为 `huntun`、`noodle` 这类
 * 单段档案名不含连字符，却同样是机器标识。中文业态名一定含中文，
 * 所以这条判据不会误伤正常名称。
 */
export function formatDisplayName(data, profile) {
  const raw = String(profile?.name ?? '').trim()
  if (raw) return raw
  const label = String(data?.scene_label ?? '').trim()
  if (label) return label
  const matched = String(data?.benchmark?.matched_format ?? '').trim()
  if (matched) return matched
  const scene = String(data?.scene ?? '').trim()
  // 纯小写 ASCII 串 = 档案 slug，不当展示名用
  const looksLikeSlug = /^[a-z0-9._-]+$/.test(scene)
  // 「slug-中文」混排（如旧 probe 的 huntun-望京SOHO）：剥掉纯 ASCII 前导段，
  // 剩下的中文部分可作展示名。先处理这种，再处理整串是 slug 的情况。
  if (!looksLikeSlug && /[-_]/.test(scene)) {
    const tail = scene.split(/[-_]/)
      .filter((x) => x && !/^[a-z0-9.]+$/.test(x))
      .join(' ')
    if (tail) return tail
  }
  if (scene && !looksLikeSlug) return scene
  return '—'
}
