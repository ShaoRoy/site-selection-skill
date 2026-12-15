/**
 * survey-csv.mjs —— 调研表 CSV 的唯一解析实现（被 run-site.mjs 与 import-survey.mjs 共用）
 *
 * 为什么单独成文件：
 *   2026-11-08 之前有**两份**解析器——import-survey.mjs 的 parseCsv（干净、无千分位还原）
 *   与 run-site.mjs 的 readSurvey（带千分位启发式）。两份行为分叉，改一边忘另一边就漂移，
 *   实际上正是这个分叉让「来源列以数字开头 → value 被吞 → 财务分母错」的缺陷藏了下来。
 *   现在只保留这一份。
 *
 * 千分位还原的正确判据（踩过的坑）：
 *   不能只看「逗号后三位是数字」。`param,daily_revenue,12750,150 人 × 85 元,0.5` 里
 *   来源恰好以 `150` 开头，旧判据会把它当成 `150,000` 的续写，value 拼成
 *   "12750,150 人 × 85 元" → Number() = NaN → 参数静默丢弃 → 引擎回落业态默认值 →
 *   整份财务段分母错（租售比从 31.4% 变 50%）。
 *
 *   正确判据三层同时成立：
 *     a) headOk：当前格是 1–3 位且不以 0 开头，允许多段千分位（1,234,567）
 *     b) nextOk：紧跟的三位是纯数字
 *     c) tailOk：这三位之后**必须是分隔符 / 换行 / 文本末尾**（不能是空格、汉字、字母）
 */

export const REQUIRED_PARAMS = ['daily_revenue', 'gross_margin', 'monthly_rent', 'initial_investment']

/**
 * 营业额由「常规日单量 × 截流乘数」推导、不用面积反推的业态（capacity_mode='none'）。
 * 这些业态 daily_revenue 可以不填——引擎会按 space-presets 的 baseline_cups_per_day 生成。
 * 新增此类业态时，两处一起加：space-presets 的 capacity_mode='none' 与这里。
 */
export const FLOW_DRIVEN_FORMATS = new Set(['tea_drink'])

export const HEADER_ALIAS = {
  类型: 'type', type: 'type',
  键: 'key', key: 'key', 字段: 'key', 参数: 'key',
  值: 'value', value: 'value',
  来源: 'source', source: 'source', 数据依据: 'source',
  置信度: 'confidence', confidence: 'confidence',
}

/** 判断此处逗号是不是千分位（而不是列分隔符） */
function isThousandsSep(src, i, cell) {
  const next3 = src.slice(i + 1, i + 4)
  const tail = src[i + 4] ?? ''
  const headOk = /^[1-9]\d{0,2}(,\d{3})*$/.test(cell.trim())
  const nextOk = /^\d{3}$/.test(next3)
  const tailOk = tail === ',' || tail === '\n' || tail === '\r' || tail === ''
  return headOk && nextOk && tailOk
}

/**
 * CSV 文本 → 二维数组
 * 支持：引号包裹、引号内双写转义、引号内换行、CRLF、BOM、千分位还原
 */
export function parseCsv(text) {
  const src = String(text).replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1 } else inQuotes = false
      } else field += c
      continue
    }
    if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      if (isThousandsSep(src, i, field)) {
        field += ','            // 千分位：并进当前格
      } else {
        row.push(field); field = ''
      }
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
    } else if (c !== '\r') {
      field += c
    }
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''))
}

/** 数值清洗：去千分位与空白；空串返回 undefined（不能当 0） */
export function toNumber(raw) {
  const s = String(raw ?? '').replace(/[,，\s]/g, '')
  if (s === '') return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

/** 置信度：数字或 high/medium/low，缺省 0.5 */
function toConfidence(raw) {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === '') return 0.5
  if (['high', 'medium', 'low'].includes(s)) return s
  const n = Number(s)
  return Number.isFinite(n) ? n : 0.5
}

/**
 * 调研表文本 → { fields, params, meta, warnings }
 *
 * 契约与旧实现一致：
 *   meta  → 字符串
 *   field → { value: boolean|number|string, source, confidence }
 *   param → { value: number, source, confidence }，非数字或空值跳过（不写 0）
 */
export function parseSurveyText(text) {
  const rows = parseCsv(text)
  if (rows.length < 2) return null

  const head = rows[0].map((h) => String(h).trim())
  const idx = (name) => head.findIndex((h) => (HEADER_ALIAS[h] ?? h) === name)

  const fields = {}
  const params = {}
  const meta = {}
  const warnings = []

  for (const row of rows.slice(1)) {
    const get = (n) => (idx(n) >= 0 ? String(row[idx(n)] ?? '').trim() : '')
    const type = get('type').toLowerCase()
    const key = get('key')
    if (!key) continue

    const raw = get('value')
    const source = get('source') || '未标注来源'
    const confidence = toConfidence(get('confidence'))

    if (type === 'meta') {
      meta[key] = raw
      continue
    }
    if (type === 'field') {
      // 布尔 → boolean；纯数字 → number；其余留字符串
      const val = /^(true|false)$/i.test(raw)
        ? raw.toLowerCase() === 'true'
        : (/^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw)
      fields[key] = { value: val, source, confidence }
      continue
    }
    if (type === 'param') {
      const n = toNumber(raw)
      if (n !== undefined) params[key] = { value: n, source, confidence }
    }
  }

  /* ── 0 值 / 非正值的拦截 ──
   * 为什么必须拦：用户填「0」往往表示「没这项」或「还没查」，
   * 不是「成本精确为零」。放行会让财务段算出荒唐结论 ——
   * 实测案例：monthly_other_fixed=0 + avg_ticket=0 的茶饮店，
   * 营收 24 万、投入 10 万 → 回本 1 个月、年 ROI 1146%。
   *
   * 处理策略分两类：
   *   ① 物理上不可能为 0 的（租金/投入/毛利率/客单价…）→ 当作「未提供」剔除，
   *      让它走业态默认值或进 missing 告警，绝不带 0 进计算
   *   ② 允许为 0 的（monthly_other_fixed 可能真的没有物业费）→ 保留，
   *      但若它导致「固定成本合计异常低」会在下游另行披露
   * 两种都记 warning，让报告能追溯「这个 0 被怎么处理了」。
   */
  const ZERO_INVALID = new Set([
    'daily_revenue', 'monthly_rent', 'monthly_labor', 'initial_investment',
    'gross_margin', 'avg_ticket', 'area_sqm', 'util_rate',
  ])
  for (const key of Object.keys(params)) {
    const v = Number(params[key]?.value)
    if (!Number.isFinite(v)) continue
    if (ZERO_INVALID.has(key) && v <= 0) {
      warnings.push(
        `参数 ${key} 填了 ${params[key].value}（不可能为 0 或负）→ 已按「未提供」处理，`
        + '改用业态默认值或进缺失清单。请核实后重填。')
      delete params[key]
    } else if (key === 'monthly_other_fixed' && v === 0) {
      warnings.push(
        '参数 monthly_other_fixed 填了 0 → 按「确无其他固定开支」保留。'
        + '若实际有物业费/水电杂费，请补上，否则净利与回本会偏乐观。')
    }
  }

  // 缺必需财务参数时不能静默回落业态默认值——那会让「报告能生成但分母错」。
  // 例外：茶饮等流量驱动业态（capacity_mode='none'）的营业额由「常规日单量 × 截流乘数」
  // 推导，daily_revenue 不填是正常用法，不是缺项。业态码在 meta 里，读得到就跳过。
  const flowDriven = FLOW_DRIVEN_FORMATS.has(String(meta.format_code ?? '').trim())
  const required = flowDriven ? REQUIRED_PARAMS.filter((k) => k !== 'daily_revenue') : REQUIRED_PARAMS
  const missing = required.filter((k) => !(k in params))
  if (missing.length > 0) {
    warnings.push(`缺必需财务参数：${missing.join(', ')}（会回落到业态默认值）`)
  }
  if (flowDriven && !('daily_revenue' in params)) {
    warnings.push('营业额未填 → 按「常规日单量 × 点位截流乘数」推导（该业态不使用面积反推）')
  }

  return { fields, params, meta, warnings }
}

/** 一次读文件：run-site.mjs 与 import-survey.mjs 的统一入口 */
export function parseSurveyFile(readFileSync, path) {
  const text = readFileSync(path, 'utf8')
  return parseSurveyText(text)
}
