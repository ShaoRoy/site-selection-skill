#!/usr/bin/env node
/**
 * check-readme-numbers.mjs —— README 里的硬数字必须与实测一致
 *
 * 【为什么需要】
 * README 里散落着大量「N 条断言 / N 步 CI / N 个脚本 / N 条目」这类数字。
 * 它们随每次迭代变化，而人不会记得同步。实测过的偏差：
 *   · 断言 617 → 实际 697（还漏列 4 个断言组）
 *   · selftest 82 → 86、契约 380 → 393、CI 21 → 23、脚本 9 → 11
 *   · zip 条目 39/110 → 实际 46/218
 *   · tools 48 → 50、docs 16 → 18
 * 每一次都要人肉发现。本门禁把这些数字全部跑一遍实测并比对。
 *
 * 【设计】
 *   · 每个数字声明为「模式 → 实测函数」的映射，不是通用正则猜测
 *   · 实测值全部来自**真实执行**（跑测试、数文件、读 zip），不是二次维护的常量
 *   · 数字变了但 README 没改 → 失败并打印「README 写 X，实测 Y」
 *   · 支持白名单：CHANGELOG 式的历史数字不检查（本门禁只看 README）
 *
 * 用法：node tools/check-readme-numbers.mjs [--verbose]
 * 退出码：0 一致；1 有偏差
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const VERBOSE = process.argv.includes('--verbose')
const README = join(ROOT, 'README.md')

/** 跑命令取 stdout（失败也返回，交由调用方判断） */
function run(cmd, args) {
  try {
    return execFileSync(cmd, args, {
      cwd: ROOT, encoding: 'utf-8', timeout: 240000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (e) {
    return (e.stdout ?? '') + (e.stderr ?? '')
  }
}

const num = (s) => {
  const m = String(s).match(/(\d+)/)
  return m ? Number(m[1]) : NaN
}

// ── 实测函数：每一项都必须真实执行 ──
// 原则：只收「有机器可读计数」的门禁。凡是只输出「✅ 通过」而不报数的，
// 要么给它加计数输出，要么不进断言总数——否则会造出一个假的精确值
// （曾出现 README 写「19 条」，而脚本实际是 53 条规则 / A~H 八类校验，19 无从考证）。
const MEASURE = {
  // 断言：逐组累加，与 README 断言表的 13 组一一对应
  assertionTotal() {
    const parts = [
      num(run('python', ['scripts/site_core.py', 'selftest']).match(/(\d+)\/\1 通过/)?.[1]),
      num(run('python', ['scripts/grid-scan.py', '--self-test']).match(/(\d+)\/\1 通过/)?.[1]),
      num(run('python', ['scripts/grid-registry.py', '--self-test']).match(/(\d+)\/\1/)?.[1]),
      num(run('node', ['tools/test-grid.mjs']).match(/(\d+) 通过/)?.[1]),
      num(run('node', ['tools/test-survey-csv.mjs']).match(/(\d+) 通过/)?.[1]),
      // worldpop 的汇总格式是「PASS 18/20（18 通过 + 2 显式跳过）」——取第一个数
      num(run('python', ['tools/test-worldpop.py']).match(/PASS\s+(\d+)\/\d+/)?.[1]),
      num(run('node', ['tools/test-tools-smoke.mjs']).match(/(\d+)\/\1/)?.[1]),
      num(run('node', ['tools/test-isochrone.mjs']).match(/(\d+)\/\1/)?.[1]),
      num(run('node', ['tools/test-parity.mjs']).match(/(\d+)\/\1/)?.[1]),
      num(run('node', ['tools/test-integration.mjs']).match(/(\d+)\/\1/)?.[1]),
      num(run('python', ['tools/ci-finance-regression.py']).match(/PASS/g)?.length),
      num(run('python', ['tools/ci-multicity.py']).match(/PASS/g)?.length),
      // 空间参数门禁的自报数：「合计 53 条规则」
      num(run('python', ['tools/check-space-params.py', '--enforce']).match(/合计\s*(\d+)\s*条规则/)?.[1]),
      num(run('node', ['tools/test-market.mjs']).match(/(\d+)\/\1 通过/)?.[1]),
    ]
    return parts.some(Number.isNaN) ? NaN : parts.reduce((a, b) => a + b, 0)
  },

  ciSteps() {
    const yml = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf-8')
    const names = [...yml.matchAll(/^\s*-\s+name:\s*(.+?)\s*$/gm)].map((m) => m[1].trim())
    // 只算真正的检查步骤，排除检出/安装/Post/缓存
    return names.filter((n) => !/检出代码|安装|Post |缓存/.test(n)).length
  },

  pythonScripts() {
    return readdirSync(join(ROOT, 'scripts')).filter((f) => f.endsWith('.py')).length
  },

  parityItems() {
    const out = run('node', ['tools/test-parity.mjs'])
    // 输出形如「parity: 400/400 PASS」或「136/136」
    const m = out.match(/parity:\s*(\d+)\/(\d+)/) || out.match(/(\d+)\/(\d+)\s*PASS/) || out.match(/(\d+)\/\1/)
    return m ? Number(m[1]) : NaN
  },

  selftestCases() {
    return num(run('python', ['scripts/site_core.py', 'selftest']).match(/(\d+)\/\1 通过/)?.[1])
  },

  zipEntries01() {
    return zipCount(join(ROOT, '..', 'upload', '01-skill-导入技能.zip'))
  },

  zipEntries03() {
    return zipCount(join(ROOT, '..', 'upload', '03-github-仓库源码.zip'))
  },

  toolsFiles() {
    return walkCount(join(ROOT, 'tools'))
  },

  // ── 目录树描述文字的实测值（2026-12-03 补：此前是盲区）──
  // README 目录树里写「49 城 × 126 业态」这类描述，原来的 20 项检查
  // 只匹配「特定句式里的数字」，目录树不在范围。结果是改城市数/业态数后
  // 目录树一直是旧值（20 城 × 102 业态）而门禁报「偏差 0」——假安全。
  cityCount() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/cities.json",encoding="utf-8-sig"));' +
      'print(len(d["cities"]))'])
    return num(out)
  },

  benchFormatCount() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/benchmarks.json",encoding="utf-8-sig"));' +
      'print(len(set(r["format"] for r in d["rows"])))'])
    return num(out)
  },

  ticketCityCount() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/ticket-reference.json",encoding="utf-8-sig"));' +
      'print(len(d["cities"]))'])
    return num(out)
  },

  ticketFormatCount() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/ticket-reference.json",encoding="utf-8-sig"));' +
      'print(len(set().union(*[set(v) for v in d["cities"].values()])))'])
    return num(out)
  },

  spaceParamRules() {
    const out = run('python', ['tools/check-space-params.py', '--enforce'])
    return num(out.match(/合计\s*(\d+)\s*条规则/)?.[1])
  },

  /**
   * 产能模型三种模式各自覆盖的业态数。
   * README 曾把模型说成「分两类 seat_turnover / per_sqm」，漏掉 capacity_mode=none
   * ——而茶饮/咖啡/包子铺/馄饨这些最常用的档口业态全在 none 里，等于对外说错了最常用的那类。
   */
  capacityNoneCount() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/space-presets.json",encoding="utf-8-sig"));' +
      'print(sum(1 for r in d["rules"] if r.get("capacity_mode")=="none"))'])
    return num(out)
  },

  capacityModesTotal() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/space-presets.json",encoding="utf-8-sig"));print(len(d["rules"]))'])
    return num(out)
  },

  /**
   * 实用率（_area_basis.util_rate_by_property）：mall / street
   *
   * 2026-12-03 改：原来按面积分档（le_60 / le_150 / gt_150），
   * 现按铺面类型（商场铺 0.57 / 街铺 0.80）。门禁跟着改。
   */
  utilRateByProperty() {
    const out = run('python', ['-c',
      'import json;d=json.load(open("data/space-presets.json",encoding="utf-8-sig"));' +
      't=d["_area_basis"]["util_rate_by_property"];' +
      'print(t["mall"],t["street"])'])
    return out.trim().split(/\s+/).map(Number)
  },

  utilRateMall() { return this.utilRateByProperty()[0] },
  utilRateStreet() { return this.utilRateByProperty()[1] },

  docsFiles() {
    return readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).length
  },

  defineTools() {
    const ts = readFileSync(join(ROOT, 'dsh', 'site-tools.ts'), 'utf-8')
    return (ts.match(/defineTool\(/g) ?? []).length
  },

  // 基准库审计实测（v2.10.82）：只读 audit-benchmarks 的 JSON 输出，不重复实现
  benchOutlierPb() {
    const out = run('node', ['tools/audit-benchmarks.mjs', '--json'])
    try {
      return JSON.parse(out).outliers.payback_gt_48
    } catch { return NaN }
  },
}

function zipCount(p) {
  if (!existsSync(p)) return NaN
  // 不引第三方库：直接用 python 的 zipfile 数条目
  const out = run('python', ['-c',
    'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(len([x for x in z.namelist() if not x.endswith("/")]))', p])
  return num(out)
}

function walkCount(dir) {
  let n = 0
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) n += walkCount(p)
    else n += 1
  }
  return n
}

/**
 * 检查项：在 README 里定位数字并比对。
 *
 * 【为什么不再有「断言总数」】
 * README 曾宣称「697 条断言」，实际是把口径不同的数字相加：
 * 断言条数 + 逐字段比对次数 + 被检查的规则数 + 用例数。这个和无意义。
 * 现在改为**逐组核对**——每组的数字必须等于该组脚本的实际输出。
 *
 * 【为什么加了 capacity_mode 的检查】
 * README 曾把产能模型说成「分两类」，漏掉 capacity_mode=none；而茶饮/咖啡/
 * 包子铺/馄饨这些最常用的档口业态全在 none 里，配的还是已经废弃的
 * dine_in_share 算法（举了「茶饮 0.3、翻台 4.396 次/日」这种早就不存在的例子）。
 * 对外说错最常用的那类业态，比数字过期严重得多，所以把它接进门禁。
 */
const CHECKS = [
  // ── 目录树描述文字（2026-12-03 补：此前是门禁盲区）──
  // 这 3 项检查 README 目录树里的「N 城 × M 业态」，与数据文件实际规模比对。
  // 之前只查「特定句式里的数字」，目录树描述不在范围，导致
  // 扩城后 README 仍写「20 城 × 102 业态」而门禁报全过。
  { name: '目录树 benchmarks 城市数',
    find: /benchmarks\.json\s+#\s*行业基准库\s*(\d+)\s*城/g, expect: 'cityCount' },
  { name: '目录树 benchmarks 业态数',
    find: /行业基准库\s*\d+\s*城\s*[×x]\s*(\d+)\s*业态/g, expect: 'benchFormatCount' },
  { name: '目录树 cities 城市数',
    find: /cities\.json\s+#\s*(\d+)\s*城系数/g, expect: 'cityCount' },
  { name: '目录树 ticket-reference 城市数',
    find: /ticket-reference\.json\s+#\s*(\d+)\s*城/g, expect: 'ticketCityCount' },
  { name: '目录树 ticket-reference 业态数',
    find: /ticket-reference\.json\s+#\s*\d+\s*城\s*[×x]\s*(\d+)\s*业态/g,
    expect: 'ticketFormatCount' },
  // 逐组（与 README 断言表的每一行对应）
  { name: '核心计算 selftest', find: /selftest\s+#\s*(\d+)\s*条断言/g, expect: 'selftestCases' },
  { name: '核心计算（表内）', find: /\| 核心计算 \|[^|]*\|\s*(\d+)\s*\|/g, expect: 'selftestCases' },
  { name: '跨引擎契约（表内）', find: /\| 跨引擎契约 \|[^|]*\|\s*(\d+)\s*\|/g, expect: 'parityItems' },
  { name: '契约项数（正文）', find: /(\d+)\s*项契约/g, expect: 'parityItems' },
  // 空间参数门禁（表内与正文）
  { name: '空间参数门禁（表内）', find: /\| 空间参数门禁 \|[^|]*\|\s*(\d+)\s*\|/g, expect: 'spaceParamRules' },
  { name: '空间参数规则数（正文）', find: /(\d+)\s*条业态预设的值域/g, expect: 'spaceParamRules' },
  { name: '业态预设条数（口径段）', find: /（(\d+) 条业态预设全过才放行）/g, expect: 'capacityModesTotal' },
  // 实用率两档（口径段）——曾全局 0.641 → 按面积分档 → 现按铺面类型
  { name: '实用率商场铺', find: /商场铺\s+(\d\.\d+)\s*\/\s*街铺/g, expect: 'utilRateMall' },
  { name: '实用率街铺', find: /街铺\s+(\d\.\d+)/g, expect: 'utilRateStreet' },
  // 产能模型说明是否提到了 none 模式。这不是数字比对，而是一条**内容断言**：
  // 本项目最容易犯的错不是数字写错，而是整类业态被描述漏掉
  // （曾把「三种产能模型」写成「分两类」，漏掉茶饮/咖啡/包子铺所在的 none）。
  // 占比也要同时对得上：none 业态数 / 总数。
  { name: 'none 业态数', find: /走 `none` 的业态共\s*(\d+)\s*个/g, expect: 'capacityNoneCount' },
  { name: '业态预设总数（三分之一）', find: /占\s*(\d+)\s*条业态预设/g, expect: 'capacityModesTotal' },
  // 结构类
  { name: 'CI 步数', find: /(\d+)\s*步 CI/g, expect: 'ciSteps' },
  { name: 'CI 步数（正文）', find: /CI 共\s*(\d+)\s*个检查步骤/g, expect: 'ciSteps' },
  { name: 'CI 步数（第二次）', find: /(\d+)\s*个检查步骤逐条照跑/g, expect: 'ciSteps' },
  { name: 'Python 脚本数', find: /(\d+)\s*个可移植 Python 脚本/g, expect: 'pythonScripts' },
  { name: '01 包条目', find: /（01，(\d+)\s*条目）/g, expect: 'zipEntries01' },
  { name: '03 包条目', find: /（03，(\d+)\s*条目）/g, expect: 'zipEntries03' },
  { name: 'tools 文件数', find: /(\d+)\s*个 Node \/ Python 工具/g, expect: 'toolsFiles' },
  // 基准库审计（v2.10.82）：README 里若写「N 行回本>48月」必须与审计脚本实测一致
  { name: '基准库离群行（回本>48月）', find: /回本\s*>\s*48\s*月[^0-9]{0,12}(\d+)\s*行/g, expect: 'benchOutlierPb' },
  { name: 'docs 篇数', find: /文档（(\d+)\s*篇）/g, expect: 'docsFiles' },
  { name: 'defineTool 数', find: /(\d+)\s*个 defineTool/g, expect: 'defineTools' },
]

function main() {
  if (!existsSync(README)) {
    console.error('❌ 找不到 README.md')
    process.exit(1)
  }
  const md = readFileSync(README, 'utf-8')

  // 先算所有需要的实测值（每项只算一次，避免重复执行测试）
  const needed = [...new Set(CHECKS.map((c) => c.expect))]
  const actual = {}
  if (VERBOSE) console.log('实测中（会跑测试，约 10 秒）…\n')
  for (const k of needed) {
    actual[k] = MEASURE[k]()
    if (VERBOSE) console.log(`  ${k.padEnd(18)} = ${actual[k]}`)
  }
  if (VERBOSE) console.log()

  const results = []
  for (const c of CHECKS) {
    const declared = [...md.matchAll(c.find)].map((m) => Number(m[1]))
    const want = actual[c.expect]
    if (declared.length === 0) continue // README 里没有这个表述，跳过
    if (!Number.isFinite(want)) {
      results.push({ name: c.name, ok: false, declared, want: '实测失败', note: '实测函数返回 NaN' })
      continue
    }
    for (const d of declared) {
      results.push({
        name: c.name,
        ok: d === want,
        declared: d,
        want,
        note: d === want ? '' : `README 写 ${d}，实测 ${want}`,
      })
    }
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`README 硬数字核对：${results.length} 处 / 偏差 ${failed.length} 处\n`)

  if (VERBOSE) {
    for (const r of results) {
      console.log(`${r.ok ? '✓' : '✗'} ${r.name.padEnd(22)} README=${String(r.declared).padStart(4)}  实测=${r.want}`)
    }
    console.log()
  }

  if (failed.length === 0) {
    console.log('✅ README 里的数字与实测全部一致')
    process.exit(0)
  }

  console.error('❌ 以下数字已过期（改了代码/参数没同步 README）：\n')
  for (const r of failed) {
    console.error(`   · ${r.name}：${r.note}`)
  }
  console.error('\n改 README 对应位置后重跑。若数字确实不该变，检查是不是测试被跳过了（skip 不计入通过）。')
  process.exit(1)
}

main()
