/**
 * test-full.mjs —— 本地全量门禁（工作区工具，**不进任何发布包**）
 *
 * 为什么存在：
 *   package.json 的 `npm test` 只跑 3 段（check-text / tools-smoke / parity），
 *   它 **不等于** CI 的 test job（20 个 run 步骤）。本脚本把 CI 里每个 `run:` 步骤
 *   原样在本地跑一遍 —— 命令文本**不复制**，直接从 .github/workflows/ci.yml
 *   解析，CI 改了这里自动跟。
 *
 * 覆盖自检：
 *   若 ci.yml 新增了含 run 的步骤而本脚本没执行到，末尾判红，
 *   杜绝「本地全量」名不副实。
 *
 * 用法：
 *   node tools/test-full.mjs           # 跑全部
 *   node tools/test-full.mjs --list    # 只列出将执行的步骤
 *
 * 退出码：0 全过；1 有失败。
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const CWD = process.cwd()
const CI = path.join(CWD, '.github', 'workflows', 'ci.yml')

// 需要联网 / 改环境变量 / 装依赖的步骤，本地跳过并显式打印（不静默）
const SKIP = new Set([
  '安装依赖',                 // pip install openpyxl —— 本地假定已装；缺了下面的步骤会如实报错
  '安装 TS 引擎运行时依赖',    // npm install —— 本地 node_modules 已有
])

// ── 解析 ci.yml 的 steps ────────────────────────────────────────────────
function parseSteps() {
  if (!fs.existsSync(CI)) {
    console.error(`FAIL：找不到 ${CI}`)
    process.exit(1)
  }
  const lines = fs.readFileSync(CI, 'utf8').replace(/\r\n/g, '\n').split('\n')
  const steps = []
  let cur = null
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i]
    const m = L.match(/^      - name: (.+)$/)
    if (m) {
      cur = { name: m[1].trim(), uses: false, run: null }
      steps.push(cur)
      continue
    }
    if (!cur) continue
    if (/^        uses: /.test(L)) { cur.uses = true; continue }
    // 注意：(?!\|) 必须排除块标量标记，否则 `run: |` 会被当成命令 "|" 执行，
    // 后面的 heredoc 分支永远走不到。
    const one = L.match(/^        run: (?!\|)(.+)$/)
    if (one) { cur.run = one[1]; continue }
    if (/^        run: \|$/.test(L)) {
      const buf = []
      let j = i + 1
      while (j < lines.length) {
        const N = lines[j]
        if (N.trim() === '') { buf.push(''); j++; continue }
        if (!/^          /.test(N)) break
        buf.push(N.slice(10))
        j++
      }
      cur.run = buf.join('\n').replace(/\s+$/, '')
      i = j - 1
    }
  }
  return steps
}

// ── 找 Python ──────────────────────────────────────────────────────────
function resolvePython() {
  for (const c of ['python', 'python3', 'py']) {
    const r = spawnSync(c, ['-c', '1'], { stdio: 'ignore' })
    if (r.status === 0) return c
  }
  console.error('FAIL：找不到可用的 Python 解释器')
  process.exit(1)
}

const PY = resolvePython()
const ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }

// ── glob 展开（Windows cmd 不展开通配符，自己来）───────────────────────
function expandToken(t) {
  if (!t.includes('*')) return [t]
  const dir = path.dirname(t)
  const base = path.basename(t)
  const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  try {
    return fs.readdirSync(path.join(CWD, dir))
      .filter((f) => re.test(f))
      .sort()
      .map((f) => (dir === '.' ? f : `${dir}/${f}`))
  } catch {
    return [t]
  }
}

// ── 执行单步 ───────────────────────────────────────────────────────────
function runStep(step) {
  const script = step.run

  // heredoc：python - <<'PY' ... PY  →  把中间那段喂给 python 的 stdin
  const hd = script.match(/^python - <<'(\w+)'\n([\s\S]*)\n\1$/)
  if (hd) {
    return spawnSync(PY, ['-'], {
      cwd: CWD, env: ENV, input: hd[2],
      stdio: ['pipe', 'inherit', 'inherit'],
    })
  }

  const hasShell = /[|&><$`]/.test(script)
  if (!hasShell) {
    const toks = script.split(/\s+/).filter(Boolean).flatMap(expandToken)
    const cmd = toks[0] === 'python' ? PY : toks[0]
    return spawnSync(cmd, toks.slice(1), { cwd: CWD, env: ENV, stdio: 'inherit' })
  }

  // 兜底：交给 shell（ci.yml 里目前没有这类步骤，留着以防将来新增）
  return spawnSync(script, { cwd: CWD, env: ENV, shell: true, stdio: 'inherit' })
}

// ── 主流程 ─────────────────────────────────────────────────────────────
const steps = parseSteps()
const runnable = steps.filter((s) => s.run !== null)
const ciNames = runnable.map((s) => s.name)

if (process.argv.includes('--list')) {
  runnable.forEach((s, i) => {
    const tag = SKIP.has(s.name) ? '（跳过：需联网/装依赖）' : ''
    console.log(`${String(i + 1).padStart(2)}. ${s.name}${tag}`)
  })
  console.log(`\n共 ${runnable.length} 步（来自 ${path.relative(CWD, CI)}）`)
  process.exit(0)
}

console.log(`=== 本地全量门禁（命令源：${path.relative(CWD, CI).split(path.sep).join('/')}）`)
console.log(`=== Python: ${PY}  Node: ${process.version}`)
console.log(`=== 共 ${runnable.length} 步\n`)

const results = []
const T0 = Date.now()
let idx = 0
for (const s of runnable) {
  idx++
  if (SKIP.has(s.name)) {
    console.log(`[${idx}/${runnable.length}] ${s.name} —— SKIP（需联网/装依赖，CI 里执行）`)
    results.push({ name: s.name, ok: true, skip: true, ms: 0 })
    continue
  }
  process.stdout.write(`[${idx}/${runnable.length}] ${s.name} … `)
  const t0 = Date.now()
  const r = runStep(s)
  const ms = Date.now() - t0
  const ok = r.status === 0
  console.log(ok ? `PASS ${(ms / 1000).toFixed(1)}s` : `FAIL (exit ${r.status ?? r.signal}) ${(ms / 1000).toFixed(1)}s`)
  results.push({ name: s.name, ok, skip: false, ms })
}

// 覆盖自检：ci.yml 里有 run 的步骤，本脚本是否都点到（执行或显式跳过）
const covered = new Set(results.map((r) => r.name))
const missing = ciNames.filter((n) => !covered.has(n))
if (missing.length) {
  console.log(`\n❌ 覆盖缺口：ci.yml 有 ${missing.length} 步未纳入本地全量：`)
  missing.forEach((n) => console.log(`     ${n}`))
}

const failed = results.filter((r) => !r.ok)
const skipped = results.filter((r) => r.skip)
const total = ((Date.now() - T0) / 1000).toFixed(1)

const exec = results.filter((r) => !r.skip)
console.log(`\n=== 结果：执行 ${exec.length} 步，通过 ${exec.length - failed.length}，失败 ${failed.length}，`
  + `跳过 ${skipped.length}（需联网/装依赖，交给 CI）  合计 ${total}s`)
if (failed.length) {
  console.log('失败步骤：')
  failed.forEach((r) => console.log(`  ✗ ${r.name}`))
}
if (failed.length || missing.length) process.exit(1)
console.log('✅ 本地全量全部通过')
