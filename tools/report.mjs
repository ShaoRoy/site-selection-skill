/**
 * report.mjs —— 从 probe/survey 结果生成选址报告（模板 B：专业表述 + 人话）
 *
 * CLI：node .\tools\report.mjs --in=out\xxx.json [--profile=slug]
 * 模块：buildReport(data, profile) / buildCompare(results, profile)
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { attachDashboard } from './report-dashboard/index.mjs'
import { resolveProvenance } from './report-dashboard/provenance.mjs'
import { CUISINE_LABEL, SCALE_LABEL } from './report-labels.mjs'

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** 本文件所在目录（tools/），用于定位同级的 data/ */
const SELF_DIR = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'))

/**
 * 基准库规模（城市数 × 业态数）——从 data/benchmarks.json 现算，不写死。
 *
 * 为什么动态：这两个数字历史上写死过「20 城 × 51 业态」，扩城到 49 城、
 * 业态改到 63 个之后报告标题仍是旧值，用户看到的是过期信息（2026-12-03 修）。
 * 读不到文件时回落成「行业基准库」不含数字，而不是印一个错数字。
 */
let _benchScaleCache = null
function benchScale() {
  if (_benchScaleCache !== null) return _benchScaleCache
  try {
    const p = join(SELF_DIR, '..', 'data', 'benchmarks.json')
    const d = JSON.parse(readFileSync(p, 'utf-8'))
    const rows = d.rows ?? []
    const cities = new Set(rows.map((r) => r.city)).size
    const formats = new Set(rows.map((r) => String(r.format).replace(/\(连锁\)$/, ''))).size
    _benchScaleCache = {
      cities, formats,
      label: cities && formats ? `${cities} 城 × ${formats} 业态` : '行业基准库',
    }
  } catch {
    _benchScaleCache = { cities: '', formats: '', label: '行业基准库' }
  }
  return _benchScaleCache
}

// 千分位只用于千以上的数，小数保持两位；避免 1035000 这种要数零的写法
/**
 * 四舍五入到 n 位（round-half-up），与两个引擎的 `roundTo()` / `r2()` 同口径。
 *
 * 不能用裸 `toFixed`：JS 的 toFixed 受二进制表示影响，`(2.675).toFixed(2)` 得 2.67，
 * 而客户拿笔算是 2.68；也不能用 Python 式银行家舍入。加 1e-9 的相对位移把
 * 「刚好落在半分位」的数吸附到人心里的那个方向——报告是给人核对的，
 * 引擎口径、渲染口径、人拿笔算的口径必须三者一致。
 */
const roundHalfUp = (v, digits) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v
  const sign = v < 0 ? -1 : 1
  const shifted = Math.abs(v) * 10 ** digits
  const snapped = Math.round(shifted + 1e-9 * Math.max(1, shifted))
  return sign * Number((snapped / 10 ** digits).toFixed(digits))
}

/**
 * 「本次基准的可信度」块——从看板移到完整报告（v2026-12-16 用户要求）：
 * 放在行业基准对标段内、与相关数据相邻，读者看偏离表时同一屏能看到来源与可信度。
 *
 * 样式按完整报告既有惯例（v2026-12-16 用户反馈「UI 风格与整体不一致」后重写）：
 *   · 标题用 `<h3>`，不用带边框的 tip 卡片
 *   · 判定/来源/影响范围用 `table.kv`（项值表），与「竞争集中度」同款
 *   · 四档口径收进 `ttline` 悬停层（与「数据性质」同款，打印时展开）
 *   · 判定值沿用报告里的 ✅ / ⚠️ / ⛔ 前缀，不用看板那套圆角 tag 胶囊
 */
function benchCredibility(bm, format) {
  const pv = resolveProvenance(bm?.matched_format, bm)
  const q = pv.quality
  const icon = q.cls === 'ok' ? '✅' : q.cls === 'warn' ? '⚠️' : q.cls === 'bad' ? '⛔' : ''
  const verdict = `${icon ? icon + ' ' : ''}${q.label}`
  const FOUR_TIERS = '协会基数×城市系数——基数是协会年度调查（中国连锁经营协会、中国饭店协会），'
    + '但报告里的数值仍按城市系数缩放，所以不叫「协会实测」。'
    + '券商单模（方向参考）——招商证券等单店测算，方向可信、样本偏乐观（头部品牌理想条件），不作主基准。'
    + '项目估算（只看方向）——1 列行业基数 × 城市系数缩放，无外部对照，不作绝对水位。'
    + '基准不可靠——基数与外部实测差一个量级（如日客数差 11 倍），连偏离方向都不可信，该业态不输出对标结论。'
  const COVERAGE = '外部锚点只覆盖 5 个业态（便利店、平价/新式/鲜果茶饮、面馆粉面）。'
    + '其余 100+ 业态无外部锚点，其「仅内部自洽」判定只表示项目内部量级自洽（坪效 ≥ 20 元/㎡/天），'
    + '**不是外部验证通过**。'
  if (format === 'md') {
    const lines = [
      '### 本次基准的可信度', '',
      '| 项 | 内容 |', '| --- | --- |',
      `| 判定 | ${verdict}${pv.anchored === true ? '（已与外部锚点比对）' : ''} |`,
      `| 来源层级 | ${pv.sourceColumn}｜${pv.sourceRef} |`,
      `| 影响范围 | ${q.disclosure} |`,
    ]
    if (pv.anchorNote) lines.push(`| 锚点 | ${pv.anchorNote} |`)
    lines.push('')
    lines.push(`> **四档口径**：${FOUR_TIERS}`)
    lines.push('')
    lines.push(`> **覆盖率声明**：${COVERAGE}`)
    lines.push('')
    return lines.join('\n')
  }
  return `<h3 id="sec-bench-cred">本次基准的可信度</h3>
<table class="kv">
<tr><td>判定</td><td>${esc(verdict)}${pv.anchored === true ? '（已与外部锚点比对）' : ''}</td></tr>
<tr><td>来源层级</td><td>${esc(pv.sourceColumn)}｜${esc(pv.sourceRef)}</td></tr>
<tr><td>影响范围</td><td>${esc(q.disclosure)}</td></tr>
${pv.anchorNote ? `<tr><td>锚点</td><td>${esc(pv.anchorNote)}</td></tr>` : ''}
</table>
<p class="ttline"><span class="tt" tabindex="0">四档口径<span class="tt-body"><b>四档口径</b>：${esc(FOUR_TIERS)}</span></span></p>
<p style="color:var(--ink2);font-size:13px"><b>覆盖率声明</b>：${esc(COVERAGE).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`
}

/**
 * 保本类数值的统一渲染。引擎用 -1 作哨兵表示「保本点不存在」——
 * 毛利率 ≤ 税率时每卖一元反而亏钱，固定成本永远收不回。
 * 若直接 num(-1) 会印成「-1 元」，读起来像参数错误；必须换成结论式表述。
 */
const beVal = (v, unit = ' 元') =>
  (typeof v === 'number' && v > 0 ? num(v) + unit : '—')

/** 保本点是否存在：毛利率 ≤ 税率时不存在（每卖一元反而亏钱） */
const beNever = (sm) => !(Number(sm?.breakeven_revenue_monthly) > 0)
const BE_NEVER_NOTE = '（**保本点不存在**：毛利率低于税率，每卖一元反而在亏，固定成本永远收不回 —— 先核毛利率假设或成本结构）'

const num = (v, d = '—') => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return d
  if (Math.abs(v) >= 1000) {
    return roundHalfUp(v, 2).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  }
  // 小于 1000 的数统一截到 4 位再转字符串：否则 1.7×0.85 这类派生值
  // 会把浮点尾巴原样印出来（1.4449999999999998）
  return String(roundHalfUp(v, 4))
}

/** 阈值表专用：固定两位小数 */
const n2 = (v, d = '—') =>
  (typeof v === 'number' && Number.isFinite(v) ? roundHalfUp(v, 2).toFixed(2) : d)

/**
 * 场景 key → 客户可读标签。
 * 引擎内部用 base / pessimistic / optimistic，直接印出来就是「取自 base 档」，
 * 客户读不懂；报告里一律走这个映射。
 */
const SCEN_LABEL = { base: '基准', pessimistic: '保守', optimistic: '乐观' }
const scenLabel = (k) => SCEN_LABEL[k] ?? '基准'

/**
 * 白话术语表：报告里的行业口径 → 大白话。
 * 每项 = [术语, 正文锚点(|兜底锚点), 解释]。解释里的 **…** 按输出格式转加粗。
 * 术语左列在 HTML 里是可点击链接，点一下跳回正文对应小节；
 * 该小节本单未渲染时（如竞品为 0 没有截流定级），JS 自动退到兜底锚点，不会点空。
 */
/**
 * 客单价「市场校验」的采样门槛（v2.10.73）。
 * 高德 biz_ext.cost 在小餐饮品类覆盖率常只有 20~40%，2 家有价算出的「人均」不能当市场结论用。
 * 两个门槛同时满足才给差异结论，否则只说「样本不足」——这样任何门店、任何业态都自动套用，
 * 不需要为单个点位写特例文案。
 */
const TICKET_MIN_PRICED = 5
const TICKET_MIN_COVERAGE = 30

// ── 免责声明（2026-12-01）────────────────────────────────────────────
// 这份声明是客户拿去做决策时的边界，也是使用者的责任分界。
// 措辞铁律：不得出现「能开 / 不能开 / 建议签约 / 不推荐 / 达标」这类结论性判词，
// 只陈述「本报告是什么、不是什么、谁负责」。
const DISCLAIMER_LINES = [
  '**性质**：本报告是基于**公开数据**（高德/腾讯 POI、WorldPop 人口栅格、公开行业基准）与**你录入的参数**'
    + '推算出的**估算结果**，不是实地调研，**不构成经营、投资、法律或税务建议**，也不构成任何形式的专业意见。',
  '**数据不担保**：数据源存在滞后、遗漏与错误（例：POI 含已闭店商家、人口栅格为 2020 年快照、'
    + `行业基准是 ${benchScale().cities} 城估算值而非实测）。本工具**不对结果的准确性、完整性、时效性作任何担保**。`,
  '**决策责任**：你基于本报告任何内容做出的商业决策及其后果，**由你自行承担**。'
    + '租金、客流、证照、消防、排烟、电量等关键事实，**必须现场核实**并以合同与实测为准。',
  '**第三方数据**：POI 与路网数据来自高德、腾讯等第三方服务，其使用受各自服务条款约束；'
    + '本工具仅作检索与计算，不转售、不再分发原始数据。',
  '**使用许可**：报告仅供**收到它的人自用**（含给你的合伙人、房东、投资人看）；'
    + '不得转售、不得作为对外服务产品二次分发。',
  '**口径**：本系统只陈述事实，不输出任何结论性判词——是否推进、如何签约由你决定。',
]

const GLOSSARY = [
  ['截流 / 截流定级', 'sec-capture|sec-2',
    '你的店能"拦下"多少本来要路过的人。**重度截流**＝这条街上抢客的店太多，客人还没走到你门口就被别人截走了'],
  ['截流两轴', 'sec-capture|sec-2',
    '第一轴看**这个铺位本身**（位置显不显眼、好不好进、在几楼）；第二轴看**周围对手**（多少家在抢同一批人）。'
    + '一个管"人流进不进得来"，一个管"进来后会不会被抢走"，两回事'],
  ['覆盖范围占比 / Voronoi 归属', 'sec-capture|sec-2',
    '把这块地切成小格子，每格算给离它最近的那家店。某店分到的格子越多＝它的"地盘"越大。'
    + '**这不是营业额，也不是市占率**，只说明"谁离得近"'],
  ['Top3 集中度', 'sec-conc|sec-2',
    '前 3 名加起来占多少地盘。占比高＝头部几家把客抓得牢，新店难插进去；占比低＝碎片化，差异化空间大（能否站住取决于经营）'],
  ['同段 / 异段', 'sec-segment|sec-2',
    '「段」是按"菜系 × 价位"分的类。同段＝跟你同类同价，是真正抢客的人；异段＝不同类或不同价，多数是互补不是对手'],
  ['直接 / 替代 / 间接竞品', 'sec-tier|sec-2',
    '直接＝同类同价，客人只能二选一；替代＝同类不同价，平时不抢、办宴席时会流动；间接＝不同品类，抢的是同一笔"吃饭预算"'],
  ['翻台率', 'sec-space|sec-7',
    '一个座位一天被坐了几轮。约 2 次 ≈ 每座一天接待两拨客人。**座位翻台 ≠ 桌翻台**：一桌 4 人，空 1 个座就拉低座位翻台。外带业态按**堂食营收**算（占多少看报告「营收拆分」行），外带不占座位'],
  ['坪效', 'sec-space|sec-7',
    '本报告只用**门槛口径**：把「必须做到多少营业额」摊到每平米。**保本坪效**＝不亏本的下限，**目标坪效**＝按基准回本期需要的水平；两个都由租金、人力、摊销反推，**不是本店营业额预测**'],
  ['保本日营业额', 'sec-6|sec-space',
    '一天至少卖多少钱才不亏。低于这个数就是在赔钱'],
  ['极限租金', 'sec-rentcap|sec-6',
    '**保本那档**＝租金再高一分钱就开始亏；**基准回本那档**＝租金到这个数，就没法在基准月数内回本'],
  ['谈判锚点', 'sec-rentcap|sec-6',
    '谈租金的参考上限，**不是"砍到这个价就签"**——高于它，按常规经营预期就回不了本（压力下限另列，不是出价依据）'],
  ['租售比', 'sec-6|sec-ratio',
    '月租金 ÷ 月营业额。租金占营业额几成。餐饮大店经验：10% 以内健康，15% 以上警戒'],
  ['现金口径 / 会计口径', 'sec-6',
    '现金口径＝只算钱进出，回本快，看"多久能周转开"；会计口径＝把装修设备的折旧摊进去，回本慢，看"这笔投资账面划不划算"。两个都要看'],
  ['摊销', 'sec-6',
    '装修和设备的一次性投入，按月摊到成本里；本报告按本项目的初始投入与摊销月数计算'],
  ['容量利用率', 'sec-space',
    '店里能坐的位子实际坐满了多少。越接近 100% 说明营收已顶到座位容量'],
  ['职住比', 'sec-crowd|sec-4',
    '写字楼数量 ÷ 住宅数量。>1 上班的人多（工作日午市好做），<1 住家的人多（晚市和周末好做）'],
  ['等时圈 / 圈层', 'sec-map',
    '从点位出发走 N 分钟能到的范围，按真实路网算，不是画个圆'],
  ['单方造价', 'sec-space',
    '每平方米投了多少钱（装修＋设备＋其他初始投入）'],
  ['保本客单量', 'sec-space',
    '一天至少接待多少单才不亏'],
  ['敏感度「会翻转」', 'sec-sens|sec-7',
    '这个参数只要估错 20%，结论就从"能做"变"不能做"——所以它必须实测，不能拍脑袋估'],
  ['截流系数', 'sec-scenario|sec-6',
    '算营业额时乘的一个折扣：路过的人里有多少比例真会进你的店'],
  ['硬伤 / 待核实', 'sec-5',
    '硬伤＝明确不满足的硬条件；待核实＝还没拿到数据、需要现场确认的项——**是待办清单，不是否决**'],
  ['规模档推定，无人均实证', 'sec-segment|sec-2',
    '这家店人均多少我们没拿到真实数据，是按店名和规模"猜"的档位，别太当真'],
  ['ROI', 'sec-6',
    '年化投资回报率：一年赚的钱 ÷ 投进去的钱'],
]

/**
 * 座位产能专属术语：非餐饮报告里这些概念整段不出现，
 * 术语表也不该解释「店里能坐的位子」——留着等于指向一个没有的小节。
 */
const GLOSSARY_SEAT_ONLY = new Set(['翻台率', '容量利用率', '保本客单量'])

/** 按报告形态裁剪术语表：per_sqm（非餐饮）去掉座位翻台三条，其余原样 */
/**
 * v2.10.73：术语表里「摊销」「容量利用率」原本写死示例数字
 * （「450 万 ÷ 60 个月＝每月 7.5 万」「66.6%」），本项目实际是 45 万 / 7,500 元、63.3%。
 * 客户看到 450 万会以为这个项目投了 450 万——投入和月摊销同时放大 10 倍。
 * 现在改为按本项目实际值生成；拿不到对应数据时退回不带数字的纯定义。
 */
function glossaryRows(isPerSqm, fin, capacityMode) {
  // none 模式（茶饮等流量驱动业态）连「坪效」也不该出现在术语表里——
  // 本报告正文不印坪效，术语表却解释坪效，会让读者以为漏了一段。
  const seatsHidden = isPerSqm || capacityMode === 'none'
  const extraHidden = capacityMode === 'none' ? new Set(['坪效', '保本坪效', '目标坪效']) : new Set()
  const rows = seatsHidden
    ? GLOSSARY.filter(([term]) => !GLOSSARY_SEAT_ONLY.has(term) && !extraHidden.has(term))
    : GLOSSARY
  const led = {}
  for (const r of (fin?.assumption_ledger ?? [])) {
    const v = Number(r?.value)
    if (Number.isFinite(v)) led[r.item] = v
  }
  const inv = led.initial_investment
  const am = led.amortization_months
  const util = Number(fin?.space_model?.utilization_pct)
  const localized = rows.map(([term, anchors, plain]) => {
    if (term === '摊销' && Number.isFinite(inv) && inv > 0 && Number.isFinite(am) && am > 0) {
      return [term, anchors,
        `装修和设备的一次性投入，按月摊到成本里。本次 ${num(inv)} 元 ÷ ${am} 个月 ＝ 每月 ${num(inv / am)} 元`]
    }
    if (term === '容量利用率' && Number.isFinite(util) && util > 0) {
      // 「每 N 个位子里有 1 个空着」：N 由**空置率**倒数得出（1/(1−利用率)），不是利用率倒数
      const emptyPct = 100 - util
      const every = emptyPct > 0.5 ? Math.round(100 / emptyPct) : 0
      const plain2 = every >= 2
        ? `店里能坐的位子实际坐满了多少。本次 ${util.toFixed(1)}% ≈ 每 ${every} 个位子里有 1 个空着`
        : `店里能坐的位子实际坐满了多少。本次 ${util.toFixed(1)}%，基本坐满`
      return [term, anchors, plain2]
    }
    return [term, anchors, plain]
  })
  return {
    count: localized.length,
    // HTML 版：左列术语做成锚点链接，右列按 **…** 转 <b>
    html: localized.map(([term, anchors, plain]) => {
      const [id, fb] = anchors.split('|')
      const body = esc(plain).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      return `<tr><td><a class="gl" href="#${id}"${fb ? ` data-fb="${fb}"` : ''}>${term}</a></td><td>${body}</td></tr>`
    }).join('\n'),
    // MD 版：表格语法，强调保留 **…**
    md: localized.map(([term, , plain]) => `| **${term}** | ${plain} |`).join('\n'),
  }
}

/** 硬件字段的中文名：报告只给人看的名字，技术代号放 title 里备查 */
const FIELD_LABELS = {
  exhaust: '排烟', power_kw: '电力容量', area_sqm: '面积', frontage_m: '门宽',
  ceiling_m: '层高', gas_m3h: '燃气', water_supply: '供水', fire_egress_m: '消防通道',
}
function fieldLabel(key) {
  return FIELD_LABELS[key] ? `<span title="${key}">${FIELD_LABELS[key]}</span>` : `<span title="${key}">${key}</span>`
}

/** 等时圈来源的人话标签（三级引擎） */
function isoSourceLabel(source) {
  if (source === 'valhalla') return '本地 Valhalla 路网'
  if (source === 'osrm') return '本地 OSRM 路网'
  if (source === 'cloud') return '云端真实路网（腾讯/高德）'
  return '直线估算【估算】'
}

/** Markdown 版降级提示：cloud 是告知，straight 是告警 */
function isoNoticeMd(notice) {
  if (!notice) return ''
  if (notice.engine === 'cloud') {
    // v2.10.78：对客户只留「真实路网」这一句。
    // 供应商名、本单消耗对数、当日配额、OD 对计费口径、插值重建说明——
    // 全是操作/计费信息，占版面且让读者以为「云端」是件需要关心的事。
    return '> ℹ️ 等时圈为**云端真实路网**计算（已沿主干道走廊去除细长尖刺）。'
  }
  return `> ⚠️ **等时圈引擎未启用**（${notice.reason}）\n`
    + `> 本次圈层为【直线估算】：${notice.impact}。\n`
    + `> 启动：\`${notice.fix}\`（首次：\`${notice.first_time}\`）`
}

/** HTML 版降级提示：cloud 蓝色告知，straight 黄色告警 */
function isoNoticeHtml(notice) {
  if (!notice) return ''
  if (notice.engine === 'cloud') {
    // v2.10.78：同 MD 侧，只留一句。直降级（下方 straight 分支）不动。
    return `<div class="tip tip-info"><b>ℹ️ 等时圈为云端真实路网</b>计算（已沿主干道走廊去除细长尖刺）。</div>`
  }
  return `<div class="tip tip-warn">
<b>⚠️ 等时圈引擎未启用</b>（${esc(notice.reason)}）<br>
本次圈层为<b>直线估算</b>：${esc(notice.impact)}。<br>
启动：<code>${esc(notice.fix)}</code>　首次：<code>${esc(notice.first_time)}</code>
</div>`
}

/** 把分段 key（如 yuecai_large）翻译成人话 */
// CUISINE_LABEL / SCALE_LABEL 已抽到 report-labels.mjs（与看板共用，避免两处译名漂移）
/**
 * 段名的「人均区间」是**推定**，不是实测。
 * 该段全部无人均数据时（有价率 0%），不能写成断言式「人均>120」——
 * 否则读者会以为这 15 家是实证出来的高端店。
 */
// ── 假设台账的人话释义 ──────────────────────────────────────────────
// 台账里的 item 是引擎内部键名（tax_rate / amortization_months …），
// 直接摆给决策人只会造成「看不懂 → 跳过 → 等于没披露」。
// 这里给每个键配三样东西：中文名 / 它是干什么的 / 改它影响哪个结论。
const LEDGER_GLOSSARY = {
  daily_revenue:          ['日营业额', '一天卖多少钱', '整份测算的分母'],
  gross_margin:           ['毛利率', '扣掉食材成本后的毛利比例', '保本线与极限租金'],
  monthly_rent:           ['月租金', '房租（不含物业费）', '租售比与全部回本结论'],
  monthly_labor:          ['月人力', '工资社保合计', '保本日营业额'],
  monthly_other_fixed:    ['月其他固定', '物业费、水电、杂费', '保本日营业额'],
  initial_investment:     ['初始投资', '装修+设备+押金等一次性投入', '回本周期与 ROI'],
  tax_rate:               ['综合税率', '增值税及附加占营业额的比例', '净利，通常 4%–6%'],
  amortization_months:    ['装修摊销月数', '一次性投入按几个月摊进成本', '会计口径净利（不影响现金流）'],
  term_years:             ['租期', '合同签几年', '租期现金流表的长度'],
  rent_escalation_pct:    ['年租金递增', '每年房租涨多少', '租期累计现金'],
  renovation_cycle_years: ['翻新周期', '几年翻新一次', '租期内是否要重复投入'],
  renovation_cost:        ['单次翻新投入', '每次翻新花多少', '租期累计现金'],
  target_payback_months:  ['回本基准周期', '行业普遍几个月回本', '「建议租金」的锚点'],
  基准回本周期:            ['回本基准周期', '行业普遍几个月回本', '「建议租金」的锚点'],
}

// 决策人能自己去核实的项（合同、报价单、收款记录上看得见）；
// 其余是「我们算账时用的内部口径」，折叠起来——需要时能查，但不该占版面。
const LEDGER_USER_CHECKABLE = new Set([
  'monthly_rent', 'initial_rent', 'initial_investment',
  'daily_revenue', 'monthly_labor', 'monthly_other_fixed',
  'term_years', 'rent_escalation_pct',
  // 「回本基准周期」是行业实际观测中位（非目标设定）——放第一层让决策人看到并对齐
  'target_payback_months', '回本基准周期',
])

const ledgerGloss = (item) => LEDGER_GLOSSARY[item] || [item, '', '']

const scaleLabelBy = (seg) => {
  // 优先用 profile 里显式给的 label（中文可读名）；没有才回退到 seg.key 解析
  // 2026-11-08 修：xiaolongbao / baozi_general 这类自定义 key 不在 CUISINE_LABEL 表里，
  // 直接走 key 解析会把技术键名原样印到报告上
  const full = seg.label
    ? (typeof seg.cost_coverage === 'number' && seg.cost_coverage < 30
        ? String(seg.label).replace(/（人均[^）]*）/, '（规模档推定，无人均实证）')
        : String(seg.label))
    : (() => {
        const f = segLabel(seg.key)
        return typeof seg.cost_coverage === 'number' && seg.cost_coverage < 30
          ? f.replace(/（人均[^）]*）/, '（规模档推定，无人均实证）')
          : f
      })()
  if (typeof seg.cost_coverage === 'number' && seg.cost_coverage < 30) {
    return full.replace(/（人均[^）]*）/, '（规模档推定，无人均实证）')
  }
  return full
}
const segLabel = (key) => {
  const parts = String(key).split('_')
  const scale = parts.length > 1 ? parts[parts.length - 1] : ''
  const cuisine = parts.length > 1 ? parts.slice(0, -1).join('_') : parts[0]
  const c = CUISINE_LABEL[cuisine] ?? cuisine
  const s = SCALE_LABEL[scale]
  return s ? `${c} · ${s}` : (CUISINE_LABEL[key] ?? key)
}

/** 一句话结论：专业表述 + 人话 */
function verdict(data) {
  const inner = data.rings?.[0] ?? {}
  // 圈内同段竞品数（v2026-12-16）：inner.inside 是等时圈内【全品类】POI 数，
  // 不能拿来判「同段竞品密度」。旧版把 59 个全品类 POI 说成「同段竞品很多」，
  // 实测该点 iso 内同段仅 19 家。优先用引擎新字段 inside_same_type；
  // 老 probe 没有该字段时退回 same_type_count（全扫描范围同段），并在文案里不称「圈内」。
  const sameInRing = Number(inner.inside_same_type)
  const hasSameInRing = Number.isFinite(sameInRing)
  const count = hasSameInRing ? sameInRing : Number(inner.inside ?? 0)
  const scopeLabel = hasSameInRing ? `${inner.label ?? '内圈'}内同段` : `${inner.label ?? '内圈'}内全部品类`
  const sameType = data.dedupe?.same_type_count ?? data.dedupe?.effective ?? 0
  const otherType = data.dedupe?.other_type_count ?? 0
  const nearest = inner.nearest?.[0]
  // 圈层密度分级：标签自带白话，非行业读者也能读懂「红海」是什么意思
  const level = count > 30 ? '查到的同段竞品很多 —— 客群重叠概率高'
    : count >= 11 ? '查到的竞品偏多 —— 可对照本批其他片区'
      : count >= 4 ? '查到的竞品数量中等 —— 有对手，但不密集'
        : '查到的同段竞品偏少 —— 仅凭 POI 数量判断不了需求'
  const plain = count > 30
    ? '密度高时客群重叠概率上升，建议现场核实'
    : count >= 11
      ? '可对照本批其他片区的竞品密度再看'
      : count >= 4
        ? '建议结合现场客流判断'
        : 'POI 数量少不等于没需求，也不代表机会大小；建议现场核实'
  const line = `${scopeLabel} ${count} 家（${level}）`
    + `${nearest ? `，最近一家 ${nearest.distance_m} 米（距离越近，客群重叠概率越高）` : ''}`
    + `——${plain}。`
  // 补一句口径说明：圈内全品类 POI 与同段数不是一回事，两个数并列给读者看。
  const totalInRing = Number(inner.inside ?? 0)
  const splitParts = []
  if (sameType + otherType > 0) {
    splitParts.push(`全扫描范围内同段直接竞品 ${sameType} 家、异段 ${otherType} 家（协同或弱竞争）`)
  }
  if (hasSameInRing && Number.isFinite(totalInRing) && totalInRing !== sameInRing) {
    splitParts.push(`${inner.label ?? '内圈'}内全部品类 POI ${totalInRing} 家，其中同段 ${sameInRing} 家`)
  }
  const split = splitParts.length
    ? `${splitParts.join('；')}。上句 ${count} 家为${hasSameInRing ? `${inner.label ?? '内圈'}内同段` : `${inner.label ?? '内圈'}圈内`}数量，与全扫描范围不同，不要相加。`
    : ''
  return { line, split, level }
}

function populationBlock(data) {
  const pop = data.population
  if (!pop || !pop.rings) {
    const sk = data.population_skip
    if (!sk) return []
    return ['### 人口核对（本次未执行）', '',
      `> ⚠️ 原因：${sk.reason}`,
      `> 补齐：\`${sk.fix}\``,
      '> 本次报告**缺少独立人口数据源**，上面的需求强度全部来自 POI 代理，请在结论里按「单源」看待。', '']
  }
  const cc = pop.cross_check
  const out = ['### 人口核对（独立数据源交叉验证）', '']
  out.push('> WorldPop 2020 常住人口栅格（约 93m），已从 GCJ-02 转 WGS84 后采样，偏移 ' +
    String(pop.crs_shift_m ?? '—') + 'm。该指标测「常住人口」，与上面的 POI 代理（测商务活跃度）**不是一回事**，两者要分开看。', '')
  out.push('| 圈层 | 常住人口 | 密度 |', '| --- | --- | --- |')
  for (const r of ['500', '1000', '3000']) {
    const x = pop.rings[r]
    if (x && x.in_raster !== false) {
      out.push(`| ${r}m | ${(x.population ?? 0).toLocaleString()} 人 | ${(x.density_per_km2 ?? 0).toLocaleString()} 人/km² |`)
    }
  }
  out.push('')
  if (cc) {
    out.push(`**交叉判定：${cc.verdict}**（WorldPop 人口${cc.worldpop_level} × POI 代理强度${cc.proxy_level ?? '未提供'}）`, '')
    if (cc.interpretation) out.push(`> ${cc.interpretation}`, '')
  }
  return out
}

function populationHtml(data) {
  const pop = data.population
  if (!pop || !pop.rings) {
    const sk = data.population_skip
    if (!sk) return ''
    return `<h3 id="sec-pop">人口核对（本次未执行）</h3>
<p class="tip tip-warn">⚠️ <b>原因</b>：${esc(sk.reason)}<br><b>补齐</b>：<code>${esc(sk.fix)}</code><br>本次报告<b>缺少独立人口数据源</b>，上面的需求强度全部来自 POI 代理，请在结论里按「单源」看待。</p>`
  }
  const cc = pop.cross_check
  const rows = ['500', '1000', '3000'].map((r) => {
    const x = pop.rings[r]
    if (!x || x.in_raster === false) return ''
    return `<tr><td>${r}m</td><td>${(x.population ?? 0).toLocaleString()} 人</td><td>${(x.density_per_km2 ?? 0).toLocaleString()} 人/km²</td></tr>`
  }).join('')
  if (!rows) return ''
  const verdict = cc
    ? `<p class="concl">交叉判定：${esc(cc.verdict)}（WorldPop 人口${esc(cc.worldpop_level)} × POI 代理强度${esc(String(cc.proxy_level ?? '未提供'))}）${cc.interpretation ? '<br><span style="font-size:13px;color:var(--ink2)">' + esc(cc.interpretation) + '</span>' : ''}</p>`
    : ''
  return `<h3 id="sec-pop">人口核对（独立数据源交叉验证）</h3>
<p class="ttline"><span class="tt" tabindex="0">人口栅格口径<span class="tt-body">WorldPop 2020 常住人口栅格（约 93m），已从 GCJ-02 转 WGS84 后采样，偏移 ${esc(String(pop.crs_shift_m ?? '—'))}m。该指标测「常住人口」，与上面的 POI 代理（测商务活跃度）<b>不是一回事</b>，两者要分开看。</span></span></p>
<table><tr><th>圈层</th><th>常住人口</th><th>密度</th></tr>${rows}</table>${verdict}`
}

function demandSection(data) {
  const d = data.demand
  if (d && d.demand_score) {
    const p = d.proxies ?? {}
    // 密度分母必须写明实际半径：demand.inner_radius_m 与报告的「步行10分圈」不是同一个圈
    const innerR = d.inner_radius_m
    const innerLabel = typeof innerR === 'number' && innerR > 0
      ? `${innerR}m 圆（≈${(Math.PI * (innerR / 1000) ** 2).toFixed(2)} km²）`
      : '圈内面积'
    const out = ['## 4. 需求侧代理指标', '']
    out.push(`> 数据源：高德 POI 自动采集（${d.captured_at ?? '—'}）｜扫描半径 ${d.radius_m ?? '—'}m。**以下全部为代理指标，不是实测人口。**`, '')
    out.push('| 指标 | 值 | 怎么来的 |', '| --- | --- | --- |')
    out.push(`| 住宅密度 | ${p.residential_density_per_km2 ?? '—'} 个/km² | 住宅区 POI 数 ÷ 扫描面积 |`)
    out.push(`| 职住比 | ${p.job_housing_ratio ?? '—'} | 写字楼 POI ÷ 住宅区 POI（>1 偏就业型，<1 偏居住型）—— 这个数告诉你周围上班的人多还是住家的人多：上班的多－工作日午市好做；住家的多－晚市和周末好做 |`)
    out.push(`| 配套成熟度 | ${p.amenity_count ?? '—'} | 购物中心 + 学校 + 地铁站 数量 |`)
    out.push(`| 咖啡密度 | ${p.coffee_density_per_km2 ?? '—'} 个/km² | 精品咖啡品牌 POI ÷ ${innerLabel}（消费力代理） |`)
    out.push(`| 银行密度 | ${p.bank_density_per_km2 ?? '—'} 个/km² | 银行网点 POI ÷ ${innerLabel}（商务活动代理） |`)
    out.push(`| 高端餐饮密度 | ${p.premium_dining_density_per_km2 ?? '—'} 个/km² | 连锁高端餐饮 POI ÷ ${innerLabel} |`)
    if (d.nearest?.metro) out.push(`| 最近地铁 | ${d.nearest.metro.name} ${d.nearest.metro.distance_m}m | 高德最近站点检索 |`)
    if (d.density_basis && typeof d.density_basis === 'object') {
      const basis = Object.entries(d.density_basis).map(([k, v]) => `${k}：${v}`).join('；')
      out.push('')
      out.push(`> **统计半径（分母口径）**：${basis}。表内各指标半径不同，横向比较前先看这一行。`)
    }
    out.push('')
    const s = d.demand_score
    out.push(`**综合需求强度：${s.score}/100**（数据完整度 ${Math.round((d.data_completeness ?? 0) * 100)}%，置信度 ${d.confidence ?? '—'}）`, '')
    out.push(...populationBlock(data))
    if (Array.isArray(d.missing) && d.missing.length > 0) {
      out.push('缺失项（不影响上述结论，但需补）：', '')
      for (const x of d.missing) out.push(`- ${x}`)
      out.push('')
    }
    if (d.proxy_caveat && typeof d.proxy_caveat === 'object') {
      out.push('> **代理指标的已知偏差（读结论前必看）**：')
      for (const [k, v] of Object.entries(d.proxy_caveat)) out.push(`> - ${k}：${v}`)
      out.push('')
    }
    return out
  }

  // 没有代理数据时：先把「缺什么 + 怎么补」说在前面，再给已有的人口核对
  const p = undefined
  const out = ['## 4. 需求侧代理指标', '']

  out.push('> ⚠️ **本段 POI 代理指标未计算**：本点位尚未跑需求侧采集，下面只有独立人口源。', '')
  out.push('补齐方式：在开发工作区运行', '')
  out.push('```')
  out.push('python scripts/demand-fetch.py "地址" --radius 3000 --out survey/demand/<store_id>.json')
  out.push('```')
  out.push('')
  out.push(...populationBlock(data))
  out.push('_**禁止用竞品数量反推人口规模**——那是自我循环。_', '')
  return out
}

// ── 客群结构推断（估算 · 仅供参考）──
// 只把第 4 节的需求侧代理指标翻译成口语化的客群结构描述；不是实测画像，
// 不提供「人口档位 / 潮汐 T 值 / 客群画像」这类本包不输出、也未经授权的判据。
function inferCustomer(data) {
  const d = data.demand
  if (!d || !d.demand_score) return null
  const p = d.proxies ?? {}
  const jh = Number(p.job_housing_ratio)
  const coffee = Number(p.coffee_density_per_km2)
  const prem = Number(p.premium_dining_density_per_km2)
  const bank = Number(p.bank_density_per_km2)
  const res = Number(p.residential_density_per_km2)
  const amenity = p.amenity_count
  const score = d.demand_score?.score
  const comp = Math.round((d.data_completeness ?? 0) * 100)
  const fmt = (v) => Number.isFinite(Number(v)) ? String(Number(v)) : '—'
  let mainType, timeHint
  if (Number.isFinite(jh)) {
    if (jh > 1.15) { mainType = '就业主导型（周围上班的人明显多于住家的人）'; timeHint = '工作日午市、工作日晚市是主力，纯周末相对弱' }
    else if (jh < 0.85) { mainType = '居住主导型（周围住家的人多于上班的人）'; timeHint = '晚市与周末是主力，工作日午市偏弱' }
    else { mainType = '混合均衡型（上班与住家的人大致相当）'; timeHint = '工作日与周末都有客，全天相对均衡' }
  } else { mainType = '职住比缺失，主客群类型暂无法判断'; timeHint = '需现场观察工作日／周末客流差异' }
  const has = (v) => Number.isFinite(v) && v > 0
  let tier
  if (has(coffee) && has(prem) && has(bank)) tier = '中高消费客群聚集'
  else if (has(coffee) && has(prem)) tier = '中高消费客群有一定聚集'
  else if (has(res) && !has(prem)) tier = '更偏大众／社区消费客群'
  else tier = '消费档次暂无法从代理指标判断'
  const pop = data.population?.rings?.['3000']
  const popTxt = (pop && pop.in_raster !== false)
    ? `${(pop.population / 10000).toFixed(1)} 万人（WorldPop 2020 常住人口栅格，是常住人口，不是客流）`
    : '常住人口未采样'
  const scoreTxt = Number.isFinite(score) ? `${score}/100（数据完整度 ${comp}%）` : '未给分'
  return {
    jhTxt: fmt(jh), coffeeTxt: fmt(coffee), premTxt: fmt(prem), bankTxt: fmt(bank),
    amenityTxt: fmt(amenity), mainType, timeHint, tier, popTxt, scoreTxt,
  }
}

function customerInference(data) {
  const inf = inferCustomer(data)
  if (!inf) {
    return ['### 客群结构推断（估算 · 仅供参考）', '',
      '> ⚠️ 本段依赖第 4 节「需求侧代理指标」，本点位尚未计算，无法生成客群结构推断。', '',
      '> 补齐方式：在开发工作区运行', '> ```',
      '> python scripts/demand-fetch.py "地址" --radius 3000 --out survey/demand/<store_id>.json', '> ```', '']
  }
  const { jhTxt, coffeeTxt, premTxt, bankTxt, amenityTxt, mainType, timeHint, tier, popTxt, scoreTxt } = inf
  const out = ['### 客群结构推断（估算 · 仅供参考）', '']
  out.push('> 本段是**推断**而非实测画像：仅把第 4 节的代理指标，翻译成「这附近大概率是什么人」的口语化描述，'
    + '帮你判断品类与营业时段是否对路。**这不构成本包的客群画像**，更不替你作经营决策。', '')
  out.push('**推断结论（估算 · 仅供参考）**：', '')
  out.push(`- **主客群类型**：${mainType}。职住比 ${jhTxt}，${timeHint}。`)
  out.push(`- **消费档次**：${tier}（依据：咖啡密度 ${coffeeTxt}、高端餐饮密度 ${premTxt}、银行密度 ${bankTxt} 个/km²）。`)
  out.push(`- **客群规模量级**：周边 3000m 约 ${popTxt}；综合需求强度 ${scoreTxt}。`)
  out.push(`- **配套带动**：购物中心、学校、地铁站合计 ${amenityTxt} 个，反映周边配套成熟度，可带来家庭、学生、通勤等混合到访客流。`)
  out.push('')
  out.push('> **依据**：高德 POI 代理指标（职住比、各类密度）＋ WorldPop 常住人口栅格。代理指标不等于实测，详见第 7 节《哪些数是估算》。', '')
  out.push('> **边界**：本段是数字翻译，不是现场观察。对路与否，请结合实地客流、竞品实际生意、周边人群访谈判断；'
    + '本包不输出、也未经授权给出「人口档位 / 潮汐 T 值 / 客群画像」这类判据。', '')
  return out
}

function customerInferenceHtml(data) {
  const inf = inferCustomer(data)
  if (!inf) {
    return `<h3 id="sec-crowd">客群结构推断（估算 · 仅供参考）</h3>
<p class="tip tip-warn">⚠️ 本段依赖第 4 节「需求侧代理指标」，本点位尚未计算，无法生成客群结构推断。<br>补齐方式：在开发工作区运行 <code>python scripts/demand-fetch.py "地址" --radius 3000 --out survey/demand/&lt;store_id&gt;.json</code></p>`
  }
  const { jhTxt, coffeeTxt, premTxt, bankTxt, amenityTxt, mainType, timeHint, tier, popTxt, scoreTxt } = inf
  return `<h3 id="sec-crowd">客群结构推断（估算 · 仅供参考）</h3>
<div class="qblock">
<p><b>主客群类型</b>：${esc(mainType)}。职住比 ${esc(jhTxt)}，${esc(timeHint)}。</p>
<p><b>消费档次</b>：${esc(tier)}（依据咖啡密度 ${esc(coffeeTxt)}、高端餐饮密度 ${esc(premTxt)}、银行密度 ${esc(bankTxt)} 个/km²）。</p>
<p><b>客群规模量级</b>：周边 3000m 约 ${esc(popTxt)}；综合需求强度 ${esc(scoreTxt)}。</p>
<p><b>配套带动</b>：购物中心、学校、地铁站合计 ${esc(amenityTxt)} 个，反映周边配套成熟度，可带来家庭、学生、通勤等混合到访客流。</p>
</div>
<p class="ttline"><span class="tt" tabindex="0">本段的性质、依据与边界<span class="tt-body"><b>性质</b>：本段是<b>推断</b>而非实测画像——仅把第 4 节的代理指标，翻译成「这附近大概率是什么人」的口语化描述，帮你判断品类与营业时段是否对路。<b>这不构成本包的客群画像</b>，更不替你作经营决策。<br><br><b>依据</b>：高德 POI 代理指标（职住比、各类密度）＋ WorldPop 常住人口栅格。代理指标不等于实测。<br><br><b>边界</b>：本段是数字翻译，不是现场观察。对路与否请结合实地客流、竞品实际生意、周边人群访谈判断；本包不输出、也未经授权给出「人口档位 / 潮汐 T 值 / 客群画像」这类判据。</span></span></p>`
}

function vetoSection(md) {
  const v = md.veto
  if (!v) {
    return [
      '## 5. 场地核查（本段未执行）', '',
      '> 未提供调研表，**消防/排烟/电量/燃气/层高/门宽 等硬性条件未核查**。',
      '> 这不是「没问题」，是「还没查」。',
      '',
      '补齐：复制 `survey/_template.csv` 填好，跑 ',
      '',
      '```',
      'node tools/run-site.mjs --profile=<档案> --address="<地址>" --survey=survey/<你的表>.csv',
      '```',
      '',
    ]
  }
  const out = ['## 5. 场地核查（提醒，非否决）', '']
  // 全 0 不代表「没问题」，只代表「规则没触发」——必须写清楚，禁止让人误读为已核查通过
  const allZero = v.hard_reasons.length === 0 && v.major_risks.length === 0
    && v.missing_fields.length === 0
  out.push(`- 规则来源：${v.rule_source === 'custom' ? '用户自定义' : '内置示例'}（${v.rule_version}）`)
  out.push(
    `- 核查结果：**硬伤 ${v.hard_reasons.length} 项** ｜ 风险 ${v.major_risks.length} 项 ｜ **待核实字段 ${v.missing_fields.length} 项**`,
  )
  out.push('')
  out.push('> 本段是**备忘录，不是裁决**：缺什么就补什么，签约前补齐即可。系统只陈述事实，不输出任何结论性判词——证照与合规由承租方办理，业务链条自己会卡。')
  if (allZero) {
    out.push('> ⚠️ **全部为 0 不等于「核查通过」**：只是内置规则没有一条被触发。')
    out.push('> 消防、排烟、电量、燃气、层高、门宽、产权、环评这些**必须现场看过**，本表没填就不会出现在上面。')
  }
  out.push('')
  for (const h of v.hard_reasons) out.push(`  - ${h.rule_id} ${h.rule_desc}｜字段 ${h.field_key}｜依据：${h.data_basis}`)
  if (v.major_risks.length > 0) {
    out.push(`- 重大风险：${v.major_risks.length} 项`)
    for (const r of v.major_risks) out.push(`  - ${r.rule_id} ${r.rule_desc}｜${r.field_key}｜依据：${r.data_basis}`)
  }
  if (v.missing_fields.length > 0) {
    out.push(`- 缺失字段：${v.missing_fields.length} 项（${v.missing_fields.map((m) => m.field_key).join('、')}）`)
  }
  out.push('')
  return out
}

/**
 * 截流阈值 —— 必须与 src/site-tools.ts 的 INTERCEPT_THRESHOLDS 保持一致。
 * report 层从 data.rings[].{nearest,top} 复算，是为了让历史 probe.json 也能出这条结论，
 * 不依赖重新跑采集。改动任一侧，另一侧必须同步。
 */
export const INTERCEPT = Object.freeze({
  heavy_distance_m: 300,
  light_distance_m: 800,
  heavy_top1_share_pct: 30,
  light_top1_share_pct: 15,
  heavy_top3_share_pct: 60,
  light_top3_share_pct: 40,
})

/** 三档截流定级：距离与份额任一触发即升级，理由逐条返回。 */
function gradeInterception(distanceM, top1Pct, top3Pct) {
  const reasons = []
  const heavy = []
  if (distanceM < INTERCEPT.heavy_distance_m) heavy.push(`最近竞品 ${distanceM}m < ${INTERCEPT.heavy_distance_m}m（贴脸）`)
  if (top1Pct >= INTERCEPT.heavy_top1_share_pct) heavy.push(`Top1 占 ${top1Pct}% ≥ ${INTERCEPT.heavy_top1_share_pct}%（单一强势玩家）`)
  if (top3Pct >= INTERCEPT.heavy_top3_share_pct) heavy.push(`Top3 合计 ${top3Pct}% ≥ ${INTERCEPT.heavy_top3_share_pct}%（头部包围）`)
  if (heavy.length > 0) return { level: 'heavy', label: '重度截流', reasons: heavy }

  const light = []
  if (distanceM < INTERCEPT.light_distance_m) light.push(`最近竞品 ${distanceM}m < ${INTERCEPT.light_distance_m}m（同街竞争）`)
  if (top1Pct >= INTERCEPT.light_top1_share_pct) light.push(`Top1 占 ${top1Pct}% ≥ ${INTERCEPT.light_top1_share_pct}%（有强势玩家但未垄断）`)
  if (top3Pct >= INTERCEPT.light_top3_share_pct) light.push(`Top3 合计 ${top3Pct}% ≥ ${INTERCEPT.light_top3_share_pct}%（头部集中）`)
  if (light.length > 0) return { level: 'light', label: '轻度分流', reasons: light }

  return { level: 'none', label: '无截流', reasons: ['竞品距离与份额均未触发截流阈值（竞争分散）'] }
}

/** 从内圈结果复算竞争格局；无竞品时返回 null。 */
function competitionOf(ring) {
  const nearest = Array.isArray(ring?.nearest) && ring.nearest.length > 0 ? ring.nearest[0] : null
  if (!nearest) return null
  const top = Array.isArray(ring?.top) ? ring.top : []
  const top1 = top[0] ?? { name: '', share_pct: 0 }
  const top3Pct = Number(top.slice(0, 3).reduce((sum, t) => sum + (t.share_pct ?? 0), 0).toFixed(1))
  const graded = gradeInterception(nearest.distance_m, top1.share_pct ?? 0, top3Pct)
  return {
    ...graded,
    nearestName: nearest.name,
    nearestM: nearest.distance_m,
    top1Name: top1.name,
    top1Pct: top1.share_pct ?? 0,
    top3Pct,
    centerCell: nearest.name,
    centerCellShare: top1.share_pct ?? 0,
  }
}

function financeSection(md) {
  const f = md.finance
  if (!f) {
    return [
      '## 6. 财务测算（本段未执行）', '',
      '> 未提供财务参数，**回本周期 / 极限租金 / 租期现金流 / 敏感度 全部未计算**。',
      '> 选址的核心结论离不开这几个数——缺了它们，本报告只能回答「周边有多少对手」，回答不了「这个价能不能租」。',
      '',
      '需要 6 个数：`daily_revenue` `gross_margin` `monthly_rent` `monthly_labor` `monthly_other_fixed` `initial_investment`',
      '',
      '补齐：复制 `survey/_template.csv` 填好，跑 ',
      '',
      '```',
      'node tools/run-site.mjs --profile=<档案> --address="<地址>" --survey=survey/<你的表>.csv',
      '```',
      '',
    ]
  }
  const out = ['## 6. 财务测算', '']
  const sc = f.per_scenario ?? {}
  const order = ['base', 'pessimistic', 'optimistic'].filter((k) => sc[k])
  const label = { base: '基准', pessimistic: '保守', optimistic: '乐观' }
  const metric = {
    revenue: '月营业额（元）',
    net_profit: '月净利·会计口径（元） —— 扣掉装修设备折旧后的账面利润',
    monthly_cash_flow: '月现金净流（元） —— 实际进账的钱，不扣折旧',
    roi: '年化 ROI —— 一年赚的钱 ÷ 投进去的钱',
    breakeven_revenue_daily: '每日最低业绩（元，估算） —— 一天至少卖这么多才不亏',
    payback_static_months: '回本·现金口径（月） —— 按实进账算，多久把本钱挣回来',
    accounting_payback_months: '回本·会计口径（月） —— 把折旧摊进去算，账面多久回本（更保守）',
    max_rent_breakeven: '极限租金·保本（元/月） —— 租金涨到这个数就刚好不赚不亏',
    max_rent_target: '极限租金·基准回本（元/月） —— 租金到顶到多少，仍能在基准月数内回本',
    max_rent_ratio: '极限租金占营业额 —— 租金吃掉营业额几成',
  }
  // 只渲染标量指标；payback_verdict 这类对象字段单独成表，不能塞进三档表里显示「—」
  const keys = order.length > 0
    ? Object.keys(sc[order[0]] ?? {}).filter((k) => {
      const v = (sc[order[0]] ?? {})[k]
      return typeof v === 'number' || typeof v === 'string'
    })
    : []
  if (keys.length > 0) {
    // 三档情景参数必须披露：否则保守/乐观两档的保本额与极限租金无法按公式复算
    {
      const sf = f.scenario_factors
      if (sf) {
        out.push('**三档情景参数（报告据此可复算每一档）**', '')
        out.push('| 情景 | 营收乘数 | 成本乘数 | 说明 |', '| --- | --- | --- | --- |')
        for (const k of ['base', 'pessimistic', 'optimistic']) {
          const f = sf[k]
          if (!f) continue
          const note = k === 'base' ? '用户给定值直接测算'
            : k === 'pessimistic' ? '营收下调、成本上调（压力测算）'
              : '营收上调、成本下调（乐观假设）'
          out.push(`| ${f.label} | ×${f.revenue} | ×${f.cost} | ${note} |`)
        }
        out.push('')
        out.push('> 保本日营业额 = 固定成本 × 成本乘数 ÷ (毛利率 − 税费率) ÷ 30；三档保本额因此**不相同**，差异全部来自成本乘数。', '')
      }
    }
    // E3：params 基准回本（粤菜 36 月）与基准库的高端中餐中位（108.7，区间 90.7~131.1）差 3.0 倍，必须并列披露。
// 基准值一律从 probe.json 的 benchmark 节点取，禁止硬编码——51.7 那个数当时无法从交付物回溯，已删
    {
      const tgt = (f.rent_ceiling ?? {}).target_payback_months ?? (f.space_model ?? {}).target_payback_months
      // 基准值一律从 probe.json 取，禁止硬编码：payback_median/min/max 已在 benchmark 节点里
      const bmk = md.benchmark ?? {}
      // base_error 业态的 payback_median 为 0（引擎已过滤）——0 不是有效中位，按 null 处理
      const bmMed = typeof bmk.payback_median === 'number' && bmk.payback_median > 0 ? bmk.payback_median : null
      const bmMin = typeof bmk.payback_min === 'number' ? bmk.payback_min : null
      const bmMax = typeof bmk.payback_max === 'number' ? bmk.payback_max : null
      const ratioTxt = (bmMed !== null && tgt > 0) ? (tgt / bmMed).toFixed(2) : '—'
      // 没有基准回本中位就不摆「两套标尺」：否则印出「null 个月」还要下「偏紧」的结论
      if (typeof tgt === 'number' && tgt > 0 && bmMed !== null) {
        // v2.10.73：业态名不再硬编码「高端中餐酒楼」（曾出现「火锅报告引用中餐酒楼基准」）；
        // 「差 0.6 倍」语义含糊（10.8/19），改成「目标是中位的 X 倍、比常态多要 Y%」。
        const extraPct = Math.round((tgt / bmMed - 1) * 100)
        out.push(`> 📐 **两套标尺**：本报告用的「基准回本 ${tgt} 个月」来自业态参数库（行业实际观测中位）；`
          + `行业基准库里「**${bmk.matched_format ?? '该业态'}**」的 ${benchScale().cities} 城回本中位是 **${bmMed} 个月**`
          + (bmMin !== null && bmMax !== null ? `（区间 ${bmMin}~${bmMax}，${benchScale().cities} 城估算值）` : '（${benchScale().cities} 城估算值）')
          + `。目标是中位的 **${ratioTxt} 倍**（比行业常态多要 **${extraPct}%** 的月数）`
          + `——**${tgt} 个月不是行业常态，是偏紧的要求**。`, '')
      }
    }
    out.push(`| 指标（基准＝常规经营预期） | ${order.map((k) => label[k]).join(' | ')} |`)
    out.push(`| --- | ${order.map(() => '---').join(' | ')} |`)
    for (const key of keys) {
      out.push(`| ${metric[key] ?? key} | ${order.map((k) => {
        const v = sc[k]?.[key]
        if (key === 'roi' && typeof v === 'number') return `${(v * 100).toFixed(1)}%`
        if (key === 'max_rent_ratio' && typeof v === 'number') return `${(v * 100).toFixed(1)}%`
        if ((key === 'payback_static_months' || key === 'accounting_payback_months') && typeof v === 'number') return v > 0 ? `${v}` : '无法回本'
        // -1 是引擎内部约定「这个数不存在」：保本点不存在（毛利率 ≤ 税率时，
        // 每卖一元反而亏钱，固定成本永远收不回）。不能直接印成 -1，
        // 用户看到的 -1 完全无法理解；换成结论式表述。
        if (key === 'breakeven_revenue_daily' && typeof v === 'number') return v > 0 ? num(v) : '无法保本'
        return num(v)
      }).join(' | ')} |`)
    }
    out.push('')
  }
  const ceiling = f.rent_ceiling
  if (ceiling) {
    out.push(`**极限租金反推（${scenLabel(ceiling.scenario)}档｜基准回本 ${ceiling.target_payback_months} 个月）**`, '')
    out.push('| 项 | 值 |', '| --- | --- |')
    out.push(`| 净利=0 时的租金上限 | ${num(ceiling.rent_ceiling_breakeven)} 元/月 |`)
    out.push(`| 基准回本时的租金上限 | ${num(ceiling.rent_ceiling_at_target)} 元/月 |`)
    out.push(`| 当前租金 | ${num(ceiling.current_rent)} 元/月 |`)
    out.push(`| 按目标口径需降 | ${ceiling.above_ceiling_at_target > 0 ? `${num(ceiling.above_ceiling_at_target)} 元/月` : `无需降（空间 ${num(Math.abs(ceiling.above_ceiling_at_target))} 元/月）`} |`)
    out.push(`| 当前租金 vs 保本租金上限 | 当前 ${num(ceiling.current_rent)} 元/月，上限 ${num(ceiling.rent_ceiling_breakeven)} 元/月${ceiling.above_ceiling_at_breakeven > 0 ? `，**超出 ${num(ceiling.above_ceiling_at_breakeven)} 元/月 → 按现租金签订本项目为亏损**` : `，**距上限还有 ${num(Math.abs(ceiling.above_ceiling_at_breakeven))} 元/月空间**`} |`)
    out.push('')
    if (typeof ceiling.above_ceiling_at_breakeven === 'number' && ceiling.above_ceiling_at_breakeven > 0) {
      out.push('> 当前租金已高于保本上限：按现租金签订，项目本身为亏损。')
      out.push('')
    } else if (typeof ceiling.above_ceiling_at_target === 'number' && ceiling.above_ceiling_at_target > 0) {
      out.push('> 当前租金在保本线以内，但回本慢于目标周期；压价空间见上表。')
      out.push('')
    }
  }

  // ── 回本周期判读（餐饮重资产大店民间实操标尺）──
  {
    const b = sc.base ?? {}
    const pv = b.payback_verdict
    const pvc = b.payback_verdict_cash
    // TS 引擎会预计算 payback_verdict；Python 侧不产出这个字段。
    // 缺失时不能整段静默跳过——读者会以为报告漏了内容。照常展示回本月数，
    // 判读标签则说明需要引擎输出，避免拿渲染层的猜测冒充引擎结论。
    if (pv || b.accounting_payback_months !== undefined) {
      out.push('**回本周期参考标尺（估算 · 仅供参考）**', '')
      out.push('| 项 | 值 |', '| --- | --- |')
      // 无法回本时不再重复「⛔ 无法回本」，也不说「要这么多月」——那时根本没这个月数
      const acctOk = Number(b.accounting_payback_months) > 0
      const cashOk = Number(b.payback_static_months) > 0
      // 判读标签缺失时只说明「不给档位结论」，不要连「只列月数」一起说——
      // 当月数本身是「无法回本」时，这个说法不成立。
      const noVerdictNote = '（判读标签需引擎输出，当前数据源未提供，故不给出档位结论）'
      const pvNote = pv
        ? (acctOk ? `${pv.label} —— ${pv.note ?? ''}` : `${pv.note ?? '现金流或净利为负，回本周期不存在'}`)
        : (acctOk ? noVerdictNote : '现金流或净利为负，回本周期不存在')
      out.push(`| 会计口径回本（基准档） | **${acctOk ? num(b.accounting_payback_months) + ' 个月' : '无法回本'}** → ${pvNote} |`)
      if (pvc || cashOk) {
        const pvcNote = pvc
          ? (cashOk ? `${pvc.label} —— ${pvc.note ?? ''}` : `${pvc.note ?? '月现金流为负，回本周期不存在'}`)
          : (cashOk ? noVerdictNote : '月现金流为负，回本周期不存在')
        out.push(`| 现金流口径回本（基准档） | **${cashOk ? num(b.payback_static_months) + ' 个月' : '无法回本'}** → ${pvcNote} |`)
      }
      if (!pv && !pvc) {
        out.push('', '> 注：本段判读标签由引擎预计算。当前数据源（Python 侧）不产出该字段，故只列月数、不给出档位结论。', '')
      }
      // 两个口径可能落在不同档位（现金流永远比会计口径短），只印一句会被读成自相矛盾。
      // 做法：口径相同时只印一句；不同时分别标明口径，并补一句为什么两个数不一样。
      if (pv && pvc && pvc.level !== pv.level) {
        out.push(`| 判读依据 | 会计口径：${pv.note}｜现金流口径：${pvc.note} |`)
        out.push(`| 为什么两个数不一样 | 现金流不扣装修摊销，所以永远比会计口径短。两个口径都落在「多久回本」的不同档位时，说明这门生意对「投入是否计入折旧」很敏感：装修投入越大，两个数的差距越大 |`)
      } else if (pv) {
        out.push(`| 判读依据 | ${pv.note} |`)
      }
      out.push('')
      out.push('> **行业实操标尺**（装修投入几百万的重资产大店） —— 这个标尺回答「多久回本算正常」：')
      out.push('> · **24–36 个月（2–3 年）＝ 优秀门店**　· **≤48 个月（4 年）＝ 可勉强接受的上限**')
      out.push('> · 49–60 个月＝风险偏高　· 61–84 个月（5–7 年）＝风险极高　· **>84 个月（7–8 年）＝按经验标尺明显偏长（估算）**')
      out.push('> 这是经验标尺，只用来给算出来的回本月数贴标签，不反过来影响测算结果。', '')
    }
  }

  const rec = f.recommendation
  if (rec) {
    const verdict = { healthy: '健康', watch: '偏高', breach: '高于内置经验阈值' }[rec.rent_ratio_verdict] ?? rec.rent_ratio_verdict
    out.push('**参考测算值（估算 · 仅供参考）**', '')
    out.push('> 边界：以下数字随输入变化，敏感度中标「会翻转」的参数需先实测；'
      + '**不是出价建议**，谈多少由你决定。', '')
      out.push('> 取值方式：**谈判锚点取基准档**。保守档不参与取锚点，'
        + '它只是压力测试下的下限，单独列出供风险参考——'
        + '拿压力测试值出价等于按最坏情况要价，谈不成。', '')
    out.push('| 项 | 值 |', '| --- | --- |')
    if (rec.anchor_unreachable) {
      out.push(`| 谈判锚点 | **不可达**（即便零租金，${scenLabel(rec.based_on_scenario)}档也达不到基准回本） |`)
    } else {
      out.push(`| 谈判锚点 | ${num(rec.target_rent)} 元/月（取自${scenLabel(rec.based_on_scenario)}档） |`)
    }
    out.push(`| 保本红线 | ${num(rec.ceiling_rent)} 元/月 |`)
    // 压力测试下限：保守档（营收↓15% 且 成本↑5%）两条线，只作风险提示，不作谈判出价
    if (typeof rec.target_rent_conservative === 'number') {
      out.push(`| 压力下限（保守档） | 锚点 ${num(rec.target_rent_conservative)} 元/月`
        + ` ｜ 保本 ${num(rec.ceiling_rent_conservative)} 元/月 — 「营收降 15% 且成本涨 5%」时的最坏情况，**不作为谈判出价** |`)
    }
    // 锚点不可达时，「需降 X 元」会自相矛盾（锚点是负的，降多少都没用）
    out.push(rec.anchor_unreachable
      ? '| 距锚点 | **不适用**——锚点不可达，说明问题不在租金，而在营收/成本结构 |'
      : `| 距锚点 | ${rec.gap_to_target > 0 ? `需降 ${num(rec.gap_to_target)} 元/月` : `**无需降**，尚有余量 ${num(Math.abs(rec.gap_to_target))} 元/月`} |`)
    out.push(`| 当前租售比 | ${(rec.current_rent_ratio * 100).toFixed(1)}%（${rec.rent_ratio_label}健康线 ${(rec.rent_ratio_healthy_max * 100).toFixed(0)}%，警戒线 ${(rec.rent_ratio_warning_max * 100).toFixed(0)}%）→ **${verdict}** |`)
    out.push('')
    if (rec.rent_ratio_hint) {
      out.push(`> 租售比判读：${rec.rent_ratio_hint}`)
      out.push('')
    }
    out.push('> 锚点不是「砍到这个价就签」，而是「高于这个价，按常规经营预期就回不了本（压力下限另列，不是出价依据）」。')
    const _curRent = rec.target_rent + rec.gap_to_target
    const _gapPct = _curRent > 0 ? rec.gap_to_target / _curRent : 0
    if (_gapPct > 0.3) {
      out.push(`> 需降幅度达当前租金的 ${Math.round(_gapPct * 100)}%：这通常不是「租金贵」，而是这笔交易结构不成立——应重核人力与投入，或改谈免租期、装修补贴、保底+抽成。`)
    } else if (_gapPct < -0.3) {
      out.push(`> 当前租金低于承受上限 ${Math.round(Math.abs(_gapPct) * 100)}%：价格层面很宽松，谈判重点应转向免租期、递增条款与装修补贴，而不是继续压价。`)
    }
    out.push('')
  }

  const lm = f.lease_model
  if (lm) {
    const verdict = { healthy: '回本充分', tight: '回本偏晚', fail: '租期内收不回投资' }[lm.verdict] ?? lm.verdict
    out.push(`**租期现金流（${lm.term_years} 年合同）**`, '')
    out.push('| 项 | 值 |', '| --- | --- |')
    out.push(`| 租金年递增 | ${(lm.rent_escalation_pct * 100).toFixed(1)}% |`)
    out.push(`| 基准回本 | ${lm.suggested_target_payback_months} 个月（${lm.suggested_target_label}${lm.target_explicit ? '，本次调用方指定' : '，业态默认'}） |`)
    out.push(`| 容纳基准回本所需租期 | ≥${lm.required_term_years} 年（按**基准** ${lm.suggested_target_payback_months} 个月 × 2，含回本后等长赚钱期） |`)
    out.push(`| 翻新 | 每 ${lm.renovation_cycle_years} 年 ${num(lm.renovation_cost)} 元 |`)
    out.push(`| 租期内回本 | ${lm.payback_month > 0 ? `${lm.payback_month} 个月（${lm.payback_year} 年）` : '未回本'} → **${verdict}**（**现金流**口径，与上一行「目标口径」不同：目标 ${lm.suggested_target_payback_months} 个月，实际按当前收益是 ${lm.payback_month > 0 ? lm.payback_month + ' 个月' : '回不来'}） |`)
    out.push(`| 累计付租 | ${num(lm.total_rent_paid)} 元 |`)
    out.push(`| 累计翻新 | ${num(lm.total_renovation)} 元 |`)
    out.push(`| 期末累计现金 | ${num(lm.ending_cumulative)} 元 |`)
    out.push('')
    if (lm.term_warning) out.push(`> ⚠️ ${lm.term_warning}`)
    if (lm.term_capacity_warning) out.push(`> ⚠️ ${lm.term_capacity_warning}`)
    if (lm.target_payback_mismatch) out.push(`> ⚠️ ${lm.target_payback_note}`)
    if (lm.term_warning || lm.term_capacity_warning || lm.target_payback_mismatch) out.push('')
    out.push('| 年 | 月租金 | 年度现金净流 | 翻新 | 累计现金 |', '| --- | --- | --- | --- | --- |')
    for (const y of lm.yearly) {
      out.push(`| ${y.year} | ${num(y.rent_monthly)} | ${num(y.net_profit)} | ${y.renovation ? num(y.renovation) : '—'} | ${num(y.cumulative)} |`)
    }
    out.push('')
  }

  const sp = f.space_model
  if (sp) {
    if (sp.available) {
      out.push('**空间容量（面积 ↔ 营收对账）**', '')
      out.push('| 项 | 值 |', '| --- | --- |')
      // 面积口径链：建筑面积 → 套内 → 后厨 → 前厅。四个数分属两个口径，
      // 以前压成一行「建筑 / 厨房 / 营业」看着像加法，实际加不上（v2.10.67 修）。
      out.push(`| 面积口径链 | 建筑面积 ${num(sp.area_sqm)} ㎡ → 套内 ${num(sp.indoor_area_sqm)} ㎡（实用率 ${(sp.util_rate * 100).toFixed(1)}%）→ 后厨 ${num(sp.kitchen_area_sqm)} ㎡（占**套内** ${(sp.kitchen_ratio * 100).toFixed(0)}%，折全店 ${(sp.kitchen_area_sqm / sp.area_sqm * 100).toFixed(1)}%）→ 前厅（营业）${num(sp.operating_area_sqm)} ㎡ |`)
      out.push(`| 座位数 | ${sp.seats}（${sp.seat_source === 'derived' ? `按前厅每座 ${num(sp.seat_area_sqm)} ㎡ 推算` : sp.seat_source === 'input' ? '调用方提供' : '无法确定'}） |`)
      // 实用率是静默系数，必须提示它的来源与适用范围：默认 0.641 来自广州商场铺样本，
      // 街铺公摊小、实用率通常 0.80~0.90，照搬默认值会少算三成座位。
      out.push('| 实用率口径 | ' + `套内 ÷ 建筑面积 = ${(sp.util_rate * 100).toFixed(1)}%；默认值来自广州商场铺 12 个样本，`
        + '**街铺公摊小、实用率通常 0.80~0.90**，照搬默认值会少算座位，建议按实测产权/测绘面积填写')
      if (sp.turnover_per_day >= 0) {
        // 桌口径要「桌数 × 桌均人数」都有了才算得出来；缺了就整段不写，
        // 不能渲染成「— 桌 × — 人」——那看起来像算错。
        const tbl = Number(sp.tables) > 0 && Number(sp.table_size) > 0
          ? `｜ 桌口径 ${num(sp.turnover_tables_per_day)} 次/日（${num(sp.tables)} 桌 × ${num(sp.table_size)} 人）`
          : ''
        // 主表只留三个翻台数：座口径（本次实际）、保本、达标。
        // 「业态常规」不再并列出现——它是产能校验公式里的一个组成部分，
        // 不是与保本/达标并列的第三个指标（见下方「面积产能校验」行）。
        out.push(`| 翻台率 | 座口径 ${num(sp.turnover_per_day)} 次/日（一个座位一天被坐了几轮）${tbl} |`)
        out.push(sp.utilization_pct == null || sp.utilization_pct < 0
          ? `| 日均客流 | ${num(sp.daily_customers)} 人（按营业额 ÷ 客单价推算） |`
          : `| 日均客流 / 容量利用率 | ${num(sp.daily_customers)} 人 / ${sp.utilization_pct}%（分母：${sp.utilization_basis ?? '座位数 × 业态翻台上限'}；越接近上限说明营收已顶到座位容量） |`)
      }
      if (sp.implied_daily_revenue_normal > 0) {
        const ratioPct = (sp.revenue_vs_normal_ratio * 100).toFixed(1)
        const consistMark = sp.input_consistency === 'ok'
          ? ''
          : (sp.input_consistency === 'not_evaluated'
              ? '（比值仅参考，估算营收不参与匹配判定）'
              : ' ⚠️ 不自洽')
        // v2.10.73：此前把「常态翻台 3.5」算出的值叫「产能上限」，同一屏又有「业态上限 4.2」，
        // 自相矛盾。改为分别给出「常规产能（按常态翻台）」与「物理上限（按 cap）」两个数。
        const capDaily = (Number(sp.seats) > 0 && Number(sp.turnover_cap_per_day) > 0 && Number(sp.avg_ticket) > 0)
          ? Number(sp.seats) * Number(sp.turnover_cap_per_day) * Number(sp.avg_ticket)
          : 0
        const capTxt = capDaily > 0 ? `；**物理上限 ${num(capDaily)} 元/日**（× 上限 ${num(sp.turnover_cap_per_day)} 次/日）` : ''
        out.push(`| 面积产能校验 | 该面积**常规产能** ${num(sp.implied_daily_revenue_normal)} 元/日（${num(sp.seats)} 座 × 常态翻台 ${num(sp.normal_turnover_per_day)} 次/日 × 客单 ${num(sp.avg_ticket)} 元）${capTxt}；当前假设占常规产能 **${ratioPct}%**${consistMark} |`)
      }
      if (sp.breakeven_turnover_per_day >= 0) {
        const capOk = sp.turnover_cap_per_day > 0 && sp.target_turnover_per_day <= sp.turnover_cap_per_day
        out.push(`| 建议翻台率 | 保本 ${num(sp.breakeven_turnover_per_day)} 次/日 ｜ ${num(sp.target_payback_months)} 个月回本需 ${num(sp.target_turnover_per_day)} 次/日（会计口径） ｜ 业态上限 ${num(sp.turnover_cap_per_day)} → ${capOk ? '✅ 门槛在上限内' : '⛔ 超过上限，这个「面积 × 租金」组合做不出来'} |`)
      }
      if (sp.typical_ticket_max > 0) {
        // 客单价三态（v2.10.72）：给了且命中 / 给了但超区间 / 没给。与 revenue_basis 解耦。
        const ticketCell = sp.avg_ticket > 0
          ? (sp.ticket_matches_format === true ? '匹配' : '⚠️ 与业态标签不符')
          : '未提供客单价，未校验'
        out.push(`| 客单价校验 | ${sp.avg_ticket > 0 ? `${sp.avg_ticket} 元` : '未提供'} ｜ 该业态典型 ${sp.typical_ticket_min}~${sp.typical_ticket_max} 元 ｜ ${ticketCell} |`)
      }
      const RISK_MARK_MD = {
        red: '⛔ 现实可行性低', yellow: '⚠️ 偏低薄利', green: '✅ 合理',
        high: '⚠️ 高于常态', impossible: '⛔ 超物理上限',
        not_evaluated: '— 未评价',
      }
      if (sp.turnover_risk && RISK_MARK_MD[sp.turnover_risk]) {
        const mark = RISK_MARK_MD[sp.turnover_risk]
        out.push(`| 翻台风险判定 | **${mark}**：${sp.turnover_risk_note} |`)
        const tb = sp.turnover_band
        if (tb) {
          out.push(
            `| 翻台基准（座位翻台） | ${tb.label}：告警 <${n2(tb.alert_below)}`
            + ` ｜ 黄色 ${n2(tb.warn_low)}–${n2(tb.warn_high)} ｜ 绿色 ${n2(tb.normal_low)}–${n2(tb.normal_high)}`
            + ` ｜ 物理上限 ${n2(tb.max_real)}（**不用于财务测算**） |`,
          )
          out.push('| 口径提醒 | 本表是**座位翻台率**，不是桌翻台率；座位翻台受空座、拼台影响，同店同经营下低于桌翻台，两套口径不可混用 |')
        }
      }
      // v2.10.68：外带业态的营收大头不经过座位，必须把拆分摆出来，
      // 否则读者拿「全部营收 ÷ 客单 ÷ 座位」去复核翻台会对不上。
      if (typeof sp.dine_in_share === 'number' && sp.dine_in_share < 1) {
        const shareSrc = sp.dine_in_share_source === 'input'
          ? '实测值（调用方提供）'
          : '经验预设，可传入实测值覆盖'
        out.push(`| 营收拆分 | 堂食占比 **${(sp.dine_in_share * 100).toFixed(0)}%**：堂食 ${num(sp.dine_in_revenue_daily)} 元/日、外带 ${num(sp.takeaway_revenue_daily)} 元/日；` +
          `**翻台/产能只用堂食那一份**，外带部分不占座位、只走坪效门槛。占比来源：${shareSrc} |`)
      }
      out.push(`| **保本坪效** | ${beVal(sp.breakeven_revenue_per_sqm_month, ' 元/㎡/月')}（按**建筑面积**）${beNever(sp) ? BE_NEVER_NOTE : '—— 每平米每月做不到这个数就是亏；由租金、人力、摊销反推，**不是本店预测值**'} |`)
      out.push(`| **目标坪效** | ${num(sp.target_revenue_per_sqm_month)} 元/㎡/月（按**建筑面积**）—— ${num(sp.target_payback_months)} 个月回本需要做到的坪效 |`)
      out.push(`| 单方造价 | ${num(sp.investment_per_sqm)} 元/㎡（每平米投了多少钱：装修+设备+其他初始投入） |`)
      out.push(`| **保本业绩（估算）** | 每日最低 ${beVal(Math.round(sp.breakeven_revenue_monthly / 30))} / 每月最低 ${beVal(sp.breakeven_revenue_monthly)}${beNever(sp) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏'} |`)
      if (sp.breakeven_customers_daily >= 0) {
        out.push(`| 保本客单量 | ${sp.breakeven_customers_daily} 单/日（一天至少接待多少单才不亏） |`)
      }
      out.push('| 这个数怎么来的 | 用月租、人力、其他固定和毛利率反推，**不是预测值**：没开业也能算，因为它是门槛不是成绩 |')
      out.push('')
      if ((sp.defaults_used ?? []).length > 0) out.push(`> 空间模型缺省系数：${sp.defaults_used.join('、')}`)
      for (const w of sp.warnings ?? []) out.push(`> ⚠️ ${w}`)
      if ((sp.defaults_used ?? []).length > 0 || (sp.warnings ?? []).length > 0) out.push('')
      const ne = sp.not_evaluated_items ?? []
      if (ne.length > 0) {
        out.push('**未计算项及原因**', '')
        out.push('| 未计算项 | 原因 |', '| --- | --- |')
        for (const it of ne) out.push(`| ${it.item} | ${it.reason} |`)
        out.push('> 营业额为按业态坪效基准估算值（非实测），不拿它反推翻台并判定红档；填入实测营业额后重算。', '')
      }
    } else if (sp.capacity_mode === 'none') {
      // 流量驱动业态（茶饮等）：座位与坪效都不成立，只给财务门槛与营收怎么来。
      // 这里刻意不印坪效/座位/翻台——那三个数对这类业态是伪指标，
      // 印出来会让读者以为是实测结果（2026-12-02 用户指出：奶茶多以外带/外卖为主，
      // 面积与营业额几乎无关，坪效同样算不准）。
      out.push('**财务门槛（该业态不做座位与坪效产能推断）**', '')
      out.push('| 项 | 值 |', '| --- | --- |')
      out.push(`| 建筑面积 | ${num(sp.area_sqm)} ㎡（只用于租金单价与单方造价，**不用于推断产能**） |`)
      out.push(`| **保本业绩（估算）** | 每日最低 ${beVal(Math.round(sp.breakeven_revenue_monthly / 30))} / 每月最低 ${beVal(sp.breakeven_revenue_monthly)}${beNever(sp) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏'}；由租金、人力、其他固定、摊销和毛利率反推，**不是预测值** |`)
      out.push(`| 单方造价 | ${num(sp.investment_per_sqm)} 元/㎡（每平米投了多少钱：装修+设备+其他初始投入） |`)
      out.push('| 营业额从哪来 | **常规日单量 × 点位截流乘数**，不经过面积。常规单量取业态基准；截流力 L1×1.30 / L2×1.10 / L3×1.00 / L4×0.65 / L5×0.15 按现场动线判定 |')
      out.push('| 为什么不给座位 / 翻台 | 这类门店多数没有座位或座位只是等候区，外带与外卖占大头；翻台率不反映经营，套用只会编出假数 |')
      out.push('| 为什么不给坪效 | 营业额由动线人流决定、与面积几乎无关：5㎡ 卡在主动线出入口可日销上万，100㎡ 开在次动线可能只有几千。坪效的分母在这里是伪变量 |')
      // 客单价是纯标签校验，与产能模型无关，none 模式同样要给结论
      if (Number(sp.typical_ticket_max) > 0) {
        const ticketCell = Number(sp.avg_ticket) > 0
          ? (sp.ticket_matches_format === true ? '匹配' : '⚠️ 与业态标签不符')
          : '未提供客单价，未校验'
        out.push(`| 客单价校验 | ${Number(sp.avg_ticket) > 0 ? `${num(sp.avg_ticket)} 元` : '未提供'} ｜ 该业态典型 ${num(sp.typical_ticket_min)}~${num(sp.typical_ticket_max)} 元 ｜ ${ticketCell} |`)
        if (sp.ticket_matches_format !== true && sp.ticket_note) out.push(`| 客单价说明 | ${sp.ticket_note} |`)
      }
      out.push('')
      for (const w of sp.warnings ?? []) out.push(`> ⚠️ ${w}`)
      if ((sp.warnings ?? []).length > 0) out.push('')
    } else if (sp.capacity_mode === 'per_sqm') {
      // 非餐饮：座位×翻台不成立。原来这里只写「未计算」，等于把唯一能给的坪效也吞掉了。
      out.push('**坪效门槛与投入对账（该业态不做座位产能评估）**', '')
      out.push('| 项 | 值 |', '| --- | --- |')
      out.push(`| 建筑面积 | ${num(sp.area_sqm)} ㎡（非餐饮不切厨房，全部按营业面积计） |`)
      out.push(`| **保本坪效** | ${beVal(sp.breakeven_revenue_per_sqm_month, ' 元/㎡/月')}（按**建筑面积**）${beNever(sp) ? BE_NEVER_NOTE : '—— 每平米每月做不到这个数就是亏；由租金、人力、摊销反推，**不是本店预测值**'} |`)
      out.push(`| **目标坪效** | ${num(sp.target_revenue_per_sqm_month)} 元/㎡/月（按**建筑面积**）—— ${num(sp.target_payback_months)} 个月回本需要做到的坪效 |`)
      out.push(`| 单方造价 | ${num(sp.investment_per_sqm)} 元/㎡（每平米投了多少钱：装修+设备+其他初始投入） |`)
      out.push(`| **保本业绩（估算）** | 每日最低 ${beVal(Math.round(sp.breakeven_revenue_monthly / 30))} / 每月最低 ${beVal(sp.breakeven_revenue_monthly)}${beNever(sp) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏'} |`)
      out.push('| 这个数怎么来的 | 用月租、人力、其他固定、摊销和毛利率反推，**不是预测值**：没开业也能算，因为它是门槛不是成绩 |')
      out.push('| 营业额从哪来 | **本工具不预测营业额**。填了实测/目标营业额，它只判盈亏；没填就只给门槛 |')
      out.push('| 为什么不给座位 / 翻台 | 座位×翻台只在**餐饮堂食**成立；外带、批发、线上等业态不以座位数为约束，套用只会编出假数 |')
      if (Number(sp.typical_ticket_max) > 0) {
        const ticketCell = Number(sp.avg_ticket) > 0
          ? (sp.ticket_matches_format === true ? '匹配' : '⚠️ 与业态标签不符')
          : '未提供客单价，未校验'
        out.push(`| 客单价校验 | ${Number(sp.avg_ticket) > 0 ? `${num(sp.avg_ticket)} 元` : '未提供'} ｜ 该业态典型 ${num(sp.typical_ticket_min)}~${num(sp.typical_ticket_max)} 元 ｜ ${ticketCell} |`)
        if (sp.ticket_matches_format !== true && sp.ticket_note) out.push(`| 客单价说明 | ${sp.ticket_note} |`)
      }
      out.push('')
      for (const w of sp.warnings ?? []) {
        if (!String(w).startsWith('非餐饮业态：')) out.push(`> ⚠️ ${w}`)
      }
      if ((sp.warnings ?? []).some((w) => !String(w).startsWith('非餐饮业态：'))) out.push('')
    } else {
      out.push(`**空间容量**：未计算（${sp.note}）`, '')
      out.push(`**保本业绩（估算）**：每日最低 ${beVal(Math.round(sp.breakeven_revenue_monthly / 30))} / 每月最低 ${beVal(sp.breakeven_revenue_monthly)}${beNever(sp) ? BE_NEVER_NOTE : ' —— 用月租、人力、毛利率反推，不是预测值'}`, '')
    }
  }

  // 内部比值校验：不依赖任何外部抓取，用已录入参数互锁
  const ratioChecks = Array.isArray(f.ratio_checks) ? f.ratio_checks : []
  if (ratioChecks.length > 0) {
    out.push('**内部比值校验（不抓外部数据，靠参数互锁）**', '')
    out.push('| 指标 | 当前值 | 该业态常规 | 判定 | 说明 |', '| --- | --- | --- | --- | --- |')
    for (const c of ratioChecks) {
      const flag = c.status === 'ok' ? '✅ 正常' : c.status === 'low' ? '⚠️ 偏低' : '⚠️ 偏高'
      out.push(`| ${c.item} | ${c.value}${c.unit} | ${c.healthy_min}~${c.healthy_max}${c.unit} | ${flag} | ${c.note} |`)
    }
    out.push('')
  }

  // 假设台账：把「不是你亲口给的数」摊开，但分层——
  //   第一层：决策人能自己去核实的（合同/报价单上看得见）→ 显式列出
  //   第二层：我们算账用的内部口径（税率、摊销年限…）→ 折叠，需要时查
  // 理由：一口气摆 13 行 tax_rate/amortization_months 只会让人跳过整段，
  //       披露反而失效。TEXT: 用户看不懂不等于不该披露，但必须分主次。
  const ledger = Array.isArray(f.assumption_ledger) ? f.assumption_ledger : []
  const needCheck = ledger.filter((r) => r.action !== '可直接用' && r.action !== '已按覆盖值生效')
  const userRows = needCheck.filter((r) => LEDGER_USER_CHECKABLE.has(r.item))
  const internalRows = needCheck.filter((r) => !LEDGER_USER_CHECKABLE.has(r.item))
  if (userRows.length > 0 || internalRows.length > 0) {
    out.push('**待确认的假设（不是你亲口给的数）**', '')
  }
  if (userRows.length > 0) {
    out.push('这几项你能自己去核实，核实完整份结论就会变：', '')
    out.push('| 项 | 当前取值 | 数据来源 | 核实后影响 |', '| --- | --- | --- | --- |')
    for (const r of userRows) {
      const [zh, , impact] = ledgerGloss(r.item)
      out.push(`| ${zh} | ${r.value} | ${r.source} | ${impact || r.action} |`)
    }
    out.push('')
  }
  if (internalRows.length > 0) {
    out.push(`<details><summary>另有 ${internalRows.length} 项是测算时用的内部口径（税率、摊销年限等），点开查看</summary>`, '')
    out.push('| 项 | 含义 | 当前取值 | 影响 |', '| --- | --- | --- | --- |')
    for (const r of internalRows) {
      const [zh, what, impact] = ledgerGloss(r.item)
      out.push(`| ${zh}${what ? `（${what}）` : ''} | \`${r.item}\` | ${r.value} | ${impact || '—'} |`)
    }
    out.push('', '</details>', '')
  }

  const sens = Array.isArray(f.sensitivity) ? f.sensitivity : []
  if (sens.length > 0) {
    out.push('**敏感度：各参数 ±20% 对谈判锚点的影响**', '')
    out.push('| 参数 | 锚点 −20% | 锚点 基准 | 锚点 +20% | 该参数是否影响结论 |', '| --- | --- | --- | --- | --- |')
    for (const s of sens) {
      out.push(`| ${s.param} | ${num(s.anchor_low)} | ${num(s.anchor_base)} | ${num(s.anchor_high)} | ${s.conclusion_flips ? '**会翻转** —— 这个数只要估错 20%，结论就从「能做」变「不能做」，必须实测' : '不变'} |`)
    }
    out.push('')
  }

  // 业态翻台风险：红色阈值下，财务结果只能当压力测算，必须显式警告
  const spRisk = f.space_model
  if (spRisk && spRisk.turnover_risk === 'red') {
    out.push('> ⛔ **本情景参数组合现实可行性低**：' + spRisk.turnover_risk_note + '。')
    out.push('> 下面的回本周期与 ROI **只用于压力测算，不代表项目正常经营预期**；')
    out.push('> 先修参数（客流/客单/面积/租金），把翻台做进合理区间，再看结论。', '')
  } else if (spRisk && spRisk.turnover_risk === 'yellow') {
    out.push('> ⚠️ ' + spRisk.turnover_risk_note + '。', '')
  } else if (spRisk && spRisk.turnover_risk === 'high') {
    out.push('> ⚠️ ' + spRisk.turnover_risk_note + '。', '')
  } else if (spRisk && spRisk.turnover_risk === 'impossible') {
    out.push('> ⛔ **参数超出物理上限**：' + spRisk.turnover_risk_note + '。', '')
  }

  const spaceSens = Array.isArray(f.space_sensitivity) ? f.space_sensitivity : []
  if (spaceSens.length > 0) {
    out.push('**空间侧敏感度：各系数 ±20% 对座位与产能的影响**', '')
    out.push('| 系数 | 座位 −20% | 座位 基准 | 座位 +20% | 应有日营收 −20% | 基准 | +20% | 结论 |', '| --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const s of spaceSens) {
      out.push(`| ${s.param} | ${s.seats_low} | ${s.seats_base} | ${s.seats_high} | ${num(s.implied_revenue_low)} | ${num(s.implied_revenue_base)} | ${num(s.implied_revenue_high)} | ${s.consistency_flips ? '**会翻转**' : '不变'} |`)
    }
    out.push('')
  }
  if (Array.isArray(f.low_confidence_params) && f.low_confidence_params.length > 0) {
    out.push(`> 低置信参数（**相关数值按【预估】看待，须现场核实**）：${f.low_confidence_params.join('、')}`)
    out.push('')
  }
  return out
}

export function buildReport(data, profile) {
  const v = verdict(data)
  const d = data.dedupe ?? {}
  const cov = data.coverage ?? {}
  const inner = data.rings?.[0] ?? {}
  // 单圈档案（餐饮步行圈）没有外圈：置空，避免 outer === inner 把内圈重复渲染成「外圈」
  const outer = (data.rings?.length ?? 0) > 1 ? data.rings[data.rings.length - 1] : {}
  const transit = data.transit ?? {}
  const now = new Date().toLocaleString('zh-CN')
  const m = (transit.metro ?? [])[0]
  // 术语表按产能模型裁剪：非餐饮不提座位翻台（见 glossaryRows）
  const gl = glossaryRows(
    data.finance?.space_model?.capacity_mode === 'per_sqm',
    data.finance,
    data.finance?.space_model?.capacity_mode,
  )

  const md = []
  md.push(`# ${data.site_mode === 'area' ? '选址区域初筛' : '选址评估报告'}：${data.address}`, '')
  md.push(`- 业态档案：**${profile?.name ?? '未指定'}**`)
  if (data.site_mode !== 'area') md.push(`- 坐标（GCJ-02）：${data.center?.lat?.toFixed(6)}, ${data.center?.lng?.toFixed(6)}`)
  md.push(`- 生成时间：${now}`)
  md.push(`- 等时圈来源：${isoSourceLabel(inner.source)}（行走范围按真实道路路径算出来的，不是在地图上画个圆；导航引擎名字不影响结论）`)
  const isoN = data.isochrone_notice
  if (isoN) {
    md.push('')
    md.push(isoNoticeMd(isoN))
  }
  md.push('')
  // 免责声明置顶：报告一打开就看得见，不用翻到页脚
  md.push('> ⚠️ **重要声明**（请先读这一段再用本报告）', '>')
  for (const l of DISCLAIMER_LINES) md.push('> ' + l + '  ', '>')
  md.push('')
  md.push('## 参考判断（估算 · 仅供参考）', '')
  md.push(`**${v.line}**`, '')
  md.push('> 依据：高德 POI 检索（腾讯交叉校验如启用）；「覆盖范围占比」是距离归属，不是营业额份额。'
    + '数据来源等级见第 7 节《哪些数是估算》。', '')
  md.push('> 边界：本报告提供数据参考，**不构成经营决策依据**；'
    + '是否进入请结合现场客流、租金与自身经营判断。', '')
  if (v.split) md.push(v.split, '')
  if (data.data_quality && data.data_quality.verdict !== 'ok') {
    const dq = data.data_quality
    md.push(`> ${dq.verdict === 'suspicious' ? '⛔' : '⚠️'} **采集数据可疑（${dq.verdict}）**：${dq.note}`)
    for (const w of dq.warnings ?? []) md.push(`> - ${w}`)
    md.push('')
  }

  // 指引：白话表排在最下方，必须让读者在开头就知道它存在
  md.push(`> 看不惯行业黑话的话，**文末《附：白话版》**有 ${gl.count} 条术语对照表；`
    + '内文重要行也已就地注成「原说法 —— 大白话」。', '')

  // ── 地图与竞品排名：HTML 版是交互地图 + 榜单；Markdown 版只保留榜单与圈层说明 ──
  md.push('## 地图与竞品排名', '')
  md.push('> HTML 版这一节是一张交互地图 + 竞品榜单；Markdown 版没有地图，只保留榜单与圈层说明。', '')
  {
  // 章节号按实际存在的段落顺延：只配一个圈层时不会出现 2.1 → 2.3 跳号
  const _topList = inner.top ?? []
  const _tieMark = () => ""
  const _nTop = _topList.length
  const _topTitle = _nTop > 20 ? '覆盖范围占比 Top20' : `覆盖范围占比（共 ${_nTop} 家）`
  if (_nTop === 0) {
    // 0 家时不打印空表头与「无数据」：直接给一句能读的结论
    const _sameType = data.dedupe?.same_type_count ?? 0
    const _segSelf = (data.dedupe?.segments ?? []).find((x) => x.is_self)
    const _segName = _segSelf?.label ?? _segSelf?.key ?? '同段'
    // 采集范围用 scan_radius（实际扫了多远），不是圈层半径——两者差一倍会把「1.0km」写成「0.5km」
    const _scanM = Number(data.scan_radius) || (((data.rings ?? [])[data.rings.length - 1]?.radius) ?? 0)
    const _maxKm = (_scanM / 1000).toFixed(1)
    md.push(`### ${inner.label ?? '内圈'}（无同段竞品）`, '')
    md.push(`> 这个圈层内扫不到「${_segName}」对手。全扫描范围（约 ${_maxKm}km）内同段有 **${_sameType}** 家，最近的一家在圈外。`, '')
    md.push('> 圈内没对手≠没需求，但也意味着没有同行在附近验证过这条需求。', '')
  } else {
    md.push(`### ${inner.label ?? '内圈'}（${_topTitle}）`, '')
  md.push('> **「份额」是本系统自算的势力覆盖占比**：把圈内切成网格，每格归给最近的一家店，该店分到的格子数 ÷ 总格子数。')
  md.push('> 它衡量「这块地方谁离得最近」——**不是营业额份额，也不是市占率**。')
  md.push('> 榜单按**全品类** POI 算（谁离得近谁拿格子），不只看同段；同段竞品数见「竞争分段」表。')
  md.push('> 列表里可能含紧邻圈外、但抢走了圈边网格的店，所以家数会略多于「圈内竞品」那个数。', '')
  // 左右两栏：Top1–10 ｜ Top11–20
  const _l = _topList.slice(0, 10)
  const _r = _topList.slice(10, 20)
  const _cell = (t, idx) => (t
    ? `Top${idx + 1}${_tieMark(idx)} | ${String(t.name).replace(/\|/g, '\\|')} | ${t.share_pct}%`
    : ' |  | ')
  md.push('| # | 竞品 | 份额 | # | 竞品 | 份额 |', '| --- | --- | --- | --- | --- | --- |')
  for (let k = 0; k < Math.max(_l.length, _r.length); k += 1) {
    md.push(`| ${_cell(_l[k], k)} | ${_cell(_r[k], k + 10)} |`)
  }
  md.push('')
  }
  }

  // ── 估算披露：报告里每个非实测数字都要说清来源（用户要求：没开店的人不知道能做多少营业额）──
  const estimateRows = (() => {
    const fq = data.finance ?? {}
    const rb = fq.revenue_basis
    const spq = fq.space_model ?? {}
    const beM = Number(spq.breakeven_revenue_monthly)
    // v2.10.73：这条曾只写「建筑面积 × 坪效 ÷ 30」，漏了截流系数——客户自己算出 195,840，
    // 与正文 215,424 差 19,584，会直接怀疑整份数据。算法必须与附录第 1~2 行完全对上。
    const revSrc = rb === 'benchmark_estimate'
      ? (spq.capacity_mode === 'none'
        // 流量驱动业态：营收锚是常规日单量，不是面积——不能套「建筑面积 × 坪效」
        ? '你未提供 → 按「常规日单量 × 该业态客单价」得常规日营业额，'
          + '再乘点位截流系数（附录第 1~2 行）得实际日营业额，× 30 得月营业额；'
          + '该业态营业额由动线人流决定，**不按面积反推**'
        : '你未提供 → 按业态坪效基准估算：常规日营业额 = 建筑面积 × 该业态每㎡月营收基准 ÷ 30，'
          + '再乘点位截流系数（附录第 1~2 行）得实际日营业额，× 30 得月营业额')
      : (rb === 'input' ? '你提供的数' : '未提供')
    const revKind = rb === 'benchmark_estimate' ? '**估算**（拿到实测值可替换）' : '输入值'
    const beSrc = '月租 + 人力 + 其他固定 ÷（毛利率 − 税率）'
      + (Number.isFinite(beM) && beM > 0
        ? `，本次 ${num(beM)} 元/月`
        : '——毛利率不高于税率时这个除法没有正解，保本点不存在')
    const market = data.market_context ?? {}
    const marketRows = (market.items ?? []).map((item) => [
      `A 级市场数据 · ${item.metric}`,
      `${item.source}｜${item.scope}${item.scope_name ? `·${item.scope_name}` : ''}｜发布 ${item.published_at}｜n=${item.sample_n}`,
      item.eligible_as_default ? '本次可作业务模型默认值' : '仅作校验，未用作默认值',
    ])
    if (marketRows.length === 0) {
      // format_code 是引擎内部业态码（noodle / hotpot-small），不能直接印给客户。
      // 有中文名就用中文名，没有就只说「该业态未命中」。
      const fmtName = data.scene_label || data.benchmark?.matched_format || ''
      marketRows.push([
        'A 级市场数据',
        market.city
          ? `${market.city} · ${fmtName ? `${fmtName} ` : '该业态'}未命中`
          : '本次未匹配',
        '继续使用 B 级行业估算或 C 级模型参数',
      ])
    }
    return [
      ...marketRows,
      ['竞品 / POI / 地铁站', '高德（+ 腾讯交叉校验）', '检索值，不是实地核查；闭店、搬店会滞后'],
      ['人口 / 客流', 'WorldPop 栅格、小区与写字楼密度', '代理指标，不是实测客流'],
      ['距离与步行时长', '本地路网；无路网时用直线', '直线为【估算】，遇江面 / 快速路会高估'],
      [spq.capacity_mode === 'per_sqm'
        ? '业态基准值（坪效、租售比）'
        : '业态基准值（翻台、每座面积、坪效、租售比）',
      `行业平均（${benchScale().label}；部分为按样本系数缩放推得）`, '行业基准，不是本城本店实测；只用来判断「离不离谱」'],
      ['日 / 月营业额', revSrc, revKind],
      ['保本业绩（每日 / 每月最低）', beSrc, '**估算**：是门槛不是预测，没开业也能算'],
      ['回本周期 / 极限租金 / 敏感度', '由上面几项推算', '推算值：输入一变结论就变，「会翻转」的那几项必须先实测'],
      ['月租、毛利率、初始投入', '你提供的数', '输入值，签约前最好对一遍单据'],
    ]
  })()
  const estimateHtml = `<h2 id="sec-7">7. 哪些数是估算（明细与口径）</h2>
<p style="color:var(--ink2)">没开店，本来不知道能做多少营业额——所以每一项都写明来源。括号里的「估算」不是免责，是提醒你别拿它当实测去谈价。</p>
<table><tr><th>数据</th><th>来源</th><th>性质</th></tr>
${estimateRows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2].replace(/\*\*/g, ''))}</td></tr>`).join('')}</table>`

  md.push('## 1. 数据质量', '', '| 项 | 值 |', '| --- | --- |')
  md.push(`| 原始 POI | ${num(d.raw)} |`)
  md.push(`| 去重后有效 | ${num(d.effective)} |`)
  md.push(`| 剔除 / 合并 | ${num(d.dropped)} / ${num(d.merged)} |`)
  md.push(`| 同段竞品 / 异段 | ${num(d.same_type_count)} / ${num(d.other_type_count)} |`)
  md.push(`| 高德覆盖率 | ${cov.amap >= 0 ? `${cov.amap}%` : '多关键词扫描'} |`)
  md.push(`| 腾讯覆盖率 | ${num(cov.tencent)}% |`)
  // 数据源模式必须写明：单源不许声称「双源交叉验证」
  const sourceMode = cov.source_mode ?? data.data_quality?.source_mode
  if (sourceMode === 'dual') {
    md.push('| 数据源模式 | **双源交叉**（高德 + 腾讯）：第 2 筛，已检出真实租金 |')
  } else if (sourceMode === 'single') {
    md.push('| 数据源模式 | **单源**（仅高德）：未检出真实租金，腾讯交叉校验未启用。'
      + '本报告**不含**双源交叉验证，竞品数只有高德一个来源 |')
  } else {
    md.push('| 数据源模式 | 未标注（旧版 probe 输出），按单源看待 |')
  }
  const dq = data.data_quality
  if (dq) {
    const mark = dq.verdict === 'ok' ? '✅ 正常' : dq.verdict === 'partial' ? '⚠️ 打折' : '⛔ 可疑'
    md.push(`| 采集可信度 | ${mark}（${dq.verdict}）${dq.warnings?.length ? `：${dq.warnings.join('；')}` : ''} |`)
  }
  md.push('')

  md.push('## 2. 竞品分布', '')
  {
    const _segs = Array.isArray(d.segments) ? d.segments : []
    if (_segs.length > 0) {
      md.push('### 竞争分段（品类 × 规模）', '')
      md.push('| 分段 | 家数 | 人均 | 有价率 |', '| --- | --- | --- | --- |')
      for (const s of _segs) {
        md.push(`| ${scaleLabelBy(s)}${s.is_self ? ' ★' : ''} | ${s.count} | ${s.avg_cost > 0 ? `${s.avg_cost} 元` : '—'} | ${s.cost_coverage ?? 0}% |`)
      }
      md.push('')
      const _self = _segs.find((s) => s.is_self)
      if (_self) {
        const _rest = _segs.reduce((a, x) => a + x.count, 0) - _self.count
        md.push(`> 你的直接对手是「${scaleLabelBy(_self)}」：${_self.count} 家${_self.avg_cost > 0 ? `，平均人均 ${_self.avg_cost} 元` : '，该段无高德人均数据'}。`
          + `其余 ${_rest} 家属于别的段——同品类不同规模、或不同菜系，是「协同或弱竞争」，不是直接对手。`, '')
        // v2.10.73 P1-3：客单价校验只对参数库自证（100 ∈ 80~120 → 匹配），对市场抓到的同段人均不看不合理。
        // 但高德 biz_ext.cost 在小餐饮品类覆盖率常只有 20~40%，2 家有价算出的「人均」不能当市场结论用，
        // 所以按采样门槛走三态（任何门店、任何业态都自动套用，不是给这一家写的特例）：
        //   样本够（有价 ≥ TICKET_MIN_PRICED 家 且 有价率 ≥ TICKET_MIN_COVERAGE%）→ 给差异
        //   样本不足（有价 ≥1 但不到门槛）→ 只说「仅量级参考」，不给差异百分比
        //   无数据（0 家有价）→ 不提（分段表已显示「—」）
        const _ticket = Number(data.finance?.space_model?.avg_ticket)
        const _mkt = Number(_self.avg_cost)
        const _cov = Number(_self.cost_coverage ?? 0)
        const _pricedN = Math.round((Number(_self.count) || 0) * _cov / 100)
        const _enough = _pricedN >= TICKET_MIN_PRICED && _cov >= TICKET_MIN_COVERAGE
        if (_ticket > 0 && _mkt > 0) {
          if (!_enough) {
            md.push(`> **客单价市场校验：样本不足，未做比对。** 同段 ${_self.count} 家里只有 ${_pricedN} 家在高德有人均价`
              + `（有价率 ${_cov}%），这个 ${num(_mkt)} 元只能当量级参考，不足以校验本报告假设的 ${num(_ticket)} 元。`
              + `要真校验，请现场向 3~5 家同段门店询价，把结果填进调研表备注。`, '')
          } else if (Math.abs(_ticket / _mkt - 1) >= 0.3) {
            const gap = Math.round((_ticket / _mkt - 1) * 100)
            md.push(`> **客单价市场校验**：本报告假设 ${num(_ticket)} 元（业态区间内，故上表显示「匹配」），`
              + `而同段 ${_self.count} 家中 ${_pricedN} 家有价（有价率 ${_cov}%），平均人均 ${num(_mkt)} 元，`
              + `差 **${gap > 0 ? '+' : ''}${gap}%**。`
              + `两者不是同一口径（高德人均 vs 菜单均价），但差一倍时结论会翻——`
              + `**先确认本店客单从哪来**：若同段确实只有 ${num(_mkt)} 元，营收假设需重估；`
              + `若本店确实做高客单，请把差异化依据写进调研表备注。`, '')
          }
        }
      }
    }
  }
  // 20.5 竞争集中度：一眼看出这块地是「有头部」还是「一堆碎片」
  {
    const _t = inner.top ?? []
    if (_t.length > 0) {
      const _sum = (n) => Number(_t.slice(0, n).reduce((a, x) => a + (Number(x.share_pct) || 0), 0).toFixed(1))
      const _t3 = _sum(3)
      const _t10 = _sum(10)
      const _n = Number(inner.inside ?? 0)
      const _restN = Math.max(0, _n - Math.min(10, _t.length))
      const _verdict = _t3 >= 50 ? '高度集中：头部两三家吃掉一半以上，新店要靠正面抢客'
        : _t3 >= 30 ? '中度集中：有头部但没垄断，还有切入口'
          : _t3 >= 15 ? '较分散：头部优势弱，差异化空间较大'
            : '极度分散：没有真正的头部，谁都能切一块，但也谁都不占优'
      md.push('### 竞争集中度', '', '| 指标 | 值 |', '| --- | --- |')
      const _nSame = Number(inner.inside_same_type)
      md.push(`| ${Number.isFinite(_nSame) ? '圈内同段竞品（主圈）' : '圈内 POI（主圈，全部品类）'} | ${Number.isFinite(_nSame) ? _nSame : _n} 家 —— 你正常做生意的那个范围里有多少家${Number.isFinite(_nSame) ? '同段' : '竞品'} |`)
      // 全品类 POI 数与同段数并列给读者，避免两个口径混着看（v2026-12-16）
      if (Number.isFinite(_nSame) && _n !== _nSame) {
        md.push(`| 圈内全部品类 POI（主圈） | ${_n} 家 —— 含异段（协同或弱竞争），覆盖范围占比按全品类算 |`)
      }
      md.push(`| Top1 覆盖范围占比 | ${_t[0].share_pct}%（${_t[0].name}） |`)
      md.push(`| Top3 合计 | ${_t3}% |`)
      md.push(`| Top10 合计 | ${_t10}% |`)
      if (_restN > 0) md.push(`| 榜单之外 ${_restN} 家瓜分（全品类 POI） | ${Number((100 - _t10).toFixed(1))}% |`)
      md.push(`| 集中度判读 | **${_verdict}** |`)
      md.push('', '> 覆盖范围占比＝圈内网格中该店为最近店的比例，不是营业额份额。占比高只说明「离得近」，不代表「卖得多」。', '')
    }
  }
  if (outer.distance_bands?.length) {
    const outerSrc = outer.source === 'cloud' ? ' · 云端真实路网'
      : (outer.source === 'valhalla' || outer.source === 'osrm') ? ' · 本地路网'
        : ' · 直线估算【估算】'
    md.push(`### ${outer.label ?? '外圈'}（不报份额，只报距离带${outerSrc}）`, '', '| 距离带 | 家数 |', '| --- | --- |')
    outer.distance_bands.forEach((b) => md.push(`| ${b.label} | ${b.count} |`))
    md.push('')
  }

  // 2.4 竞品三级分层：直接（同品类同价位）/ 替代（同品类不同价位）/ 间接（不同品类）
  // 分类依据 = 竞争分段的机器键，格式 `<品类>_<价位段>`，如 yuecai_large / chaoshan_small
  const segs = Array.isArray(d.segments) ? d.segments : []
  const selfSegKey = d.self_segment ?? segs.find((s) => s.is_self)?.key
  const tier = (() => {
    if (segs.length === 0 || !selfSegKey) return null
    const splitKey = (k) => {
      const i = String(k).lastIndexOf('_')
      return i > 0 ? { cat: String(k).slice(0, i), band: String(k).slice(i + 1) } : { cat: String(k), band: '' }
    }
    const selfParts = splitKey(selfSegKey)
    let directCount = 0
    let substituteCount = 0
    let indirectCount = 0
    const subList = []
    for (const s of segs) {
      const p = splitKey(s.key)
      if (s.key === selfSegKey) directCount += s.count
      else if (p.cat === selfParts.cat) { substituteCount += s.count; subList.push(s) }
      else indirectCount += s.count
    }
    return { selfSegKey, directCount, substituteCount, indirectCount, subList }
  })()
  // 2.4 的正文延后到 2.3 之后输出（编号与阅读顺序要保持一致）
  const tierLines = []
  if (tier !== null) {
    tierLines.push('### 竞品三级分层', '')
    tierLines.push('> **分类规则**：按「菜系 × 价位段」切分。同价位段且目标客群高度重叠的，即使菜系不同也按**直接竞品**对待；'
      + '只有客群明显不同的才算间接。', '')
    tierLines.push('| 层级 | 划分依据 | 家数 | 对选址的含义 |', '| --- | --- | --- | --- |')
    tierLines.push(`| 直接竞品 | 同品类 + 同价位段（档案段 \`${tier.selfSegKey}\` / ${scaleLabelBy(segs.find((x) => x.key === tier.selfSegKey) ?? { key: tier.selfSegKey })}） | **${tier.directCount}** | 真正的对手，决定你能拿多少份额 |`)
    tierLines.push(`| 替代竞品 | 同品类、不同价位段 | ${tier.substituteCount} | 客群会互相流动（聚餐/宴请档期最明显） |`)
    tierLines.push(`| 间接竞品 | 不同品类 | ${tier.indirectCount} | 抢同一笔餐饮预算，但不是同一场景 |`)
    if (tier.subList.length > 0) {
      tierLines.push('', `替代层明细（同类不同价，平时不抢、办宴席时会流动）：${tier.subList.map((s) => `${scaleLabelBy(s)} ${s.count} 家${s.avg_cost > 0 ? `（人均 ${s.avg_cost}）` : ''}`).join('；')}`)
    }
    tierLines.push('')
  }

  const comp = competitionOf(inner)
  if (comp) {
    md.push(`### 截流判定（两轴）`, '')
    // 第一轴：点位截流力。优先取财务结果，其次取现场判定（不依赖财务参数）
    const CAP = {
      L1: ['顶级截流（千分点）', 1.3], L2: ['强截流（A 类点）', 1.1], L3: ['中等截流（B 类·基准）', 1.0],
      L4: ['弱截流（C 类点）', 0.65], L5: ['极低截流（D 类·慎选）', 0.15],
    }
    const capCode = data.finance?.catchment_code || data.catchment?.code || ''
    const capInfo = CAP[capCode]
    const capApplied = data.finance?.catchment_code ? true : false
    const capCell = capInfo
      ? `| 第一轴·点位截流力 | **${capCode} ${capInfo[0]}**（客流 ×${capInfo[1]}${capApplied ? '，已计入财务' : '，待财务参数到位后计入'}） |`
      : '| 第一轴·点位截流力 | 未判定 —— 要去现场看铺位在动线的什么位置、显不显眼、在几楼，再按 L1–L5 打级（L1 最好：临主街、一眼看见、一楼；L5 最差：藏在深处、背街、高层） |'
    md.push('| 项 | 值 |', '| --- | --- |')
    md.push(capCell)
    md.push(`| 第二轴·竞争截流压力 | **${comp.label}**（${comp.level}）—— ${
      comp.level === 'heavy' ? '抢客的店太多，客人还没走到你门口就被别人截走了'
        : comp.level === 'moderate' || comp.level === 'medium' ? '周围有对手，但还没到抢客的程度'
          : '附近没什么人跟你抢同一批客人'} |`)
    md.push(`| 圈内最近竞品（**全品类**） | ${comp.nearestName} ${comp.nearestM} m —— 距离上贴脸，但**是否同段对手要看上面的分段表**：贴脸只说明人流会从它门口过，不等于抢同一批客 |`)
    md.push(`| Top1 覆盖范围占比 | ${comp.top1Name} ${comp.top1Pct}% —— 这块地盘它占了 ${comp.top1Pct}%（按"谁离得近"算，不是营业额） |`)
    md.push(`| Top3 合计覆盖范围占比 | ${comp.top3Pct}% —— 前三名加起来占了 ${comp.top3Pct}% 的地盘，剩下的人分剩下的 |`)
    md.push(`| Voronoi 归属 | 本点位落在「${comp.centerCell}」的势力范围内 —— 这是**距离归属**不是营业额归属；它离得最近，不代表它跟你同段 |`, '')
    md.push('触发理由：', '')
    for (const r of comp.reasons) md.push(`- ${r}`)
    md.push('')
    md.push('> **两轴不能互相替代** —— 第一轴看「这个铺位能截多少路过客流」（场地属性，现场判），')
    md.push('> 第二轴看「对手抢走多少」（竞争属性，POI 推算）。')
    md.push('> 前者调客流，后者调风险，报告里必须分开写。', '')
  }

  md.push(...tierLines)

  // 2.5 动线阻断（现场实测，优先于路网估算）
  const barriers = Array.isArray(data.barriers) ? data.barriers : []
  const blockedGoals = barriers.filter((b) => String(b.barrier_type ?? '') !== '')
  if (barriers.length > 0) {
    md.push(`### 动线阻断（现场实测）`, '')
    md.push('| 目标 | 类型 | 直线 | 实际步行 | 绕行倍数 | 阻断 |', '| --- | --- | --- | --- | --- | --- |')
    for (const b of barriers) {
      const ratio = String(b.detour_ratio ?? '') !== '' ? `${b.detour_ratio}×` : '—'
      const walk = String(b.walk_m ?? '') !== '' && Number(b.walk_m) > 0 ? `${b.walk_m}m / ${b.walk_min}分` : '无步行路径'
      md.push(`| ${b.to_name ?? ''} | ${b.kind ?? ''} | ${b.straight_m ?? '—'}m | ${walk} | ${ratio} | ${b.barrier_type || '通'} |`)
    }
    md.push('')
    if (blockedGoals.length > 0) {
      md.push(`**修正结论**：${blockedGoals.length} 个目标实际不可直达——${blockedGoals.map((b) => `${b.to_name}（绕行 ${b.detour_ratio ?? '—'} 倍）`).join('、')}。`, '')

      // 二筛核心：把被阻断的竞品从「可步行到达」里剔除，重算可达竞品数
      const norm = (s) => String(s ?? '').replace(/[（(].*?[)）]/g, '').replace(/\s/g, '').trim()
      const kept = Array.isArray(data.pois) ? data.pois : Array.isArray(data.dedupe?.kept) ? data.dedupe.kept : []
      const blockedSet = new Set(blockedGoals.map((b) => norm(b.to_name)).filter((n) => n !== ''))
      const unreachable = kept.filter((p) => {
        const pn = norm(p.name)
        if (pn === '') return false
        return [...blockedSet].some((bn) => {
          if (pn === bn) return true
          // 互相包含时要求长度接近，避免「莲香楼」误配「莲香楼·品苑」
          if (!pn.includes(bn) && !bn.includes(pn)) return false
          const short = Math.min(pn.length, bn.length)
          const long = Math.max(pn.length, bn.length)
          return long > 0 && short / long >= 0.6
        })
      })
      const effective = Number(data.dedupe?.effective ?? kept.length)
      if (unreachable.length > 0) {
        md.push(
          `**可达竞品修正**：去重后有效竞品 ${effective} 家 → 其中 ${unreachable.length} 家实测不可步行到达`
          + `（${unreachable.slice(0, 8).map((p) => p.name).join('、')}${unreachable.length > 8 ? ' 等' : ''}）`
          + ` → **实际可步行到达的有效竞品 ${effective - unreachable.length} 家**（全部品类合计；同段直接竞品见「竞品三级分层」）。`,
          '',
        )
        const nearest = comp?.nearestName ?? ''
        if (nearest !== '' && unreachable.some((p) => norm(p.name) === norm(nearest))) {
          md.push(`> ⚠️ 圈内最近竞品「${nearest}」被实测判定为不可直达：**截流定级应下调一级**，以下方「动线阻断」表为准。`, '')
        }
      } else {
        md.push('> 被阻断目标中未匹配到竞品（多为地铁口/小区/标的建筑），本次不影响竞品口径，只修正交通可达。', '')
      }
      md.push('> 该方向应视为「不可步行到达」；份额与截流以本表为准，不以路网估算为准。', '')
    }
  }

  md.push('## 3. 交通可达', '', '| 项 | 值 |', '| --- | --- |')
  // 若有实测步行数据，地铁行要注明真实步行距离——直线距离会骗人
  const metroBarrier = (Array.isArray(data.barriers) ? data.barriers : [])
    .filter((b) => String(b.kind ?? '') === 'metro' && Number(b.walk_m) > 0)
    .sort((a, b) => Number(a.walk_m) - Number(b.walk_m))[0]
  const metroWalkNote = metroBarrier
    ? `（**实测步行**：${metroBarrier.to_name} ${metroBarrier.walk_m}m / ${metroBarrier.walk_min}分，见 2.5）`
    : ''
  md.push(`| 最近地铁站（≤${transit.metro_threshold_m ?? 800}m） | ${m ? `${m.name} ${m.distance_m} m` : '2km 内无'}${metroWalkNote} |`)
  md.push(`| 最近停车场（≤${transit.parking_threshold_m ?? 300}m） | ${transit.nearest_parking_m >= 0 ? `${transit.nearest_parking_m} m` : '未取到'} |`)
  md.push(`| ${transit.parking_threshold_m ?? 300}m 内停车场 | ${num(transit.parking_near, '0')} 个 |`, '')

  md.push(...demandSection(data))
  md.push(...customerInference(data))
  md.push(...vetoSection(data))
  md.push(...financeSection(data))

  // 「哪些数是估算」放在财务段之后：财务参数里的估算项最多、最需要当场核对
  md.push('## 7. 哪些数是估算（别把估算当实测）', '')
  md.push('> 没开店，本来不知道能做多少营业额——每一项都写清来源；括号里标「估算」的，拿到实测值就该替换。', '')
  md.push('| 数据 | 来源 | 性质 |', '| --- | --- | --- |')
  for (const r of estimateRows) md.push(`| ${r[0]} | ${r[1]} | ${r[2]} |`)
  md.push('')

  // 行业基准对标（规模动态读自 benchmarks.json）
  const bm = data.benchmark
  if (bm && bm.matched) {
    md.push(`**行业基准对标（${benchScale().label}库）**`, '')
  md.push(`> ⚠️ **数据性质**：本库不是 ${benchScale().cities} 城实测样本——同业态跨城的净利率、面积、备注完全相同，`
    + '实质是「1 列行业基数 × 城市系数缩放」的估算值。对标结论只能看**偏离方向**，'
    + '不能当作该城市实测水位（审计 E4）。', '')
    const bmMedValidMd = typeof bm.payback_median === 'number' && bm.payback_median > 0
    md.push(
      `对标业态：**${bm.matched_format}**（${bm.category}）｜样本 ${bm.sample_size} 城`
      + (bmMedValidMd
        ? `｜该业态 ${benchScale().cities} 城中位回本 **${bm.payback_median}** 月（区间 ${bm.payback_min}~${bm.payback_max}）`
        : `｜回本中位不计算（该业态基准行 data_quality=base_error，不输出中位/区间）`),
      '',
    )
    // v2.10.83：档位解析非精确命中时显式提示，避免「输入连锁、系统给标准档」静默
    if (bm.resolution_method && bm.resolution_method !== 'exact_map') {
      md.push(`> ⚠️ 档位解析：${bm.resolution_method === 'default_standard_fallback'
        ? `输入含「连锁」但库内无对应连锁业态键，已按**标准档（${bm.tier_resolved}）**解析（method=default_standard_fallback）`
        : `输入未精确命中库内业态名，按**${bm.tier_resolved}**档模糊匹配（method=${bm.resolution_method}）`}`, '')
    }
    md.push(
      `数据来源：**${bm.source_grade ?? 'B'} 级**｜${bm.source_label ?? '行业基准估算库'}`
      + `｜范围 ${bm.scope ?? 'citywide'}${Number(bm.sample_n) > 0 ? `｜最大样本 n=${bm.sample_n}` : ''}`
      + `${bm.as_of ? `｜数据期 ${bm.as_of}` : ''}`,
      '',
    )
    // 基准可信度块（v2026-12-16 从看板移到完整报告，与相关数据相邻）
    md.push(benchCredibility(bm, 'md'))
    if (bm.fallback_reason) md.push(`> 回落说明：${bm.fallback_reason}`, '')
    // v2.10.73 P0-5：营收为估算时，偏离%会被「本项目坪效 vs 基准行隐含坪效」两套口径污染
    //（本例 1,632 vs 2,400，差 32%），不能再给「⚠️ 偏高/偏低」的确定判定。
    const bmIsEstimate = data.finance?.revenue_basis === 'benchmark_estimate'
    const areaForUnit = Number(data.finance?.space_model?.area_sqm)
    const bmBaseErrorMd = bm.data_quality === 'base_error'
    md.push('| 指标 | 本项目 | 行业基准 | 偏离 | 判定 |', '| --- | --- | --- | --- | --- |')
    for (const c of bm.compares) {
      const flag = bmIsEstimate || bmBaseErrorMd
        ? '— 不判定'
        : (c.verdict === 'ok' ? '✅ 正常' : c.verdict === 'high' ? '⚠️ 偏高' : '⚠️ 偏低')
      const dev = bmIsEstimate || bmBaseErrorMd ? '—' : `${c.deviation_pct > 0 ? '+' : ''}${c.deviation_pct}%`
      md.push(`| ${c.item} | ${c.ours}${c.unit} | ${c.benchmark}${c.unit} | ${dev} | ${flag} |`)
    }
    // P1-4：租金单价。两边面积不同（120 vs 150㎡），比总额会低估压力近一半。
    const _rentRow = bm.compares.find((c) => /租金/.test(String(c.item)) && !/单方|㎡/.test(String(c.item)))
    const _bmArea = Number(bm.benchmark?.area_sqm)
    if (_rentRow && areaForUnit > 0 && _bmArea > 0) {
      const ourUnit = Math.round(Number(_rentRow.ours) * 10000 / areaForUnit)
      const bmUnit = Math.round(Number(_rentRow.benchmark) * 10000 / _bmArea)
      if (ourUnit > 0 && bmUnit > 0) {
        const unitDev = Math.round((ourUnit / bmUnit - 1) * 1000) / 10
        const unitFlag = bmIsEstimate || bmBaseErrorMd
          ? '— 不判定'
          : (unitDev > 30 ? '⚠️ 偏高' : unitDev < -30 ? '⚠️ 偏低' : '✅ 正常')
        md.push(`| 月租金（单价） | ${num(ourUnit)} 元/㎡/月 | ${num(bmUnit)} 元/㎡/月 | `
          + `${bmIsEstimate || bmBaseErrorMd ? '—' : `${unitDev > 0 ? '+' : ''}${unitDev}%`} | ${unitFlag} |`)
      }
    }
    md.push('')
    if (bmIsEstimate) {
      const whyEst = data.finance?.space_model?.capacity_mode === 'none'
        ? '月营业额是「常规日单量 × 截流乘数」推出来的估算值'
        : '月营业额是「业态坪效基准估算」'
      md.push(`> **本段只列原值，不作偏离判定。** 原因：本项目${whyEst}，`
        + '而行业基准行的回本周期是按它自己那套口径推出来的——两者不同源，'
        + '偏离度会把「口径差异」和「经营假设差异」混在一起，无法归因。'
        + '**拿到实测营业额后重跑，本段才会输出偏离判定。**', '')
    }
    if (bmBaseErrorMd) {
      md.push('> **本段只列原值，不作偏离判定。** 该业态基准行 `data_quality=base_error`，'
        + '基数与外部实测差一个量级，回本中位、偏离百分比与判定均不输出；'
        + '上面的「单行基准」数值仅供追溯，不作为对标结论。', '')
    }
    if (Number(bm.benchmark?.payback_months) > 0 && bmMedValidMd) {
      md.push(`> 表内「会计口径回本」的基准取该业态**单行基准 ${bm.benchmark.payback_months} 月**；`
        + `上面表头写的 ${bm.payback_median} 月是 ${benchScale().cities} 城中位。两个数都披露，口径不同、不要混算。`, '')
    }
    const flagged = bm.compares.filter((c) => c.verdict !== 'ok')
    if (!bmIsEstimate && !bmBaseErrorMd && flagged.length > 0) {
      md.push('偏离说明：', '')
      for (const c of flagged) md.push(`- **${c.item}**：${c.note}`)
      md.push('')
    }
    md.push('> 基准为行业估算区间（单店实际 ±30%），**只作现实性校验，不替代单店实测**。', '')
  } else if (bm) {
    md.push('**行业基准对标**', '', `> 未匹配：${bm.note}`, '')
  }

  const trace = Array.isArray(data.finance?.formula_trace) ? data.finance.formula_trace : []
  if (trace.length > 0) {
    md.push('## 附录：计算口径（每个数字怎么来的）', '')
    md.push('> 参数搞错时，看这张表最快——每行都给了公式和本次代入的数值。', '')
  md.push('> 表里的术语：**成本因子**＝保守/乐观档对成本的缩放倍数（基准档就是 1，不放不缩）；'
    + '**为何锚点用基准档**＝三档各算一遍，但谈判只能拿基准档出价；保守档是风险提醒，'
    + '宁可按最差情况准备。', '')
    md.push('| 组 | 指标 | 计算口径 | 本次代入 | 结果 |', '| --- | --- | --- | --- | --- |')
    for (const r of trace) {
      md.push(`| ${r.group} | ${r.metric} | ${r.formula} | ${r.substituted} | **${r.result}** |`)
    }
    md.push('')
  }

  // 白话速查：本报告大量使用行业口径，不看这节会读不懂
  md.push('## 附：看不懂的话先看这里（白话版）', '')
  md.push('> 这节不用记，遇到不懂的词回来查一眼就行。', '')
  md.push('| 报告里的说法 | 大白话 |', '| --- | --- |')
  md.push(gl.md)
  md.push('')

  md.push('---', '')
  const _outerTail = outer.distance_bands?.length ? '；外圈因范围过大不报份额' : ''
  md.push(inner.source === 'valhalla' || inner.source === 'osrm' || inner.source === 'cloud'
    ? `> 等时圈为${inner.source === 'cloud' ? '云端真实路网' : '本地路网'}计算，已去除沿主干道走廊的细长尖刺${_outerTail}。`
    : `> 等时圈为直线估算【估算】，遇江面/快速路会高估可达范围${_outerTail}。`)
  md.push('> 数据来源：高德/腾讯 POI、本地路网引擎、用户录入调研表。'
    + '—— 竞品和配套是从地图公司的商家库抓的，距离和走路时间是用本地导航引擎按真实道路算的，'
    + '财务参数是你自己填的。建议拿这份跟现场实测对一遍再拍板。')
  md.push('')
  md.push('---', '')
  md.push('### 免责声明', '')
  for (const l of DISCLAIMER_LINES) md.push('- ' + l)

  const markdown = md.join('\n')

  const segSelf = Array.isArray(d.segments) ? d.segments.find((s) => s.is_self) : null
  const segTotal = Array.isArray(d.segments) ? d.segments.reduce((a, s) => a + s.count, 0) : 0
  const segPlain = segSelf
    ? `你的直接对手是「${scaleLabelBy(segSelf)}」：${segSelf.count} 家${segSelf.avg_cost > 0 ? `，平均人均 ${segSelf.avg_cost} 元` : '，该段全部无高德人均数据，分段依据是店名与品类而非人均实证'}。其余 ${segTotal - segSelf.count} 家属于别的段——同品类不同规模、或不同菜系，是「协同或弱竞争」，不是直接对手。`
    : ''
  // v2.10.73 P1-3：与 MD 侧同口径的三态采样门槛——样本够才给差异，不够只说「未做比对」。
  // 门槛常量 TICKET_MIN_PRICED / TICKET_MIN_COVERAGE 在文件顶部，任何门店自动套用。
  const segTicketNote = (() => {
    const t = Number(data.finance?.space_model?.avg_ticket)
    const mk2 = Number(segSelf?.avg_cost)
    const cov = Number(segSelf?.cost_coverage ?? 0)
    if (!(t > 0) || !(mk2 > 0)) return ''
    const pricedN = Math.round((Number(segSelf?.count) || 0) * cov / 100)
    const enough = pricedN >= TICKET_MIN_PRICED && cov >= TICKET_MIN_COVERAGE
    if (!enough) {
      return `客单价市场校验：样本不足，未做比对。同段 ${segSelf.count} 家里只有 ${pricedN} 家在高德有人均价（有价率 ${cov}%），`
        + `这个 ${num(mk2)} 元只能当量级参考，不足以校验本报告假设的 ${num(t)} 元。`
        + `要真校验，请现场向 3~5 家同段门店询价，把结果填进调研表备注。`
    }
    if (Math.abs(t / mk2 - 1) < 0.3) return ''
    const gap = Math.round((t / mk2 - 1) * 100)
    return `客单价市场校验：本报告假设 ${num(t)} 元（业态区间内，故下文显示「匹配」），而同段 ${segSelf.count} 家中 ${pricedN} 家有价（有价率 ${cov}%），平均人均 ${num(mk2)} 元，差 ${gap > 0 ? '+' : ''}${gap}%。两者不是同一口径（高德人均 vs 菜单均价），但差一倍时结论会翻——先确认本店客单从哪来：若同段确实只有 ${num(mk2)} 元，营收假设需重估；若本店确实做高客单，请把差异化依据写进调研表备注。`
  })()

  const segRows = Array.isArray(d.segments) && d.segments.length > 0
    ? `<h3 id="sec-segment">竞争分段（品类 × 规模）</h3>
<p style="color:var(--ink2)">同一家餐厅，<b>品类相同但规模不同就不是竞品</b>：人均 28 元的粿条店和人均 252 元的粤菜馆，客群完全不重叠。
下表按「菜系 + 规模」把人分成几段，<b>★ = 你所在的段（直接竞品）</b>，其余段是协同或弱竞争。</p>
${segPlain ? `<p class="tip tip-note">${esc(segPlain)}</p>` : ''}
${segTicketNote ? `<p class="tip tip-warn">${esc(segTicketNote)}</p>` : ''}
<table><tr><th>分段</th><th>家数</th><th>人均</th><th>评分</th><th>有价率</th></tr>
${d.segments.map((s) => `<tr><td>${esc(scaleLabelBy(s))}${s.is_self ? ' ★' : ''}</td><td>${s.count}</td><td>${s.avg_cost > 0 ? `${s.avg_cost} 元` : '—'}</td><td>${s.avg_rating > 0 ? s.avg_rating : '—'}</td><td>${s.cost_coverage ?? 0}%</td></tr>`).join('')}</table>`
    : ''

  const vetoHtml = data.veto
    ? `<h2 id="sec-5">5. 场地核查（提醒，非否决）</h2><p class="ttline"><span class="tt" tabindex="0">规则来源<span class="tt-body">规则来源：${esc(data.veto.rule_source === 'custom' ? '用户自定义' : '内置示例')}（${esc(data.veto.rule_version)}）</span></span></p>
<p class="tip tip-note">本段是<b>备忘录，不是裁决</b>：缺什么就补什么，签约前补齐即可。系统只陈述事实，不输出任何结论性判词——证照与合规由承租方办理，业务链条自己会卡。</p>
<table class="kv"><tr><th>项</th><th>内容</th></tr>
<tr><td>硬伤</td><td><b>${data.veto.hard_reasons.length} 项</b></td></tr>
<tr><td>风险</td><td>${data.veto.major_risks.length} 项</td></tr>
<tr><td>待核实字段</td><td><b>${data.veto.missing_fields.length} 项</b>${data.veto.missing_fields.length > 0 ? `：${data.veto.missing_fields.map((x) => fieldLabel(x.field_key)).join('、')}` : ''}</td></tr>
${data.veto.hard_reasons.map((h) => `<tr><td>硬伤 ${esc(h.rule_id)}</td><td>${esc(h.rule_desc)}（${esc(h.field_key)}｜${esc(h.data_basis)}）</td></tr>`).join('')}
${data.veto.major_risks.map((r) => `<tr><td>风险 ${esc(r.rule_id)}</td><td>${esc(r.rule_desc)}（${esc(r.field_key)}）</td></tr>`).join('')}
</table>`
    : `<h2 id="sec-5">5. 场地核查（本段未执行）</h2>
<p class="tip tip-warn">
未提供调研表，<b>消防 / 排烟 / 电量 / 燃气 / 层高 / 门宽 等硬性条件未核查</b>。<br>
这不是「没问题」，是「还没查」。<br>
补齐：复制 <code>survey/_template.csv</code> 填好，跑
<code>node tools/run-site.mjs --profile=&lt;档案&gt; --address="&lt;地址&gt;" --survey=survey/&lt;你的表&gt;.csv</code>
</p>`

  const finHtml = data.finance
    ? (() => {
        const sc = data.finance.per_scenario ?? {}
        const order = ['base', 'pessimistic', 'optimistic'].filter((k) => sc[k])
        const keys = order.length > 0
          ? Object.keys(sc[order[0]] ?? {}).filter((k) => {
            const v = (sc[order[0]] ?? {})[k]
            return typeof v === 'number' || typeof v === 'string'
          })
          : []
        const label = { base: '基准', pessimistic: '保守', optimistic: '乐观' }
        const metric = {
          revenue: '月营业额（元）', net_profit: '月净利·会计口径（元）', monthly_cash_flow: '月现金净流（元）',
          roi: '年化 ROI',
          breakeven_revenue_daily: '保本日营业额（元）', payback_static_months: '回本·现金口径（月）',
          accounting_payback_months: '回本·会计口径（月）',
          max_rent_breakeven: '极限租金·保本（元/月）', max_rent_target: '极限租金·基准回本（元/月）',
          max_rent_ratio: '极限租金占营业额',
        }
        const sfHtml = data.finance.scenario_factors
        const sfTableHtml = !sfHtml ? '' : `<h3 id="sec-scenario">三档情景参数（报告据此可复算每一档）</h3>
<table><tr><th>情景</th><th>营收乘数</th><th>成本乘数</th><th>说明</th></tr>
${['base', 'pessimistic', 'optimistic'].map((k) => {
          const x = sfHtml[k]
          if (!x) return ''
          const note = k === 'base' ? '用户给定值直接测算'
            : k === 'pessimistic' ? '营收下调、成本上调（压力测算）'
              : '营收上调、成本下调（乐观假设）'
          return `<tr><td>${esc(x.label ?? k)}</td><td>×${x.revenue}</td><td>×${x.cost}</td><td>${note}</td></tr>`
        }).join('')}</table>
<p class="ttline"><span class="tt" tabindex="0">三档保本额为什么不同<span class="tt-body">保本日营业额 = 固定成本 × 成本乘数 ÷ (毛利率 − 税费率) ÷ 30；三档保本额因此<b>不相同</b>，差异全部来自成本乘数。</span></span></p>`
        return `<h2 id="sec-6">6. 财务测算</h2>${sfTableHtml}<table class="fin"><tr><th>指标</th>${order.map((k) => `<th>${label[k]}</th>`).join('')}</tr>
${keys.map((key) => `<tr><td>${esc(metric[key] ?? key)}</td>${order.map((k) => {
          const v = sc[k]?.[key]
          // 负数标红：亏损、负现金流、负 ROI 是真正的坏消息；
          // 回本/保本的 -1 是「该值不存在」的约定值，不是负数，不标红、也不直接印出来
          const neg = typeof v === 'number' && v < 0 && !key.startsWith('payback') && key !== 'breakeven_revenue_daily' ? ' class="neg"' : ''
          if (key === 'roi' && typeof v === 'number') return `<td${neg}>${(v * 100).toFixed(1)}%</td>`
          if (key === 'max_rent_ratio' && typeof v === 'number') return `<td${neg}>${(v * 100).toFixed(1)}%</td>`
          if ((key === 'payback_static_months' || key === 'accounting_payback_months') && typeof v === 'number') return `<td>${v > 0 ? v : '无法回本'}</td>`
          // -1 是引擎内部约定「这个数不存在」：保本点不存在（毛利率 ≤ 税率时，
          // 每卖一元反而亏钱，固定成本永远收不回）。不能印成 -1，用户完全看不懂。
          if (key === 'breakeven_revenue_daily' && typeof v === 'number') return `<td>${v > 0 ? num(v) : '无法保本'}</td>`
          return `<td${neg}>${num(v)}</td>`
        }).join('')}</tr>`).join('')}</table>
${Array.isArray(data.finance.low_confidence_params) && data.finance.low_confidence_params.length > 0 ? `<p class="ttline"><span class="tt" tabindex="0">⚠️ 低置信参数（${data.finance.low_confidence_params.length} 项）<span class="tt-body">低置信参数（<b>相关数值按【预估】看待，须现场核实</b>）：${esc(data.finance.low_confidence_params.join('、'))}</span></span></p>` : ''}
${data.finance.rent_ceiling && Number.isFinite(Number(data.finance.rent_ceiling.target_payback_months)) ? `<h3 id="sec-rentcap">极限租金反推（${esc(scenLabel(data.finance.rent_ceiling.scenario))}档｜基准回本 ${num(data.finance.rent_ceiling.target_payback_months)} 个月）</h3>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>净利=0 时的租金上限</td><td>${num(data.finance.rent_ceiling.rent_ceiling_breakeven)} 元/月</td></tr>
<tr><td>基准回本时的租金上限</td><td>${num(data.finance.rent_ceiling.rent_ceiling_at_target)} 元/月</td></tr>
<tr><td>当前租金</td><td>${num(data.finance.rent_ceiling.current_rent)} 元/月</td></tr>
<tr><td>按目标口径需降</td><td>${data.finance.rent_ceiling.above_ceiling_at_target > 0 ? `${num(data.finance.rent_ceiling.above_ceiling_at_target)} 元/月` : `无需降（空间 ${num(Math.abs(data.finance.rent_ceiling.above_ceiling_at_target))} 元/月）`}</td></tr>
<tr><td>当前租金 vs 保本租金上限</td><td>当前 ${num(data.finance.rent_ceiling.current_rent)} 元/月，上限 ${num(data.finance.rent_ceiling.rent_ceiling_breakeven)} 元/月${data.finance.rent_ceiling.above_ceiling_at_breakeven > 0 ? `，<b>超出 ${num(data.finance.rent_ceiling.above_ceiling_at_breakeven)} 元/月 → 按现租金签订本项目为亏损</b>` : `，<b>距上限还有 ${num(Math.abs(data.finance.rent_ceiling.above_ceiling_at_breakeven))} 元/月空间</b>`}</td></tr></table>` : ''}
${(() => {
  const b = (data.finance.per_scenario ?? {}).base ?? {}
  const pv = b.payback_verdict
  if (!pv) return ''
  const mk = (lv, lb) => ({
    too_good: '🔍 估算回本偏短，建议核实参数', excellent: '✅ 优秀', acceptable: '🟡 可接受上限', risky: '⚠️ 风险偏高',
    very_risky: '❌ 按本次估算明显偏长', no_value: '⛔ 按本次估算超出常见经验区间', never: '⛔ 无法回本',
  }[lv] ?? lb)
  const pvc = b.payback_verdict_cash
  return `<h3 id="sec-payback">回本周期参考标尺（估算 · 仅供参考）</h3>
${(() => {
  const tgt = data.finance?.rent_ceiling?.target_payback_months ?? data.finance?.space_model?.target_payback_months
  const bmkH = data.benchmark ?? {}
  const bmMed = typeof bmkH.payback_median === 'number' && bmkH.payback_median > 0 ? bmkH.payback_median : null
  const bmMin = typeof bmkH.payback_min === 'number' ? bmkH.payback_min : null
  const bmMax = typeof bmkH.payback_max === 'number' ? bmkH.payback_max : null
  const ratioTxt = (bmMed !== null && tgt > 0) ? (tgt / bmMed).toFixed(2) : '—'
  if (typeof tgt !== 'number' || tgt <= 0 || bmMed === null) return ''
  const extraPctH = Math.round((tgt / bmMed - 1) * 100)
  return `<p style="color:var(--ink2);background:#f5f5f5;padding:8px 10px;border-left:3px solid #999;font-size:13px">`
    + `📐 <b>两套标尺</b>：本报告用的「基准回本 ${tgt} 个月」来自业态参数库（行业实际观测中位）；`
    + `而行业基准库里「<b>${esc(bmkH.matched_format ?? '该业态')}</b>」的 ${benchScale().cities} 城回本中位是 <b>${bmMed} 个月</b>`
    + (bmMin !== null && bmMax !== null ? `（区间 ${bmMin}~${bmMax}，${benchScale().cities} 城估算值）` : '（${benchScale().cities} 城估算值）')
    + `。目标是中位的 <b>${ratioTxt} 倍</b>（比行业常态多要 <b>${extraPctH}%</b> 的月数）`
    + `——<b>${tgt} 个月不是行业常态，是偏紧的要求</b>。</p>`
})()}
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>会计口径回本（基准档）</td><td><b>${b.accounting_payback_months > 0 ? num(b.accounting_payback_months) + ' 个月' : '无法回本'}</b> → <b>${b.accounting_payback_months > 0 ? mk(pv.level, pv.label) : esc(pv.note || '现金流或净利为负，回本周期不存在')}</b></td></tr>
${pvc ? `<tr><td>现金流口径回本（基准档）</td><td>${b.payback_static_months > 0 ? num(b.payback_static_months) + ' 个月 → ' + mk(pvc.level, pvc.label) : '无法回本 → ' + esc(pvc.note || '月现金流为负，回本周期不存在')}</td></tr>` : ''}
<tr><td>判读依据</td><td>${pvc && pvc.level !== pv.level
  ? `会计口径：${esc(pv.note)}｜现金流口径：${esc(pvc.note)}`
  : esc(pv.note)}</td></tr>
${pvc && pvc.level !== pv.level ? `<tr><td>为什么两个数不一样</td><td>现金流不扣装修摊销，所以永远比会计口径短。两个口径落在不同档位，说明这门生意对「投入是否计入折旧」很敏感：装修投入越大，两个数差得越多</td></tr>` : ''}</table>
<p class="tip tip-note">
<b>行业实操标尺</b>（装修投入几百万的重资产大店）<br>
✅ <b>24–36 个月（2–3 年）＝ 优秀门店</b>　🟡 <b>≤48 个月（4 年）＝ 可勉强接受的上限</b><br>
⚠️ 49–60 个月＝风险偏高　❌ 61–84 个月（5–7 年）＝风险极高　⛔ <b>&gt;84 个月（7–8 年）＝按经验标尺明显偏长（估算）</b><br>
<span style="color:var(--ink3)">经验标尺，只用来给算出来的回本月数贴标签，不反过来影响测算结果。</span>
</p>`
})()}
${data.finance.recommendation ? (() => {
  const rec = data.finance.recommendation
  const gapCell = rec.anchor_unreachable
    ? '<b>不可达</b>（零租金也达不到基准回本）'
    : rec.gap_to_target > 0
      ? `需降 ${num(rec.gap_to_target)} 元/月`
      : `<b>无需降</b>，尚有余量 ${num(Math.abs(rec.gap_to_target))} 元/月`
        + (typeof rec.rent_headroom_pct === 'number' && rec.rent_headroom_pct !== 0
          ? `（当前租金 ${num(data.finance.rent_ceiling.current_rent)} 元/月，锚点 ${num(rec.target_rent)} 元/月，`
            + `安全余量占锚点 ${(Math.abs(rec.rent_headroom_pct) * 100).toFixed(0)}%）`
          : '')
  return `<h3 id="sec-refcalc">参考测算值（估算 · 仅供参考）</h3>
<p class="ttline"><span class="tt" tabindex="0">边界<span class="tt-body">边界：以下数字随输入变化，敏感度中标「会翻转」的参数需先实测；<b>不是出价建议</b>，谈多少由你决定。</span></span></p>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>谈判锚点</td><td>${rec.anchor_unreachable ? '<b>不可达</b>（即便零租金，压力测试档也达不到基准回本）' : `<b>${num(rec.target_rent)}</b> 元/月（取自${scenLabel(rec.based_on_scenario)}档）`}</td></tr>
<tr><td>保本红线</td><td>${num(rec.ceiling_rent)} 元/月</td></tr>
${typeof rec.target_rent_conservative === 'number' ? `<tr><td>压力下限（保守档）</td><td>锚点 ${num(rec.target_rent_conservative)} 元/月 ｜ 保本 ${num(rec.ceiling_rent_conservative)} 元/月 —— 「营收降 15% 且成本涨 5%」时的最坏情况，<b>不作为谈判出价</b></td></tr>` : ''}
<tr><td>距锚点</td><td>${gapCell}</td></tr>
<tr><td>当前租售比</td><td>${(rec.current_rent_ratio * 100).toFixed(1)}%（${esc(rec.rent_ratio_label)}健康线 ${(rec.rent_ratio_healthy_max * 100).toFixed(0)}%，警戒线 ${(rec.rent_ratio_warning_max * 100).toFixed(0)}%）→ <b>${esc({ healthy: '健康', watch: '偏高', breach: '高于内置经验阈值' }[rec.rent_ratio_verdict] ?? rec.rent_ratio_verdict)}</b></td></tr>
</table>
${rec.rent_ratio_hint ? `<p style="color:var(--ink2)">${esc(rec.rent_ratio_hint)}</p>` : ''}
<p class="ttline"><span class="tt" tabindex="0">取值方式<span class="tt-body"><b>取值方式</b>：谈判锚点取<b>基准档</b>。保守档不参与取锚点，它只是压力测试下的下限，单独列出供风险参考——拿压力测试值出价等于按最坏情况要价，谈不成。</span></span></p>
<p class="tip tip-note">锚点不是「砍到这个价就签」，而是「高于这个价，按常规经营预期就回不了本（压力下限另列，不是出价依据）」。${(() => {
      const cur = rec.target_rent + rec.gap_to_target
      const pct = cur > 0 ? rec.gap_to_target / cur : 0
      if (pct > 0.3) return `需降幅度达当前租金的 ${Math.round(pct * 100)}%：这通常不是「租金贵」，而是这笔交易结构不成立——应重核人力与投入，或改谈免租期、装修补贴、保底+抽成。`
      if (pct < -0.3) return `当前租金低于承受上限 ${Math.round(Math.abs(pct) * 100)}%：价格层面很宽松，谈判重点应转向免租期、递增条款与装修补贴，而不是继续压价。`
      return '锚点与当前租金差距在 30% 以内，属正常议价区间。'
    })()}</p>`
})() : ''}`
      })()
    : `<h2 id="sec-6">6. 财务测算（本段未执行）</h2>
<p class="tip tip-warn">
未提供财务参数，<b>回本周期 / 极限租金 / 租期现金流 / 敏感度 全部未计算</b>。<br>
缺了这几个数，报告只能回答「周边有多少对手」，回答不了「这个价能不能租」。<br>
需要 6 个数：<code>daily_revenue</code> <code>gross_margin</code> <code>monthly_rent</code>
<code>monthly_labor</code> <code>monthly_other_fixed</code> <code>initial_investment</code><br>
补齐：复制 <code>survey/_template.csv</code> 填好，跑
<code>node tools/run-site.mjs --profile=&lt;档案&gt; --address="&lt;地址&gt;" --survey=survey/&lt;你的表&gt;.csv</code>
</p>`

  const popHtml = (() => {
    const d = data.demand
    if (d && d.demand_score) {
      const p = d.proxies ?? {}
  // 密度分母写明实际半径（与「步行10分圈」不是同一个圈）
  const _innerR = d.demand?.inner_radius_m
  const innerLabel = typeof _innerR === 'number' && _innerR > 0
    ? `${_innerR}m 圆（≈${(Math.PI * (_innerR / 1000) ** 2).toFixed(2)} km²）`
    : '圈内面积'
      const rows = [
        `<tr><td>住宅密度</td><td>${p.residential_density_per_km2 ?? '—'} 个/km²</td><td>住宅区 POI ÷ 扫描面积</td></tr>`,
        `<tr><td>职住比</td><td>${p.job_housing_ratio ?? '—'}</td><td>写字楼 POI ÷ 住宅区 POI（&gt;1 偏就业型）</td></tr>`,
        `<tr><td>配套成熟度</td><td>${p.amenity_count ?? '—'}</td><td>购物中心 + 学校 + 地铁站</td></tr>`,
        `<tr><td>咖啡密度</td><td>${p.coffee_density_per_km2 ?? '—'} 个/km²</td><td>精品咖啡 POI ÷ ${innerLabel}（消费力代理）</td></tr>`,
        `<tr><td>银行密度</td><td>${p.bank_density_per_km2 ?? '—'} 个/km²</td><td>银行网点 POI ÷ ${innerLabel}</td></tr>`,
        `<tr><td>高端餐饮密度</td><td>${p.premium_dining_density_per_km2 ?? '—'} 个/km²</td><td>连锁高端餐饮 POI ÷ ${innerLabel}</td></tr>`,
      ]
      if (d.nearest?.metro) rows.push(`<tr><td>最近地铁</td><td>${esc(d.nearest.metro.name)} ${d.nearest.metro.distance_m}m</td><td>高德最近站点检索</td></tr>`)
      const caveat = d.proxy_caveat && typeof d.proxy_caveat === 'object'
        ? `<p class="tip tip-warn"><b>代理指标的已知偏差：</b><br>${Object.entries(d.proxy_caveat).map(([k, v]) => `· ${esc(k)}：${esc(v)}`).join('<br>')}</p>`
        : ''
      return `<h2 id="sec-4">4. 需求侧代理指标</h2>
<p class="ttline"><span class="tt" tabindex="0">数据源与口径<span class="tt-body">数据源：高德 POI 自动采集（${esc(d.captured_at ?? '—')}）｜扫描半径 ${d.radius_m ?? '—'}m。以下全部为<b>代理指标，不是实测人口</b>。</span></span></p>
<table><tr><th>指标</th><th>值</th><th>怎么来的</th></tr>${rows.join('')}</table>
<p class="concl">综合需求强度：${d.demand_score.score}/100（数据完整度 ${Math.round((d.data_completeness ?? 0) * 100)}%，置信度 ${esc(d.confidence ?? '—')}）</p>
${caveat}${populationHtml(data)}`
    }
    return `<h2 id="sec-4">4. 需求侧代理指标</h2>${populationHtml(data)}<p class="tip tip-warn">⚠️ <b>POI 代理指标未计算</b>：本点位尚未跑需求侧采集。<br>补齐：在开发工作区运行 <code>python scripts/demand-fetch.py "地址" --radius 3000 --out survey/demand/&lt;store_id&gt;.json</code><br><b>禁止用竞品数量反推人口规模。</b></p>`
  })()

  // 编号规则：只有 h2 章节编号（1–7），所有 h3 一律不编号。
  // 原按「2.1/2.2/2.3」递推的写法在缺节时会跳号，且与 Markdown 版编号对不上，已废除。
  const tierHtml = tier === null ? '' : `<h3 id="sec-tier">竞品三级分层</h3><table><tr><th>层级</th><th>划分依据</th><th>家数</th><th>对选址的含义</th></tr>
<tr><td>直接竞品</td><td>同品类 + 同价位段</td><td><b>${tier.directCount}</b></td><td>真正的对手，决定你能拿多少份额</td></tr>
<tr><td>替代竞品</td><td>同品类、不同价位段</td><td>${tier.substituteCount}</td><td>客群会互相流动（聚餐/宴请档期最明显）</td></tr>
<tr><td>间接竞品</td><td>不同品类</td><td>${tier.indirectCount}</td><td>抢同一笔餐饮预算，但不是同一场景</td></tr></table>
${tier.subList.length > 0 ? `<p style="color:var(--ink2)">替代层明细：${esc(tier.subList.map((s) => `${scaleLabelBy(s)} ${s.count} 家${s.avg_cost > 0 ? `（人均 ${s.avg_cost}）` : ''}`).join('；'))}</p>` : ''}`

  // 业态 × 截流等级 适配矩阵（2026-12-02 用户要求）
  // 判据：该业态在广州基准行的「月租金 ÷ 月营业额」叠加截流乘数后，
  //      与该业态自己的租售比健康线/警戒线比较。营业额涨得比租金快——这正是好位置值得抢的原因。
  const cmHtml = (() => {
    const cm = data.catchmentMatrix
    if (!cm || !Array.isArray(cm.rows) || cm.rows.length === 0) return ''
    const cur = String(data.catchment?.code ?? '').toUpperCase()
    const LEVELS = cm._levels ?? []
    const st = { fit: ['✓', '#1a7f37', '在健康线内'], tight: ['△', '#b26a00', '健康线~警戒线'], unfit: ['×', '#c62828', '超警戒线'] }
    const head = LEVELS.map((l) => `<th>${esc(l.code)}<br><span style="font-weight:400;color:var(--ink3);font-size:11px">×${l.multiplier}</span></th>`).join('')
    // 默认展示与本点位同段的业态，其余折叠（51 行平铺没人看）
    const mineKey = (() => {
      const self = (data.dedupe?.segments ?? []).find((s) => s.is_self)
      return self?.key ?? ''
    })()
    const sortKey = (r) => (r.key === mineKey ? -2 : r.format === (data.benchmark?.matched_format ?? '') ? -1 : 0)
    const sorted = [...cm.rows].sort((a, b) => sortKey(a) - sortKey(b))
    const bodyRow = (r) => {
      const cells = LEVELS.map((l) => {
        const c = (r.levels ?? []).find((x) => x.level === l.code)
        if (!c) return '<td>—</td>'
        const s = st[c.state] ?? ['?', 'inherit', '']
        const hl = cur === l.code ? ' style="outline:2px solid var(--info-ink);outline-offset:-2px"' : ''
        return `<td${hl}><span style="color:${s[1]};font-weight:600">${s[0]}</span> ${(c.rent_ratio * 100).toFixed(0)}%</td>`
      }).join('')
      const mark = r.key === mineKey ? ' ◀ 本段' : ''
      return `<tr><td>${esc(r.format)}${mark}</td>${cells}</tr>`
    }
    const top = sorted.slice(0, 3).map(bodyRow).join('')
    const rest = sorted.slice(3).map(bodyRow).join('')
    return `<h3 id="sec-matrix">业态 × 截流等级 适配矩阵</h3>
<p style="color:var(--ink2);font-size:13px">判据：该业态在广州基准行的<b>租售比</b>（月租金 ÷ 月营业额），叠加截流乘数后与它自己的健康线比较。营业额随位置涨得比租金快——这正是好位置值得抢的原因；L5 死角位租降不下来，几乎全业态都超线。</p>
<table style="font-size:13px"><tr><th>业态</th>${head}</tr>${top}</table>
${rest ? `<details style="margin-top:8px"><summary style="cursor:pointer;color:var(--ink2);font-size:13px">展开全部 ${cm.rows.length} 个业态</summary><div style="max-height:420px;overflow:auto"><table style="font-size:13px"><tr><th>业态</th>${head}</tr>${rest}</table></div></details>` : ''}
<p class="tip tip-note"><b>怎么读这张表</b>：格子里的百分比是<b>该业态在该截流等级的租售比</b>。
✓ 在健康线内 ｜ △ 健康线与警戒线之间 ｜ × 超警戒线。${cur ? `本点位判定为 <b>${esc(cur)}</b>，对应列已高亮。` : ''}
<br>${esc(cm._basis ?? '')}
<br><span style="color:var(--ink3)">${esc(cm._disclaimer ?? '')}</span></p>`
  })()

  const compHtml = comp
    ? `<h3 id="sec-capture">截流定级与势力归属</h3><table>
<tr><td>截流定级</td><td><b>${esc(comp.label)}</b>（${esc(comp.level)}）</td></tr>
<tr><td>圈内最近竞品（<b>全品类</b>）</td><td>${esc(comp.nearestName)} ${comp.nearestM} m —— 距离上贴脸，但是否同段对手要看上面的分段表：贴脸只说明人流会从它门口过，不等于抢同一批客</td></tr>
<tr><td>Top1 覆盖范围占比</td><td>${esc(comp.top1Name)} ${comp.top1Pct}%</td></tr>
<tr><td>Top3 合计覆盖范围占比</td><td>${comp.top3Pct}%</td></tr>
<tr><td>Voronoi 归属</td><td>本点位落在「${esc(comp.centerCell)}」的势力范围内</td></tr></table>
<p style="color:var(--ink2)">${comp.reasons.map((r) => esc(r)).join('；')}</p>`
    : ''

  const leaseLm = data.finance?.lease_model
  // 租期段依赖 6 个字段，任何一个缺失都会在模板里印成 undefined。
  // 引擎在某些业态（capacity_mode=none 且没有租期参数）下不产出完整 lease_model，
  // 所以这里要求字段齐备才渲染，缺就整段不出。
  const leaseReady = leaseLm
    && Number.isFinite(Number(leaseLm.term_years))
    && Number.isFinite(Number(leaseLm.rent_escalation_pct))
    && Number.isFinite(Number(leaseLm.renovation_cycle_years))
    && Number.isFinite(Number(leaseLm.required_term_years))
    && Number.isFinite(Number(leaseLm.suggested_target_payback_months))
  const leaseHtml = leaseReady
    ? (() => {
        const verdict = { healthy: '回本充分', tight: '回本偏晚', fail: '租期内收不回投资' }[leaseLm.verdict] ?? leaseLm.verdict
        return `<h3 id="sec-lease">租期现金流（${leaseLm.term_years} 年合同）</h3>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>租金年递增</td><td>${(leaseLm.rent_escalation_pct * 100).toFixed(1)}%</td></tr>
<tr><td>翻新</td><td>每 ${leaseLm.renovation_cycle_years} 年 ${num(leaseLm.renovation_cost)} 元</td></tr>
<tr><td>容纳基准回本所需租期</td><td>≥${leaseLm.required_term_years} 年（按<b>基准</b> ${leaseLm.suggested_target_payback_months} 个月 × 2，含回本后等长赚钱期）</td></tr>
<tr><td>租期内回本</td><td><b>${leaseLm.payback_month > 0 ? `${leaseLm.payback_month} 个月（${leaseLm.payback_year} 年）` : '未回本'}</b> → ${esc(verdict)}<br><span style="color:var(--ink3);font-size:13px">这是<b>现金流</b>口径，与上一行「目标口径」不同：目标 ${leaseLm.suggested_target_payback_months} 个月，按当前收益实际是 ${leaseLm.payback_month > 0 ? `${leaseLm.payback_month} 个月` : '租期内回不来'}</span></td></tr>
<tr><td>累计付租</td><td>${num(leaseLm.total_rent_paid)} 元</td></tr>
<tr><td>累计翻新</td><td>${num(leaseLm.total_renovation)} 元</td></tr>
<tr><td>期末累计现金</td><td>${num(leaseLm.ending_cumulative)} 元</td></tr></table>
${leaseLm.term_warning ? `<p style="color:var(--danger)">⚠️ ${esc(leaseLm.term_warning)}</p>` : ''}
${leaseLm.term_capacity_warning ? `<p style="color:var(--danger)">⚠️ ${esc(leaseLm.term_capacity_warning)}</p>` : ''}
${leaseLm.target_payback_mismatch ? `<p style="color:var(--danger)">⚠️ ${esc(leaseLm.target_payback_note)}</p>` : ''}
<table class="yearly"><caption>逐年现金流（元）</caption><tr><th>年</th><th>月租金</th><th>年度现金净流</th><th>翻新</th><th>累计现金</th></tr>
${leaseLm.yearly.map((y) => `<tr><td>${y.year}</td><td>${num(y.rent_monthly)}</td><td>${num(y.net_profit)}</td><td>${y.renovation ? num(y.renovation) : '—'}</td><td>${num(y.cumulative)}</td></tr>`).join('')}</table>`
      })()
    : ''

  const spLm = data.finance?.space_model
  // 非餐饮：没有座位/翻台，但坪效与单方造价是算出来的，必须照原样给出——
  // 早期版本落到「未计算」分支，把唯一能给的数吞掉了。
  // 流量驱动业态（茶饮等）：座位与坪效都不成立，只给财务门槛。
  // 刻意不印坪效/座位/翻台——这三个数对这类业态是伪指标（2026-12-02 用户指出）。
  const spaceNoneHtml = spLm && spLm.capacity_mode === 'none'
    ? `<h3 id="sec-space">财务门槛（不做座位与坪效产能推断）</h3>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>建筑面积</td><td>${num(spLm.area_sqm)} ㎡（只用于租金单价与单方造价，<b>不用于推断产能</b>）</td></tr>
<tr><td><b>保本业绩（估算）</b></td><td>每日最低 <b>${beVal(Math.round(spLm.breakeven_revenue_monthly / 30))}</b> / 每月最低 <b>${beVal(spLm.breakeven_revenue_monthly)}</b>${beNever(spLm) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏；由租金、人力、其他固定、摊销和毛利率反推，<b>不是预测值</b>'}</td></tr>
<tr><td>单方造价</td><td>${num(spLm.investment_per_sqm)} 元/㎡（每平米投了多少钱：装修+设备+其他初始投入）</td></tr>
<tr><td>营业额从哪来</td><td><b>常规日单量 × 点位截流乘数</b>，不经过面积。常规单量取业态基准；截流力 L1×1.30 / L2×1.10 / L3×1.00 / L4×0.65 / L5×0.15 按现场动线判定</td></tr>
<tr><td>为什么不给座位 / 翻台</td><td>这类门店多数没有座位、或座位只是等候区，外带与外卖占大头；翻台率不反映经营，套用只会编出假数</td></tr>
<tr><td>为什么不给坪效</td><td>营业额由动线人流决定、与面积几乎无关：5㎡ 卡在主动线出入口可日销上万，100㎡ 开在次动线可能只有几千。坪效的分母在这里是伪变量</td></tr>
${Number(spLm.typical_ticket_max) > 0 ? (() => {
  // 客单价是纯标签校验，与产能模型无关：none / per_sqm 同样要给结论，
  // 否则报告只写「未校验」，而同一屏又显示具体假设客单价，自相矛盾。
  const tTxt = Number(spLm.avg_ticket) > 0 ? `${num(spLm.avg_ticket)} 元` : '未提供'
  const okCell = Number(spLm.avg_ticket) > 0
    ? (spLm.ticket_matches_format === true ? '匹配' : '⚠️ 与业态标签不符')
    : '未提供客单价，未校验'
  const danger = Number(spLm.avg_ticket) > 0 && spLm.ticket_matches_format !== true
  let rows = `<tr><td>客单价校验</td><td${danger ? ' style="color:var(--danger)"' : ''}>${tTxt} ｜ 该业态典型 ${num(spLm.typical_ticket_min)}~${num(spLm.typical_ticket_max)} 元 ｜ ${okCell}</td></tr>`
  if (spLm.ticket_matches_format !== true && spLm.ticket_note) {
    rows += `<tr><td>客单价说明</td><td style="color:var(--danger)">${esc(spLm.ticket_note)}</td></tr>`
  }
  return rows
})() : ''}</table>
${(spLm.warnings ?? []).map((w) => `<p style="color:var(--danger)">⚠️ ${esc(w)}</p>`).join('')}`
    : ''
  const spacePerSqmHtml = spLm && spLm.capacity_mode === 'per_sqm'
    ? `<h3 id="sec-space">坪效门槛与投入对账（不做座位产能评估）</h3>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>建筑面积</td><td>${num(spLm.area_sqm)} ㎡（非餐饮不切厨房，全部按营业面积计）</td></tr>
<tr><td><b>保本坪效</b></td><td>${beVal(spLm.breakeven_revenue_per_sqm_month, ' 元/㎡/月')}（按<b>建筑面积</b>）${beNever(spLm) ? BE_NEVER_NOTE : '—— 每平米每月做不到这个数就是亏；由租金、人力、摊销反推，<b>不是本店预测值</b>'}</td></tr>
<tr><td><b>目标坪效</b></td><td>${num(spLm.target_revenue_per_sqm_month)} 元/㎡/月（按<b>建筑面积</b>）—— ${num(spLm.target_payback_months)} 个月回本需要做到的坪效</td></tr>
<tr><td>单方造价</td><td>${num(spLm.investment_per_sqm)} 元/㎡</td></tr>
<tr><td><b>保本业绩（估算）</b></td><td>每日最低 <b>${beVal(Math.round(spLm.breakeven_revenue_monthly / 30))}</b> / 每月最低 <b>${beVal(spLm.breakeven_revenue_monthly)}</b>${beNever(spLm) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏'}；用月租、人力、其他固定、摊销和毛利率反推，不是预测值</td></tr>
<tr><td>营业额从哪来</td><td><b>本工具不预测营业额</b>。填了实测/目标营业额，它只判盈亏；没填就只给门槛</td></tr>
<tr><td>为什么不给座位 / 翻台</td><td>座位×翻台只在<b>餐饮堂食</b>成立；外带、批发、线上等业态不以座位数为约束，套用只会编出假数</td></tr>
${Number(spLm.typical_ticket_max) > 0 ? (() => {
  const tTxt = Number(spLm.avg_ticket) > 0 ? `${num(spLm.avg_ticket)} 元` : '未提供'
  const okCell = Number(spLm.avg_ticket) > 0
    ? (spLm.ticket_matches_format === true ? '匹配' : '⚠️ 与业态标签不符')
    : '未提供客单价，未校验'
  const danger = Number(spLm.avg_ticket) > 0 && spLm.ticket_matches_format !== true
  let rows = `<tr><td>客单价校验</td><td${danger ? ' style="color:var(--danger)"' : ''}>${tTxt} ｜ 该业态典型 ${num(spLm.typical_ticket_min)}~${num(spLm.typical_ticket_max)} 元 ｜ ${okCell}</td></tr>`
  if (spLm.ticket_matches_format !== true && spLm.ticket_note) {
    rows += `<tr><td>客单价说明</td><td style="color:var(--danger)">${esc(spLm.ticket_note)}</td></tr>`
  }
  return rows
})() : ''}</table>
${(spLm.warnings ?? []).filter((w) => !String(w).startsWith('非餐饮业态：')).map((w) => `<p style="color:var(--danger)">⚠️ ${esc(w)}</p>`).join('')}`
    : ''
  const spaceHtml = spLm && spLm.available
    ? `<h3 id="sec-space">空间容量（面积 ↔ 营收对账）</h3>
<table class="kv"><tr><th>项</th><th>值</th></tr>
<tr><td>面积口径链</td><td>建筑面积 ${num(spLm.area_sqm)} ㎡ → 套内 ${num(spLm.indoor_area_sqm)} ㎡（实用率 ${(spLm.util_rate * 100).toFixed(1)}%）→ 后厨 ${num(spLm.kitchen_area_sqm)} ㎡（占<b>套内</b> ${(spLm.kitchen_ratio * 100).toFixed(0)}%，折全店 ${(spLm.kitchen_area_sqm / spLm.area_sqm * 100).toFixed(1)}%）→ 前厅（营业）${num(spLm.operating_area_sqm)} ㎡</td></tr>
<tr><td>座位数</td><td>${spLm.seats}（${spLm.seat_source === 'derived' ? `按前厅每座 ${num(spLm.seat_area_sqm)} ㎡ 推算` : spLm.seat_source === 'input' ? '调用方提供' : '无法确定'}）</td></tr>
<tr><td>实用率口径</td><td>套内 ÷ 建筑面积 = ${(spLm.util_rate * 100).toFixed(1)}%；默认值来自广州商场铺 12 个样本，<b>街铺公摊小、实用率通常 0.80~0.90</b>，照搬默认值会少算座位，建议按实测产权/测绘面积填写</td></tr>
${spLm.turnover_per_day >= 0 ? (() => {
  const tbl = Number(spLm.tables) > 0 && Number(spLm.table_size) > 0
    ? ` ｜ 桌口径 ${num(spLm.turnover_tables_per_day)} 次/日（${num(spLm.tables)} 桌 × ${num(spLm.table_size)} 人）`
    : ''
  const utilRow = (spLm.utilization_pct == null || spLm.utilization_pct < 0)
    ? `<tr><td>日均客流</td><td>${num(spLm.daily_customers)} 人（按营业额 ÷ 客单价推算）</td></tr>`
    : `<tr><td>日均客流 / 容量利用率</td><td>${num(spLm.daily_customers)} 人 / ${spLm.utilization_pct}%（分母：${spLm.utilization_basis ?? '座位数 × 业态翻台上限'}；越接近上限说明营收已顶到座位容量）</td></tr>`
  return `<tr><td>翻台率</td><td>座口径 ${num(spLm.turnover_per_day)} 次/日${tbl}</td></tr>` + utilRow
})() : ''}
${spLm.implied_daily_revenue_normal > 0 ? (() => {
  const capDaily = (Number(spLm.seats) > 0 && Number(spLm.turnover_cap_per_day) > 0 && Number(spLm.avg_ticket) > 0)
    ? Number(spLm.seats) * Number(spLm.turnover_cap_per_day) * Number(spLm.avg_ticket)
    : 0
  const capTxt = capDaily > 0 ? `；<b>物理上限 ${num(capDaily)} 元/日</b>（× 上限 ${num(spLm.turnover_cap_per_day)} 次/日）` : ''
  const mark = spLm.input_consistency === 'ok'
    ? ''
    : (spLm.input_consistency === 'not_evaluated' ? '（比值仅参考，估算营收不参与匹配判定）' : ' ⚠️ 不自洽')
  return `<tr><td>面积产能校验</td><td>该面积<b>常规产能</b> ${num(spLm.implied_daily_revenue_normal)} 元/日（${num(spLm.seats)} 座 × 常态翻台 ${num(spLm.normal_turnover_per_day)} 次/日 × 客单 ${num(spLm.avg_ticket)} 元）${capTxt}；当前假设占常规产能 <b>${(spLm.revenue_vs_normal_ratio * 100).toFixed(1)}%</b>${mark}</td></tr>`
})() : ''}
${spLm.breakeven_turnover_per_day >= 0 ? `<tr><td>建议翻台率</td><td>保本 ${num(spLm.breakeven_turnover_per_day)} 次/日（会计口径） ｜ ${num(spLm.target_payback_months)} 个月回本需 ${num(spLm.target_turnover_per_day)} 次/日 ｜ 业态上限 ${num(spLm.turnover_cap_per_day)} → ${spLm.turnover_cap_per_day > 0 && spLm.target_turnover_per_day <= spLm.turnover_cap_per_day ? '✅ 门槛在上限内' : '⛔ 超过上限，这个「面积 × 租金」组合做不出来'}</td></tr>` : ''}
${spLm.avg_ticket > 0 && spLm.ticket_matches_format !== true ? `<tr><td>客单价校验</td><td style="color:var(--danger)">${spLm.avg_ticket} 元 ｜ 该业态典型 ${spLm.typical_ticket_min}~${spLm.typical_ticket_max} 元 ｜ ⚠️ 与业态标签不符</td></tr>` : ''}
${spLm.avg_ticket > 0 && spLm.ticket_matches_format === true ? `<tr><td>客单价校验</td><td>${spLm.avg_ticket} 元 ｜ 该业态典型 ${spLm.typical_ticket_min}~${spLm.typical_ticket_max} 元 ｜ 匹配</td></tr>` : ''}
${(() => {
  const RISK_MARK_HTML = {
    red: "⛔ 现实可行性低", yellow: "⚠️ 偏低薄利", green: "✅ 合理",
    high: "⚠️ 高于常态", impossible: "⛔ 超物理上限",
    not_evaluated: "— 未评价",
  }
  if (!(spLm.turnover_risk && RISK_MARK_HTML[spLm.turnover_risk])) return ""
  const mk = RISK_MARK_HTML[spLm.turnover_risk]
  const tb = spLm.turnover_band
  const bandRow = tb
    ? `<tr><td>翻台基准（座位翻台）</td><td>${esc(tb.label)}：告警 &lt;${n2(tb.alert_below)}`
      + ` ｜ 黄色 ${n2(tb.warn_low)}–${n2(tb.warn_high)} ｜ 绿色 ${n2(tb.normal_low)}–${n2(tb.normal_high)}`
      + ` ｜ 物理上限 ${n2(tb.max_real)}（<b>不用于财务测算</b>）</td></tr>`
      + `<tr><td>口径提醒</td><td>本表是<b>座位翻台率</b>，不是桌翻台率；座位翻台受空座、拼台影响，同店同经营下低于桌翻台，两套口径不可混用</td></tr>`
    : ""
  const shareRow = (typeof spLm.dine_in_share === 'number' && spLm.dine_in_share < 1)
    ? `<tr><td>营收拆分</td><td>堂食占比 <b>${(spLm.dine_in_share * 100).toFixed(0)}%</b>：堂食 ${num(spLm.dine_in_revenue_daily)} 元/日、外带 ${num(spLm.takeaway_revenue_daily)} 元/日；<b>翻台/产能只用堂食那一份</b>，外带部分不占座位、只走坪效门槛。占比来源：${spLm.dine_in_share_source === 'input' ? '实测值（调用方提供）' : '经验预设，可传入实测值覆盖'}</td></tr>`
    : ''
  return `<tr><td>翻台风险判定</td><td><b>${mk}</b>：${esc(spLm.turnover_risk_note)}</td></tr>` + bandRow + shareRow
})()}
<tr><td><b>保本坪效</b></td><td>${beVal(spLm.breakeven_revenue_per_sqm_month, ' 元/㎡/月')}（按<b>建筑面积</b>）${beNever(spLm) ? BE_NEVER_NOTE : '—— 每平米每月做不到这个数就是亏；由租金、人力、摊销反推，<b>不是本店预测值</b>'}</td></tr>
<tr><td><b>目标坪效</b></td><td>${num(spLm.target_revenue_per_sqm_month)} 元/㎡/月（按<b>建筑面积</b>）—— ${num(spLm.target_payback_months)} 个月回本需要做到的坪效</td></tr>
<tr><td>单方造价</td><td>${num(spLm.investment_per_sqm)} 元/㎡</td></tr>
<tr><td><b>保本业绩（估算）</b></td><td>每日最低 <b>${beVal(Math.round(spLm.breakeven_revenue_monthly / 30))}</b> / 每月最低 <b>${beVal(spLm.breakeven_revenue_monthly)}</b>${beNever(spLm) ? BE_NEVER_NOTE : ' —— 卖不到这个数就是亏'}；用月租、人力、毛利率反推，不是预测值</td></tr>
${spLm.breakeven_customers_daily >= 0 ? `<tr><td>保本客单量</td><td>${spLm.breakeven_customers_daily} 单/日</td></tr>` : ''}</table>
${(spLm.not_evaluated_items ?? []).length > 0 ? `<p><b>未计算项及原因</b>（营业额为坪效基准估算，非实测）：${(spLm.not_evaluated_items ?? []).map((it) => esc(it.item) + '—' + esc(it.reason)).join('；')}。填入实测营业额后重算。</p>` : ''}
${(spLm.defaults_used ?? []).length > 0 ? `<p class="ttline"><span class="tt" tabindex="0">空间模型缺省系数（${spLm.defaults_used.length} 项）<span class="tt-body">空间模型缺省系数：${esc(spLm.defaults_used.join('、'))}</span></span></p>` : ''}
${(spLm.warnings ?? []).map((w) => `<p style="color:var(--danger)">⚠️ ${esc(w)}</p>`).join('')}`
    : (spaceNoneHtml || spacePerSqmHtml || (spLm ? `<h3 id="sec-space">空间容量</h3><p style="color:var(--ink3)">未计算（${esc(spLm.note)}）</p>` : ''))

  const bmRows = data.benchmark?.matched ? data.benchmark : null
  // v2.10.73：与 MD 侧同口径——估算营收入口下不给偏离判定（P0-5），补租金单价（P1-4），
  // 两个回本数（单行 vs 多城中位）都披露并注明口径（P1-1）。
  const bmIsEstimateH = data.finance?.revenue_basis === 'benchmark_estimate'
  const bmAreaH = Number(data.finance?.space_model?.area_sqm)
  const bmBmAreaH = Number(bmRows?.benchmark?.area_sqm)
  const bmHtml = bmRows
    ? (() => {
      const unitRow = (() => {
        const r = (bmRows.compares || []).find((c) => /租金/.test(String(c.item)) && !/单方|㎡/.test(String(c.item)))
        if (!r || !(bmAreaH > 0) || !(bmBmAreaH > 0)) return ''
        const ourUnit = Math.round(Number(r.ours) * 10000 / bmAreaH)
        const bmUnit = Math.round(Number(r.benchmark) * 10000 / bmBmAreaH)
        if (!(ourUnit > 0) || !(bmUnit > 0)) return ''
        const dev = Math.round((ourUnit / bmUnit - 1) * 1000) / 10
        const flagTxt = bmIsEstimateH ? '— 不判定' : (dev > 30 ? '⚠️ 偏高' : dev < -30 ? '⚠️ 偏低' : '✅ 正常')
        const devTxt = bmIsEstimateH ? '—' : `${dev > 0 ? '+' : ''}${dev}%`
        return `<tr><td>月租金（单价）</td><td>${num(ourUnit)} 元/㎡/月</td><td>${num(bmUnit)} 元/㎡/月</td><td>${devTxt}</td><td>${flagTxt}</td></tr>`
      })()
      const bmBaseErrorH = bmRows.data_quality === 'base_error'
      const bmMedValidH = typeof bmRows.payback_median === 'number' && bmRows.payback_median > 0
      const body = (bmRows.compares || []).map((c) => {
        const flag = bmIsEstimateH || bmBaseErrorH ? '— 不判定'
          : (c.verdict === 'ok' ? '✅ 正常' : c.verdict === 'high' ? '⚠️ 偏高' : '⚠️ 偏低')
        const dev = bmIsEstimateH || bmBaseErrorH ? '—' : `${c.deviation_pct > 0 ? '+' : ''}${c.deviation_pct}%`
        return `<tr><td>${esc(c.item)}</td><td>${c.ours}${esc(c.unit)}</td><td>${c.benchmark}${esc(c.unit)}</td><td>${dev}</td><td>${flag}</td></tr>`
      }).join('')
      const estNote = bmIsEstimateH
        ? `<p class="tip tip-note"><b>本段只列原值，不作偏离判定。</b>原因：本项目${
          spLm?.capacity_mode === 'none'
            ? '月营业额是「常规日单量 × 截流乘数」推出来的估算值'
            : '月营业额是「业态坪效基准估算」'}，
而行业基准行的回本周期是按它自己那套口径推出来的——两者不同源，偏离度会把「口径差异」和「经营假设差异」混在一起，无法归因。
<b>拿到实测营业额后重跑，本段才会输出偏离判定。</b></p>`
        : ''
      const dualNote = Number(bmRows.benchmark?.payback_months) > 0 && bmMedValidH
        ? `<p style="color:var(--ink3);font-size:13px">表内「会计口径回本」的基准取该业态<b>单行基准 ${bmRows.benchmark.payback_months} 月</b>；上面写的 ${bmRows.payback_median} 月是 ${benchScale().cities} 城中位。两个数口径不同，不要混算。</p>`
        : ''
      const baseErrNote = bmBaseErrorH
        ? `<p class="tip tip-note"><b>本段只列原值，不作偏离判定。</b>该业态基准行 data_quality=base_error，基数与外部实测差一个量级，回本中位、偏离百分比与判定均不输出；上面的「单行基准」数值仅供追溯，不作为对标结论。</p>`
        : ''
      return `<h3 id="sec-bench">行业基准对标（${benchScale().label}库）</h3>
<p class="ttline"><span class="tt" tabindex="0">⚠️ 数据性质<span class="tt-body"><b>数据性质</b>：本库不是 ${benchScale().cities} 城实测样本——同业态跨城的净利率、面积、备注完全相同，实质是「1 列行业基数 × 城市系数缩放」的估算值。对标结论只能看<b>偏离方向</b>，不能当作该城市实测水位。</span></span></p>
<p>数据来源：<b>${esc(bmRows.source_grade ?? 'B')} 级</b>｜${esc(bmRows.source_label ?? '行业基准估算库')}｜范围 ${esc(bmRows.scope ?? 'citywide')}${Number(bmRows.sample_n) > 0 ? `｜最大样本 n=${bmRows.sample_n}` : ''}${bmRows.as_of ? `｜数据期 ${esc(bmRows.as_of)}` : ''}</p>
<p style="color:var(--ink3);font-size:13px">回落说明：${esc(bmRows.fallback_reason ?? '')}</p>
<p>对标业态：<b>${esc(bmRows.matched_format)}</b>（${esc(bmRows.category)}）｜样本 ${bmRows.sample_size} 城${bmMedValidH ? `｜该业态 ${benchScale().cities} 城中位回本 <b>${bmRows.payback_median}</b> 月（区间 ${bmRows.payback_min}~${bmRows.payback_max}）` : '｜回本中位不计算（该业态基准行 data_quality=base_error，不输出中位/区间）'}</p>
${bmRows.resolution_method && bmRows.resolution_method !== 'exact_map'
  ? `<p class="tip tip-note">⚠️ 档位解析：${bmRows.resolution_method === 'default_standard_fallback'
    ? `输入含「连锁」但库内无对应连锁业态键，已按<b>标准档（${esc(bmRows.tier_resolved)}）</b>解析（method=default_standard_fallback）`
    : `输入未精确命中库内业态名，按<b>${esc(bmRows.tier_resolved)}</b>档模糊匹配（method=${esc(bmRows.resolution_method)}）`}</p>`
  : ''}
${benchCredibility(bmRows, 'html')}
<table><tr><th>指标</th><th>本项目</th><th>行业基准</th><th>偏离</th><th>判定</th></tr>
${body}${unitRow}</table>
${estNote}${baseErrNote}${dualNote}
<p class="ttline"><span class="tt" tabindex="0">基准口径<span class="tt-body">基准为行业估算区间（单店实际 ±30%），<b>只作现实性校验，不替代单店实测</b>。</span></span></p>`
    })()
    : ''

  const traceRows = Array.isArray(data.finance?.formula_trace) ? data.finance.formula_trace : []
  const traceHtml = traceRows.length > 0
    ? `<h2 id="sec-appendix">附录：计算口径（每个数字怎么来的）</h2>
<p class="ttline"><span class="tt" tabindex="0">怎么用这张表<span class="tt-body">参数搞错时看这张表最快——每行都给了公式和本次代入的数值。</span></span></p>
<table><tr><th>组</th><th>指标</th><th>计算口径</th><th>本次代入</th><th>结果</th></tr>
${traceRows.map((r) => `<tr><td>${esc(r.group)}</td><td>${esc(r.metric)}</td><td>${esc(r.formula)}</td><td style="color:var(--ink2)">${esc(r.substituted)}</td><td><b>${esc(r.result)}</b></td></tr>`).join('')}</table>`
    : ''

  const ledgerRows = Array.isArray(data.finance?.assumption_ledger)
    ? data.finance.assumption_ledger.filter((r) => r.action !== '可直接用' && r.action !== '已按覆盖值生效')
    : []
  const sensRows = Array.isArray(data.finance?.sensitivity) ? data.finance.sensitivity : []
  const spaceSensRows = Array.isArray(data.finance?.space_sensitivity) ? data.finance.space_sensitivity : []
  const ratioRows = Array.isArray(data.finance?.ratio_checks) ? data.finance.ratio_checks : []
  const ratioHtml = ratioRows.length > 0
    ? `<h3 id="sec-ratio">内部比值校验（不抓外部数据，靠参数互锁）</h3>
<table><tr><th>指标</th><th>当前值</th><th>该业态常规</th><th>判定</th><th>说明</th></tr>
${ratioRows.map((c) => `<tr><td>${esc(c.item)}</td><td>${c.value}${esc(c.unit)}</td><td>${c.healthy_min}~${c.healthy_max}${esc(c.unit)}</td><td>${c.status === 'ok' ? '✅ 正常' : c.status === 'low' ? '⚠️ 偏低' : '⚠️ 偏高'}</td><td>${esc(c.note)}</td></tr>`).join('')}</table>`
    : ''
  // ── 假设台账：分层渲染 ─────────────────────────────────────────────
  // 第一层「你能核实的」显式列出；第二层「我们算账用的内部口径」折叠。
  // 理由：把 13 行 tax_rate/amortization_months 平铺，决策人看不懂就整段跳过，
  // 披露等于失效；但也不能删——缺省必披露是铁律，只是要分主次。
  const ledgerUserRows = ledgerRows.filter((r) => LEDGER_USER_CHECKABLE.has(r.item))
  const ledgerInternalRows = ledgerRows.filter((r) => !LEDGER_USER_CHECKABLE.has(r.item))

  const ledgerUserHtml = ledgerUserRows.length > 0
    ? `<h3 id="sec-assume">待确认的假设（不是你亲口给的数）</h3>
<p style="margin:0 0 8px;color:var(--ink2);font-size:13px">下面这几项你能自己去核实——合同、报价单、收款记录上看得到的数。核实完整份结论会跟着变。</p>
<table><tr><th>项</th><th>当前取值</th><th>数据来源</th><th>核实后影响</th></tr>
${ledgerUserRows.map((r) => {
  const g = ledgerGloss(r.item)
  return `<tr><td>${esc(g[0])}</td><td>${esc(r.value)}</td><td>${esc(r.source)}</td><td>${esc(g[2] || r.action)}</td></tr>`
}).join('')}
</table>`
    : ''

  const ledgerInternalHtml = ledgerInternalRows.length > 0
    ? `<details style="margin:14px 0"><summary style="cursor:pointer;font-size:13px;color:#2f5d50;font-weight:600">另有 ${ledgerInternalRows.length} 项是测算时用的内部口径（税率、摊销月数、租期系数等）——点开查看</summary>
<p style="margin:10px 0 8px;color:var(--ink2);font-size:13px">这些不是「你给的」也不是「你能改的」，是我们算账时统一采用的规则；如果和你的实际情况差很多，告诉我们可以重算。</p>
<table><tr><th>项</th><th>含义</th><th>当前取值</th><th>影响</th></tr>
${ledgerInternalRows.map((r) => {
  const g = ledgerGloss(r.item)
  return `<tr><td>${esc(g[0])}<br><span style="color:var(--ink3);font-size:12px">${esc(r.item)}</span></td><td>${esc(g[1])}</td><td>${esc(r.value)}</td><td>${esc(g[2] || '—')}</td></tr>`
}).join('')}
</table></details>`
    : ''

  const auditHtml = (ledgerRows.length > 0 || sensRows.length > 0 || spaceSensRows.length > 0 || ratioRows.length > 0)
    ? `${ratioHtml}${ledgerUserHtml}${ledgerInternalHtml}
${sensRows.length > 0 ? `<h3 id="sec-sens">敏感度：各参数 ±20% 对谈判锚点的影响</h3>
<table><tr><th>参数</th><th>锚点 −20%</th><th>锚点 基准</th><th>锚点 +20%</th><th>结论</th></tr>
${sensRows.map((s) => `<tr><td>${esc(s.param)}</td><td>${num(s.anchor_low)}</td><td>${num(s.anchor_base)}</td><td>${num(s.anchor_high)}</td><td>${s.conclusion_flips ? '<b style="color:var(--danger)">会翻转</b>' : '不变'}</td></tr>`).join('')}</table>` : ''}
${spaceSensRows.length > 0 ? `<h3 id="sec-sens-space">空间侧敏感度：各系数 ±20% 对座位与产能的影响</h3>
<table><tr><th>系数</th><th>座位 −20%</th><th>座位 基准</th><th>座位 +20%</th><th>应有日营收 −20%</th><th>基准</th><th>+20%</th><th>结论</th></tr>
${spaceSensRows.map((s) => `<tr><td>${esc(s.param)}</td><td>${s.seats_low}</td><td>${s.seats_base}</td><td>${s.seats_high}</td><td>${num(s.revenue_low)}</td><td>${num(s.revenue_base)}</td><td>${num(s.revenue_high)}</td><td>${s.conclusion_flips ? '<b style="color:var(--danger)">会翻转</b>' : '不变'}</td></tr>`).join('')}</table>` : ''}`
    : ''

  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>选址报告 · ${esc(data.address)}</title>
<style>
:root{
  --ink:#1f2328; --ink2:#5f6368; --ink3:#9aa0a6; --line:#e8eaed;
  --danger-bg:#fdecea; --danger-bd:#c62828; --danger-ink:#a3170f;
  --warn-bg:#fff8e1;   --warn-bd:#e8a11c;   --warn-ink:#8a5a00;
  --note-bg:#f5f6f7;   --note-bd:#b6bcc4;   --note-ink:#4a5158;
  --info-bg:#e8f0fe;   --info-bd:#1565c0;   --info-ink:#0f4c9c;
  --danger:#c62828;    --ink-strong:#2f3944;
}
body{font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;max-width:1100px;margin:28px auto;padding:0 20px;color:var(--ink);line-height:1.75;font-size:14px;position:relative}
h1{font-size:22px;color:#111;border-bottom:1px solid var(--line);padding-bottom:12px;letter-spacing:.2px}
h2{font-size:18px;margin-top:34px;color:#111;border-left:3px solid #94a3b8;padding-left:10px;letter-spacing:.2px}
h3{font-size:16px;margin:22px 0 6px;color:var(--ink-strong);font-weight:600}
/* ── 术语表跳转：标题留出滚动余量，跳过去不被固定工具栏压住 ── */
h2[id],h3[id]{scroll-margin-top:16px}
html{scroll-behavior:smooth}
a.gl{color:inherit;text-decoration:none;border-bottom:1px dotted var(--ink3);font-weight:600}
a.gl:hover,a.gl:focus-visible{color:var(--info-ink);border-bottom-color:var(--info-ink)}
a.gl::after{content:"↑";font-size:11px;margin-left:3px;color:var(--ink3);font-weight:400}
/* 正文里指名「文末《附：白话版》」的地方：同样是可点的，方向标改成向下 */
a.ref{color:inherit;text-decoration:none;border-bottom:1px dotted var(--ink3);font-weight:600}
a.ref:hover,a.ref:focus-visible{color:var(--info-ink);border-bottom-color:var(--info-ink)}
a.ref::after{content:"↓";font-size:11px;margin-left:2px;color:var(--ink3);font-weight:400}
#glback{position:fixed;left:18px;bottom:18px;z-index:99;display:none;padding:9px 15px;border-radius:20px;
  border:1px solid var(--line);background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.14);
  font-size:13px;color:var(--ink);text-decoration:none}
#glback:hover{border-color:var(--info-ink);color:var(--info-ink)}
p{margin:8px 0}
/* ── 表格：一套基座 + 三种语义变体（kv＝项值表 / fin＝财务表 / stat＝纯数值表） ── */
table{border-collapse:collapse;width:100%;margin:14px 0 10px;font-size:14px}
caption{caption-side:top;text-align:left;padding:0 0 6px;font-size:12px;color:var(--ink2);line-height:1.5}
th,td{border:1px solid var(--line);padding:7px 12px;text-align:left;vertical-align:top;line-height:1.55;font-variant-numeric:tabular-nums}
th{background:#f8f9fa;font-weight:600;color:var(--ink-strong);white-space:nowrap}
/* 项值表：标签列固定 28%，各表的值都在同一条竖线上起排（不按标签长短跳动） */
table.kv{table-layout:fixed}
table.kv th:first-child,table.kv td:first-child{width:28%;white-space:nowrap;padding-right:20px;color:var(--ink-strong)}
/* 逐年表：年份列窄，数值列等宽右对齐 */
table.yearly{table-layout:fixed}
table.yearly th:first-child,table.yearly td:first-child{width:12%}
table.yearly td:not(:first-child),table.yearly th:not(:first-child){text-align:right}
/* 财务表：首列固定 34%，三档等宽右对齐，便于横向对比 */
table.fin{table-layout:fixed}
table.fin th:first-child,table.fin td:first-child{width:34%}
table.fin td:not(:first-child),table.fin th:not(:first-child){text-align:right}
.neg{color:var(--danger-ink);font-variant-numeric:tabular-nums}
blockquote{background:var(--note-bg);border-left:3px solid var(--note-bd);margin:14px 0;padding:10px 14px;color:var(--note-ink);font-size:13px}
.concl{background:#f8fafc;border:1px solid var(--line);border-left:4px solid #334155;padding:14px 16px;font-size:15px;font-weight:600;margin:14px 0;line-height:1.75}
/* 说明性要点（客群推断等）：中性引文块，不抢结论的视觉权重 */
.qblock{border-left:3px solid #cbd5e1;padding:6px 0 6px 16px;margin:14px 0;line-height:1.9}
.qblock p{margin:4px 0;font-size:14px}
/* ── 元信息 tooltip：依据/边界这类审计说明收进悬停层，不占正文；打印时还原为脚注 ── */
.tt{position:relative;display:inline-flex;align-items:baseline;gap:4px;color:var(--ink2);font-size:12px;cursor:help;border-bottom:1px dashed #b6bcc4;line-height:1.6}
.tt::after{content:"ⓘ";font-size:12px;color:var(--ink3)}
.tt:hover,.tt:focus{color:var(--ink-strong);border-bottom-color:var(--ink2);outline:none}
.tt-body{visibility:hidden;opacity:0;position:absolute;left:0;top:1.9em;z-index:40;width:min(560px,78vw);background:#fff;border:1px solid var(--line);border-radius:6px;box-shadow:0 8px 26px rgba(15,23,42,.14);padding:12px 14px;font-size:13px;line-height:1.75;color:var(--note-ink);font-weight:400;transition:opacity .12s ease}
.tt-body b{color:var(--ink-strong)}
.tt:hover .tt-body,.tt:focus .tt-body,.tt:focus-within .tt-body{visibility:visible;opacity:1}
/* 元信息标签独占一行时：贴住它注释的那块内容，不与下一个标题抢距离 */
.ttline{margin:4px 0 12px;line-height:1.5}
/* 贴近视口底部时向上展开（JS 加 .up） */
.tt-body.up{top:auto;bottom:1.9em}
@media print{
  .tt{display:block;border:none;color:var(--ink2)}
  table{font-size:12px}
  th{white-space:normal}
  .toolbar,.mapzoom{display:none !important}
  .tt::after{content:""}
  .tt-body{display:block;visibility:visible;opacity:1;position:static;width:auto;box-shadow:none;border:none;border-left:3px solid var(--note-bd);border-radius:0;background:var(--note-bg);padding:8px 12px;margin:6px 0 0;font-size:12px}
}
/* ── 四级提示块：红=否决/硬伤，橙=估算/待核实，灰=依据/说明，蓝=补充信息 ── */
.tip{padding:10px 14px;margin:12px 0;font-size:13px;line-height:1.7;border-left:4px solid}
.tip-danger{background:var(--danger-bg);border-color:var(--danger-bd);color:var(--danger-ink)}
.tip-warn{background:var(--warn-bg);border-color:var(--warn-bd);color:var(--warn-ink)}
.tip-note{background:var(--note-bg);border-color:var(--note-bd);color:var(--note-ink)}
.tip-info{background:var(--info-bg);border-color:var(--info-bd);color:var(--info-ink)}
.tip b{color:inherit}
.est{color:var(--warn-ink)}
.weak{color:var(--ink3)}
.sec{color:var(--ink2)}
iframe{width:100%;height:520px;border:1px solid #ddd;margin:10px 0}
/* 保存入口统一在顶栏（由 report-dashboard 注入的 #rpt-topbar 提供）：
   「存为 PDF / 另存为 / 怎么发」三个按钮都在顶栏右侧，两个视图共用同一位置。
   这里的 .toolbar 只作为**无看板时的兜底**（例如报告被单独嵌入某个页面、
   顶栏不存在时仍能操作）。有顶栏时由 html.has-topbar 隐藏。 */
.toolbar{position:fixed;right:18px;top:108px;display:flex;gap:8px;align-items:center;z-index:30}
html.has-topbar .toolbar{display:none !important}
.toolbar button{border:1px solid #1565c0;background:#1565c0;color:#fff;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px}
.toolbar button.ghost{background:#fff;color:#1565c0}
.toolbar button:hover{opacity:.88}
.savehint{position:fixed;right:18px;top:152px;background:#fff;border:1px solid #ddd;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.08);padding:12px 14px;max-width:320px;font-size:12px;color:#444;line-height:1.6;display:none;z-index:99}
.savehint b{color:#1565c0}
.savehint code{background:#f2f4f7;padding:1px 5px;border-radius:3px;font-size:12px}
button{padding:7px 14px;border:1px solid #ccc;background:#fff;border-radius:6px;cursor:pointer}
/* ───────── 地图 + 竞品排名布局（屏幕与打印通用） ───────── */
.maprow{display:flex;gap:16px;align-items:flex-start}
.staticmap{position:relative;overflow:hidden;border:1px solid #ddd;flex:1 1 auto;min-width:0;background:#eef2f5}
.staticmap svg{width:100%;height:auto;display:block;pointer-events:none;user-select:none}
.mapinner{transform-origin:center center;transition:transform .16s ease-out;will-change:transform}
.mapzoom{position:absolute;right:10px;top:10px;z-index:6;display:flex;flex-direction:column;gap:4px;align-items:center}
.mapzoom button{width:30px;height:30px;padding:0;font-size:15px;line-height:1;border:1px solid #cfd8dc;background:rgba(255,255,255,.96);border-radius:6px;cursor:pointer;color:#37474f;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.mapzoom button:hover{background:#fff;border-color:#90a4ae;color:#0277bd}
.mapzoom button:active{transform:translateY(1px)}
#mapzoomlv{font-size:12px;color:#546e7a;background:rgba(255,255,255,.9);padding:1px 4px;border-radius:3px;font-variant-numeric:tabular-nums}
.shareside{flex:0 0 520px;max-width:520px}
.sharecols{display:grid;grid-template-columns:1fr 1fr;gap:0 16px;align-items:start}
.tienote{margin:8px 0 0;font-size:12px;color:#78909c;line-height:1.5;border-top:1px dashed #e0e0e0;padding-top:6px}

.sharetable{font-size:12px;border-collapse:collapse;table-layout:fixed;width:100%}
.sharetable col.c-rk{width:44px}
.sharetable col.c-pc{width:46px}
.sharetable td{border:none;padding:2px 3px;line-height:1.35;border-bottom:1px solid #f2f2f2}
.sharetable td.rk{text-align:left;padding-right:0;color:#78909c;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px}
.sharetable td.nm{text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sharetable td.pc{text-align:right;padding-left:2px;font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600;color:#37474f}
.sharetable tr.poirow:nth-child(even){background:#fafafa}
.sharetable tr.poirow:hover{background:#fff3e0;cursor:pointer}
.sharetable tr.poirow.on{background:#ffe0b2;font-weight:600}
.pinhint{color:var(--ink3);font-size:12px;margin:8px 0 0;line-height:1.5}

/* ───────── 打印专用 ───────── */
@media print{
  .toolbar{display:none}
  .savehint{display:none !important}
  iframe{height:420px;page-break-inside:avoid}
  h2{page-break-after:avoid}
  /* 地图与榜单改为上下排列，且允许在此处断页：
     will-change / overflow:hidden 会把整块变成不可分割的图层，导致前一页留出半页空白 */
  .maprow{display:block}
  .shareside{max-width:none;margin-top:12px}
  .sharecols{display:grid;grid-template-columns:1fr 1fr}
  .staticmap{overflow:visible}
  .staticmap svg{max-height:95mm}
  .mapinner{transform:none !important;will-change:auto !important}
  .mapzoom{display:none}
  /* 术语表的跳转提示在纸上没意义：去掉箭头和下划线，保留纯文字 */
  #glback{display:none !important}
  a.gl,a.ref{border-bottom:none}
  a.gl::after,a.ref::after{content:none}
}

/* ───────── 窄屏 ───────── */
@media (max-width:900px){
  .maprow{display:block}
  .shareside{max-width:none;margin-top:14px}
  .sharecols{grid-template-columns:1fr 1fr}
  /* 手机端：屏幕上表头原为 nowrap，5~6 列表格按 min-content 撑到 630px，把整页顶宽、
     右侧正文被裁。窄屏一律允许换行，表格回到 100% 宽。 */
  th{white-space:normal}
  table.kv th:first-child,table.kv td:first-child{white-space:normal}
  /* 地图 SVG 固定 width=1000，跟随容器缩放，避免横向溢出 */
  .staticmap svg{width:100%;height:auto}
  #glback{left:12px;bottom:12px}
}
/* 手机竖屏（微信内置浏览器）：正文页信息密度高，窄屏压留白而不是压字号。
   表格改成「容器内横向滚动」而不是换行压扁 —— 财务表列多，压实了数字会串行。 */
@media (max-width:520px){
  body{padding:12px 10px 40px;font-size:14px}
  h1{font-size:19px}
  h2{font-size:16px;margin-top:22px}
  h3{font-size:14px}
  .toolbar{gap:6px;padding:8px 0}
  .toolbar button{font-size:12px;padding:6px 10px}
  table{font-size:12.5px}
  th,td{padding:6px 7px}
  /* 宽表横向滚动，保住每一列可读（财务表 3~6 列，压扁会串行） */
  table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}
  table thead,table tbody{display:table;width:100%;min-width:400px}
  .concl{font-size:13.5px}
  .tip{padding:10px 12px;font-size:12.5px}
  pre,code{font-size:11.5px;word-break:break-all}
  .sharecols{grid-template-columns:1fr}
}
</style></head><body>
<div class="toolbar">
  <button onclick="window.print()">🖨 存为 PDF</button>
  <button class="ghost" onclick="__saveHtml()">💾 另存为</button>
  <button class="ghost" onclick="document.getElementById('savehint').style.display='block'">? 怎么发</button>
</div>
<div class="savehint" id="savehint">
  <b>怎么把报告发出去</b><br>
  1. 点「💾 下载这份报告」→ 得到一个单独的 .html 文件<br>
  2. 把这个文件发微信 / 邮件即可，对方双击就能看<br>
  <span style="color:var(--ink2)">底图已内嵌，不联网也能显示；点击排名联动也在里面。</span><br><br>
  <b>要 PDF</b>：先点排名固定标识，再点「🖨 存为 PDF」<br><br>
  <b>浏览器自带另存</b>：<code>Ctrl+S</code> 选「网页，仅 HTML」效果一样<br>
  <span style="color:#8a5a00">别选「网页，全部」——会多出一个文件夹，发出去容易漏图。</span>
</div>
<h1>${data.site_mode === 'area' ? '选址区域初筛' : '选址评估报告'}：${esc(data.address)}</h1>
<!-- v2.10.77：抬头署名已移除。LICENSE_CHANGE.md 已明确该标注非协议义务，
     商用场景下抬头带工具名不合适，故整行删除。需要时可在报告页脚自行加回。 -->
<p>业态档案：<b>${esc(profile?.name ?? '未指定')}</b>${data.site_mode === 'area' ? '' : `｜坐标 ${data.center?.lat?.toFixed(6)}, ${data.center?.lng?.toFixed(6)}`}｜${esc(now)}</p>
${isoNoticeHtml(data.isochrone_notice)}
<details class="disclaimer" style="margin:14px 0;border:1px solid #e0b4b4;border-radius:6px;background:#fff8f8">
<summary style="cursor:pointer;padding:10px 14px;font-weight:600;color:#8a2f2f">⚠️ 重要声明（请先读这一段再用本报告）</summary>
<div style="padding:0 14px 12px;font-size:13px;line-height:1.75;color:var(--ink2)">
${DISCLAIMER_LINES.map((l) => `<p style="margin:0 0 8px">${esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('')}
</div>
</details>
<div class="concl">${esc(v.line)}</div>
<div class="ttline"><span class="tt" tabindex="0">参考判断的依据与边界<span class="tt-body"><b>参考判断（估算 · 仅供参考）</b><br><b>依据</b>：高德 POI 检索（腾讯交叉校验如启用）；「份额」是距离归属，不是营业额份额。数据来源等级见第 7 节《哪些数是估算》。<br><br><b>边界</b>：本报告提供数据参考，<b>不构成经营决策依据</b>；是否进入请结合现场客流与租金判断。</span></span></div>
${v.split ? `<p>${esc(v.split)}</p>` : ''}
<h2 id="sec-map">地图与竞品排名</h2>
${data._staticMapSvg
  ? `<div class="maprow">
  <div class="staticmap">
    <div class="mapzoom" role="group" aria-label="地图缩放">
      <button type="button" onclick="__mapZoom(1.3)" title="放大">＋</button>
      <button type="button" onclick="__mapZoom(-1.3)" title="缩小">－</button>
      <button type="button" onclick="__mapZoom(0)" title="回到适应宽度">⌖</button>
      <span id="mapzoomlv" title="当前缩放">100%</span>
    </div>
    <div class="mapinner">${data._staticMapSvg}</div>
  </div>
  <div class="shareside">${(() => {
      const top = ((data.rings?.[0]?.top) ?? [])
      // 0 家时不渲染份额表（否则会出现「共 0 家 / 无份额数据」这种空壳）：
      // 改成一屏能读懂的结论 + 全扫描范围内的对照数
      if (top.length === 0) {
        const sameType = data.dedupe?.same_type_count ?? 0
        const segSelf = (data.dedupe?.segments ?? []).find((x) => x.is_self)
        const segName = segSelf?.label ?? segSelf?.key ?? '同段'
        // 采集范围用 scan_radius，不是圈层半径
        const maxKm = ((Number(data.scan_radius) || (data.rings?.[data.rings.length - 1]?.radius ?? 0)) / 1000).toFixed(1)
        return `<div style="font-weight:600;font-size:13px;margin:0 0 8px">${esc((data.rings?.[0]?.label) ?? '内圈')} · 无同段竞品</div>
    <div style="font-size:12px;color:var(--ink2);line-height:1.8">
      这个圈层内扫不到「${esc(segName)}」对手。<br>
      全扫描范围（约 ${maxKm}km）内同段有 <b>${sameType}</b> 家，最近的一家在圈外。<br>
      <span style="color:var(--ink3)">圈内没对手≠没需求，但也意味着没有同行在附近验证过这条需求。</span>
    </div>`
      }
      return `<div style="font-weight:600;font-size:13px;margin:0 0 4px">${esc((data.rings?.[0]?.label) ?? '内圈')} · ${top.length > 20 ? '覆盖范围占比 Top20' : `覆盖范围占比（共 ${top.length} 家）`}</div>
    <div style="font-size:12px;color:var(--ink3);margin:0 0 8px;line-height:1.5">份额＝圈内网格中该店为最近店的比例，<b>不是营业额份额</b>。</div>`
    })()}
    ${(() => {
      const top = ((data.rings?.[0]?.top) ?? [])
      if (top.length === 0) return ''
      const rows = top.map((t, i) => ({
        ...t,
        no: i + 1,
        tie: i > 0 && Number(t.share_pct) === Number(top[i - 1].share_pct),
      }))
      // 只取 20 条，左右各 10
      // colgroup 固定列宽：左右两栏列宽完全一致，名次/份额各自对齐
      const COLS = '<colgroup><col class="c-rk"><col class="c-nm"><col class="c-pc"></colgroup>'
      const col = (list) => `<table class="sharetable">${COLS}
        ${list.map((t) => `<tr class="poirow" data-poi="${esc(t.name)}"`
          + `><td class="rk">Top${t.no}</td>`
          + `<td class="nm" title="${esc(t.name)}">${esc(t.name)}</td>`
          + `<td class="pc">${t.share_pct}%</td></tr>`).join('')}
      </table>`
      const left = rows.slice(0, 10)
      const right = rows.slice(10, 20)
      // 并列说明：找「最长的一簇连续并列」，不把不同份额的并列头尾相接
      let tieNote = ''
      {
        let best = null
        let runStart = 0
        for (let k = 0; k <= rows.length; k += 1) {
          const same = k < rows.length && k > 0
            && Number(rows[k].share_pct) === Number(rows[runStart].share_pct)
          if (k === rows.length || !same) {
            const len = k - runStart
            if (len >= 2 && (!best || len > best.len)) {
              best = { from: runStart, len, val: rows[runStart].share_pct }
            }
            runStart = k
          }
        }
        if (best) {
          tieNote = `<div class="tienote">Top${best.from + 1}–Top${best.from + best.len} 共 ${best.len} 家份额同为 ${best.val}%：名次只表示排序先后，不代表强弱差别。</div>`
        }
      }
      return `<div class="sharecols">${col(left)}${right.length > 0 ? col(right) : ''}</div>${tieNote}`
    })()}
    <p class="pinhint"><b>点一行</b>固定标识到左侧地图（再点取消）——打印 / 存 PDF 会保留标识与门店名。<span id="pin-note" style="color:var(--ink2)"></span></p>
  </div>
</div>`
  : data._mapTilesMissing
    ? `<div class="tip tip-warn">
<b>⚠️ 本报告不含地图底图</b>（${esc(data._mapTilesMissing.reason)}）<br>
补齐：<code>${esc(data._mapTilesMissing.fix)}</code><br>
<span style="color:var(--ink2);font-size:12px">底图按点位单独缓存，每张瓦片约 13 KB，1.5 km 半径约 20~60 张。</span>
</div>`
    : '<p style="color:var(--ink3)">未生成静态地图（缺 map-static.svg，跑 <code>node tools/render-static-map.mjs --probe=probe.json</code>）</p>'}
${data._staticMapSvg ? '<p style="color:var(--ink2);font-size:12px;margin:6px 0 0">地图已内嵌瓦片，<b>打印 / 存 PDF 会一并保留</b>；圈层按主圈绘制。</p>' : ''}


<p style="color:var(--ink2);font-size:13px;margin:10px 0 0">看不惯行业黑话的话，<a class="ref" href="#sec-glossary">文末《附：白话版》</a>有 ${gl.count} 条术语对照表；内文重要行也已就地注成「原说法 —— 大白话」。</p>

<h2 id="sec-1">1. 数据质量</h2><table class="kv">
<tr><td>原始 POI</td><td>${num(d.raw)}</td></tr>
<tr><td>去重后有效</td><td>${num(d.effective)}</td></tr>
<tr><td>剔除 / 合并</td><td>${num(d.dropped)} / ${num(d.merged)}</td></tr>
<tr><td>同段竞品 / 异段</td><td>${num(d.same_type_count)} / ${num(d.other_type_count)}</td></tr>
<tr><td>高德覆盖率</td><td>${cov.amap >= 0 ? `${cov.amap}%` : '多关键词扫描'}</td></tr>
<tr><td>腾讯覆盖率</td><td>${num(cov.tencent)}%</td></tr>
${(() => {
  const sm = cov.source_mode ?? data.data_quality?.source_mode
  if (sm === 'dual') return '<tr><td>数据源模式</td><td><b>双源交叉</b>（高德 + 腾讯）：第 2 筛，已检出真实租金</td></tr>'
  if (sm === 'single') return '<tr><td>数据源模式</td><td><b>单源</b>（仅高德）：未检出真实租金，腾讯交叉校验未启用。本报告<b>不含</b>双源交叉验证，竞品数只有高德一个来源</td></tr>'
  return '<tr><td>数据源模式</td><td>未标注（旧版 probe 输出），按单源看待</td></tr>'
})()}
${data.data_quality ? `<tr><td>采集可信度</td><td>${data.data_quality.verdict === 'ok' ? '✅ 正常' : data.data_quality.verdict === 'partial' ? '⚠️ 打折' : '⛔ 可疑'}（${esc(data.data_quality.verdict)}）${data.data_quality.warnings?.length ? `：${esc(data.data_quality.warnings.join('；'))}` : ''}</td></tr>` : ''}</table>
<h2 id="sec-2">2. 竞品分布</h2>
<p class="ttline"><span class="tt" tabindex="0">本节口径<span class="tt-body">逐家名单见上方「地图与竞品排名」；此处给竞争<b>集中度</b>与距离带。</span></span></p>
${segRows}
${(() => {
  const top = ((data.rings?.[0]?.top) ?? [])
  if (top.length === 0) return ''
  const sum = (n) => Number(top.slice(0, n).reduce((a, t) => a + (Number(t.share_pct) || 0), 0).toFixed(1))
  const insideN = Number(data.rings?.[0]?.inside ?? 0)
  const top10 = sum(10)
  const restShare = Number((100 - top10).toFixed(1))
  const restN = Math.max(0, insideN - Math.min(10, top.length))
  // 集中度判读：看 Top3 与 Top10 占比
  const t3 = sum(3)
  let verdict = ''
  if (t3 >= 50) verdict = '高度集中：头部两三家就吃掉一半以上，新店要靠正面抢客'
  else if (t3 >= 30) verdict = '中度集中：有头部但没垄断，还有切入口'
  else if (t3 >= 15) verdict = '较分散：头部优势弱，差异化空间较大'
  else verdict = '极度分散：没有真正的头部，谁都能切一块，但也谁都不占优'
  const insideSame = Number(data.rings?.[0]?.inside_same_type)
  const rows = [
    [Number.isFinite(insideSame) ? '圈内同段竞品（主圈）' : '圈内 POI（主圈，全部品类）', `${Number.isFinite(insideSame) ? insideSame : insideN} 家`],
    Number.isFinite(insideSame) && insideN !== insideSame
      ? ['圈内全部品类 POI（主圈）', `${insideN} 家（含异段，覆盖范围占比按全品类算）`]
      : null,
    ['Top1 覆盖范围占比', `${top[0].share_pct}%（${esc(top[0].name)}）`],
    ['Top3 合计', `${t3}%`],
    ['Top10 合计', `${top10}%`],
    restN > 0 ? [`榜单之外 ${restN} 家瓜分（全品类 POI）`, `${restShare}%`] : null,
    ['集中度判读', `<b>${verdict}</b>`],
  ].filter(Boolean)
  return `<h3 id="sec-conc">竞争集中度</h3><table class="kv">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
<p style="color:var(--ink2);font-size:12px;margin:6px 0 0">覆盖范围占比＝圈内网格中该店为最近店的比例，不是营业额份额。占比高只说明「离得近」，不代表「卖得多」。<br>榜单按全品类 POI 算（谁离得近谁拿格子），不只看同段；同段竞品数见「竞争分段」表。<br>列表可能含紧邻圈外、但抢走了圈边网格的店，所以家数会略多于「圈内竞品」那个数。</p>`
})()}
${outer.distance_bands?.length ? `<h3>${esc(outer.label ?? '外圈')}（不报份额，只报距离带${outer.source === 'cloud' ? ' · 云端真实路网' : (outer.source === 'valhalla' || outer.source === 'osrm') ? ' · 本地路网' : ' · 直线估算【估算】'}）</h3><table><tr><th>距离带</th><th>家数</th></tr>${outer.distance_bands.map((b) => `<tr><td>${esc(b.label)}</td><td>${b.count}</td></tr>`).join('')}</table>` : ''}
${compHtml}
${cmHtml}
${tierHtml}
<h2 id="sec-3">3. 交通可达</h2><table class="kv">
<tr><td>最近地铁站（≤${transit.metro_threshold_m ?? 800}m）</td><td>${esc(m ? `${m.name} ${m.distance_m} m` : '2km 内无')}</td></tr>
<tr><td>最近停车场（≤${transit.parking_threshold_m ?? 300}m）</td><td>${transit.nearest_parking_m >= 0 ? `${transit.nearest_parking_m} m` : '未取到'}</td></tr>
<tr><td>${transit.parking_threshold_m ?? 300}m 内停车场</td><td>${num(transit.parking_near, '0')} 个</td></tr></table>
${popHtml}
${customerInferenceHtml(data)}
${vetoHtml}
${finHtml}
${estimateHtml}
${leaseHtml}
${spaceHtml}
${auditHtml}
${bmHtml}
${traceHtml}
<blockquote>${(inner.source === 'valhalla' || inner.source === 'osrm' || inner.source === 'cloud') ? `等时圈为${inner.source === 'cloud' ? '云端真实路网' : '本地路网'}计算，已去除沿主干道走廊的细长尖刺` : '等时圈为直线估算【估算】，遇江面/快速路会高估可达范围'}${outer.distance_bands?.length ? '；外圈因范围过大不报份额' : ''}。<br>

<p style="color:var(--ink2);font-size:13px">表里的术语：<b>成本因子</b>＝保守/乐观档对成本的缩放倍数（基准档就是 1，不放不缩）；<b>为何锚点用基准档</b>＝三档各算一遍，但谈判只能拿基准档出价；保守档是风险提醒，不是出价依据。</p>

<h2 id="sec-glossary">附：看不懂的话先看这里（白话版）</h2>
<p style="color:var(--ink2);font-size:13px;margin:6px 0 10px">这节不用记——<b>点左边任意一个词</b>，会跳到正文讲它的那一段；看完点左下角「↑ 回到术语表」再回来查下一个。</p>
<table>
<tr><th style="width:26%">报告里的说法（点一下跳过去）</th><th>大白话</th></tr>
${gl.html}
</table>

数据来源：高德/腾讯 POI、本地路网引擎、用户录入调研表。—— 竞品和配套是从地图公司的商家库抓的，距离和走路时间是用本地导航引擎按真实道路算的，财务参数是你自己填的。建议拿这份跟现场实测对一遍再拍板。</blockquote>
<hr>
<h3 style="color:#8a2f2f">免责声明</h3>
<ul style="font-size:13px;line-height:1.8;color:var(--ink2)">
${DISCLAIMER_LINES.map((l) => `<li style="margin-bottom:8px">${esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('')}
</ul>
<style>
tr.poirow{cursor:pointer}
tr.poirow:hover{background:#f5f5f5}
tr.poirow.on{background:#fff3e0;font-weight:600}
.staticmap svg .poi{transition:r .12s, stroke .12s}
@media print{ tr.poirow.on{background:#fff3e0 !important} }
</style>
<a id="glback" href="#sec-glossary">↑ 回到术语表</a>
<script>
/* 元信息 tooltip：视口下方空间不足时向上展开，避免浮层跑出屏幕 */
;(function(){
  var tips = document.querySelectorAll('.tt')
  Array.prototype.forEach.call(tips, function(el){
    function flip(){
      var body = el.querySelector('.tt-body')
      if(!body) return
      var r = el.getBoundingClientRect()
      body.classList.toggle('up', (window.innerHeight - r.bottom) < 240)
    }
    el.addEventListener('mouseenter', flip)
    el.addEventListener('focus', flip)
  })
})()
/* 地图缩放：只响应按钮；SVG 已设 pointer-events:none，拖拽与滚轮改图一律无效 */
var __mapScale = 1
function __mapZoom(factor){
  if (factor === 0) __mapScale = 1
  else __mapScale = Math.min(2.4, Math.max(1, __mapScale * factor))
  var el = document.querySelector('.mapinner')
  if (el) el.style.transform = 'scale(' + __mapScale.toFixed(3) + ')'
  var lv = document.getElementById('mapzoomlv')
  if (lv) lv.textContent = Math.round(__mapScale * 100) + '%'
}
function __saveHtml(){
  try{
    var clone = document.documentElement.cloneNode(true);
    var hint = clone.querySelector('#savehint');
    if(hint) hint.style.display = 'none';
    /* 剥掉看板相关的东西：正文视图另存时不需要
       · ECharts 库（1 MB，正文没有图表）
       · 看板 DOM 与图表配置（不剥会存出两份内容、体积翻倍）
       · 顶栏切换器与另存按钮（静态文件里点了也没用） */
    var drop = clone.querySelectorAll('#view-dash, #rpt-topbar .sw, #btn-save');
    for(var i=0;i<drop.length;i++) drop[i].remove();
    var repView = clone.querySelector('#view-report');
    if(repView) repView.hidden = false;
    var scripts = clone.querySelectorAll('script');
    for(var j=0;j<scripts.length;j++){
      // 只删看板挂载脚本（含 echarts / CHART_OPTIONS / __setView），
      // 正文自己的地图缩放脚本要留着
      var t = scripts[j].textContent || '';
      if(t.indexOf('echarts') >= 0 || t.indexOf('CHART_OPTIONS') >= 0
         || t.indexOf('__setView') >= 0) scripts[j].remove();
    }
    var html = '<!DOCTYPE html>' + clone.outerHTML;
    var blob = new Blob([html], {type:'text/html;charset=utf-8'});
    var a = document.createElement('a');
    var name = (document.title || '选址评估报告').replace(/[\\/:*?"<>|]/g,'_');
    a.href = URL.createObjectURL(blob);
    a.download = name + '.html';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
  }catch(e){ alert('另存失败：' + e.message + '；可改用 Ctrl+S'); }
}
(function(){
  var svg = document.querySelector('.staticmap svg');
  if(!svg) return;
  var layer = document.createElementNS('http://www.w3.org/2000/svg','g');
  layer.setAttribute('class','pin-layer');
  svg.appendChild(layer);
  var pinned = null;
  var dots = Array.prototype.slice.call(svg.querySelectorAll('circle.poi'));
  function find(name){
    return dots.filter(function(c){ return c.getAttribute('data-name') === name; });
  }
  function clearPin(){
    pinned = null;
    layer.innerHTML = '';
    Array.prototype.forEach.call(document.querySelectorAll('tr.poirow'), function(r){ r.classList.remove('on'); });
    dots.forEach(function(c){
      if(c.dataset.r0) c.setAttribute('r', c.dataset.r0);
      c.setAttribute('stroke','#fff');
      c.setAttribute('stroke-width','0.8');
    });
  }
  function pin(name, hits){
    clearPin();
    pinned = name;
    var row = document.querySelector('tr.poirow[data-poi="' + name.replace(/"/g,'\\"') + '"]');
    if(row) row.classList.add('on');
    hits.forEach(function(c){
      if(!c.dataset.r0) c.dataset.r0 = c.getAttribute('r');
      var r0 = Number(c.dataset.r0);
      c.setAttribute('r', String(r0 * 1.9 + 4));
      c.setAttribute('stroke','#d40000');
      c.setAttribute('stroke-width','2.4');
      svg.appendChild(c);
      // 名牌：白底描边黑字，打印也清晰
      var cx = Number(c.getAttribute('cx')), cy = Number(c.getAttribute('cy'));
      var t = document.createElementNS('http://www.w3.org/2000/svg','text');
      t.setAttribute('x', String(cx + 12));
      t.setAttribute('y', String(cy - 8));
      t.setAttribute('font-size','13');
      t.setAttribute('font-weight','600');
      t.setAttribute('fill','#c62828');
      t.setAttribute('stroke','#fff');
      t.setAttribute('stroke-width','4');
      t.setAttribute('paint-order','stroke');
      t.setAttribute('pointer-events','none');
      t.textContent = name;
      layer.appendChild(t);
      var line = document.createElementNS('http://www.w3.org/2000/svg','line');
      line.setAttribute('x1', String(cx));
      line.setAttribute('y1', String(cy));
      line.setAttribute('x2', String(cx + 10));
      line.setAttribute('y2', String(cy - 12));
      line.setAttribute('stroke','#c62828');
      line.setAttribute('stroke-width','1.2');
      layer.appendChild(line);
    });
    if(!hits.length){
      var note = document.getElementById('pin-note');
      if(note) note.textContent = '（该门店在步行圈外，地图上不显示）';
    } else {
      var note2 = document.getElementById('pin-note');
      if(note2) note2.textContent = '';
    }
  }
  Array.prototype.forEach.call(document.querySelectorAll('tr.poirow'), function(row){
    var name = row.getAttribute('data-poi');
    var hits = find(name);
    row.addEventListener('click', function(){
      if(pinned === name) clearPin(); else pin(name, hits);
    });
    row.addEventListener('mouseenter', function(){
      if(pinned) return;   // 已固定的不受悬停影响
      hits.forEach(function(c){
        c.dataset.r0h = c.getAttribute('r');
        c.setAttribute('r', String(Number(c.getAttribute('r')) * 1.6 + 2));
        c.setAttribute('stroke','#e65100');
        c.setAttribute('stroke-width','1.6');
      });
    });
    row.addEventListener('mouseleave', function(){
      if(pinned) return;
      hits.forEach(function(c){
        if(c.dataset.r0h) c.setAttribute('r', c.dataset.r0h);
        c.setAttribute('stroke','#fff');
        c.setAttribute('stroke-width','0.8');
      });
    });
  });
  // 打印前固定当前选择，确保进入 PDF
  window.addEventListener('beforeprint', function(){ /* 状态已在 DOM 中，无需额外处理 */ });
})();
/* 术语表跳转：锚点在本单没渲染时自动退到兜底锚点；跳过去后左下角给一个返回入口 */
;(function(){
  var links = document.querySelectorAll('a.gl');
  var fromGlossary = false;
  Array.prototype.forEach.call(links, function(a){
    var id = (a.getAttribute('href') || '').slice(1);
    if(id && !document.getElementById(id)){
      var fb = a.getAttribute('data-fb');
      if(fb) a.setAttribute('href', '#' + fb);
    }
    a.addEventListener('click', function(){ fromGlossary = true; });
  });
  var back = document.getElementById('glback');
  if(!back) return;
  function sync(){
    var h = location.hash;
    var show = !!fromGlossary && !!h && h !== '#sec-glossary';
    if(!show) fromGlossary = false;
    back.style.display = show ? 'block' : 'none';
  }
  window.addEventListener('hashchange', sync);
  sync();
})();
</script>
</body></html>`

  // 看板视图：同一份 data 的另一种排布（KPI 卡 + 图 + 表），与正文同一份 HTML，
  // 顶部切换。渲染层不做再计算，所有数字仍来自引擎输出。
  // DISCLAIMER_LINES 一并传入，保证两个视图的声明文字同源，不会各写一套而漂移。
  const htmlOut = attachDashboard(html, data, profile, {
    esc, num, n2, scenLabel, roundHalfUp, disclaimerLines: DISCLAIMER_LINES,
  })
  return { markdown, html: htmlOut }
}

/** 多方案对比 */
export function buildCompare(results, profile) {
  const rows = results.map((r) => {
    const d = r.json?.dedupe ?? {}
    const inner = r.json?.rings?.[0] ?? {}
    const transit = r.json?.transit ?? {}
    const bands = r.json?.rings?.[r.json.rings.length - 1]?.distance_bands ?? []
    const peak = bands.reduce((a, b) => (b.count > (a?.count ?? -1) ? b : a), null)
    return {
      address: r.address,
      same: d.same_type_count ?? 0,
      other: d.other_type_count ?? 0,
      innerCount: inner.inside ?? 0,
      top1: inner.top?.[0]?.share_pct ?? 0,
      top1name: inner.top?.[0]?.name ?? '—',
      nearest: inner.nearest?.[0]?.distance_m ?? -1,
      metro: (transit.metro ?? [])[0]?.distance_m ?? -1,
      parking: transit.nearest_parking_m ?? -1,
      peakLabel: peak?.label ?? '—',
      peakCount: peak?.count ?? 0,
    }
  })
  // 排序：同段竞品少 → 最近距离远 → 地铁近
  const score = (r) => r.same * 100 - r.nearest - r.metro * 0.1
  const ranked = [...rows].sort((a, b) => score(a) - score(b))

  const md = ['# 多方案对比', '', `- 业态档案：**${profile?.name ?? '未指定'}**`, `- 方案数：${rows.length}`, '']
  md.push('| 排名 | 地址 | 同段竞品 | 最近(m) | 内圈家数 | 内圈Top1 | 地铁(m) | 停车(m) | 竞品峰值距离带 |')
  md.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  ranked.forEach((r, i) => {
    md.push(`| ${i + 1} | ${r.address} | ${r.same} | ${r.nearest} | ${r.innerCount} | ${r.top1}%（${r.top1name}） | ${r.metro} | ${r.parking} | ${r.peakLabel}（${r.peakCount} 家） |`)
  })
  md.push('')
  md.push('> 排序逻辑：同段竞品越少越靠前；同分时比较最近竞品距离与地铁距离。仅为初筛排序，最终决策需结合租金与硬件条件。')

  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>多方案对比</title>
<style>body{font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;max-width:1100px;margin:28px auto;padding:0 20px}
h1{font-size:22px}table{border-collapse:collapse;width:100%;font-size:14px;margin-top:12px}
td,th{border:1px solid #e8eaed;padding:7px 12px;text-align:left;vertical-align:top;line-height:1.55}th{background:#f8f9fa;font-weight:600}
tr:first-child td{font-weight:600}.rank{color:#1f2328;font-weight:700}</style></head><body>
<h1>多方案对比 · ${esc(profile?.name ?? '')}</h1>
<!-- v2.10.77：抬头署名已移除。LICENSE_CHANGE.md 已明确该标注非协议义务，
     商用场景下抬头带工具名不合适，故整行删除。需要时可在报告页脚自行加回。 -->
<table><tr><th>排名</th><th>地址</th><th>同段竞品</th><th>最近(m)</th><th>内圈家数</th><th>内圈Top1</th><th>地铁(m)</th><th>停车(m)</th><th>竞品峰值距离带</th></tr>
${ranked.map((r, i) => `<tr><td class="rank">${i + 1}</td><td>${esc(r.address)}</td><td>${r.same}</td><td>${r.nearest}</td><td>${r.innerCount}</td><td>${r.top1}%（${esc(r.top1name)}）</td><td>${r.metro}</td><td>${r.parking}</td><td>${esc(r.peakLabel)}（${r.peakCount} 家）</td></tr>`).join('')}
</table>
<blockquote>排序逻辑：同段竞品越少越靠前；同分时比较最近竞品距离与地铁距离。仅为初筛排序，最终决策需结合租金与硬件条件。</blockquote>
</body></html>`

  return { markdown: md.join('\n'), html }
}

// CLI
// 路径比较必须归一化：Windows 下 argv[1] 是反斜杠（C:\a\b.mjs），
// 而 URL.pathname 解码后是正斜杠（C:/a/b.mjs），直接字符串比较永远不等，
// 会让「node tools/report.mjs」静默不执行（退出码仍是 0）。
const _selfPath = (() => {
  const fromUrl = decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1')
  try {
    return resolve(fromUrl)
  } catch {
    return fromUrl
  }
})()
const _argvPath = process.argv[1] ? resolve(process.argv[1]) : ''
const invokedDirectly = _argvPath !== ''
  && (_selfPath === _argvPath
    || _selfPath.toLowerCase() === _argvPath.toLowerCase())
if (invokedDirectly) {
  const args = new Map()
  for (const raw of process.argv.slice(2)) {
    const m = /^--([^=]+)=(.*)$/.exec(raw)
    if (m) args.set(m[1], m[2])
  }
  const inFile = args.get('in')
  if (!inFile) {
    console.error('用法：node .\\tools\\report.mjs --in=out\\xxx.json [--profile=slug]')
    process.exit(1)
  }
  const data = JSON.parse(readFileSync(inFile, 'utf8'))
  let profile = null
  if (args.get('profile')) {
    try {
      profile = JSON.parse(readFileSync(new URL(`../profiles/${args.get('profile')}.json`, import.meta.url), 'utf8'))
    } catch {
      profile = null
    }
  }
  // 独立运行时 probe.json 可能没有内嵌地图（只有 run-site 会预注入）。
  // 这里自动补：调 render-static-map.mjs 生成 SVG 再读回来，
  // 否则单跑 report.mjs 会得到「未生成静态地图」的占位提示。
  if (!data._staticMapSvg) {
    try {
      const { execFileSync } = await import('node:child_process')
      const { existsSync: ex } = await import('node:fs')
      const selfDir = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'))
      const renderScript = join(selfDir, 'render-static-map.mjs')
      const svgOut = `${inFile.replace(/\.json$/, '')}-static.svg`
      const tilesArg = args.get('tiles')
      const cmdArgs = [renderScript, `--probe=${inFile}`, `--out=${svgOut}`]
      if (tilesArg !== undefined) cmdArgs.push(`--tiles=${tilesArg}`)
      execFileSync(process.execPath, cmdArgs, { stdio: 'ignore' })
      if (ex(svgOut)) {
        data._staticMapSvg = readFileSync(svgOut, 'utf8')
        console.log(`地图：已生成 ${svgOut}`)
      }
    } catch (error) {
      console.warn(`⚠️ 静态地图生成失败：${error.message}（报告仍会输出，只是没有底图）`)
    }
  }

  const { markdown, html } = buildReport(data, profile)
  // --out-name 给了就用它当文件名（如「北京国贸大酒店-小笼包」），
  // 否则回退到 probe.json 同名。目录仍由 run-site.mjs 决定（2026-11-09 改）
  const inBase = inFile.replace(/\.json$/, '')
  const dir = inBase.replace(/[\\/][^\\/]+$/, '')
  const outName = args.get('out-name')
  const base = outName ? `${dir}/${outName}` : inBase
  writeFileSync(`${base}.md`, markdown, 'utf8')
  writeFileSync(`${base}.html`, html, 'utf8')
  // 兼容旧路径：--out-name 模式下额外写一份 report.html，老脚本/收藏夹不会断
  if (outName && !/report$/.test(outName)) {
    try { writeFileSync(`${dir}/report.html`, html, 'utf8') } catch { /* 忽略 */ }
  }
  console.log(`已生成：${base}.md / ${base}.html`)
}
