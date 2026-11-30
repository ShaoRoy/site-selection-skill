#!/usr/bin/env node
/**
 * check-assert-count.mjs —— 断言计数硬编码守卫
 *
 * 存在原因：v2.10.71 把「断言总数」从 docs/FEATURES.md 与 docs/项目目录地图.md 里去掉了，
 * 但同一文件里还留着旧的「248 断言」（人工盯漏的）。同一个数字散落多处静态副本，
 * 每加一条断言都要人工追遍，追漏了不报错——只能用机器扫。
 *
 * 规则：**权威源之外**的 .md 不允许出现「裸数字 + 条断言 / 条通过 / 条跳过」这类计数。
 *      非权威文件要提断言，写成「以 README 与 selftest 运行输出为准」这类指向说明。
 *
 * 权威源（允许出现具体数字）：
 *   README.md                      质量保障体系章节，是发布对外口径
 *   CHANGELOG.md                   历史版本记录，改了就篡改版本账本
 *   docs/TEST-REGRESSION.md        10 组测试的台账表
 *   docs/项目模块清单.md            模块级台账
 *   references/06-*.md             随包分发的生效台账
 *
 * 用法：node tools/check-assert-count.mjs [--root <目录>]
 * 退出码：0 全过 / 1 有违规
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = process.argv.includes('--root')
  ? process.argv[process.argv.indexOf('--root') + 1]
  : fileURLToPath(new URL('..', import.meta.url))

const AUTHORITATIVE = [
  'README.md',
  'CHANGELOG.md',
  'docs/TEST-REGRESSION.md',
  'docs/项目模块清单.md',
]
const AUTHORITATIVE_RE = [/^references\/06-/, /^CHANGELOG\.md$/, /^_src\/03-source\/CHANGELOG\.md$/]

const SKIP_DIR = new Set(['node_modules', '.git', 'out', 'dist', '_archive', '__pycache__', '.cache'])
const SKIP_NAME = /(^README-online-.*\.md$|^_backup)/

// 「28 条断言」「615 条通过」「2 条跳过」这类裸计数
const PATTERNS = [
  { re: /\d{2,}\s*条断言/g, what: 'N 条断言' },
  { re: /\d{2,}\s*条通过/g, what: 'N 条通过' },
  { re: /\d{2,}\s*条跳过/g, what: 'N 条跳过' },
  { re: /断言\s*\d{2,}\s*条/g, what: '断言 N 条' },
  { re: /\d{2,}\s*项断言/g, what: 'N 项断言' },
]

function walk(dir, acc = []) {
  let ents
  try {
    ents = readdirSync(dir)
  } catch {
    return acc
  }
  for (const name of ents) {
    if (SKIP_DIR.has(name) || SKIP_NAME.test(name)) continue
    const full = join(dir, name)
    let st
    try {
      st = statSync(full)
    } catch {
      continue
    }
    if (st.isDirectory()) walk(full, acc)
    else if (name.endsWith('.md')) acc.push(full)
  }
  return acc
}

function isAuthoritative(rel) {
  const norm = rel.split(sep).join('/')
  if (AUTHORITATIVE.includes(norm)) return true
  return AUTHORITATIVE_RE.some((re) => re.test(norm))
}

const files = walk(ROOT)
const violations = []
let scanned = 0
let exempt = 0

for (const f of files) {
  const rel = relative(ROOT, f)
  if (isAuthoritative(rel)) {
    exempt += 1
    continue
  }
  scanned += 1
  let text
  try {
    text = readFileSync(f, 'utf8')
  } catch {
    continue
  }
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    for (const { re, what } of PATTERNS) {
      re.lastIndex = 0
      const m = re.exec(line)
      if (m) {
        violations.push({ rel: rel.split(sep).join('/'), line: i + 1, what, hit: m[0], text: line.trim().slice(0, 110) })
        break
      }
    }
  }
}

console.log('断言计数硬编码守卫')
console.log(`  扫描 ${scanned} 个 .md（跳过权威源 ${exempt} 个：README / CHANGELOG / TEST-REGRESSION / 项目模块清单 / references 06）`)
console.log('')

if (violations.length === 0) {
  console.log('✅ 无非权威文件硬编码断言计数')
  process.exit(0)
}

console.log(`❌ 发现 ${violations.length} 处硬编码断言计数：`)
for (const v of violations) {
  console.log(`   ${v.rel}:${v.line}  [${v.what}] «${v.hit}»`)
  console.log(`      ${v.text}`)
}
console.log('')
console.log('修法：改成指向说明（「断言总数以 README 与 selftest 运行输出为准」），')
console.log('      或把该文件加入 check-assert-count.mjs 的 AUTHORITATIVE 白名单（仅限真正的台账源）。')
process.exit(1)
