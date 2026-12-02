#!/usr/bin/env node
/**
 * CSV/XLSX → local/<城市>.json 可审计市场记录。
 *
 *   node tools/import-market-data.mjs --in=调研.csv --out=local/guangzhou.json
 *   node tools/import-market-data.mjs --in=调研.csv --out=local/guangzhou.json --check
 *
 * XLSX 需要开发环境安装 xlsx；日常无依赖路径是 CSV UTF-8。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { parseCsv } from './survey-csv.mjs'
import { validateRecords } from './local-data.mjs'

const args = new Map()
for (const raw of process.argv.slice(2)) {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(raw)
  if (m) args.set(m[1], m[2] ?? 'true')
}

const input = args.get('in')
if (!input) {
  console.error('用法：node tools/import-market-data.mjs --in=<csv|xlsx> --out=local/<city>.json')
  process.exit(1)
}

const out = resolve(args.get('out') || 'local/guangzhou.json')
const checkOnly = args.has('check')

function bool(v) {
  return String(v ?? '').trim().toLowerCase() === 'true'
}

function numberOrNull(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null
  const n = Number(String(v).replace(/[，,\s]/g, ''))
  return Number.isFinite(n) ? n : null
}

async function rowsFromFile(path) {
  const ext = extname(path).toLowerCase()
  if (ext === '.csv' || ext === '.txt') {
    return parseCsv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  }
  if (ext === '.xlsx' || ext === '.xls') {
    let xlsx
    try {
      xlsx = await import('xlsx')
    } catch {
      throw new Error('读 XLSX 需要 xlsx；请先在 Excel/WPS 另存为 CSV UTF-8')
    }
    const book = xlsx.readFile(path)
    const sheet = book.Sheets[book.SheetNames[0]]
    return xlsx.utils.sheet_to_json(sheet, { header: 1, blankrows: false })
      .map((row) => row.map((cell) => String(cell ?? '')))
  }
  throw new Error(`不支持的文件类型：${ext}`)
}

const rows = await rowsFromFile(input)
if (rows.length < 2) throw new Error('导入表至少要有表头 + 一行数据')
const header = rows[0].map((h) => String(h).trim())
const requiredHeaders = [
  'city', 'format_code', 'metric', 'scope', 'value', 'unit', 'source',
  'source_kind', 'published_at', 'collected_at', 'confidence', 'sample_n',
]
const missingHeaders = requiredHeaders.filter((h) => !header.includes(h))
if (missingHeaders.length > 0) {
  throw new Error(`导入表缺列：${missingHeaders.join(', ')}`)
}

let doc = {
  schema_version: 2,
  city: '',
  data_version: `imported-${new Date().toISOString().slice(0, 10)}`,
  updated_at: new Date().toISOString().slice(0, 10),
  records: [],
}
if (existsSync(out)) {
  doc = JSON.parse(readFileSync(out, 'utf8').replace(/^\uFEFF/, ''))
}
if (doc.schema_version !== 2 || !Array.isArray(doc.records)) {
  throw new Error(`${out} 不是 schema v2 文件`)
}

const records = [...doc.records]
const byId = new Map(records.map((r, i) => [r.id || `__record_${i}`, i]))

for (const row of rows.slice(1)) {
  const get = (name) => {
    const i = header.indexOf(name)
    return i >= 0 ? String(row[i] ?? '').trim() : ''
  }
  if (!get('metric')) continue
  const stats = {
    sample_n: numberOrNull(get('sample_n')),
    median: numberOrNull(get('median')),
    p25: numberOrNull(get('p25')),
    p75: numberOrNull(get('p75')),
    min: numberOrNull(get('min')),
    max: numberOrNull(get('max')),
  }
  for (const k of Object.keys(stats)) if (stats[k] === null) delete stats[k]
  const record = {
    id: get('id') || `${get('city')}-${get('format_code')}-${get('metric')}-${get('scope')}`,
    city: get('city'),
    format_code: get('format_code') || 'ALL',
    metric: get('metric'),
    scope: get('scope'),
    scope_name: get('scope_name'),
    property_type: get('property_type'),
    value: numberOrNull(get('value')) ?? stats.median,
    unit: get('unit'),
    stats,
    sample_n: numberOrNull(get('sample_n')),
    source: get('source'),
    source_kind: get('source_kind'),
    source_url: get('source_url'),
    published_at: get('published_at'),
    collected_at: get('collected_at'),
    confidence: numberOrNull(get('confidence')),
    eligible_as_default: bool(get('eligible_as_default')),
    primary: bool(get('primary')),
    area_basis: get('area_basis'),
    rent_basis: get('rent_basis'),
    includes_management_fee: get('includes_management_fee') === ''
      ? null
      : bool(get('includes_management_fee')),
    note: get('note'),
  }
  if (byId.has(record.id)) records[byId.get(record.id)] = record
  else {
    byId.set(record.id, records.length)
    records.push(record)
  }
}

const cities = [...new Set(records.map((r) => r.city).filter(Boolean))]
if (cities.length !== 1) throw new Error(`一个文件只能存一个城市，当前：${cities.join('、')}`)
doc.city = cities[0]
doc.records = records

const normalize = (r) => ({
  ...r,
  scope: ({ 全市: 'citywide', city: 'citywide', 区: 'district', 商圈: 'business_area', 商场: 'mall', 门店: 'store' })[r.scope] || r.scope,
  format_code: r.format_code || 'ALL',
  source_grade: 'A',
  primary: r.primary === true,
  eligible_as_default: r.eligible_as_default === true,
})
const normalized = records.map(normalize)
const errors = validateRecords(normalized)
if (errors.length > 0) {
  for (const e of errors) console.error(`❌ ${e}`)
  process.exit(1)
}

if (!checkOnly) writeFileSync(out, JSON.stringify(doc, null, 2) + '\n', 'utf8')
console.log(`${checkOnly ? '✅ 导入检查通过' : '✅ 已导入'}：${input} → ${out}（${records.length} 条）`)
