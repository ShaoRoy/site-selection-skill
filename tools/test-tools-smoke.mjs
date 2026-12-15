/**
 * test-tools-smoke.mjs —— tools/ 渲染链冒烟测试（E2 补充）
 *
 * 覆盖此前完全没有自动化测试的路径：
 *   1. report.mjs 独立运行（Windows 下 invokedDirectly 路径比较）
 *   2. 缺 _staticMapSvg 时自动调 render-static-map 补图
 *   3. render-map.mjs 相对路径解析（L5 回归）
 *   4. 产出 HTML 的自包含性与关键部件
 *
 * 不碰网络：全部用本地 fixture。
 */
import { execFileSync } from 'node:child_process'
import { openSync, closeSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'))
const checks = []
const check = (label, ok) => checks.push([label, Boolean(ok)])

const tmp = mkdtempSync(join(tmpdir(), 'tools-smoke-'))
try {
  // ── 最小 probe.json（无 _staticMapSvg，用来触发自动补图逻辑）
  const probe = {
    center: { lat: 23.124734, lng: 113.244246 },
    address: '测试地址',
    scene: { label: '测试业态', pattern: '餐饮' },
    dedupe: { raw: 10, effective: 8, dropped: 1, merged: 1, same_type_count: 3, other_type_count: 5 },
    coverage: { amap: 90, tencent: 100 },
    transit: { nearest_metro_name: '测试站', nearest_metro_m: 250 },
    // render-map 强依赖 pois 数组；缺了会抛「数据里没有 POI」
    pois: [
      { name: '甲饭店', lat: 23.1255, lng: 113.2455, same_type: true, category: '餐饮服务;中餐厅' },
      { name: '乙便利店', lat: 23.1235, lng: 113.2425, same_type: false, category: '购物服务;便利店' },
    ],
    rings: [{
      label: '内圈·步行10分',
      inside: 8,
      top: [
        { name: '甲饭店', share_pct: 12.5 },
        { name: '乙饭店', share_pct: 9.0 },
        { name: '丙饭店', share_pct: 9.0 },
      ],
      nearest: [{ name: '甲饭店', distance_m: 80 }],
      distance_bands: [],
    }],
  }
  const probePath = join(tmp, 'probe.json')
  writeFileSync(probePath, JSON.stringify(probe, null, 2), 'utf8')

  // ── 1+2：独立运行 report.mjs，相对路径传入
  let ran = false
  try {
    execFileSync(process.execPath, [join(HERE, 'report.mjs'), `--in=${probePath}`], {
      cwd: tmp, stdio: 'ignore', timeout: 60000,
    })
    ran = true
  } catch { ran = false }

  check('report.mjs 独立运行退出码为 0', ran)
  check('产出 probe.md', existsSync(join(tmp, 'probe.md')))
  check('产出 probe.html', existsSync(join(tmp, 'probe.html')))

  const md = existsSync(join(tmp, 'probe.md')) ? readFileSync(join(tmp, 'probe.md'), 'utf8') : ''
  const html = existsSync(join(tmp, 'probe.html')) ? readFileSync(join(tmp, 'probe.html'), 'utf8') : ''

  check('md 含结论段', /^## (结论|参考判断)/m.test(md))
  // v2.10.73：旧措辞含裁决语（讨论开不开店），已改为「不构成经营决策依据」
check('md 结论标注为参考判断', md.includes('估算 · 仅供参考') && md.includes('不构成经营决策依据'))
  check('md 含竞品分布', md.includes('竞品分布'))
  check('md 含覆盖范围占比榜', md.includes('覆盖范围占比'))
  check('html 非空且 > 10KB', html.length > 10240)
  /* 未渲染占位：必须先剥掉内联的第三方库脚本。
     echarts.min.js 自己的代码里有大量 ${...} 模板字符串与 undefined 字样，
     不剥会必然假失败。判据：本项目自己的可见文本不会出现在 <script> 里。 */
  const htmlVisible = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  check('html 无未渲染模板占位', !htmlVisible.includes('${') && !htmlVisible.includes('undefined'))
  check('html 无外链资源（自包含）', !/(?:src|href)="https?:\/\//.test(html))
  check('html 含工具栏', html.includes('__saveHtml'))

  // ── 1b：非餐饮（per_sqm）报告——必须给坪效，且不得出现座位/翻台
  //     历史 bug：落到「空间容量：未计算」分支，把唯一能给的坪效吞掉了。
  {
    const nf = {
      ...probe,
      address: '测试便利店',
      scene: { label: '便利店', pattern: '便利店' },
      finance: {
        space_model: {
          available: false,
          capacity_mode: 'per_sqm',
          note: '该业态不适用座位产能模型（座位×翻台为餐饮堂食专属），只做坪效与投入对账',
          area_sqm: 120,
          operating_area_sqm: 120,
          seats: -1,
          seat_source: 'not_applicable',
          turnover_per_day: -1,
          input_consistency: 'not_applicable',
          revenue_per_sqm_month: 3000,
          revenue_per_sqm_benchmark: 3000,
          investment_per_sqm: 2916.67,
          breakeven_revenue_monthly: 239024.4,
          breakeven_revenue_per_sqm_month: 1991.87,
          target_daily_revenue: 9560.96,
          target_revenue_per_sqm_month: 2390.24,
          target_payback_months: 24,
          warnings: ['非餐饮业态：未计算座位数、翻台率与产能校验（座位×翻台是餐饮堂食专属模型）'],
          defaults_used: [],
        },
      },
    }
    const nfPath = join(tmp, 'probe-per-sqm.json')
    writeFileSync(nfPath, JSON.stringify(nf, null, 2), 'utf8')
    let nfRan = false
    try {
      execFileSync(process.execPath, [join(HERE, 'report.mjs'), `--in=${nfPath}`], {
        cwd: tmp, stdio: 'ignore', timeout: 60000,
      })
      nfRan = true
    } catch { nfRan = false }
    const nfMd = nfRan && existsSync(join(tmp, 'probe-per-sqm.md'))
      ? readFileSync(join(tmp, 'probe-per-sqm.md'), 'utf8') : ''
    const nfHtml = nfRan && existsSync(join(tmp, 'probe-per-sqm.html'))
      ? readFileSync(join(tmp, 'probe-per-sqm.html'), 'utf8') : ''
    check('非餐饮报告出「坪效门槛与投入对账」', nfMd.includes('坪效门槛与投入对账'))
    // 坪效只以「门槛」形式出现：保本线 + 目标线，都按建筑面积。
    // v2.10.73：渲染文案「达标坪效」改「目标坪效」（「达标」是项目铁律禁词）。
    check('非餐饮报告给保本/目标坪效数值',
      nfMd.includes('保本坪效') && nfMd.includes('1,991.87')
      && nfMd.includes('目标坪效') && nfMd.includes('2,390.24'))
    check('非餐饮报告写明不预测营业额', nfMd.includes('本工具不预测营业额'))
    check('非餐饮报告不出座位/翻台行', !nfMd.includes('| 座位数 |') && !nfMd.includes('| 翻台率 |'))
    check('非餐饮 HTML 同样给保本/目标坪效',
      nfHtml.includes('坪效门槛与投入对账') && nfHtml.includes('保本坪效') && nfHtml.includes('2,390.24'))
  }

  // ── 1c：餐饮（seat_turnover）空间段——v2.10.67 套内口径链
  //     旧版把「建筑 / 厨房 / 营业」压成一行，三个数分属两种口径，加起来对不上；
  //     且「业态常规翻台」与保本/达标并排，读者分不清哪个是本次测算值。
  {
    const dn = {
      ...probe,
      address: '测试正餐',
      scene: { label: '中式正餐', pattern: '正餐' },
      finance: {
        space_model: {
          available: true,
          capacity_mode: 'seat_turnover',
          note: '',
          area_sqm: 120,
          util_rate: 0.641,
          indoor_area_sqm: 76.92,
          kitchen_ratio: 0.35,
          kitchen_area_sqm: 26.92,
          operating_area_sqm: 50,
          seats: 19,
          seat_source: 'derived',
          seat_area_sqm: 2.6,
          avg_ticket: 60,
          daily_customers: 200,
          dine_in_share: 1,
          dine_in_revenue_daily: 12000,
          takeaway_revenue_daily: 0,
          dine_in_customers: 200,
          turnover_per_day: 10.526,
          breakeven_turnover_per_day: 2.58,
          target_turnover_per_day: 3.66,
          target_daily_revenue: 4169.17,
          target_within_capacity: false,
          target_payback_months: 24,
          normal_turnover_per_day: 1.7,
          turnover_cap_per_day: 2.2,
          tables: 4,
          table_size: 4,
          turnover_tables_per_day: 12.5,
          implied_daily_revenue_normal: 1938,
          revenue_vs_normal_ratio: 6.192,
          input_consistency: 'turnover_impossible',
          typical_ticket_min: 80,
          typical_ticket_max: 130,
          ticket_matches_format: false,
          ticket_note: '客单价 60 元不在该业态典型区间 80~130 元',
          capacity_customers_per_day: 41.8,
          utilization_pct: 478.5,
          utilization_basis: '座位数 19 × 业态翻台上限 2.2',
          daily_customers_raw: 200,
          catchment_multiplier: 1,
          breakeven_customers_daily: 49,
          turnover_risk: 'impossible',
          turnover_risk_note: '翻台 10.526 次/日（座位翻台·未舍入值）已超过 传统中餐（家常菜） 的物理上限 2.20',
          turnover_band: {
            alert_below: 1.02, warn_low: 1.02, warn_high: 1.445,
            normal_low: 1.445, normal_high: 1.955, max_real: 2.2, label: '传统中餐（家常菜）',
          },
          revenue_per_sqm_month: 3000,
          revenue_per_sqm_benchmark: 612,
          breakeven_revenue_monthly: 88288.2,
          breakeven_revenue_per_sqm_month: 735.74,
          target_revenue_per_sqm_month: 1042.29,
          investment_per_sqm: 2916.67,
          defaults_used: ['table_size=4'],
          warnings: [],
        },
      },
    }
    const dnPath = join(tmp, 'probe-seat.json')
    writeFileSync(dnPath, JSON.stringify(dn, null, 2), 'utf8')
    let dnRan = false
    try {
      execFileSync(process.execPath, [join(HERE, 'report.mjs'), `--in=${dnPath}`], {
        cwd: tmp, stdio: 'ignore', timeout: 60000,
      })
      dnRan = true
    } catch { dnRan = false }
    const dnMd = dnRan && existsSync(join(tmp, 'probe-seat.md'))
      ? readFileSync(join(tmp, 'probe-seat.md'), 'utf8') : ''
    const dnHtml = dnRan && existsSync(join(tmp, 'probe-seat.html'))
      ? readFileSync(join(tmp, 'probe-seat.html'), 'utf8') : ''

    check('餐饮报告出「面积口径链」（建筑面积→套内→后厨→前厅）',
      dnMd.includes('面积口径链') && dnMd.includes('套内 76.92')
      && dnMd.includes('后厨 26.92') && dnMd.includes('前厅（营业）50'))
    check('旧行「建筑 / 厨房 / 营业」已下线', !dnMd.includes('建筑 / 厨房 / 营业'))
    check('实用率口径有来源与街铺提示',
      dnMd.includes('实用率口径') && dnMd.includes('街铺') && dnMd.includes('0.80~0.90'))
    check('座位数标注按前厅每座推算', dnMd.includes('按前厅每座 2.6 ㎡ 推算'))
    check('翻台率行不再并列「业态常规」（主表只留本次测算值）',
      !/\| 翻台率 \|[^\n]*业态常规/.test(dnMd))
    // v2.10.73：文案由「常规可做」改「常规产能」（同屏还有「业态上限」，
    // 原来叫「上限」会自相矛盾），并补一行「物理上限」。
    check('面积产能校验写出公式（座位×常规×客单）',
      dnMd.includes('常规产能') && dnMd.includes('1,938 元/日')
      && dnMd.includes('19 座 × 常态翻台 1.7 次/日 × 客单 60 元'))
    check('翻台风险判定与五档基准都渲染',
      dnMd.includes('翻台风险判定') && dnMd.includes('翻台基准（座位翻台）')
      && dnMd.includes('告警 <1.02'))
    check('五档数字不漏浮点尾巴', !dnMd.includes('1.4449999'))
    check('HTML 同样出面积口径链与实用率口径',
      dnHtml.includes('面积口径链') && dnHtml.includes('实用率口径')
      && !dnHtml.includes('建筑 / 厨房 / 营业'))
    check('纯堂食业态（占比 1.0）不渲染营收拆分行', !dnMd.includes('\n| 营收拆分 |'))
  }

  // ── 1d：外带业态报告——v2.10.68 堂食/外带拆分行
  {
    // 复用刚写出的正餐 probe（含完整 space_model），只改业态与拆分字段
    const dn = JSON.parse(readFileSync(join(tmp, 'probe-seat.json'), 'utf8'))
    dn.address = '测试茶饮'
    dn.scene = { label: '鲜果茶饮', pattern: '茶饮' }
    const sp = dn.finance.space_model
    sp.dine_in_share = 0.3
    sp.dine_in_revenue_daily = 3600
    sp.takeaway_revenue_daily = 8400
    sp.dine_in_customers = 60
    const dnPath = join(tmp, 'probe-takeaway.json')
    writeFileSync(dnPath, JSON.stringify(dn, null, 2), 'utf8')
    let ran = false
    try {
      execFileSync(process.execPath, [join(HERE, 'report.mjs'), `--in=${dnPath}`],
        { cwd: tmp, stdio: 'ignore', timeout: 60000 })
      ran = true
    } catch { ran = false }
    const md = ran && existsSync(join(tmp, 'probe-takeaway.md'))
      ? readFileSync(join(tmp, 'probe-takeaway.md'), 'utf8') : ''
    const html = ran && existsSync(join(tmp, 'probe-takeaway.html'))
      ? readFileSync(join(tmp, 'probe-takeaway.html'), 'utf8') : ''
    check('外带业态报告出营收拆分行（堂食 3600 / 外带 8400）',
      md.includes('营收拆分') && md.includes('堂食占比 **30%**')
      && md.includes('3,600 元/日') && md.includes('8,400 元/日'))
    check('拆分行写明翻台只用堂食、外带走坪效门槛',
      md.includes('翻台/产能只用堂食那一份') && md.includes('只走坪效门槛'))
    check('HTML 同样出营收拆分行',
      html.includes('营收拆分') && html.includes('3,600 元/日'))
  }

  // ── 3：render-map 相对路径（L5 回归）
  let mapOk = false
  try {
    execFileSync(process.execPath, [join(HERE, 'render-map.mjs'), 'probe.json'], {
      cwd: tmp, stdio: 'ignore', timeout: 60000,
    })
    mapOk = existsSync(join(tmp, 'probe-map.html'))
  } catch { mapOk = false }
  check('render-map.mjs 接受相对路径并出图（L5）', mapOk)

  // ── 5：默认瓦片路径（不传 --tiles 也要能找到 ../tiles）
  //     历史 bug：arg() 默认 null，用 !== undefined 判会永远成立，
  //     把默认路径变成 <cwd>/null，底图全丢且不报错。
  {
    const root = join(tmp, 'maptest')
    const mb = join(root, 'out')
    mkdirSync(mb, { recursive: true })
    // 约定：tiles/ 与 probe.json 所在目录同级
    //   probe = <root>/out/probe.json  →  tiles = <root>/tiles
    const tileRoot = join(root, 'tiles')
    // 1x1 透明 PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    )
    // 渲染器按圈层跨度自动选 zoom（可能 16/17/18），三层都铺瓦片
    for (const z of [16, 17, 18]) {
      const n = 2 ** z
      const tx0 = Math.floor(((113.244246 + 180) / 360) * n)
      const ty0 = Math.floor(
        ((1 - Math.log(Math.tan((23.124734 * Math.PI) / 180) + 1 / Math.cos((23.124734 * Math.PI) / 180)) / Math.PI) / 2) * n,
      )
      for (let dx = -3; dx <= 3; dx += 1) {
        for (let dy = -3; dy <= 3; dy += 1) {
          const d = join(tileRoot, String(z), String(tx0 + dx))
          mkdirSync(d, { recursive: true })
          writeFileSync(join(d, `${ty0 + dy}.png`), png)
        }
      }
    }
    writeFileSync(join(mb, 'probe.json'), JSON.stringify(probe, null, 2), 'utf8')
    // 不用默认 pipe 捕获 stdout：受限沙箱下 spawn 的 pipe 会 EPERM，
    // 那样即使渲染器正常也拿不到输出 → 假失败。改为把 stdout 重定向到文件再读。
    const logPath = join(tmp, 'render-static-map.out.txt')
    let outText = ''
    try {
      const fd = openSync(logPath, 'w')
      try {
        execFileSync(process.execPath, [join(HERE, 'render-static-map.mjs'), `--probe=${join(mb, 'probe.json')}`], {
          cwd: tmp, stdio: ['ignore', fd, 'ignore'], timeout: 60000,
        })
      } finally { closeSync(fd) }
    } catch { /* 非零退出也继续读日志，由断言判定 */ }
    try { outText = readFileSync(logPath, 'utf8') } catch { outText = '' }
    const hit = /(\d+) 张命中/.exec(outText)
    check('render-static-map 默认能找到 ../tiles（回归 null≠undefined）', hit !== null && Number(hit[1]) > 0)
  }

  // ── 4：绝不静默成功——缺场景字段时报错而非空白
  const brokenPath = join(tmp, 'broken.json')
  writeFileSync(brokenPath, JSON.stringify({ center: { lat: 23, lng: 113 } }), 'utf8')
  let brokenThrew = false
  try {
    execFileSync(process.execPath, [join(HERE, 'render-map.mjs'), brokenPath], {
      cwd: tmp, stdio: 'ignore', timeout: 30000,
    })
  } catch { brokenThrew = true }
  check('缺 POI 数据时 render-map 报错退出（不静默）', brokenThrew)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pass = checks.filter(([, ok]) => ok).length
const fail = checks.length - pass
console.log(`\n=== tools 冒烟测试 ===`)
for (const [label, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`)
console.log(`\n${pass}/${checks.length} 通过`)
if (fail > 0) process.exit(1)
