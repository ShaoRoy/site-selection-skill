/**
 * 本地市场数据：唯一的 A 级数据入口。
 *
 * 数据源：local/<城市>.json。A 级表示已审核的本地实测、一手谈铺或公开市场统计；
 * 它不是行业基准的替代品。运行时按 scope 精度和 eligible_as_default 决定是否可用，
 * 不可用时由调用方继续回落到 B/C/D。
 *
 *   node tools/local-data.mjs --check
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const LOCAL_DIR = resolve(HERE, '..', 'local')
export const SCHEMA_VERSION = 2

export const GRADE = Object.freeze({ LOCAL: 'A', BENCH: 'B', ESTIMATE: 'C', PLACEHOLDER: 'D' })

export const SCOPE_PRIORITY = Object.freeze({
  store: 5,
  mall: 4,
  business_area: 3,
  district: 2,
  citywide: 1,
})

const SCOPE_ALIASES = Object.freeze({
  全市: 'citywide',
  city: 'citywide',
  citywide: 'citywide',
  区: 'district',
  district: 'district',
  商圈: 'business_area',
  business_area: 'business_area',
  商场: 'mall',
  mall: 'mall',
  门店: 'store',
  store: 'store',
})

export const V2_REQUIRED = Object.freeze([
  'city', 'format_code', 'metric', 'scope', 'unit', 'source', 'source_kind',
  'published_at', 'collected_at', 'confidence', 'sample_n',
  'eligible_as_default', 'primary',
])

const LEGACY_REQUIRED = Object.freeze([
  'city', 'scope', 'metric', 'value', 'unit', 'source',
  'published_at', 'collected_at', 'confidence',
])

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function normalizeScope(scope) {
  const raw = String(scope ?? '').trim()
  return SCOPE_ALIASES[raw] ?? raw
}

function normalizeRecord(raw, file, index, schemaVersion) {
  const errors = []
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {}
  const prefix = `${file}: records[${index}]`

  r.scope = normalizeScope(r.scope)
  r.format_code = String(r.format_code || 'ALL')
  r.source_grade = r.source_grade || GRADE.LOCAL
  r.stats = r.stats && typeof r.stats === 'object' ? { ...r.stats } : {}
  r.value = num(r.value) ?? num(r.stats.median)
  r.sample_n = num(r.sample_n) ?? num(r.stats.sample_n)
  r.confidence = num(r.confidence)
  r.primary = r.primary === undefined ? false : r.primary === true
  r.eligible_as_default = r.eligible_as_default === true

  const required = schemaVersion >= 2 ? V2_REQUIRED : LEGACY_REQUIRED
  for (const k of required) {
    if (r[k] === undefined || r[k] === null || r[k] === '') errors.push(`${prefix} 缺字段 ${k}`)
  }

  if (r.value === undefined) errors.push(`${prefix} 缺 value 或 stats.median`)
  if (r.scope && SCOPE_PRIORITY[r.scope] === undefined) {
    errors.push(`${prefix}.scope 必须是 store/mall/business_area/district/citywide（收到 ${r.scope}）`)
  }
  if (r.confidence !== undefined && (r.confidence < 0 || r.confidence > 1)) {
    errors.push(`${prefix}.confidence 必须在 0–1`)
  }
  if (r.sample_n !== undefined && (!Number.isInteger(r.sample_n) || r.sample_n < 1)) {
    errors.push(`${prefix}.sample_n 必须是 ≥1 的整数`)
  }
  if (r.eligible_as_default === true && r.sample_n === undefined) {
    errors.push(`${prefix} 标为可默认，但缺 sample_n`)
  }
  if (r.eligible_as_default === true && (r.source_kind === undefined || r.source_kind === '')) {
    errors.push(`${prefix} 标为可默认，但缺 source_kind`)
  }
  if (r.expires_at !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(r.expires_at))) {
    errors.push(`${prefix}.expires_at 必须是 YYYY-MM-DD`)
  }

  return { record: r, errors }
}

/** 读一个城市文件。示例记录不参与计算。 */
export function readCity(file) {
  const errors = []
  let doc
  try {
    doc = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch (e) {
    return {
      city: '', records: [], errors: [`JSON 解析失败：${e.message}`],
      schema_version: 0, data_version: '', updated_at: '',
    }
  }

  const schemaVersion = Number(doc.schema_version || 1)
  if (![1, SCHEMA_VERSION].includes(schemaVersion)) {
    errors.push(`不支持的 schema_version=${doc.schema_version}（支持 1、${SCHEMA_VERSION}）`)
  }
  const list = Array.isArray(doc.records) ? doc.records : []
  const records = []
  list.forEach((raw, i) => {
    if (raw?.example === true) return
    const normalized = normalizeRecord(raw, file.split(/[\\/]/).pop(), i, schemaVersion)
    errors.push(...normalized.errors)
    normalized.record.schema_version = schemaVersion
    records.push(normalized.record)
  })

  return {
    city: doc.city ?? '', records, errors, schema_version: schemaVersion,
    data_version: doc.data_version ?? '', updated_at: doc.updated_at ?? '',
  }
}

/** 检测同一城市/业态/指标/范围下重复的 primary 记录。 */
export function validateRecords(records) {
  const errors = []
  const primaryKeys = new Map()
  for (const r of records) {
    if (r.primary !== true) continue
    const key = [r.city, r.format_code || 'ALL', r.metric, r.scope,
      r.property_type || '', r.scope_name || ''].join('|')
    if (primaryKeys.has(key)) {
      errors.push(`重复 primary：${key}（${primaryKeys.get(key)} / ${r.id || r.source}）`)
    } else {
      primaryKeys.set(key, r.id || r.source)
    }
  }
  return errors
}

/** 读整个本地数据位；_template.json 只作模板，不参与计算。 */
export function loadLocalData(dir = LOCAL_DIR) {
  if (!existsSync(dir)) {
    return { records: [], errors: ['local/ 目录不存在'], files: [], documents: [] }
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== '_template.json')
  const records = []
  const errors = []
  const documents = []
  for (const f of files) {
    const parsed = readCity(join(dir, f))
    for (const e of parsed.errors) errors.push(`${f}: ${e}`)
    records.push(...parsed.records)
    documents.push({
      file: f, city: parsed.city, schema_version: parsed.schema_version,
      data_version: parsed.data_version, updated_at: parsed.updated_at,
      record_count: parsed.records.length,
    })
  }
  errors.push(...validateRecords(records))
  return { records, errors, files, documents }
}

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function recordUsable(r, requireEligible = true) {
  if (r.source_grade !== GRADE.LOCAL) return false
  if (requireEligible && r.eligible_as_default !== true) return false
  if (r.expires_at && String(r.expires_at) < todayIso()) return false
  return true
}

/**
 * 解析一条 A 级市场事实。
 * @returns {{record: object}|null}；重复 primary 会抛错，避免静默选错。
 */
export function resolveMarketValue(records, options) {
  const {
    city, metric, formatCode = 'ALL', propertyType,
    scope, scopeName, requireEligible = true,
  } = options
  let pool = records.filter((r) => (
    r.city === city
    && r.metric === metric
    && (r.format_code === formatCode || r.format_code === 'ALL')
    && (!propertyType || !r.property_type || r.property_type === propertyType)
    && (!scope || r.scope === normalizeScope(scope))
    && (!scopeName || !r.scope_name || r.scope_name === scopeName)
    && recordUsable(r, requireEligible)
  ))

  if (pool.length === 0) return null
  const keys = new Set(pool.filter((r) => r.primary === true).map((r) => (
    [r.city, r.format_code, r.metric, r.scope, r.property_type || '', r.scope_name || ''].join('|')
  )))
  if (keys.size > 1) {
    throw new Error(`A 级数据存在多个 primary：${[...keys].join(' / ')}`)
  }

  pool = pool.sort((a, b) => {
    const scopeDelta = (SCOPE_PRIORITY[b.scope] || 0) - (SCOPE_PRIORITY[a.scope] || 0)
    if (scopeDelta !== 0) return scopeDelta
    const nameDelta = Number(Boolean(scopeName) && b.scope_name === scopeName)
      - Number(Boolean(scopeName) && a.scope_name === scopeName)
    if (nameDelta !== 0) return nameDelta
    const formatDelta = Number(b.format_code === formatCode) - Number(a.format_code === formatCode)
    if (formatDelta !== 0) return formatDelta
    const primaryDelta = Number(b.primary === true) - Number(a.primary === true)
    if (primaryDelta !== 0) return primaryDelta
    const confidenceDelta = (b.confidence || 0) - (a.confidence || 0)
    if (confidenceDelta !== 0) return confidenceDelta
    return String(b.collected_at || '').localeCompare(String(a.collected_at || ''))
  })
  return { record: pool[0] }
}

/** 兼容旧调用：返回记录；未命中返回 null。 */
export function resolveLocal(records, city, metric, scope = 'citywide') {
  return resolveMarketValue(records, {
    city, metric, scope, requireEligible: false,
  })?.record ?? null
}

/** 报告里用的来源标注文本。 */
export function sourceLabel(rec) {
  if (!rec) return ''
  const n = rec.sample_n ? ` · n=${rec.sample_n}` : ''
  return `A 级本地数据 · ${rec.source} · 发布于 ${rec.published_at}${n}（可能滞后）`
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  const { records, errors, files, documents } = loadLocalData()
  console.log(`本地数据位：${files.length} 个城市文件，${records.length} 条有效 A 级记录`)
  for (const d of documents) {
    console.log(`  · ${d.file}｜schema v${d.schema_version}｜${d.record_count} 条｜${d.data_version || '无数据版本'}`)
  }
  for (const e of errors) console.error(`  ❌ ${e}`)
  if (records.length === 0) console.log('  ℹ️  当前没有有效记录，运行时会继续回落到 B/C')
  if (process.argv.includes('--check')) {
    if (errors.length > 0) process.exit(1)
    console.log('  ✅ 结构与主源唯一性校验通过')
  }
}
