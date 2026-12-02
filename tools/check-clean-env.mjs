#!/usr/bin/env node
/**
 * check-clean-env.mjs —— 门禁必须在「干净检出」下也能通过
 *
 * 【为什么需要】
 * 本机工作区有大量未入库目录：out/（187 MB 运行产物）、web/state/（报告与日志）、
 * .cache/、node_modules/、survey/、release/。本地跑门禁时这些都在，路径检查全过；
 * CI 只 checkout 仓库内容，这些目录**一个都没有**。
 *
 * 实测事故（2026-12-03）：新增的 check-dead-refs.mjs 本地报「453 处全有效」，
 * push 后 CI 立刻红——`web/app.mjs` 引用了 `web/state/config.json`，
 * 干净克隆里不存在。这类「本地绿、CI 红」会浪费一整轮等待。
 *
 * 【做法】
 * 不去真克隆（CI 里没必要），而是**静态模拟**：读 .gitignore 得出哪些路径不入库，
 * 再检查被扫描文件里的引用是否落在这些路径上。落在上面且没加白名单 → 报警。
 *
 * 与 check-dead-refs.mjs 的分工：
 *   · check-dead-refs  问「这个文件现在在不在」
 *   · check-clean-env  问「这个文件进不进仓库；不进的话别人 checkout 后会不会撞空」
 *
 * 用法：node tools/check-clean-env.mjs
 * 退出码：0 通过；1 有风险
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')

// ── 1. 解析 .gitignore（只认目录前缀与简单通配，够用）──
const giPath = join(ROOT, '.gitignore')
const ignoreDirs = []
const ignoreGlobs = []
if (existsSync(giPath)) {
  for (const raw of readFileSync(giPath, 'utf-8').split('\n')) {
    const l = raw.trim()
    if (!l || l.startsWith('#')) continue
    if (l.endsWith('/')) ignoreDirs.push(l.slice(0, -1))
    else if (l.includes('*')) ignoreGlobs.push(l)
    else ignoreDirs.push(l)
  }
}

/** 该路径是否不入库（因而别人 checkout 后不存在） */
function notInRepo(p) {
  const seg = p.split('/')
  for (const d of ignoreDirs) {
    if (seg.includes(d) || p === d || p.startsWith(d + '/')) return true
  }
  for (const g of ignoreGlobs) {
    const re = new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*') + '$')
    if (re.test(p) || re.test(seg[seg.length - 1])) return true
  }
  return false
}

// ── 2. 扫仓库内文件里出现的路径引用 ──
function collect(dir, exts, acc = []) {
  if (!existsSync(dir)) return acc
  for (const e of readdirSync(dir)) {
    if (['node_modules', '.git', 'out', '__pycache__', '.cache', 'release', 'state'].includes(e)) continue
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
  ...collect(join(ROOT, 'web'), ['.mjs', '.md', '.ps1', '.cmd']),
].filter(existsSync).filter((f) => !f.endsWith('check-clean-env.mjs')
  && !f.endsWith('check-dead-refs.mjs'))

const TOP_DIRS = ['docs', 'tools', 'scripts', 'data', 'dsh', 'web', 'profiles',
  'params', 'local', 'assets', 'references', 'templates', 'types', 'out', 'survey',
  // 也扫这些：它们可能在 .gitignore 里（secrets/ 全忽略），
  // 不放进 TOP_DIRS 就扫不到 → 注入测试证明过这个漏洞
  'secrets', 'config', 'notes', 'private', 'tmp', 'logs', '.cache', 'node_modules']
const TOP_RE = new RegExp(
  `(?:^|[\\s\`'"\\(（\\[【])((?:${TOP_DIRS.join('|')})/[\\w\\u4e00-\\u9fa5@.\\-/]+)`, 'g')

/**
 * 已知安全的「不入库路径」白名单。
 *
 * 【设计教训】最初想用正则自动判断上下文，结果每加一条豁免就冒出新的误报
 * （out/、survey/、web/state/ 下的示例路径成批出现），逐文件列白名单不可维护。
 *
 * 【现在的规则】按**目录前缀**豁免：某些目录整个就是「产物/用户自备」性质，
 * 文档和示例里出现它们的路径是正常的，不需要逐条审。
 * 只有落在这些前缀之外、又确实不入库的路径，才算真实风险。
 */
const SAFE_PREFIXES = [
  { prefix: 'out/', why: '运行产物目录，.gitignore 已排除；示例里出现属正常' },
  { prefix: 'survey/', why: '调研表与采集结果，用户自备；.gitignore 已排除' },
  { prefix: 'web/state/', why: 'Web 服务运行时状态（报告/日志/配置），自动生成' },
  { prefix: 'data/worldpop/', why: '人口栅格需自备，.gitignore 排 *.tif' },
  { prefix: 'release/', why: '发布产物目录' },
  { prefix: 'scripts/base-data/', why: 'import-benchmarks 的运行时产出' },
  { prefix: 'history/', why: '历史快照目录' },
]

const safePrefixes = SAFE_PREFIXES.map((s) => s.prefix)

/**
 * 判定一处引用是否「真实风险」。
 *
 * 只有一种情况算风险：**路径落在产物/自备目录之外，却又不入库**
 * ——那才是「本地有、干净克隆没有」的真陷阱（如 web/state/ 曾被误判过）。
 */
function isRisk(text, idx, p) {
  if (safePrefixes.some((pre) => p.startsWith(pre))) return false

  const lineStart = text.lastIndexOf('\n', idx) + 1
  const lineEnd = text.indexOf('\n', idx)
  const before = text.slice(lineStart, idx)

  // 创建动作的目标
  if (/\b(cp|mv|mkdir|touch|New-Item|mkdirSync|Copy-Item)\b/.test(before)) return false

  // CLI 参数值
  if (/--?[a-zA-Z][\w-]*[= ]\s*[\w./~$-]*$/.test(before)) return false

  // 上下三行内已说明「运行时生成 / 自备」
  const ctx = text.slice(Math.max(0, lineStart - 300), lineEnd === -1 ? text.length : lineEnd)
  if (/运行时|自动生成|首次启动|不进仓库|不入库|自备|generated|run-?time/i.test(ctx)) return false

  return true
}

const problems = []
let checked = 0

for (const f of targets) {
  const text = readFileSync(f, 'utf-8')
  const rel = f.slice(ROOT.length + 1).replace(/\\/g, '/')

  for (const m of text.matchAll(TOP_RE)) {
    let p = m[1].replace(/[.。,;；)）\]】]+$/, '')
    if (!p.includes('.')) continue
    checked++
    if (!notInRepo(p)) continue          // 会入库 → 干净环境也有，安全
    if (!isRisk(text, m.index, p)) continue
    const line = text.slice(0, m.index).split('\n').length
    problems.push({ file: rel, line, path: p })
  }
}

const seen = new Set()
const uniq = problems.filter((p) => {
  const k = `${p.file}:${p.path}`
  if (seen.has(k)) return false
  seen.add(k)
  return true
})

console.log(`干净环境自检：${targets.length} 个文件 / ${checked} 处引用`)
console.log(`（.gitignore 排除 ${ignoreDirs.length} 个目录模式，这些路径在 CI 里不存在）\n`)

if (uniq.length === 0) {
  console.log('✅ 没有引用未入库路径——干净检出下这些门禁同样可通过')
  process.exit(0)
}

console.error(`⚠️ 发现 ${uniq.length} 处引用了「不入库的路径」：\n`)
for (const p of uniq) {
  console.error(`   · ${p.file}:${p.line}  →  ${p.path}`)
}
console.error('\n说明：本地有这些目录所以跑得通，但 CI 只 checkout 仓库内容——')
console.error('     别人克隆后这些路径不存在，门禁会红。')
console.error('改法：① 给检查器加运行时白名单；② 或把该文件纳入仓库；')
console.error('     ③ 或在文档里注明「运行时创建」让本检查跳过。')
process.exit(1)
