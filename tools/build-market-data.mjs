#!/usr/bin/env node
/**
 * 从 local/*.json 生成 TS 侧只读市场数据模块。
 *
 *   node tools/build-market-data.mjs
 *   node tools/build-market-data.mjs --check
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLocalData } from './local-data.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const OUT = join(ROOT, 'dsh', 'market-data.ts')
const CHECK = process.argv.includes('--check')

const { records, errors, documents } = loadLocalData()
if (errors.length > 0) {
  console.error('❌ 本地市场数据校验失败：')
  for (const e of errors) console.error(`   ${e}`)
  process.exit(1)
}

const versions = [...new Set(documents.map((d) => d.data_version).filter(Boolean))]
if (versions.length === 0) {
  console.error('❌ local/*.json 缺 data_version')
  process.exit(1)
}

const generated = `/* 自动生成，请勿手改。来源：tools/build-market-data.mjs */
/* 真相源：local/*.json */

export const MARKET_DATA_VERSION = ${JSON.stringify(versions.join('+'))}
export const MARKET_DATA_RECORDS = ${JSON.stringify(records.length)}
export const MARKET_FACTS = ${JSON.stringify(records, null, 2)} as const
`

if (CHECK) {
  if (!existsSync(OUT)) {
    console.error(`❌ 生成文件不存在：${OUT}`)
    process.exit(1)
  }
  const current = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n')
  if (current !== generated) {
    console.error('❌ dsh/market-data.ts 已过期，请运行 node tools/build-market-data.mjs')
    process.exit(1)
  }
  console.log(`✅ TS 市场数据已是最新：${records.length} 条，${MARKET_DATA_VERSION_LABEL(versions)}`)
} else {
  writeFileSync(OUT, generated, 'utf8')
  console.log(`✅ 已生成 ${OUT}（${records.length} 条，${MARKET_DATA_VERSION_LABEL(versions)}）`)
}

function MARKET_DATA_VERSION_LABEL(v) {
  return v.join('+')
}
