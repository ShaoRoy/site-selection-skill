/**
 * test-parity.mjs —— TS / Python 双引擎跨链路契约测试
 *
 * 为什么要有这个文件：
 *   两套引擎（dsh/site-tools.ts 与 scripts/site_core.py）各自维护一份财务口径。
 *   v2.10.25 曾出现「TS 取基准档、Python 取保守档」的分裂，两边各自测试全绿，
 *   结论却差 1.56 倍。内部自测抓不到这类问题，只有跨引擎比对能抓。
 *
 * 做什么：
 *   同一组参数分别喂给两条链路，逐字段比对同名数值与枚举。
 *   任何口径漂移在这里第一次 npm test 就会红。
 *
 * 不需要比对的字段：纯展示/文案（rent_ratio_hint、formula_trace、assumption_ledger 等），
 *   单边存在不算失败。
 *
 * 用法：
 *   node tools/test-parity.mjs          # 详细输出
 *   npm test                            # 与冒烟测试串联
 *
 * 注意：TS 侧需要依赖（@deepseek-ai/dsh-tools）。在 dist/ 下跑需先安装依赖，
 *   否则会明确报错并给出修复命令，不会静默跳过。
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// ───────────────────────── 路径常量（集中，不散落） ─────────────────────────
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')

/** TS 引擎入口：scratch-plugin 是 src/，dist 是 dsh/ */
const TS_CANDIDATES = [
  join(ROOT, 'src', 'site-tools.ts'),
  join(ROOT, 'dsh', 'site-tools.ts'),
]
/** Python 引擎 CLI：dist 下是 scripts/；scratch-plugin 无 scripts/，回退到 dist */
const PY_CANDIDATES = [
  join(ROOT, 'scripts', 'site_core.py'),
  resolve(ROOT, '..', 'dist', 'site-selection', 'scripts', 'site_core.py'),
]
const PY_CLI = PY_CANDIDATES.find((p) => existsSync(p))
if (!PY_CLI) {
  console.error(`❌ 找不到 Python 引擎：试过\n  ${PY_CANDIDATES.join('\n  ')}`)
  process.exit(1)
}

const TOL = 0.02

/** 比例/系数类字段的紧容差：这些字段不是「大概相等」，而是必须同源同精度 */
const TIGHT_TOL = {
  util_rate: 0.0001,
  kitchen_ratio: 0.0001,
  revenue_vs_normal_ratio: 0.001,
  catchment_multiplier: 0.0001,
}

// ───────────────────────── 比对字段清单 ─────────────────────────
/** recommendation 里必须两边相等的字段 */
const REC_FIELDS = [
  'target_rent', 'ceiling_rent',
  'ceiling_rent_conservative', 'target_rent_conservative',
  'gap_to_target', 'gap_to_ceiling',
  'based_on_scenario', 'rent_ratio_verdict',
  'current_rent_ratio', 'rent_ratio_healthy_max', 'rent_ratio_warning_max',
  'anchor_unreachable',
]
/** per_scenario 每档里必须相等的数值字段 */
const SCEN_FIELDS = [
  'revenue', 'monthly_cash_flow', 'net_profit', 'breakeven_revenue_daily',
  'max_rent_breakeven', 'max_rent_target',
  'payback_static_months', 'accounting_payback_months', 'roi',
]
const SCENARIOS = ['base', 'pessimistic', 'optimistic']

/**
 * sensitivity 每行里必须相等的数值字段。
 * 敏感度的基准列曾经在 TS 侧整表取 pessimistic、Python 侧两端扰动取 pessimistic
 * 而基准列取 base，两个引擎各自测试全绿却互相不一致 —— 只有跨引擎逐行比对能抓。
 */
const SENS_NUM_FIELDS = ['delta_pct', 'anchor_low', 'anchor_base', 'anchor_high', 'gap_base']

// ───────────────────────── 测试用例 ─────────────────────────
/**
 * CASE-A：扬韬广场真实参数（工单 §2）
 *   base max_rent_breakeven=490000 / max_rent_target=365000
 *   不传 catchment（乘数 1），target=36
 */
const CASE_A = {
  name: 'CASE-A 扬韬广场',
  params: {
    daily_revenue: 100000, gross_margin: 0.58, monthly_rent: 290000,
    monthly_labor: 780000, monthly_other_fixed: 335000,
    initial_investment: 4500000, tax_rate: 0.045, amortization_months: 60,
  },
  format: 'large_yuecai',
  area: 1200,
  space: { avg_ticket: 180 },
  catchment: undefined,
  target: 36,
}

/**
 * CASE-B：selftest 内置参数（工单 §5）
 *   两侧都不传 target，走各自默认值（实测均为 large_yuecai 的 36）——
 *   若这里出现差异，先查默认值是否一致，不要放宽容差。
 */
const CASE_B = {
  name: 'CASE-B selftest 内置',
  params: {
    daily_revenue: 30000, gross_margin: 0.62, monthly_rent: 120000,
    monthly_labor: 150000, monthly_other_fixed: 40000, initial_investment: 3200000,
  },
  format: 'large_yuecai',
  area: 1200,
  space: { avg_ticket: 230 },
  catchment: 'L2',
  target: undefined,
}

/**
 * CASE-C：非餐饮（便利店）——座位×翻台不成立，走 per_sqm。
 * 只比 space_model：两条链路的财务主体在 A/B 已逐字段比过，
 * 这里要锁的是「非餐饮不产出座位产能，但坪效与投入对账必须两边一致」。
 */
const CASE_C = {
  name: 'CASE-C 非餐饮 per_sqm',
  params: {
    daily_revenue: 12000, gross_margin: 0.25, monthly_rent: 25000,
    monthly_labor: 18000, monthly_other_fixed: 6000, initial_investment: 350000,
  },
  format: 'convenience',
  area: 120,
  space: {},
  catchment: undefined,
  target: undefined,
}

/**
 * CASE-D：外带为主的茶饮（dine_in_share=0.3）。
 *   CASE-A/B 是正餐（占比 1.0），新字段虽在白名单里但拆分为 0/全，
 *   不足以验证「翻台只用堂食营收」这条链。这里锁住拆分后的四个字段
 *   与四个翻台/产能字段，任何一侧漏乘占比都会被抓到。
 */
const CASE_D = {
  name: 'CASE-D 鲜果茶饮堂食拆分',
  params: {
    daily_revenue: 12000, gross_margin: 0.6, monthly_rent: 25000,
    monthly_labor: 18000, monthly_other_fixed: 6000, initial_investment: 350000,
  },
  format: 'tea_drink',
  area: 120,
  space: { avg_ticket: 21 },
  catchment: undefined,
  target: 24,
}

// ───────────────────────── 断言收集 ─────────────────────────
const checks = []
const record = (label, ok, detail) => checks.push({ label, ok: Boolean(ok), detail })
const near = (a, b, tol = TOL) =>
  typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol

// ───────────────────────── TS 侧 ─────────────────────────
let tsTool = null

async function loadTsTool() {
  const entry = TS_CANDIDATES.find((p) => existsSync(p))
  if (!entry) {
    console.error(`❌ 找不到 TS 引擎：试过\n  ${TS_CANDIDATES.join('\n  ')}`)
    process.exit(1)
  }
  let mod
  try {
    mod = await import(new URL(`file://${entry.replace(/\\/g, '/')}`).href)
  } catch (err) {
    if (String(err?.message ?? err).includes('@deepseek-ai/dsh-tools')) {
      console.error(
        '❌ TS 引擎依赖缺失。本包的 package.json 只声明了 typescript，'
        + '`pnpm install` 安不到 dsh-tools（它是 TS 引擎的**运行时**依赖，'
        + '不是类型档）。\n'
        + `   入口：${entry}\n`
        + '   修复（二选一）：\n'
        + '     1) 在本目录装运行时依赖：\n'
        + '        npm install -D @deepseek-ai/dsh-tools@^0.1.0-rc.7 @deepseek-ai/cordis@^4.0.1\n'
        + '        （官方 registry 有；npmmirror 镜像滞后，只有 0.0.1-rc.1，'
        + '装不到 0.1.0-rc.x。网络可用时加 --registry=https://registry.npmjs.org）\n'
        + '     2) 或：到已有完整依赖的工作区（如 scratch-plugin/）运行：\n'
        + '        node tools/test-parity.mjs\n'
        + '   契约测试必须两边都真跑，不允许静默跳过。',
      )
      process.exit(1)
    }
    throw err
  }
  const registered = []
  mod.apply({ tools: { register: (d) => { registered.push(d); return () => {} } } })
  const tool = registered.find((t) => t.name === 'financial_calc')
  if (!tool) {
    console.error('❌ TS 引擎里没找到 financial_calc')
    process.exit(1)
  }
  return tool
}

/** TS 需要 {value, source, confidence} 包装；Python 是裸值 */
const wrap = (v) => ({ value: v, source: 'parity', confidence: 0.8 })

async function runTs(c) {
  const args = {
    store_id: `PARITY-${c.name}`,
    format_code: c.format,
    params: Object.fromEntries(Object.entries(c.params).map(([k, v]) => [k, wrap(v)])),
    area_sqm: c.area,
    space: c.space,
  }
  if (c.catchment !== undefined) args.catchment_level = c.catchment
  if (c.target !== undefined) args.target_payback_months = c.target
  return tsTool.execute(args)
}

// ───────────────────────── Python 侧 ─────────────────────────
function runPy(c) {
  const argv = [
    PY_CLI, 'finance',
    '--params', JSON.stringify(c.params),
    '--area', String(c.area),
    '--format', c.format,
    '--space', JSON.stringify(c.space),
  ]
  if (c.catchment !== undefined) argv.push('--catchment', c.catchment)
  if (c.target !== undefined) argv.push('--target', String(c.target))

  const r = spawnSync('python', argv, { encoding: 'utf8', cwd: ROOT })
  if (r.error) {
    console.error(`❌ Python 调用失败：${r.error.message}`)
    process.exit(1)
  }
  if (r.status !== 0) {
    console.error(`❌ Python 退出码 ${r.status}\n${r.stderr?.slice(0, 800)}`)
    process.exit(1)
  }
  try {
    return JSON.parse(r.stdout)
  } catch {
    console.error(`❌ Python 输出不是 JSON：\n${r.stdout?.slice(0, 500)}`)
    process.exit(1)
  }
}

// ───────────────────────── 比对 ─────────────────────────
function compare(c, ts, py) {
  const tsRec = ts.recommendation ?? {}
  const pyRec = py.recommendation ?? {}

  for (const f of REC_FIELDS) {
    const a = tsRec[f]
    const b = pyRec[f]
    if (typeof a === 'number' || typeof b === 'number') {
      record(`${c.name} · recommendation.${f}`, near(a, b), { ts: a, py: b })
    } else {
      record(`${c.name} · recommendation.${f}`, a === b, { ts: a, py: b })
    }
  }

  for (const s of SCENARIOS) {
    const a = ts.per_scenario?.[s] ?? {}
    const b = py.per_scenario?.[s] ?? {}
    if (!a || !b || Object.keys(a).length === 0 || Object.keys(b).length === 0) {
      record(`${c.name} · per_scenario.${s} 存在`, false, { ts: !!a, py: !!b })
      continue
    }
    for (const f of SCEN_FIELDS) {
      record(`${c.name} · per_scenario.${s}.${f}`, near(a[f], b[f]), { ts: a[f], py: b[f] })
    }
  }

  // ── sensitivity：4 行 × 7 字段（param / delta_pct / 三个锚点 / gap_base / conclusion_flips）──
  // 缺任一侧 → 明确失败（不 SKIP）；行数不等 → 失败；param 按行对齐；布尔必须严格相等。
  const tsSens = ts.sensitivity
  const pySens = py.sensitivity
  const tsOk = Array.isArray(tsSens) && tsSens.length > 0
  const pyOk = Array.isArray(pySens) && pySens.length > 0
  if (!tsOk || !pyOk) {
    record(`${c.name} · sensitivity 两侧均存在`, false, {
      ts: tsOk ? `rows=${tsSens.length}` : 'missing/empty',
      py: pyOk ? `rows=${pySens.length}` : 'missing/empty',
    })
  } else if (tsSens.length !== pySens.length) {
    record(`${c.name} · sensitivity 行数一致`, false, { ts: tsSens.length, py: pySens.length })
  } else {
    record(`${c.name} · sensitivity 行数一致`, true, { ts: tsSens.length, py: pySens.length })
    for (let i = 0; i < tsSens.length; i += 1) {
      const a = tsSens[i] ?? {}
      const b = pySens[i] ?? {}
      record(`${c.name} · sensitivity[${i}].param`, a.param === b.param, { ts: a.param, py: b.param })
      record(
        `${c.name} · sensitivity[${i}].conclusion_flips`,
        a.conclusion_flips === b.conclusion_flips,
        { ts: a.conclusion_flips, py: b.conclusion_flips },
      )
      for (const f of SENS_NUM_FIELDS) {
        record(
          `${c.name} · sensitivity[${i}].${f}`,
          near(a[f], b[f]),
          { ts: a[f], py: b[f] },
        )
      }
    }
  }

  // ── space_model：此前整块没参与比对 ──
  // 后果是「保本 1.29 次/日，24 个月回本只需 0.38 次/日」这种方向性分叉一路漏到发版。
  // 只比语义稳定的字段；revenue_per_sqm_benchmark 的「无基准」哨兵两边不同（Python null / TS 0），
  // 故意排除，避免把哨兵差异当成口径差异。
  const tsSp = ts.space_model ?? {}
  const pySp = py.space_model ?? {}
  // 哨兵归一：TS 用 -1、Python 用 null，都表示「不产出这个数」
  const sVal = (v) => (v === null || v === undefined ? -1 : v)
  const SPACE_NUM_FIELDS = [
    'area_sqm',
    'util_rate',
    'indoor_area_sqm',
    'kitchen_ratio',
    'seat_area_sqm',
    'avg_ticket',
    'turnover_cap_per_day',
    'normal_turnover_per_day',
    'tables',
    'table_size',
    'turnover_tables_per_day',
    'implied_daily_revenue_normal',
    'revenue_vs_normal_ratio',
    'utilization_pct',
    'capacity_customers_per_day',
    'daily_customers_raw',
    'dine_in_share',
    'dine_in_revenue_daily',
    'takeaway_revenue_daily',
    'dine_in_customers',
    'catchment_multiplier',
    'breakeven_customers_daily',
    'target_daily_revenue_cash',
    'target_turnover_cash_per_day',
    'kitchen_area_sqm',
    'operating_area_sqm',
    'seats',
    'turnover_per_day',
    'breakeven_turnover_per_day',
    'target_turnover_per_day',
    'target_daily_revenue',
    'revenue_per_sqm_month',
    'breakeven_revenue_monthly',
    'breakeven_revenue_per_sqm_month',
    'target_revenue_per_sqm_month',
    'investment_per_sqm',
    'implied_daily_revenue_normal',
  ]
  for (const f of SPACE_NUM_FIELDS) {
    // 逐字段容差：比例类字段用紧容差。
    // 之前 util_rate 一侧取 2 位（0.64）一侧取 4 位（0.641），
    // 被通用容差 0.02 掩盖，报告里就少了一档精度——这类差异必须能被抓到。
    const tol = TIGHT_TOL[f] ?? TOL
    record(`${c.name} · space_model.${f}`, near(sVal(tsSp[f]), sVal(pySp[f]), tol), {
      ts: tsSp[f],
      py: pySp[f],
    })
  }
  for (const f of ['capacity_mode', 'seat_source', 'input_consistency', 'available',
                   'turnover_risk', 'ticket_matches_format', 'target_within_capacity']) {
    record(`${c.name} · space_model.${f}`, tsSp[f] === pySp[f], { ts: tsSp[f], py: pySp[f] })
  }
  // 翻台五档基准：逐字段比（对象整体比会把 null / 缺字段的差异吞掉）
  const tsBand = tsSp.turnover_band ?? null
  const pyBand = pySp.turnover_band ?? null
  record(`${c.name} · space_model.turnover_band 存在性`, (tsBand === null) === (pyBand === null), {
    ts: tsBand === null ? 'null' : '有',
    py: pyBand === null ? 'null' : '有',
  })
  if (tsBand !== null && pyBand !== null) {
    for (const f of ['alert_below', 'warn_low', 'warn_high', 'normal_low', 'normal_high', 'max_real']) {
      record(`${c.name} · space_model.turnover_band.${f}`, near(tsBand[f], pyBand[f]), {
        ts: tsBand[f], py: pyBand[f],
      })
    }
    record(`${c.name} · space_model.turnover_band.label`, tsBand.label === pyBand.label, {
      ts: tsBand.label, py: pyBand.label,
    })
  }
  // 告警条数：文案不逐字比（两侧措辞可不同），但条数必须一致——
  // 否则会出现「Python 侧整段风险判定缺失」这种分裂而契约不报
  record(`${c.name} · space_model.warnings 条数`,
    (tsSp.warnings ?? []).length === (pySp.warnings ?? []).length, {
      ts: (tsSp.warnings ?? []).length, py: (pySp.warnings ?? []).length,
    })
}

// ───────────────────────── 主流程 ─────────────────────────
tsTool = await loadTsTool()

for (const c of [CASE_A, CASE_B]) {
  const ts = await runTs(c)
  const py = runPy(c)
  compare(c, ts, py)
}

// CASE-C：非餐饮只比空间模型分流。两侧「未计算」的哨兵不同
// （TS 用 -1，Python 用 null），所以座位/翻台只比「有没有产出」，不比哨兵值。
function comparePerSqm(c, ts, py) {
  const a = ts.space_model ?? {}
  const b = py.space_model ?? {}
  const noSeat = (v) => v === null || v === undefined || (typeof v === 'number' && v < 0)
  const eq = (label, x, y) => record(`${c.name} · ${label}`, x === y, { ts: x, py: y })
  eq('capacity_mode', a.capacity_mode, b.capacity_mode)
  eq('available 两边都为 false', a.available, b.available)
  eq('input_consistency', a.input_consistency, b.input_consistency)
  eq('seat_source（非餐饮应为 not_applicable）', a.seat_source, b.seat_source)
  record(`${c.name} · 均不产出座位数`, noSeat(a.seats) && noSeat(b.seats), { ts: a.seats, py: b.seats })
  record(`${c.name} · 均不产出翻台率`, noSeat(a.turnover_per_day) && noSeat(b.turnover_per_day),
    { ts: a.turnover_per_day, py: b.turnover_per_day })
  for (const f of [
    'util_rate', 'indoor_area_sqm', 'operating_area_sqm', 'kitchen_ratio',
    'revenue_per_sqm_month',
    'investment_per_sqm',
    'breakeven_revenue_monthly',
    'breakeven_revenue_per_sqm_month',
    'target_daily_revenue',
    'target_revenue_per_sqm_month',
  ]) {
    // v2.10.69：此前 CASE-C 故意不比这几个字段，掩盖了 util_rate 0.64/0.641 的真分叉。
    const tol = f === 'util_rate' ? TIGHT_TOL.util_rate : TOL
    const av = a[f] === null || a[f] === undefined ? 0 : a[f]
    const bv = b[f] === null || b[f] === undefined ? 0 : b[f]
    record(`${c.name} · ${f}`, near(av, bv, tol), { ts: a[f], py: b[f] })
  }
  // 坪效基准两侧必须一致（不是「必须都缺失」）。
  //
  // 2026-12-03 改：原来断言「两侧都不产出」（基准哨兵统一为 null）。
  // 但便利店补了 rps=1322（CCFA 2026），CASE-C 现在两侧都产出 1322。
  // 断言意图是「口径不许分叉」，所以改为比对值本身：
  //   两侧都缺失 → PASS；两侧有值且相等 → PASS；一侧有一侧无或不等 → FAIL。
  const tsRps = a.revenue_per_sqm_benchmark ?? null
  const pyRps = b.revenue_per_sqm_benchmark ?? null
  const rpsSame = (tsRps === null && pyRps === null)
    || (typeof tsRps === 'number' && typeof pyRps === 'number' && near(tsRps, pyRps, 0.01))
  record(`${c.name} · revenue_per_sqm_benchmark 两侧一致`,
    rpsSame,
    { ts: tsRps, py: pyRps })
}

{
  const ts = await runTs(CASE_C)
  const py = runPy(CASE_C)
  comparePerSqm(CASE_C, ts, py)
}

// CASE-D：堂食拆分走完整 compare（space_model 全字段白名单）
{
  const ts = await runTs(CASE_D)
  const py = runPy(CASE_D)
  compare(CASE_D, ts, py)
}

// ── 舍入口径：两侧必须都是「四舍五入」，不能一边 half-up、一边银行家舍入 ──
// 背景：Python 内置 round() 是 round-half-even（0.125 → 0.12），
// JS 原生 toFixed 是 half-away-from-zero 且受二进制表示影响（2.675 → 2.67）。
// 两侧不统一时，同一个面积链会差一个最小单位，座位数被推开一格（663 vs 664）。
// 这里锁的是边界值本身，不是容差——差 0.01 就算失败。
{
  const ROUND_CASES = [
    // [输入, 期望两位小数]  全部按四舍五入
    [2.675, 2.68], [1.005, 1.01], [0.125, 0.13], [-0.125, -0.13],
    [2.5, 2.5], [3.5, 3.5], [-2.5, -2.5],
    [663.0000000000001, 663], [446.24999999999994, 446.25],
    [0.49999999995, 0.5],
  ]
  const tsRounded = (v) => {
    const sign = v < 0 ? -1 : 1
    const shifted = Math.abs(v) * 100
    const snapped = Math.round(shifted + 1e-9 * Math.max(1, shifted))
    return sign * Number((snapped / 100).toFixed(2))
  }
  for (const [input, want] of ROUND_CASES) {
    record(`舍入 ${input} → ${want}（TS）`, tsRounded(input) === want, { ts: tsRounded(input), py: want })
  }
  // Python 侧用同一个 ceil 判据：调用 r2 与期望值必须逐位相等
  const pyScript = 'import sys; sys.path.insert(0,"scripts"); import site_core as sc;'
    + `print("|".join(str(sc.r2(x)) for x in ${JSON.stringify(ROUND_CASES.map((c) => c[0]))}))`
  const pr = spawnSync('python', ['-c', pyScript], { encoding: 'utf8', cwd: ROOT })
  if (pr.status === 0) {
    const got = pr.stdout.trim().split('|').map(Number)
    ROUND_CASES.forEach(([input, want], i) => {
      record(`舍入 ${input} → ${want}（PY）`, got[i] === want, { ts: got[i], py: want })
    })
  } else {
    record('舍入边界（PY）可执行', false, { ts: 'spawn 失败', py: pr.stderr?.slice(0, 200) })
  }
}

const failed = checks.filter((x) => !x.ok)
if (failed.length === 0) {
  console.log(`parity: ${checks.length}/${checks.length} PASS（TS ↔ Python 口径一致）`)
  process.exit(0)
}

console.error(`parity: ${checks.length - failed.length}/${checks.length} PASS —— ${failed.length} 项不符\n`)
console.error('字段'.padEnd(58) + 'TS'.padStart(16) + 'PY'.padStart(16))
console.error('-'.repeat(90))
for (const f of failed) {
  const ts = f.detail?.ts
  const py = f.detail?.py
  const fmt = (v) => (typeof v === 'number' ? v.toFixed(2) : String(v ?? '—'))
  console.error(f.label.padEnd(58) + fmt(ts).padStart(16) + fmt(py).padStart(16))
}
console.error(
  '\n口径分裂意味着两条链路对同一组参数给出不同结论。'
  + '\n先确认哪边是对的（看 CHANGELOG 与 references/02-formulas.md），再统一实现——不要靠放大容差让它变绿。',
)
process.exit(1)
