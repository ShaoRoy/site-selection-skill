#!/usr/bin/env node
/**
 * preflight-ci.mjs —— 本地把 CI 的全部步骤跑一遍
 *
 * 【为什么需要】
 * CI 的检查分散在三处，本地没有单一入口：
 *   1. `npm test` / `check:release` 里的门禁
 *   2. `.github/workflows/ci.yml` 里**直接内联**的命令与 heredoc 断言
 *   3. 只在 CI 环境才装的东西（openpyxl、node_modules）
 *
 * 后果是实测过的：v2.10.71~73 因断言未同步连续三版红；v2.10.78 更连红四轮
 * （座位断言 / 市场数据新鲜度 / 源树缺文件 / A级事实滞后），每一轮都要等 CI
 * 跑完才知道。一条命令本地跑完就能全部暴露。
 *
 * 【与 CI 的关系】
 * 步骤清单必须与 ci.yml 保持一致。本脚本用**显式列表**而不是解析 yml——
 * 解析 yml 会让「CI 加了步骤但 preflight 没加」静默漏检；显式列表则可以在
 * 末尾做一次反向核对（见 assertStepParity），发现 yml 有而这里没有的步骤时报警。
 *
 * 用法：
 *   node tools/preflight-ci.mjs            # 跑全部
 *   node tools/preflight-ci.mjs --quick    # 跳过慢步骤（网格、worldpop）
 *   node tools/preflight-ci.mjs --only=财务 # 只跑名字含关键字的步骤
 * 退出码：0 全过；1 有失败
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const QUICK = process.argv.includes('--quick')
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7)

/**
 * CI 步骤清单。`slow: true` 的步骤在 --quick 下跳过。
 * 顺序与 ci.yml 的 job `test` → job `cross-chain-parity` 一致。
 */
const STEPS = [
  // ── job: test ──
  { name: '语法检查（9 个脚本）', cmd: ['python', '-m', 'py_compile', ...expandPy('scripts')] },
  { name: '文本控制字符检查', cmd: ['node', 'tools/check-text.mjs'] },
  { name: '核心计算自检（82 条断言）', cmd: ['python', 'scripts/site_core.py', 'selftest'] },
  { name: '网格评分自检（17 条）', cmd: ['python', 'scripts/grid-scan.py', '--self-test'], slow: true },
  { name: '网格注册表自检（12 条）', cmd: ['python', 'scripts/grid-registry.py', '--self-test'], slow: true },
  { name: '网格测试夹具', cmd: ['node', 'tools/fixtures/make-grid-pool.mjs'], slow: true },
  { name: '网格候选评分（--rescore）', cmd: ['python', 'scripts/grid-scan.py', '--city', '广州', '--district', '天河', '--rescore'], slow: true },
  { name: '网格链路断言（30 条）', cmd: ['node', 'tools/test-grid.mjs'], slow: true },
  { name: 'WorldPop 坐标换算', cmd: ['python', 'tools/test-worldpop.py'], slow: true },
  { name: '业态规则可加载', cmd: ['python', 'scripts/site_core.py', 'formats'] },
  { name: '空间参数自洽门禁（19 条）', cmd: ['python', 'tools/check-space-params.py', '--enforce'] },
  // 基准来源分层三份数据（benchmarks 行级 / TS BENCH_PROVENANCE / 映射表）的一致性；
  // 另校验 _payback_reference 的 bm_format 能命中 benchmarks format（步骤 3 三口径并列依赖它）
  { name: '基准来源分层一致性', cmd: ['node', 'tools/check-benchmark-provenance.mjs'] },
  // 基准库数据质量审计（只报告，恒 exit 0）：恒等式 / 离群标记 / note 矛盾 / 口径标注
  { name: '基准库数据质量审计（只报告）', cmd: ['node', 'tools/audit-benchmarks.mjs'] },
  // 业态物理约束校验：日客数 × 堂食占比 ÷ 座位 = 反推翻台 vs 告警线（turn × 0.6）。
  // 告警线是项目内部阈值（space-presets._risk_grade_note），非外部锚点。
  { name: '业态物理约束校验', cmd: ['node', 'tools/check-format-constraints.mjs'] },
  { name: '基准库与参数文件为合法 JSON', cmd: ['python', 'tools/ci-json-valid.py'] },
  { name: '调研表 CSV 解析（12 例）', cmd: ['node', 'tools/test-survey-csv.mjs'] },
  // 财务口径回归与多城市支持已抽成独立脚本，CI 与本脚本共用同一份
  { name: '财务口径回归（关键数字）', cmd: ['python', 'tools/ci-finance-regression.py'], ciKey: '财务口径回归' },
  { name: '多城市支持（无数据不兜底）', cmd: ['python', 'tools/ci-multicity.py'], ciKey: '多城市支持' },
  { name: '渲染链冒烟（32 项）', cmd: ['node', 'tools/test-tools-smoke.mjs'] },
  { name: '看板审查器自检（4 项）', cmd: ['node', 'tools/audit-dashboard.mjs', '--self-test'] },
  { name: '等时圈坐标与插值（16 项）', cmd: ['node', 'tools/test-isochrone.mjs'] },
  { name: '本地数据位结构校验', cmd: ['node', 'tools/local-data.mjs', '--check'] },
  { name: 'TS 市场数据生成文件新鲜度', cmd: ['node', 'tools/build-market-data.mjs', '--check'] },
  { name: '本地市场事实与 Web 补参（30 项）', cmd: ['node', 'tools/test-market.mjs'] },
  { name: '端到端（16 项）', cmd: ['node', 'tools/test-integration.mjs'] },
  // ── job: cross-chain-parity ──
  { name: 'README 硬数字', cmd: ['node', 'tools/check-readme-numbers.mjs'] },
  { name: '死引用（路径存在性）', cmd: ['node', 'tools/check-dead-refs.mjs'] },
  // 干净环境自检：本机有 out/、web/state/、node_modules 等未入库目录，
  // 门禁在本地跑得通不代表 CI 跑得通（2026-12-03 实测：check-dead-refs
  // 本地 453 处全过，CI 干净克隆报 2 处 web/state/ 缺失）。
  { name: '干净环境自检（未入库路径）', cmd: ['node', 'tools/check-clean-env.mjs'] },
  { name: '契约测试（TS ↔ Python）', cmd: ['node', 'tools/test-parity.mjs'], ciKey: '契约测试' },
  { name: '市场事实契约', cmd: ['node', 'tools/test-market-parity.mjs'], ciKey: 'JS / Python / TS 市场事实契约' },
]

/**
 * py_compile 必须用 glob 展开：手写文件名列表会因新增/删除脚本而漏检
 * （项目里就发生过 site-criteria-check.py 不存在导致误报）。
 */
function expandPy(subdir) {
  const dir = join(ROOT, subdir)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.py'))
    .map((f) => join(subdir, f))
}

/**
 * 反向核对：ci.yml 里出现的步骤名，本脚本是否覆盖。
 *
 * 匹配必须**去掉括号里的附加说明**再比 —— ci.yml 的步骤名常带「（17 条纯函数断言，不联网）」
 * 这类尾巴，直接 includes 会全部误报。比对用「核心名」：去掉全角/半角括号及其内容、去首尾空白。
 */
function normalizeName(s) {
  return s
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
}

function assertStepParity() {
  const yml = join(ROOT, '.github', 'workflows', 'ci.yml')
  if (!existsSync(yml)) return []
  const text = readFileSync(yml, 'utf8')
  const names = [...text.matchAll(/^\s*-\s+name:\s*(.+?)\s*$/gm)].map((m) => m[1].trim())

  const covered = new Set()
  for (const s of STEPS) {
    covered.add(normalizeName(s.name))
    if (s.ciKey) covered.add(normalizeName(s.ciKey))
  }
  const coveredArr = [...covered]

  // 安装/检出类步骤本地不需要跑
  const SKIP = /检出代码|安装|Post |缓存/
  const missing = []
  for (const n of names) {
    if (SKIP.test(n)) continue
    const core = normalizeName(n)
    // 双向包含：CI 名可能是「网格评分自检」，本脚本是「网格评分自检」或反之
    if (coveredArr.some((c) => c === core || core.startsWith(c) || c.startsWith(core))) continue
    missing.push(n)
  }
  return missing
}

function main() {
  // 校验前置：必须在包根目录
  if (!existsSync(join(ROOT, 'scripts', 'site_core.py'))) {
    console.error('❌ 请在 dist/site-selection 目录下运行')
    process.exit(1)
  }

  const steps = STEPS.filter((s) => {
    if (ONLY && !s.name.includes(ONLY)) return false
    if (QUICK && s.slow) return false
    return true
  })

  console.log(`CI 步骤本地预演：${steps.length} 步${QUICK ? '（--quick，已跳过慢步骤）' : ''}${ONLY ? `（筛选：${ONLY}）` : ''}\n`)

  const results = []
  const t0 = Date.now()
  for (const s of steps) {
    const start = Date.now()
    const r = spawnSync(s.cmd[0], s.cmd.slice(1), {
      cwd: ROOT, encoding: 'utf-8', timeout: 300000,
      // shell:false —— 绝不带 shell，含空格路径会被截断（项目踩过的坑）
    })
    const ms = Date.now() - start
    const ok = r.status === 0
    results.push({ name: s.name, ok, ms, out: r.stdout ?? '', err: r.stderr ?? '' })
    console.log(`${ok ? '✅' : '❌'} ${s.name.padEnd(34)} ${String(ms).padStart(6)} ms`)
    if (!ok) {
      // 失败时只打尾部，避免刷屏；完整输出已收集
      const tail = ((r.stderr ?? '') + (r.stdout ?? '')).trim().split('\n').slice(-12).join('\n')
      if (tail) console.log(tail.split('\n').map((l) => `     ${l}`).join('\n'))
    }
  }

  const fail = results.filter((r) => !r.ok)
  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  console.log(`\n${'='.repeat(60)}`)
  console.log(`通过 ${results.length - fail.length} / ${results.length}　耗时 ${secs}s`)

  const missing = assertStepParity()
  if (missing.length > 0) {
    console.log(`\n⚠️  ci.yml 里有 ${missing.length} 个步骤本脚本未覆盖（可能新增了 CI 检查）：`)
    for (const n of missing) console.log(`     · ${n}`)
    console.log('   请把它们加进 STEPS，否则本地预演会漏检。')
  }

  if (fail.length > 0) {
    console.log(`\n❌ ${fail.length} 步失败：`)
    for (const f of fail) console.log(`   · ${f.name}`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过 —— 可以推送，CI 预期为绿')
}

main()
