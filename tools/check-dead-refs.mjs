#!/usr/bin/env node
/**
 * check-dead-refs.mjs —— 代码与文档里的路径引用必须真实存在
 *
 * 【为什么需要】
 * 前几轮审查都在核对「数字对不对」，从没核对「我提到的东西存不存在」。
 * 结果是一族死引用能活好几个月，而其中两处会直接误导用户：
 *
 *   · `dsh/site-tools.ts` 的 BENCHMARK_DIR_NOTE 显示在工具输出里，
 *     写的是一个从未存在的数据目录，而生成脚本实际在另一个目录下。
 *   · 同一文件的「基准库未找到」报错信息，照着做会找不到脚本。
 *
 * 这类问题纯数字门禁抓不到，必须有专门的一条。
 *
 * 【检查范围】
 *   · docs/*.md 引用是否真实存在
 *   · 代码注释/字符串里出现的仓库内路径（以已知顶层目录开头且带扩展名）
 *   · README 里的相对链接与图片
 *
 * 【刻意排除】
 *   · 运行时才创建的目录（out/、scripts/base-data/、.cache/）——写进注释是合理的
 *   · 生成产物的输出路径（在文档里说明「运行时创建」即可）
 *
 * 用法：node tools/check-dead-refs.mjs
 * 退出码：0 无死引用；1 有
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')

/**
 * 运行时才创建、不进仓库的路径——写进注释/文档属正常，不判失败。
 *
 * 注意这里也排除了「文件被扫的脚本自己」：check-dead-refs.mjs 的注释里
 * 会引用示例路径来举例，否则它扫到自己会永远红。
 */
const RUNTIME_OK = [
  'out/', '.cache/', 'scripts/base-data/', 'release/', 'survey/', 'history/',
  'node_modules/', 'dist/',
  // 历史上 web/state/ 是 Web 服务的运行时状态目录（报告、调研日志、任务记录），
// 2026-12-03 该服务已独立为 F:\Claude Roy\site-web\，本仓库不再有 web/。以下保留是因为旧报告里可能还有这类路径引用：
  // 已进 .gitignore 不入库。本地跑得通、CI 干净克隆必然报错——必须白名单。
  // 用户按文档自建的文件：文档写它时本就不该存在
  'params/my_store.json',
  // 本机 DSH 安装副本：仓库里没有，但使用者机器上真实存在。
  // sync-data.mjs 用它说明「数据同步的第四落点」，删掉反而丢失信息。
  'profiles/desktop/',
]

/**
 * 历史存档文件——**整份跳过**，不做路径检查。
 *
 * 为什么：存档记录的是「当时的状态」，路径过时恰恰是它作为存档的证据。
 * 把存档里的 `tools/x.py` 改成 `scripts/x.py` 等于篡改账本
 * （实测踩过：SKILL-FULL.md 是 version 2.9.1 的历史全文留档，
 *  README 都标了「旧口径已废止，勿据此立项」，我却去"修正"了它 4 处路径）。
 *
 * 判据：文件自己声明了存档性质，或 README/文档把它标为历史留档。
 * 新增此类文件时往这里加一条，而不是去改文件内容。
 */
const HISTORY_ARCHIVE = [
  'docs/SKILL-FULL.md',        // version 2.9.1 历史全文留档
  'docs/未处理事项.md',          // 原清单截至 v2.9.2，头部写明「勿据原文立项」
  'docs/TEST-REPORT.md',       // v2.10.3 时期的测试记录
  'docs/TEST-REGRESSION.md',   // 历史测试记录
  'CHANGELOG.md',              // 版本账本
  'LICENSE_CHANGE.md',         // 许可变更历史
]

const isRuntime = (p) => RUNTIME_OK.some((r) => p.startsWith(r) || p.includes(r))
const isArchive = (rel) => HISTORY_ARCHIVE.includes(rel)

/** 待扫的文件 */
function collect(dir, exts, acc = []) {
  if (!existsSync(dir)) return acc
  for (const e of readdirSync(dir)) {
    if (['node_modules', '.git', 'out', '__pycache__', '.cache'].includes(e)) continue
    const p = join(dir, e)
    const st = statSync(p)
    if (st.isDirectory()) collect(p, exts, acc)
    else if (exts.some((x) => e.endsWith(x))) acc.push(p)
  }
  return acc
}

const targets = [
  join(ROOT, 'README.md'),
  join(ROOT, 'SKILL.md'),
  ...collect(join(ROOT, 'docs'), ['.md']),
  ...collect(join(ROOT, 'tools'), ['.mjs', '.py']),
  ...collect(join(ROOT, 'scripts'), ['.py']),
  ...collect(join(ROOT, 'dsh'), ['.ts']),
  ...collect(join(ROOT, 'web'), ['.mjs']),
].filter(existsSync).filter((f) => {
  // 不扫自己：本文件的注释里要用示例路径说明「什么算死引用」，
  // 那些示例天然不存在，扫到自己会永远红。
  return !f.endsWith('check-dead-refs.mjs')
})

/**
 * 提取疑似仓库内路径。只认以已知顶层目录开头、且带扩展名或以 / 结尾的片段，
 * 避免把 `node_modules/@deepseek-ai/x` 这类依赖路径误判。
 */
const TOP_DIRS = ['docs', 'tools', 'scripts', 'data', 'dsh', 'web', 'profiles',
  'params', 'local', 'assets', 'references', 'templates', 'types',
  'base-data', 'out']
const TOP_RE = new RegExp(
  `(?:^|[\\s\`'"\\(（\\[【])((?:${TOP_DIRS.join('|')})/[\\w\\u4e00-\\u9fa5@.\\-/%]+\\.(?:jsonl|md|mjs|py|json|ts|yml|yaml|jpg|png|svg|ps1|csv))`,
  'g',
)

const problems = []
let checked = 0

for (const f of targets) {
  const text = readFileSync(f, 'utf-8')
  const rel = f.slice(ROOT.length + 1).replace(/\\/g, '/')

  // 历史存档整份跳过：存档里的旧路径是「当时状态」的证据，不是 bug。
  // 实测踩过——SKILL-FULL.md（version 2.9.1 全文留档）被我"修正"了 4 处路径，
  // 等于篡改历史记录。这类文件要加进 HISTORY_ARCHIVE，不是改它的内容。
  if (isArchive(rel)) continue

  // 1) 通用路径引用
  for (const m of text.matchAll(TOP_RE)) {
    const p = m[1]
    if (isRuntime(p)) continue
    checked++
    if (existsSync(join(ROOT, p))) continue

    // 排除「创建动作的目标」——这些文件**本来就该还不存在**：
    //   cp X params/my_store.json   mkdir -p out/x   touch types/y.ts
    // 判据：同一行里、该路径之前出现 cp / mv（作为目的）或 mkdir / touch。
    const lineStart = text.lastIndexOf('\n', m.index) + 1
    const lineEnd = text.indexOf('\n', m.index)
    const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd)
    const posInLine = m.index - lineStart
    const before = line.slice(0, posInLine)
    const isCreateTarget =
      /\b(cp|mv)\b/.test(before) ||
      /\b(mkdir|touch|New-Item)\b/.test(before) ||
      // 也排除本身是「参数值」的情况：--params params/my_store.json
      // 这类文件是用户按文档自己造的，文档写它时本就不该存在
      /--?(params|out|in|survey|src|tif)\s+\S*$/.test(before)
    if (isCreateTarget) continue

    problems.push({ file: rel, line: text.slice(0, m.index).split('\n').length, path: p })
  }

  // 2) README 的相对链接与图片
  if (rel === 'README.md') {
    for (const m of text.matchAll(/\]\((?!https?:|#)([^)\s]+?\.(?:jsonl|md|jpg|png|json))\)/g)) {
      const p = m[1].split('#')[0]
      checked++
      if (!existsSync(join(ROOT, p))) {
        const line = text.slice(0, m.index).split('\n').length
        problems.push({ file: rel, line, path: p })
      }
    }
    for (const m of text.matchAll(/src="(?!https?:)([^"]+\.(?:jpg|png|svg))"/g)) {
      checked++
      if (!existsSync(join(ROOT, m[1]))) {
        const line = text.slice(0, m.index).split('\n').length
        problems.push({ file: rel, line, path: m[1] })
      }
    }
  }
}

// 去重（同一路径可能在多处引用）
const seen = new Set()
const uniq = problems.filter((p) => {
  const k = `${p.file}:${p.path}`
  if (seen.has(k)) return false
  seen.add(k)
  return true
})

console.log(`死引用检查：${targets.length} 个文件 / ${checked} 处路径引用\n`)

if (uniq.length === 0) {
  console.log('✅ 所有引用的路径都真实存在')
  process.exit(0)
}

console.error(`❌ 发现 ${uniq.length} 处死引用（指向不存在的文件）：\n`)
for (const p of uniq) {
  console.error(`   · ${p.file}:${p.line}  →  ${p.path}`)
}
console.error('\n改法：指向真实文件，或在文档里说明「运行时创建」并从检查范围排除。')
process.exit(1)
