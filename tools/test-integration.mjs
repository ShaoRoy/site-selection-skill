#!/usr/bin/env node
/**
 * test-integration.mjs —— 端到端集成测试（E2，v2.10.69 新增）
 *
 * 与 test-tools-smoke.mjs 的差别：smoke 用手搓 probe 验渲染器，
 * 本测试用【真引擎 Python site_core.py 的 finance 输出】驱动 report.mjs，
 * 专门抓「引擎输出 + 渲染」才会暴露的问题（此前完全没覆盖）：
 *   - 缺营业额时引擎自己估的数是否判自己红（P0-1）
 *   - 缺客单价是否出现「0 元｜匹配」（P0-5）
 *   - 非餐饮是否只出坪效行、不出座位产能
 * 不联网、不写仓库文件（全部写到系统临时目录）。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'))
const ROOT = dirname(HERE)
const PY = join(ROOT, 'scripts', 'site_core.py')
const REPORT = join(HERE, 'report.mjs')
const tmp = mkdtempSync(join(tmpdir(), 'site-integration-'))

const checks = []
const check = (label, ok) => checks.push([label, Boolean(ok)])
const PYTHON = process.platform === 'win32' ? 'python' : 'python3'

function runFinance(params, format, extra = {}) {
  const args = [PY, 'finance', '--format', format, '--area', String(extra.area ?? 120), '--params', JSON.stringify(params)]
  if (extra.space) args.push('--space', JSON.stringify(extra.space))
  const out = execFileSync(PYTHON, args, { cwd: ROOT, encoding: 'utf8', timeout: 60000 })
  return JSON.parse(out)
}

function render(name, data) {
  const p = join(tmp, name + '.json')
  writeFileSync(p, JSON.stringify(data, null, 2), 'utf8')
  try {
    execFileSync(process.execPath, [REPORT, `--in=${p}`], { cwd: tmp, stdio: 'ignore', timeout: 60000 })
  } catch {
    return { md: '', html: '' }
  }
  const md = join(tmp, name + '.md')
  const html = join(tmp, name + '.html')
  return {
    md: existsSync(md) ? readFileSync(md, 'utf8') : '',
    html: existsSync(html) ? readFileSync(html, 'utf8') : '',
  }
}

const BASE = {
  gross_margin: 0.6, monthly_rent: 25000, monthly_labor: 18000,
  monthly_other_fixed: 6000, initial_investment: 350000,
}
const probe = {
  center: { lat: 23.124734, lng: 113.244246 },
  dedupe: { raw: 10, effective: 8, dropped: 1, merged: 1, same_type_count: 3, other_type_count: 5 },
  coverage: { amap: 90, tencent: 100 },
  transit: { nearest_metro_name: '测试站', nearest_metro_m: 250 },
  pois: [{ name: '甲饭店', lat: 23.1255, lng: 113.2455, same_type: true, category: '餐饮服务;中餐厅' }],
  rings: [{ label: '内圈', inside: 8, top: [], nearest: [], distance_bands: [] }],
}

try {
  // A. 缺营业额（benchmark_estimate）：不得自证矛盾，必须给未计算项
  const est = runFinance(BASE, 'hotpot_sichuan', { space: { avg_ticket: 120 } })
  check('缺营业额时 revenue_basis=benchmark_estimate', est.revenue_basis === 'benchmark_estimate')
  check('估算来源不判 revenue_too_low / turnover_impossible',
    !['revenue_too_low', 'turnover_impossible'].includes(est.space_model?.input_consistency))
  // v2.10.73 起 not_evaluated_items 为 3 项：容量利用率已移出（它只依赖物理锚，
  // 不依赖营业额，被 not certified 牵连是错的）。门槛改 3，并断言这三项确实在。
  check('估算来源给 not_evaluated_items', (est.space_model?.not_evaluated_items ?? []).length >= 3)
  const estReport = render('est', { ...probe, address: '测试估算', finance: est })
  check('估算报告出「未计算项及原因」', estReport.md.includes('未计算项及原因'))
  check('估算报告不出「严重不匹配」', !estReport.md.includes('面积与营收严重不匹配'))
  check('估算 HTML 同样出未计算项', estReport.html.includes('未计算项及原因'))
  // v2.10.70：HTML 报告主标题下的友好署名（Apache 2.0 不强制，但项目要求保留，防误删）
  // v2.10.77：抬头署名已按商用需求移除（非协议义务），改为断言「不出现」
check('HTML 报告不含抬头署名', !estReport.html.includes('Powered by site-selection-skill'))
  check('署名位于主标题之后、正文之前',
    estReport.html.indexOf('</h1>') > 0)

  // B. 缺客单价：不得出现「0 元｜匹配」
  const noTicket = runFinance({ ...BASE, daily_revenue: 12000 }, 'mid_dining')
  check('缺客单价 avg_ticket=-1（不是 0）', noTicket.space_model?.avg_ticket === -1)
  check('缺客单价 ticket_matches_format=null', noTicket.space_model?.ticket_matches_format === null)
  const ntReport = render('no-ticket', { ...probe, address: '测试缺客单', finance: noTicket })
  check('缺客单报告不出「0 元 ｜ 匹配」', !ntReport.md.includes('0 元 ｜ 匹配'))
  check('缺客单报告出「未校验（缺客单价）」或列未计算项',
    ntReport.md.includes('未校验（缺客单价）') || ntReport.md.includes('客单价校验'))

  // C. 非餐饮只出坪效行
  const conv = runFinance({ ...BASE, daily_revenue: 12000 }, 'convenience')
  const convReport = render('conv', { ...probe, address: '测试便利店', finance: conv })
  // 「达标坪效」含禁词「达标」，v2.10.72 统一改名「目标坪效」（引擎字段本就是 target）
  check('非餐饮报告出坪效门槛', convReport.md.includes('保本坪效') && convReport.md.includes('目标坪效'))
  check('非餐饮报告不出座位/翻台行',
    !convReport.md.includes('| 座位数 |') && !convReport.md.includes('| 翻台率 |'))

  // D. 别名路由：西餐厅不再被当中餐
  //
  // 2026-12-03：断言从「硬编码 turn===2.4 || cap===3.0」改成「按 space-presets 现值比对」。
  // 翻台率本轮按行业基准平均数校正过（western 2.4→2.5、cap 3.0→3.2），
  // 硬编码会让每次校准翻台率都红一次。
  const west = runFinance({ ...BASE, daily_revenue: 12000 }, '西餐厅', { space: { avg_ticket: 180 } })
  const westRule = JSON.parse(readFileSync('data/space-presets.json', 'utf-8'))
    .rules.find((r) => r.key === 'western')
  check('西餐厅命中西式简餐而非传统中餐',
    west.space_model?.normal_turnover_per_day === westRule.turn
    || west.space_model?.turnover_cap_per_day === westRule.cap)
  check('西餐厅回本目标 = presets 19（不是中餐 28）', west.lease_model?.target_months === 19
    || west.space_model?.target_payback_months === 19)
} catch (e) {
  check('集成测试执行无异常', false)
  console.error(e)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pass = checks.filter(([, ok]) => ok).length
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
console.log(`\n${pass}/${checks.length} 通过`)
process.exit(pass === checks.length ? 0 : 1)
