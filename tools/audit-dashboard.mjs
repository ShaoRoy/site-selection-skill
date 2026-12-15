#!/usr/bin/env node
/**
 * audit-dashboard.mjs —— 报告成品的结构与数据审查
 *
 * 为什么需要：report.mjs 的门禁（check-trace-self / check-dual-render /
 * test-tools-smoke）只覆盖「公式自证」「结论短语双侧一致」「关键字段存在」，
 * 都不检查**排版是否破损**和**看板数字是否与 probe 一致**。
 * 实际出过的问题：标签重叠、英文键名直出、-1 哨兵值当数字印、
 * 表格缺列、卡片内容溢出。
 *
 * 用法：
 *   node tools/audit-dashboard.mjs <输出目录>
 *   node tools/audit-dashboard.mjs out/正佳广场-市井小火锅
 *   node tools/audit-dashboard.mjs --self-test   # 验证检查器自身的判定
 *
 * 退出码：0 = 无 ❌ 级问题；1 = 有 ❌ 级问题（⚠️ 不计）
 *
 * ── 自检（--self-test）──
 * 检查器自己写错过一次净利公式（漏了毛利率那一步），把正确结果判成差异。
 * 所以这里带三个假 probe 断言「每条判定落在预期档位」：
 *   A 正常 fixture        → 0 ❌
 *   B 篡改看板 KPI 数字   → 抓出 KPI 不一致
 *   C 面积全空            → 0 ❌，且走结论式提示分支
 * 改判据后先跑 --self-test，确认它还能抓到错。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, basename, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 执行审查。返回 { problems, warns, passes }。
 * 纯函数（不读文件、不打印），供 CLI 与 --self-test 共用。
 * @param {string} html 报告 HTML 全文
 * @param {object} probe probe.json 解析结果
 * @param {string[]} [slugSet] profiles/ 下的档案文件名集合（用于查 slug 泄漏）
 */
export function auditDashboard(html, probe, slugSet) {
  const problems = []
  const warns = []
  const passes = []
  const bad = (scope, msg) => problems.push({ scope, msg })
  const warn = (scope, msg) => warns.push({ scope, msg })
  const pass = (scope, msg) => passes.push({ scope, msg })

  /* ── 提取看板与正文两个视图 ── */
  const dashStart = html.indexOf('<div id="view-dash"')
  const repStart = html.indexOf('<div id="view-report"')
  const hasSplit = dashStart > 0 && repStart > dashStart
  const dashHtml = hasSplit ? html.slice(dashStart, repStart) : ''
  const repHtml = hasSplit ? html.slice(repStart) : html

  /* ═══════════ 1. 结构完整性 ═══════════ */

  /** 标签配对统计（只看流式标签，跳过自闭合与 SVG 内容） */
  function tagBalance(s, tag) {
    const open = (s.match(new RegExp(`<${tag}(\\s|>)`, 'gi')) || []).length
    const close = (s.match(new RegExp(`</${tag}>`, 'gi')) || []).length
    return { open, close, diff: open - close }
  }

  {
    // 去掉 script / style / svg，避免把 JS 里的字符串与 SVG 标签计入
    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    let structureOk = true
    for (const tag of ['div', 'section', 'table', 'details', 'p']) {
      const b = tagBalance(stripped, tag)
      if (b.diff !== 0) {
        structureOk = false
        bad('结构', `<${tag}> 未闭合：开 ${b.open} / 闭 ${b.close}（差 ${b.diff}）`)
      }
    }
    if (structureOk) pass('结构', 'div / section / table / details / p 全部配对')
  }

  {
    // 表格列数一致性：同一张表内每行 <td> 数应等于表头 <th> 数
    const tables = repHtml.match(/<table[\s\S]*?<\/table>/gi) || []
    let mismatch = 0
    const badTables = []
    for (const t of tables) {
      const headCells = (t.match(/<th[^>]*>/gi) || []).length
      if (!headCells) continue
      const rows = t.match(/<tr[\s\S]*?<\/tr>/gi) || []
      for (const r of rows) {
        const td = (r.match(/<td[^>]*>/gi) || []).length
        const th = (r.match(/<th[^>]*>/gi) || []).length
        if (td > 0 && th === 0 && td !== headCells) {
          mismatch += 1
          if (badTables.length < 3) badTables.push(`表头 ${headCells} 列，数据行 ${td} 列`)
        }
      }
    }
    if (mismatch > 0) bad('结构', `表格列数不一致 ${mismatch} 行（例：${badTables.join('；')}）`)
    else if (tables.length) pass('结构', `${tables.length} 张表格列数一致`)
  }

  /* ═══════════ 2. 未渲染占位与哨兵 ═══════════ */

  {
    /* 未渲染占位：扫之前必须剥掉内联的第三方库脚本。
     * echarts.min.js 里有大量 `${...}` 模板字符串（它自己的代码），
     * 不剥会误报几十处。判据：把 <script> 块整体去掉再扫 ——
     * 本项目自己的可见文本本来就不该出现在 <script> 里。 */
    const visible = repHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, '')
    const needles = [
      ['未渲染模板 ${', '$' + '{'],
      ['字面 null', '>null<'],
      ['字面 NaN', '>NaN<'],
      ['字面 Infinity', '>Infinity<'],
      ['Object object', '[object Object]'],
    ]
    let hits = 0
    for (const [label, needle] of needles) {
      const n = visible.split(needle).length - 1
      if (n > 0) {
        hits += n
        bad('占位', `${label} 出现 ${n} 次`)
      }
    }
    if (hits === 0) pass('占位', '无未渲染占位符 / null / NaN / Infinity / Object object')
  }

  {
    // -1 哨兵值裸印：引擎用 -1 表示「该值不存在」，报告必须换成文字
    const scoped = repHtml.replace(/<svg[\s\S]*?<\/svg>/gi, '')
    const pats = [
      [/>\s*-\s*1\s*(个月|月|次|元|%)\s*</g, '-1 带单位'],
      [/[：:]\s*-\s*1\s*(个月|月|次|元)/g, '-1 紧跟冒号'],
    ]
    let n = 0
    for (const [p] of pats) {
      const m = scoped.match(p)
      if (m) n += m.length
    }
    if (n > 0) warn('哨兵', `疑似 -1 哨兵值裸印 ${n} 处（应为「无法回本 / 无价数据」）`)
    else pass('哨兵', '无 -1 哨兵裸印')
  }

  /* ═══════════ 3. 看板数字 ↔ probe 一致 ═══════════ */

  const fin = probe.finance ?? {}
  const sm = fin.space_model ?? {}
  const ps = fin.per_scenario ?? {}
  const base = ps.base ?? {}
  const rec = fin.recommendation ?? {}
  const ded = probe.dedupe ?? {}
  const ring0 = (probe.rings ?? [])[0] ?? {}

  /** 从看板 KPI 卡里取一个标签对应的数值文本。
   * 标签实际带全角括号后缀（如「月营业额（基准档）」），正则要允许任意尾缀。 */
  function kpiValue(label) {
    const re = new RegExp(
      `<div class="lab">${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^<]*</div>\\s*` +
      '<div class="num">([\\s\\S]*?)</div>', 'i')
    const m = dashHtml.match(re)
    if (!m) return null
    return m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  }

  /** 数字宽松比对：允许千分位、四舍五入到 2 位 */
  function numEq(displayed, actual, tol = 0.02) {
    if (displayed == null) return null
    const d = Number(String(displayed).replace(/[^\d.\-]/g, ''))
    const a = Number(actual)
    if (!Number.isFinite(d) || !Number.isFinite(a)) return null
    if (a === 0) return Math.abs(d) < tol
    return Math.abs(d - a) / Math.max(Math.abs(a), 1) < 0.02 || Math.abs(d - a) < Math.max(1, Math.abs(a) * 0.005)
  }

  if (!hasSplit) {
    warn('看板', '没有找到 view-dash 容器（旧版报告？）')
  } else {
    const checks = [
      ['月营业额', base.revenue],
      ['会计口径净利', base.net_profit],
      ['当前月租金', rec.current_rent],
    ]
    let ok = 0
    let checked = 0
    for (const [label, expect] of checks) {
      const shown = kpiValue(label)
      if (shown == null) { warn('看板', `KPI「${label}」未找到`); continue }
      checked += 1
      const e = numEq(shown, expect)
      if (e === false) bad('看板', `KPI「${label}」显示 ${shown}，probe 是 ${expect}`)
      else if (e === true) ok += 1
    }
    if (checked && ok === checked) pass('看板', `${ok} 个 KPI 与 probe 一致`)

    // 面积链
    // 前提：probe 里面积字段全空（早期数据 / 该业态不参与产能评估）时，
    // 看板本就不该渲染链条，而是给一段结论式提示 —— 这种情况不算缺失。
    const areaFields = [sm.area_sqm, sm.indoor_area_sqm, sm.kitchen_area_sqm, sm.operating_area_sqm]
      .map(Number).filter((v) => Number.isFinite(v) && v > 0)
    const chainExpected = areaFields.length > 0
    if (!chainExpected) {
      const hasNotice = dashHtml.includes('面积链（建筑→套内→后厨→营业→座位）未计算')
      if (hasNotice) pass('看板', 'probe 无可用面积，看板已给结论式提示（未渲染 0 值链条）')
      else bad('看板', 'probe 无可用面积，看板仍渲染了面积数字（应由结论式提示替代）')
    } else {
      const chainChecks = [
        ['建筑面积', sm.area_sqm],
        ['套内', sm.indoor_area_sqm],
        ['后厨', sm.kitchen_area_sqm],
        ['营业', sm.operating_area_sqm],
      ]
      let chainOk = 0
      let chainChecked = 0
      for (const [label, expect] of chainChecks) {
        const ev = Number(expect)
        // probe 本身就没有这个字段（早期数据缺 util_rate → 推不出套内）时，
        // 看板不显示该项是正确的，不该告警。
        if (!Number.isFinite(ev) || ev <= 0) continue
        const m = dashHtml.match(
          new RegExp(`<b>([^<]*)</b><span>${label}（㎡）</span>`))
        if (!m) { warn('看板', `面积链「${label}」未找到（probe 有值 ${ev}）`); continue }
        chainChecked += 1
        if (numEq(m[1], expect)) chainOk += 1
        else bad('看板', `面积链「${label}」显示 ${m[1]}，probe 是 ${expect}`)
      }
      if (chainChecked && chainOk === chainChecked) pass('看板', `${chainOk} 项面积链与 probe 一致`)
    }

    // 座位数
    const seatM = dashHtml.match(/<b>(\d+)<\/b><span>座位（个）<\/span>/)
    if (seatM) {
      if (String(sm.seats) === seatM[1]) pass('看板', `座位数 ${sm.seats} 与 probe 一致`)
      else bad('看板', `座位数显示 ${seatM[1]}，probe 是 ${sm.seats}`)
    }

    // 三档情景
    for (const [k, label] of [['base', '基准'], ['pessimistic', '保守'], ['optimistic', '乐观']]) {
      const s = ps[k]
      if (!s) continue
      // 情景单元格里现在可能带乘数小字（<br><span class="mut">×0.85 / ×1.05</span>），
      // 所以从 <tr><td> 起非贪婪吃到第一个 </td> 再取后面的数据格。
      const tr = dashHtml.match(new RegExp(`<tr><td>${label}[\\s\\S]*?</td>([\\s\\S]*?)</tr>`))
      if (!tr) { warn('看板', `情景行「${label}」未找到`); continue }
      const cells = [...tr[1].matchAll(/<td class="n">([^<]*)<\/td>/g)].map((x) => x[1])
      if (cells.length < 1) { warn('看板', `情景行「${label}」无数据格`); continue }
      if (!numEq(cells[0], s.revenue)) {
        bad('看板', `情景「${label}」营收显示 ${cells[0]}，probe 是 ${s.revenue}`)
      }
    }
    pass('看板', '三档情景营收逐档核对完成')
  }

  {
    /* 图表完整性：每个 chartbox 容器都必须有一条对应 option，且 option
     * 里**不得含任何函数**。
     *
     * 两次踩坑（都实测过）：
     *   ① formatter 是箭头函数且引用外层闭包变量（seg1 / sens / brandSorted），
     *      JSON.stringify 把函数转成源码后闭包丢失 → 页面报 seg1 is not defined。
     *      当时用 __scope 注入形参修掉了。
     *   ② 更严重：那套「函数转源码 + new Function 还原」在**微信内置浏览器里
     *      全线失效** —— 视图切换、图表、地图全部空白。微信 X5 内核对
     *      new Function 与 ES2020 语法支持都不稳。
     *   现在改成声明式格式（fmt / labelRows / tipRows），页面侧 ES5 解释器处理，
     *      绝不 eval。所以这里直接断言「配置里没有函数」。
     */
    const boxes = [...html.matchAll(/class="chartbox" id="([^"]+)"/g)].map((m) => m[1])
    const optM = html.match(/var CHART_OPTIONS=(\[[\s\S]*?\]);\n/)
    let opts = []
    if (optM) {
      try { opts = JSON.parse(optM[1]) } catch { opts = [] }
    }
    if (boxes.length === 0 && opts.length === 0) {
      warn('图表', '本报告没有图表容器（纯表格版？）')
    } else if (boxes.length !== opts.length) {
      bad('图表', `容器 ${boxes.length} 个，但 option 只有 ${opts.length} 条（有图会空白）`)
    } else {
      // 序列化后不应残留任何函数痕迹（__fn 是旧实现，函数会变 undefined）
      const raw = optM[1]
      const fnHints = []
      if (/__fn/.test(raw)) fnHints.push('__fn（旧函数序列化残留）')
      if (/"__scope"/.test(raw)) fnHints.push('__scope（旧的闭包注入）')
      if (/=>/.test(raw)) fnHints.push('箭头函数源码')
      if (/"undefined"/.test(raw)) fnHints.push('"undefined"（函数被 JSON 丢掉后的残渣）')
      if (fnHints.length) {
        bad('图表', `CHART_OPTIONS 里残留函数痕迹：${fnHints.join('、')}（微信会渲染失败）`)
      } else {
        pass('图表', `${boxes.length} 个图表容器与 option 一一对应，配置纯数据无函数`)
      }
    }
  }

  {
    /* 锚点遮挡：点导航跳过去，目标区块顶部不能被 sticky 栏压住。
     *
     * 判据：看板 CSS 必须定义 --dash-stack（顶栏 + 看板标题栏合计高度），
     * 并给 section 设 scroll-margin-top。踩过的坑：曾写死 top:47px，
     * 而实测顶栏 59px + dhead 67px = 126px，跳过去标题被压住，
     * 用户必须手动再滚一下。
     */
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const dashCss = styles.find((x) => x.includes('#view-dash')) ?? ''
    const hasStack = /--dash-stack\s*:/.test(dashCss)
    const hasMargin = /scroll-margin-top\s*:\s*calc\(\s*var\(--dash-stack\)/.test(dashCss)
    // 顶栏与 dhead 的 sticky top 必须用变量而不是硬编码数字
    const hardTop = /#view-dash \.dhead\{[^}]*top:\s*\d+px/.test(dashCss)
    if (hardTop) {
      warn('排版', '#view-dash .dhead 的 sticky top 是硬编码数字（顶栏高度变化时会遮挡）')
    } else if (!hasStack || !hasMargin) {
      warn('排版', '缺少 sticky 遮挡补偿（--dash-stack / scroll-margin-top），点导航可能被顶栏压住')
    } else {
      pass('排版', '锚点遮挡补偿已配置（--dash-stack + scroll-margin-top）')
    }
  }

  {
    /* 另存为能力：看板必须有入口，且能产出 .html。
     * 判据：顶栏有 id="btn-save" 且页面里定义了 __saveReport。 */
    const hasBtn = /id="btn-save"/.test(html)
    const hasFn = /__saveReport\s*=\s*function/.test(html)
    const hasBlob = /new Blob\(\[html\]/.test(html)
    if (!hasBtn || !hasFn) {
      warn('排版', '看板缺少「另存为」入口或实现（顶栏应有 btn-save + __saveReport）')
    } else if (!hasBlob) {
      warn('排版', '「另存为」没有走 Blob 下载（可能产出非 .html）')
    } else {
      pass('排版', '看板有「另存为」（btn-save + __saveReport + Blob，产出 .html）')
    }
  }

  {
    /* 移动端适配：报告要能发到微信里打开。
     *
     * 踩过的坑：报告原先没有 viewport meta，微信内置浏览器按桌面宽度（980px）
     * 渲染再整体缩放，表格和 KPI 卡挤在一起、右侧被裁，看起来「排版全乱」。
     * 加上 viewport + 520px 断点后实测 390px 视口下 doc.scrollWidth == 390，
     * 零横向溢出。
     *
     * 判据三条：① 有 viewport meta ② 有 ≤520px 断点 ③ 窄屏关掉 backdrop-filter
     * （微信 X5 内核对它支持不稳，会退化成纯白块）。
     */
    const hasViewport = /<meta[^>]*name="viewport"[^>]*width=device-width/i.test(html)
    const narrow = [...html.matchAll(/@media\s*\(\s*max-width:\s*(\d+)px\s*\)/g)]
      .map((m) => Number(m[1]))
      .filter((w) => w <= 520)
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const allCss = styles.join('\n')
    // 窄屏断点里必须关掉 backdrop-filter
    const narrowBlock = allCss.match(/@media\s*\(\s*max-width:\s*(?:3\d{2}|4\d{2}|520)px\s*\)\s*\{[\s\S]{0,4000}?\n\}/g) || []
    const killsBackdrop = narrowBlock.some((b) => /backdrop-filter\s*:\s*none/.test(b))

    if (!hasViewport) {
      bad('移动端', '缺少 viewport meta（微信打开会按桌面宽度渲染，排版会乱）')
    } else if (!narrow.length) {
      bad('移动端', '缺少 ≤520px 断点（手机竖屏没有专门排版）')
    } else if (!killsBackdrop) {
      warn('移动端', '窄屏断点里没有关掉 backdrop-filter（微信 X5 支持不稳，可能显示成白块）')
    } else {
      pass('移动端', `viewport + ${narrow.length} 个窄屏断点（≤${Math.max(...narrow)}px）已配置`)
    }
  }

  {
    /* 自有脚本必须是 ES5 干净的。
     *
     * 踩过的坑（用户实测）：报告在手机浏览器里正常，**在微信内置浏览器里
     * 视图切换失效、地图空白、所有图表空白、还提示无法切换「完整报告」**。
     * 根因是图表配置的 formatter 用了箭头函数 + 可选链 + 空值合并
     * （ES2020），序列化后由 new Function 还原 —— 微信 X5 内核
     * 对这两样都不稳，整块脚本语法错误，后面的初始化全不执行。
     *
     * 现在改成声明式格式（fmt / labelRows / tipRows），页面侧用 ES5 解释器。
     * 判据：剥掉 echarts 库后，自有脚本里不得出现 ?. / ?? / => / 模板字符串。
     */
    const ownScripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((m) => m[1])
      .filter((src) => !(src.includes('echarts') && src.length > 100000))
    const own = ownScripts.join('\n')
    const syntaxIssues = []
    if (/\?\.[a-zA-Z_$[]/.test(own)) syntaxIssues.push('可选链 ?.（ES2020）')
    if (/\?\?/.test(own)) syntaxIssues.push('空值合并 ??（ES2020）')
    // 箭头函数：排除正则与字符串里的假阳性，只看 => 前后是代码的样子
    if (/[)\w$]\s*=>\s*[{(a-zA-Z_$]/.test(own)) syntaxIssues.push('箭头函数 =>（ES6）')
    // 模板字符串：只报真正的 ${ 插值
    if (/\$\{/.test(own)) syntaxIssues.push('模板字符串 ${}（ES6）')

    if (syntaxIssues.length) {
      bad('微信兼容', `自有脚本含非 ES5 语法：${syntaxIssues.join('、')}（微信内置浏览器会整块报错）`)
    } else {
      pass('微信兼容', '自有脚本为 ES5（无箭头函数 / 模板字符串 / ?. / ??）')
    }
  }

  {
    /* 微信环境自检：UA 检测 + 提示条 + 关键降级。
     * 微信没有「用系统浏览器打开」的 JS 接口（必须走右上角菜单），
     * 所以只给提示不给按钮 —— 假按钮比没按钮更糟。 */
    const hasUaCheck = /MicroMessenger/.test(html)
    const hasTip = /id='wx-tip'|id="wx-tip"/.test(html)
    if (!hasUaCheck) {
      warn('微信兼容', '没有微信 UA 检测（用户不知道怎么切浏览器打开）')
    } else if (!hasTip) {
      warn('微信兼容', '检测了微信 UA 但没插入提示条')
    } else {
      pass('微信兼容', '有微信 UA 检测 + 「建议用浏览器打开」提示条')
    }
  }

  {
    /* 图表文字不能是 null / undefined。
     *
     * 踩过的坑：markLine（保本线）的 label 用 fmt 声明固定文案，
     * compileOption 里误把 `ms.fmt`（数组）而不是 `ms`（带 fmt 字段的对象）
     * 传给 applyFmt。applyFmt 约定入参是说明对象，收到数组时 spec.fmt
     * 为 undefined → 走兜底 return String(value) → value 是 null →
     * 图上渲染出字面 "null"（实测截图确认：「保本 19.1 万」变成「null」）。
     *
     * 静态判据：CHART_OPTIONS 里凡是有 fmt 的地方，fmt 必须是**数组**且首元素
     * 是已知类型 —— 这样误传时能在这里被拦住，不用等肉眼看图。
     */
    const KNOWN_FMT = new Set(['text', 'num', 'fixed', 'pct', 'signedPct', 'wanShort'])
    const optM = html.match(/var CHART_OPTIONS=(\[[\s\S]*?\]);\n/)
    if (optM) {
      let opts = []
      try { opts = JSON.parse(optM[1]) } catch { opts = [] }
      const badFmt = []
      // 递归找出所有 fmt 字段并校验形状
      const walk = (node, path) => {
        if (node === null || typeof node !== 'object') return
        if (Array.isArray(node)) {
          node.forEach((v, i) => walk(v, `${path}[${i}]`))
          return
        }
        for (const k of Object.keys(node)) {
          if (k === 'fmt') {
            const f = node[k]
            if (!Array.isArray(f) || f.length === 0 || !KNOWN_FMT.has(f[0])) {
              badFmt.push(`${path}.fmt=${JSON.stringify(f)}`.slice(0, 90))
            }
          } else {
            walk(node[k], `${path}.${k}`)
          }
        }
      }
      for (const it of opts) walk(it.option, it.id)
      if (badFmt.length) {
        bad('图表', `fmt 声明形状不合法 ${badFmt.length} 处：${badFmt.slice(0, 3).join('；')}`)
      } else if (opts.length) {
        pass('图表', `${opts.length} 个图表的 fmt 声明全部合法（不会渲染成 null）`)
      }
    }
  }

  {
    /* 两个视图的操作栏必须**布局统一**：按钮固定在顶栏同一行同一位置，
       只按视图切换「哪些按钮有意义」，而不是把工具栏搬到另一个地方。
     *
     * 踩过的坑（两轮）：
     *   ① 先是「看板顶栏」+「正文悬浮工具栏」两套并存 → 右上角两个「另存为」，
     *      其中一个被 sticky 顶栏压住看不清。
     *   ② 修成「按视图各留一套」后，两个视图的按钮位置不同 —— 切换时按钮跳动，
     *      视觉上就是「两个页面格式不统一」。
     *   现在的做法：所有按钮都在 #rpt-topbar 的 .tb-actions 里，
     *   正文那套 .toolbar 用 html.has-topbar 全局隐藏（只在无顶栏时兜底）。
     *
     * 判据：①有 .tb-actions 容器 ②html.has-topbar 隐藏 .toolbar
     *       ③dash-on 只藏 tb-report-only（不藏整个操作区）
     */
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const css = styles.join('\n')
    const hasActions = /class="tb-actions"/.test(html)
    const hidesToolbar = /html\.has-topbar\s+\.toolbar\s*\{[^}]*display\s*:\s*none/.test(css)
    const dashHidesOnlyPdf = /html\.dash-on[^{]*\.tb-report-only[^{]*\{[^}]*display\s*:\s*none/.test(css)
    const setsTopbarClass = /has-topbar/.test(html) && /documentElement\.className/.test(html)

    if (!hasActions) {
      warn('排版', '顶栏没有 .tb-actions 容器（操作按钮未统一到顶栏）')
    } else if (!hidesToolbar) {
      warn('排版', '正文悬浮工具栏没有被隐藏（会与顶栏按钮重复）')
    } else if (!dashHidesOnlyPdf) {
      warn('排版', '看板视图没有只隐藏「存为 PDF / 怎么发」（应保留「另存为」在同一位置）')
    } else if (!setsTopbarClass) {
      warn('排版', '视图切换没有设置 html 的 has-topbar class')
    } else {
      pass('排版', '两视图操作栏统一在顶栏（同一位置，只按视图切换按钮可见性）')
    }
  }

  {
    /* 导航 ↔ 区块 一致性。
     *
     * 踩过的坑：导航项和区块原本是两个手写数组，改一处忘另一处就出现
     * ① 导航里有个链接点了没内容（空态区块被渲染）② 有内容但导航没入口
     * （区块渲染了但 noNav 标记写反）。
     *
     * 现在的实现是「先渲染 sections，再据实际内容生成 nav」，所以这里断言：
     *   · 所有导航链接都能找到对应 section
     *   · 所有 section 都有导航入口（除 noNav 标记的）
     *   · 页面里没有空态区块（「没有产出」「暂时没有」这类整段空壳）
     */
    const navM = dashHtml.match(/<nav>([\s\S]*?)<\/nav>/)
    const navIds = navM ? [...navM[1].matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]) : []
    const secIds = [...dashHtml.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1])

    if (!navM) {
      warn('导航', '看板没有导航栏')
    } else {
      const broken = navIds.filter((x) => !secIds.includes(x))
      if (broken.length) {
        bad('导航', `导航指向不存在的区块：${broken.join(', ')}（点了会跳空）`)
      } else {
        pass('导航', `${navIds.length} 个导航项全部有对应区块`)
      }
      // 有区块但没导航入口：只报「内容非空但不在导航里」的
      // （noNav 标记的属于有意为之，跳过 —— 这里无法区分，只在数量差 >1 时报）
      if (secIds.length > navIds.length + 1) {
        warn('导航', `区块 ${secIds.length} 个但导航只 ${navIds.length} 项（多数区块没有入口）`)
      }
    }
  }

  {
    /* 空态区块：整段只有一句「没有 XX」的 section 是纯噪音。
     *
     * 踩过的坑：茶饮（capacity_mode=none）永远没有 space_sensitivity，
     * 却渲染出整屏「本次报告没有产出空间侧敏感度（该字段由较新版本引擎给出）」。
     * 正确做法是整段不渲染，而不是显示空态。
     *
     * 判据：section 的可见文本 < 40 字且含「没有产出 / 暂无 / 未计算」这类词。
     */
    const secs = [...dashHtml.matchAll(/<section id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)]
    const emptySecs = []
    for (const m of secs) {
      const txt = m[2]
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ').trim()
      if (txt.length < 60 && /没有产出|暂无|未计算|不适用该|由较新版本/.test(txt)) {
        emptySecs.push(`${m[1]}（${txt.length} 字）`)
      }
    }
    if (emptySecs.length) {
      warn('排版', `空态区块 ${emptySecs.length} 个（应整段不渲染而不是显示空壳）：${emptySecs.join('、')}`)
    } else {
      pass('排版', '无空态区块（无数据的段整段不渲染）')
    }
  }

  {
    /* 导航不换行：窄屏靠横向滚动，不能 flex-wrap 撑高标题栏。 */
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const css = styles.join('\n')
    const navRule = css.match(/#view-dash nav\{[^}]*\}/)
    if (!navRule) {
      warn('排版', '未找到导航样式')
    } else if (/flex-wrap:\s*wrap/.test(navRule[0])) {
      bad('排版', '导航用了 flex-wrap:wrap（窄屏会换行撑高标题栏）')
    } else if (!/overflow-x:\s*auto/.test(navRule[0])) {
      warn('排版', '导航没有 overflow-x:auto（放不下时会被裁）')
    } else {
      pass('排版', '导航单行 + 横向滚动（不换行）')
    }
  }

  {
    /* 基准来源分层：报告必须让读者看出「这个基准数从哪来、可信度多高」。
     *
     * 背景：benchmarks.json 的 6174 行是「1 列行业基数 × 城市系数缩放」的估算值。
     * 只在文件里标 data_basis_note 不够——报告里必须能看到分层，否则读者会把
     * 「项目估算」当成实测。
     *
     * 判据四条：
     *  · 「基准来源」列表头存在（每行都带限定词，不靠表头注释）
     *  · 覆盖率声明存在（100+ 业态无外部锚点，不是外部验证通过）
     *  · association 行必须写「协会基数×城市系数」而不是裸「协会统计」
     *  · 基准不可靠的业态，偏离值必须标「不可用」且抑制判读
     */
    /* 未匹配到基准的业态（matched=false 或 compares 为空）不渲染对标表，
       自然也没有「基准来源」列。这不是缺陷——那 6 份（望京SOHO 三份、
       正佳广场粤菜等）本来就显示「未匹配到基准行」。跳过整段检查。 */
    const benchHasData = !/未匹配到基准行|无对标数据/.test(dashHtml)

    const hasSrcHeader = /基准来源<\/th>/.test(dashHtml)
    /* 2026-12-16：可信度块（四档口径 / 覆盖率声明 / 判定标签）从看板移到「完整报告」
       的行业基准对标段内，所以这三项改在整份 html 里查（看板+正文）。
       「基准来源」列与偏离「不可用」标记仍在看板明细表里，继续查 dashHtml。 */
    const hasCoverage = /不是外部验证通过|覆盖率声明/.test(html)
    const hasScaledWording = /协会基数×城市系数/.test(html)
    /* base_error 判定要看「本次业态是否真的不可靠」，不是文本里是否出现这四个字——
       四档口径说明里永远有「基准不可靠」这个类别名，不能据此判定。
    真正的判据：完整报告可信度块的「判定」行出现 ⛔ 基准不可靠
    （v2026-12-16 从看板 tag 胶囊改为报告内 table.kv 文本，样式与整体统一）。
       对应的抑制证据：明细表的偏离单元格带「不可用」。 */
    const isUnreliable = /⛔\s*基准不可靠/.test(html)
    const suppressed = /不可用<\/span>/.test(dashHtml)

    if (!benchHasData) {
      // 未匹配到基准的业态没有对标表，分层块自然不存在。跳过，不判失败。
      pass('基准', '本业态未匹配到基准行（无对标表，无需来源分层）')
    } else if (!hasSrcHeader) {
      bad('基准', '行业对标表缺「基准来源」列（读者无法判断基准数从哪来）')
    } else if (!hasCoverage) {
      warn('基准', '缺覆盖率声明（100+ 业态无外部锚点，容易被读成外部验证通过）')
    } else if (!hasScaledWording) {
      warn('基准', '协会来源未写「协会基数×城市系数」（会被误读为纯协会实测）')
    } else if (isUnreliable && !suppressed) {
      bad('基准', '本次业态基准不可靠，但偏离值未标「不可用」（读者会当正常偏离读）')
    } else if (isUnreliable) {
      pass('基准', '基准来源分层齐全（来源列 + 覆盖率 + 缩放限定 + 不可靠业态已抑制判读）')
    } else {
      pass('基准', '基准来源分层齐全（来源列 + 覆盖率声明 + 缩放限定）')
    }
  }

  /* ═══════════ 4. 排版与可读性 ═══════════ */

  {
    /* 档案 slug 不能出现在可见文本里。
     * 踩过的坑：单独跑 report.mjs 不带 --profile 时，抬头退到 data.scene，
     * 那是 profile 文件名（hotpot-small），客户看到的是机器标识。
     *
     * 判据用「精确集合」而不是「像 slug 的形状」——后者会把
     * render-static-map.mjs、run-site.mjs 这类**工具文件名**也当泄漏，
     * 而它们在「数据来源」里属于合法溯源信息。
     * slugSet 由调用方从 profiles/ 目录文件名构造传入。
     */
    const bodyTxt = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
    // slug 只在「像标识符的独立词」时才算泄漏；长度 ≥4 且全小写、
    // 且不是常见 UI 词，避免把 var a 这种代码残留当档案名
    const slugs = Array.isArray(slugSet) ? slugSet.filter((s) => s && s.length >= 4) : []
    const hitSlugs = slugs.filter((s) => {
      const re = new RegExp(`(^|[^\\w-])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w-]|$)`)
      return re.test(bodyTxt)
    })
    if (hitSlugs.length) {
      bad('排版', `可见文本含档案 slug / 机器标识：${hitSlugs.slice(0, 6).join(', ')}`)
    } else {
      pass('排版', slugs.length
        ? `可见文本无档案 slug 泄漏（比对 ${slugs.length} 个档案名）`
        : '可见文本无档案 slug 泄漏（未提供档案名集合，跳过精确比对）')
    }
  }

  {
    /* 表格底线：每张表都必须有闭合的下边界。
     * 踩过的坑：看板曾把末行 border-bottom 设成 0 想做「收口」，
     * 但表本身没有外框，末行线一去整张表看着像被切断。
     * 判据：看板 CSS 不得有「末行去边框」，且 tbody 末行必须有下边框。
     */
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const dashCss = styles.find((x) => x.includes('#view-dash')) ?? ''
    const killLast = [...dashCss.matchAll(/tr:last-child\s*(?:td|th)\s*\{[^}]*border-bottom\s*:\s*0[^}]*\}/g)]
    const keepLast = /tbody\s+tr:last-child\s+(?:td|th)\s*\{[^}]*border-bottom\s*:\s*1px/.test(dashCss)
    if (killLast.length) {
      bad('排版', `看板表格末行去掉了下边框 ${killLast.length} 处（表格看起来缺底线）`)
    } else if (!keepLast) {
      warn('排版', '看板 CSS 没有显式保留末行下边框，表格底部边界可能不完整')
    } else {
      pass('排版', '看板表格末行保留了下边框（表格有闭合底线）')
    }
  }

  {
    // 重复 id
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    const dup = ids.filter((v, i) => ids.indexOf(v) !== i)
    const uniqDup = [...new Set(dup)]
    if (uniqDup.length) bad('排版', `重复 id ${uniqDup.length} 个：${uniqDup.slice(0, 5).join(', ')}`)
    else pass('排版', `id 唯一（${ids.length} 个）`)
  }

  {
    // 看板可见文本里的英文单词（技术键名泄漏）
    // 必须先剥掉 script / style —— 它们的注释和类名里会有 WorldPop、var、function
    // 这类正常英文，计进去是误报，不是「可见文本」。
    const txt = dashHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
    // WorldPop 是数据源专有名词（人口栅格权威来源），出现在声明里是应有的溯源信息，
    // 不是引擎技术键名泄漏 —— 归入白名单。
    // soho / sky / huntun 等是门店名与地址里的固有拼音词（望京SOHO、丽影广场），
    // excel / docx 是调研来源文件名后缀，都属正常内容，不是技术键名。
    /* 店名、品牌名里本来就会有英文（EEOO / PRO / Come / Grand / SOHO…）。
       这些不是技术键名泄漏，是客户的真实信息，不能报。
       判据：把「内圈竞品名称」「品牌名」「地址」里出现过的英文词
       收集成动态白名单 —— 名字是数据的一部分，不该被当成 bug。 */
    const nameAll = []
    // 内圈竞品 / 最近竞品（nearest 是单独字段，不在 top 里）
    for (const t of (probe.rings ?? [])) {
      for (const x of (t.top ?? [])) if (x.name) nameAll.push(String(x.name))
      for (const x of (t.nearest ?? [])) if (x.name) nameAll.push(String(x.name))
    }
    // 去重后的最近竞品（「最近 552 m（口留香(世界财富大厦WWT店)）」就在这里）
    if (probe.dedupe?.nearest?.name) nameAll.push(String(probe.dedupe.nearest.name))
    for (const b of (probe.dedupe?.brands ?? [])) if (b.brand) nameAll.push(String(b.brand))
    for (const p of (probe.pois ?? [])) if (p.name) nameAll.push(String(p.name))
    if (probe.address) nameAll.push(String(probe.address))
    if (probe.center_poi_name) nameAll.push(String(probe.center_poi_name))

    const nameWords = new Set()
    for (const s of nameAll) {
      for (const m of s.matchAll(/[A-Za-z]{2,}/g)) nameWords.add(m[0].toLowerCase())
    }

    const ALLOW = new Set([
      'gcj', 'valhalla', 'roi', 'poi', 'km', 'kg', 'csv', 'html', 'md', 'api', 'url', 'id',
      'min', 'max', 'auto', 'worldpop',
      'soho', 'sky', 'huntun', 'excel', 'docx', 'xlsx', 'yuecai', 'reganmian', 'xiaolongbao',
      'grand', // 店名里的英文（如「昌小馆·Grand」），不是技术键名
      'cbd', // 中央商务区，业务通用缩写，出现在台账来源说明里
      'ccfa', // 中国连锁经营协会英文缩写，基准来源里会出现
      ...nameWords,
    ])
    /* 只认「独立的英文单词」，不认被中文或标点夹住的子串。
       \b 在这里不可靠：JS 的 \b 以 [A-Za-z0-9_] 为单词字符，中文不算，
       所以「瑞幸luckin」里的 luckin 会被 \b 正确识别，但
       「占比 pro」这种被空格隔开的又会误报成泄漏。
       判据收紧：前后都必须是非字母（空格/标点/中文/数字/行首行尾），
       且整串长度 ≥3，并排除已知的专有名词白名单。 */
    const words = [...txt.matchAll(/(^|[^A-Za-z])([A-Za-z]{3,})(?=[^A-Za-z]|$)/g)]
      .map((m) => m[2].toLowerCase())
    const uniq = [...new Set(words)]
    const leaked = uniq.filter((w) => !ALLOW.has(w))
    if (leaked.length) warn('排版', `看板可见文本含英文词：${leaked.slice(0, 8).join(', ')}`)
    else pass('排版', '看板可见文本无英文键名泄漏')
  }

  {
    // 单位缺失：副标题里有裸数字却不带单位。
    // 排除算式说明（含 ×÷−+＝ 的，如「净利 × 12 ÷ 初始投入」是讲算法不是数值）。
    const subs = [...dashHtml.matchAll(/<div class="sub">([\s\S]*?)<\/div>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
    const noUnit = subs.filter((s) => /\d/.test(s)
      && !/[元个%月万㎡人m次家天年分]/.test(s)
      && !/[×÷−+＝=]/.test(s))
    if (noUnit.length) warn('排版', `副标题缺单位 ${noUnit.length} 处：${noUnit.slice(0, 3).join(' / ')}`)
    else pass('排版', '副标题均有单位或为算式说明')
  }

  {
    // CSS 类定义缺失（用了 class 但样式表里没有）
    // 豁免：靠内联样式或语义标记、本就不需要 CSS 规则的那些
    const EXEMPT = new Set([
      'dash-disclaimer', 'disclaimer',   // 纯内联样式 + details 语义
      'c-rk', 'c-nm', 'c-pc', 'c-val', 'c-rank', // colgroup 列标记，无样式
      'dt-name',                          // 只用于内联上色
      'poi',                              // SVG 内由属性上色
    ])
    const styleText = (html.match(/<style[\s\S]*?<\/style>/gi) || []).join('\n')
    const used = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)))
    const missing = []
    for (const c of used) {
      if (!c || c.startsWith('tt') || EXEMPT.has(c)) continue // tooltip 类由 JS 生成
      const esc = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (!new RegExp(`\\.${esc}(?![\\w-])`).test(styleText)) missing.push(c)
    }
    if (missing.length) warn('排版', `class 无对应样式 ${missing.length} 个：${missing.slice(0, 6).join(', ')}`)
    else pass('排版', `所用 class 均有样式定义（${used.size} 个）`)
  }

  {
    /* 卡片内文字溢出风险：超长无断点字符串（>40 字符且不含空格）。
     * 必须剥掉内联第三方库（echarts.min.js 里有成片的无空格长串），
     * 否则全是误报。 */
    const visible = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    const cells = [...visible.matchAll(/>([^<]{42,})</g)].map((m) => m[1].trim())
    const longNoBreak = cells.filter((s) => !/\s/.test(s) && /^[\x20-\x7E]+$/.test(s) && s.length > 60)
    if (longNoBreak.length) warn('排版', `超长无断点英文串 ${longNoBreak.length} 处（可能溢出）`)
    else pass('排版', '无超长无断点字符串')
  }

  /* ═══════════ 5. 内容自洽 ═══════════ */

  {
    // 收入分配百分比合计
    const legend = dashHtml.match(/<div class="legend">([\s\S]*?)<\/div>/)
    if (legend) {
      const pcts = [...legend[1].matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]))
      if (pcts.length > 1) {
        const sum = pcts.reduce((a, b) => a + b, 0)
        if (Math.abs(sum - 100) > 1.5) {
          bad('自洽', `收入分配百分比合计 ${sum.toFixed(2)}%，应为 100%`)
        } else {
          pass('自洽', `收入分配合计 ${sum.toFixed(2)}%（${pcts.length} 项）`)
        }
      }
    }
  }

  {
    /* 面积链恒等：套内 = 建筑 × 实用率；营业 = 套内 − 后厨。
     *
     * ⚠️ 引擎用 -1 当「该值不存在」的哨兵（capacity_mode=none 的业态没有
     * 座位与后厨概念，seats / kitchen_area / avg_ticket 都是 -1）。
     * 直接把 -1 代入公式会算出「30 − (−1) = 31」，误判成数据错误 ——
     * 实测踩过。所以先把哨兵值剔除，只剩真实数值才校验恒等式。
     */
    const A = Number(sm.area_sqm)
    const U = Number(sm.util_rate)
    const I = Number(sm.indoor_area_sqm)
    const K = Number(sm.kitchen_area_sqm)
    const O = Number(sm.operating_area_sqm)
    const real = (v) => Number.isFinite(v) && v > 0
    // 只有参与链的四个量都是真实正值才校验
    if (real(A) && real(U) && real(I) && real(O)) {
      const e1 = Math.abs(A * U - I)
      // 后厨缺失（-1 或 0）时，营业面积应等于套内面积，不是「套内 − (−1)」
      let e2
      if (real(K)) {
        e2 = Math.abs(I - K - O)
      } else {
        e2 = Math.abs(I - O)
      }
      if (e1 > 0.05) {
        bad('自洽', `套内 ${I} ≠ 建筑 ${A} × 实用率 ${U} = ${(A * U).toFixed(2)}`)
      } else if (e2 > 0.05) {
        bad('自洽', real(K)
          ? `营业 ${O} ≠ 套内 ${I} − 后厨 ${K} = ${(I - K).toFixed(2)}`
          : `营业 ${O} ≠ 套内 ${I}（该业态无后厨）`)
      } else {
        pass('自洽', real(K)
          ? '面积链恒等成立（建筑×实用率=套内，套内−后厨=营业）'
          : '面积链恒等成立（建筑×实用率=套内，无后厨时营业=套内）')
      }
    }
  }

  {
    /* 净利恒等式：
     *   毛利 = 营收 × 毛利率
     *   现金净流 = 毛利 − 税 − 租金 − 人力 − 其他固定
     *   净利 = 现金净流 − 摊销（投入 ÷ 摊销月）
     * 早期版本我写成「营收 − 固定 − 税 − 摊销」，漏了毛利率那一步，
     * 于是把正确结果误判成差异 —— 检查自己的公式也要对。
     */
    const led = {}
    for (const r of (fin.assumption_ledger ?? [])) {
      const v = Number(r.value)
      if (Number.isFinite(v)) led[r.item] = v
    }
    const rev = Number(base.revenue)
    const np = Number(base.net_profit)
    const need = [rev, np, led.monthly_rent, led.monthly_labor, led.monthly_other_fixed,
      led.tax_rate, led.gross_margin, led.initial_investment, led.amortization_months]
    if (need.every(Number.isFinite)) {
      const gross = rev * led.gross_margin
      const tax = rev * led.tax_rate
      const fixed = led.monthly_rent + led.monthly_labor + led.monthly_other_fixed
      const amort = led.initial_investment / led.amortization_months
      const cash = gross - tax - fixed
      const calc = cash - amort
      const diff = Math.abs(calc - np)
      if (diff / Math.max(Math.abs(np), 1) < 0.01) {
        pass('自洽', `净利 ${np.toFixed(2)} = 毛利${gross.toFixed(0)} − 税${tax.toFixed(0)} − 固定${fixed.toFixed(0)} − 摊销${amort.toFixed(2)}`)
      } else {
        bad('自洽', `净利 ${np} 应等于 ${calc.toFixed(2)}（毛利−税−固定−摊销），差 ${diff.toFixed(2)}`)
      }
      // 现金净流同式（不减摊销）
      const cf = Number(base.monthly_cash_flow)
      if (Number.isFinite(cf) && Math.abs(cash - cf) / Math.max(Math.abs(cf), 1) > 0.01) {
        bad('自洽', `现金净流 ${cf} 应等于 ${cash.toFixed(2)}（毛利−税−固定）`)
      } else if (Number.isFinite(cf)) {
        pass('自洽', `现金净流 ${cf.toFixed(2)} = 毛利−税−固定`)
      }
    }
  }

  {
    // 回本 = 投入 ÷ 净利
    const inv = (fin.assumption_ledger ?? []).find((r) => r.item === 'initial_investment')
    const invV = Number(inv?.value)
    const np = Number(base.net_profit)
    const pb = Number(base.accounting_payback_months)
    if (Number.isFinite(invV) && Number.isFinite(np) && np > 0 && Number.isFinite(pb) && pb > 0) {
      const calc = invV / np
      /* 容差按「报告显示的精度」定，不用相对百分比。
         引擎把回本四舍五入到 1 位小数后存进 probe（可能再取整成整数），
         所以 pb=1 而 calc=1.047 时相对差 4.7% —— 其实是同一个数。
         判据：差值的绝对值 ≤ 0.15 个月，或相对差 ≤ 2%（两者取宽）。 */
      const absDiff = Math.abs(calc - pb)
      const relDiff = absDiff / pb
      if (absDiff > 0.15 && relDiff > 0.02) {
        bad('自洽', `会计回本 ${pb} 月 ≠ 投入 ${invV} ÷ 净利 ${np} = ${calc.toFixed(2)} 月`)
      } else {
        pass('自洽', `会计回本 ${pb} 月 = 投入÷净利 ${calc.toFixed(2)} 月`)
      }
    } else if (Number.isFinite(np) && np <= 0 && Number.isFinite(pb) && pb > 0) {
      bad('自洽', `净利为负 ${np} 却给出正回本 ${pb} 月`)
    }
  }

  return { problems, warns, passes }
}

/* ═══════════ 自检：验证检查器自身的判定 ═══════════ */

/** 读出 profiles/ 下的档案文件名（不含 .json）——slug 泄漏比对的基准集合 */
function loadProfileSlugs() {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'profiles')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
}

/** 造一个自洽的最小 probe（净利恒等式 / 面积链 / 回本都成立） */
function fixtureProbe() {
  // 净利恒等式：营收240000×0.6=144000 毛利；税 240000×0.045=10800；
  // 固定 20000+30000+8000=58000 → 现金 75200；摊销 240000÷60=4000 → 净利 71200
  // 回本：240000 ÷ 71200 = 3.37 月
  return {
    center: { lat: 23.124734, lng: 113.244246 },
    address: '测试地址',
    scene: { label: '测试业态', pattern: '餐饮' },
    dedupe: { raw: 10, effective: 8, dropped: 1, merged: 1, same_type_count: 3, other_type_count: 5, segments: [], brands: [], nearest: { name: '甲饭店', distance_m: 120 } },
    coverage: { amap: 90, tencent: 100 },
    transit: { nearest_metro_name: '测试站', nearest_metro_m: 250 },
    pois: [
      { name: '甲饭店', lat: 23.1255, lng: 113.2455, same_type: true, category: '餐饮服务;中餐厅' },
      { name: '乙便利店', lat: 23.1235, lng: 113.2425, same_type: false, category: '购物服务;便利店' },
    ],
    rings: [{
      label: '内圈·步行10分', inside: 8,
      top: [{ name: '甲饭店', share_pct: 12.5 }, { name: '乙饭店', share_pct: 9 }, { name: '丙饭店', share_pct: 9 }],
      nearest: [{ name: '甲饭店', distance_m: 80 }], distance_bands: [], source: 'estimate',
    }],
    demand: { poi_counts: { residential: 20, office: 10 }, demand_score: { score: 50, detail: {} } },
    population: { rings: {} },
    data_quality: { verdict: 'ok', source_mode: 'dual' },
    // 必须给 matched_format 与 compares，否则行业对标段渲染成「未匹配到基准行」，
    // 基准来源分层块（含 J/K 自检要替换的字符串）就不会出现。
    benchmark: {
      matched: true,
      matched_format: '面馆/粉面',   // 映射表里有 → 走 anchored=true 分支
      sample_size: 20,
      payback_median: 16,
      compares: [
        { item: '建筑面积', ours: 100, benchmark: 60, unit: '㎡', deviation_pct: 66.7 },
        { item: '初始投资', ours: 35, benchmark: 30, unit: '万元', deviation_pct: 16.7 },
      ],
    },
    finance: {
      formula_version: 'fin-v4',
      per_scenario: {
        base: {
          revenue: 240000, net_profit: 71200, monthly_cash_flow: 75200, roi: 0.3,
          breakeven_revenue_daily: 5000, accounting_payback_months: 3.37,
          payback_static_months: 3.19, max_rent_breakeven: 50000, max_rent_target: 40000,
          max_rent_ratio: 0.16,
        },
      },
      space_model: {
        capacity_mode: 'seat_turnover', area_sqm: 100, util_rate: 0.8, indoor_area_sqm: 80,
        kitchen_area_sqm: 20, operating_area_sqm: 60, seats: 30, avg_ticket: 60,
        daily_customers: 130, turnover_per_day: 4.3, normal_turnover_per_day: 3,
        turnover_cap_per_day: 5, utilization_pct: 70, available: true,
      },
      assumption_ledger: [
        { item: 'monthly_rent', value: '20000', source: 'x' },
        { item: 'monthly_labor', value: '30000', source: 'x' },
        { item: 'monthly_other_fixed', value: '8000', source: 'x' },
        { item: 'initial_investment', value: '240000', source: 'x' },
        { item: 'tax_rate', value: '0.045', source: 'x' },
        { item: 'amortization_months', value: '60', source: 'x' },
        { item: 'gross_margin', value: '0.6', source: 'x' },
        { item: 'daily_revenue', value: '8000', source: 'x' },
      ],
      ratio_checks: [],
      sensitivity: [],
      space_sensitivity: [],
      recommendation: {
        current_rent: 20000, target_rent: 30000, ceiling_rent: 40000,
        current_rent_ratio: 0.16, rent_ratio_healthy_max: 0.12, rent_ratio_warning_max: 0.18,
        gap_to_target: 1, gap_to_ceiling: 1, rent_ratio_hint: 'hint',
      },
      rent_ceiling: {
        current_rent: 20000, rent_ceiling_breakeven: 40000, rent_ceiling_at_target: 30000,
        above_ceiling_at_target: 0, above_ceiling_at_breakeven: 0, scenario: 'base',
        target_payback_months: 24,
      },
      lease_model: {
        term_years: 5, rent_escalation_pct: 0.03, renovation_cycle_years: 5,
        renovation_cost: 60000, required_term_years: 4, suggested_target_payback_months: 24,
        payback_month: 12, payback_year: 1, verdict: 'healthy',
        yearly: [],
      },
      catchment_code: 'L3', catchment_label: '中等',
      scenario_factors: {
        base: { revenue: 1, cost: 1 },
        pessimistic: { revenue: 0.85, cost: 1.05 },
        optimistic: { revenue: 1.15, cost: 0.97 },
      },
    },
  }
}

async function selfTest() {
  const { buildReport } = await import('./report.mjs')
  const slugSet = loadProfileSlugs()
  const cases = []
  const check = (label, ok, detail) => {
    cases.push({ label, ok, detail })
    console.log(`  ${ok ? '✅' : '❌'} ${label}${!ok && detail ? ' —— ' + detail : ''}`)
  }

  // ── A：正常 fixture
  {
    const probe = fixtureProbe()
    const { html } = buildReport(JSON.parse(JSON.stringify(probe)), { name: '测试业态' })
    const r = auditDashboard(html, probe, slugSet)
    check('A 正常 fixture 无 ❌ 级问题', r.problems.length === 0,
      r.problems.map((p) => `${p.scope}: ${p.msg}`).join(' | '))
    check('A 正常 fixture 抓到 KPI 一致', r.passes.some((p) => p.msg.includes('KPI 与 probe 一致')))
    // 记录 html 供 B 用
    selfTest._html = html
  }

  // ── B：篡改看板 KPI 数字（html 与 probe 不一致）→ 必须报 ❌
  {
    const probe = fixtureProbe()
    const html = selfTest._html.replace(
      /<div class="lab">月营业额（基准档）<\/div>\s*<div class="num">[^<]+/,
      '<div class="lab">月营业额（基准档）</div>\n    <div class="num">1')
    const r = auditDashboard(html, probe, slugSet)
    check('B 篡改看板营业额 → 抓出 KPI 不一致',
      r.problems.some((p) => p.msg.includes('KPI「月营业额」')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  // ── C：面积全空 → 应走结论式提示分支，不报 ❌
  {
    const probe = fixtureProbe()
    Object.assign(probe.finance.space_model, {
      area_sqm: 0, util_rate: null, indoor_area_sqm: null,
      kitchen_area_sqm: 0, operating_area_sqm: 0, seats: -1, available: false,
    })
    const { html } = buildReport(JSON.parse(JSON.stringify(probe)), { name: '测试业态' })
    const r = auditDashboard(html, probe, slugSet)
    check('C 面积全空 → 结论式提示（不渲染 0 值链条）',
      r.passes.some((p) => p.msg.includes('已给结论式提示')) && r.problems.length === 0,
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── D：档案 slug 出现在抬头 → 必须报 ❌
   * 这条防的是「单独跑 report.mjs 不带 --profile，抬头印出 hotpot-small」。
   * 构造：正常 fixture 的抬头里，把业态名换成真实档案 slug。 */
  {
    const probe = fixtureProbe()
    const target = slugSet[0] ?? 'hotpot-small'
    const html = selfTest._html.replace(
      /<div class="sw-brand">[\s\S]*?<\/div>/,
      `<div class="sw-brand">选址报告<small>测试地址 · ${target}</small></div>`)
    const r = auditDashboard(html, probe, slugSet)
    check('D 抬头出现档案 slug → 抓出机器标识泄漏',
      r.problems.some((p) => p.msg.includes('档案 slug')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── E：看板 CSS 把末行边框去掉 → 必须报 ❌
   * 这条防的是「表格底线消失」——曾把样式写成末行 border-bottom 设 0，
   * 表本身又没有外框，结果每张表看着像被切断。 */
  {
    const probe = fixtureProbe()
    const html = selfTest._html.replace(
      /#view-dash tbody tr:last-child td\{[^}]*\}/,
      '#view-dash tr:last-child td{border-bottom:0}')
    const r = auditDashboard(html, probe, slugSet)
    check('E 看板末行去边框 → 抓出表格缺底线',
      r.problems.some((p) => p.msg.includes('下边框') || p.msg.includes('缺底线')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── F：图表配置里塞回箭头函数 → 必须报 ❌
   * 这条防的是「微信里图表全空白」的复发。历史上配置里带箭头函数 +
   * 可选链，微信 X5 内核整块语法错误，视图切换和图表一起失效。 */
  {
    const probe = fixtureProbe()
    const html = selfTest._html.replace(
      /(var CHART_OPTIONS=)/,
      '$1[{"id":"x","option":{"tooltip":{"formatter":{"__fn":"(p) => p.value"}}}}]||')
    const r = auditDashboard(html, probe, slugSet)
    check('F 图表配置含函数痕迹 → 抓出微信不兼容',
      r.problems.some((p) => p.scope === '图表' || p.msg.includes('函数')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── G：自有脚本里塞回可选链 → 必须报 ❌ */
  {
    const probe = fixtureProbe()
    // 注入到已有的 <script> 后面：selfTest._html 是 buildReport 的产物，
    // 经过 attachDashboard 切分后没有 </body>，直接 replace('</body>') 会静默不生效。
    const html = selfTest._html.replace(
      /(<script>)/,
      '<script>var zzObj={};var zzRes=zzObj?.deep ?? 1;</script>$1')
    check('G 该用例确实注入了脚本', html !== selfTest._html)
    const r = auditDashboard(html, probe, slugSet)
    check('G 脚本含 ?. / ?? → 抓出微信不兼容',
      r.problems.some((p) => p.msg.includes('非 ES5')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── H：导航指向不存在的区块 → 必须报 ❌ */
  {
    const probe = fixtureProbe()
    const html = selfTest._html.replace(
      /(<a href="#s-dash-kpi")/,
      '<a href="#s-dash-nope">幽灵</a>$1')
    const r = auditDashboard(html, probe, slugSet)
    check('H 导航指向不存在的区块 → 抓出断链',
      r.problems.some((p) => p.msg.includes('导航指向不存在')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── I：塞一个空态区块 → 必须报 ⚠️ */
  {
    const probe = fixtureProbe()
    const html = selfTest._html.replace(
      '</div>\n\n<div class="dnav">',
      '<section id="s-dash-empty"><div class="card">'
      + '<div class="mut">本次报告没有产出空间侧敏感度（该字段由较新版本引擎给出）。</div>'
      + '</div></section></div>\n\n<div class="dnav">')
    check('I 该用例确实注入了空态区块', html !== selfTest._html)
    const r = auditDashboard(html, probe, slugSet)
    check('I 整段空态 → 抓出空壳区块',
      r.warns.some((w) => w.msg.includes('空态区块')),
      r.warns.map((w) => w.msg).join(' | '))
  }

  /* ── J：缺「基准来源」列 → 必须报 ❌
     这几条检查都只做正则匹配，不需要真的渲染一份报告。
     直接在 A 的产物上做字符串替换即可（若 fixture 没有 bench 段，
     就把替换目标换成 tierBlock 的标题，同样能验证检查逻辑是否生效）。 */
  {
    const probe = fixtureProbe()
    const base = selfTest._html
    // 找任一可替换的 bench 段标识
    const html = base.replace(/基准来源/g, '来源')
    check('J 该用例确实改掉了列名',
      html !== base && base.includes('基准来源'),
      `base 含「基准来源」: ${base.includes('基准来源')}`)
    const r = auditDashboard(html, probe, slugSet)
    check('J 缺基准来源列 → 抓出',
      r.problems.some((p) => p.msg.includes('基准来源')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  /* ── K：基准不可靠但偏离未标「不可用」→ 必须报 ❌
     把判定行换成「⛔ 基准不可靠」，同时抹掉「不可用」。 */
  {
    const probe = fixtureProbe()
    const base = selfTest._html
    let html = base.replace(/<td>(✅|⚠️)\s*(外部锚点验证|仅内部自洽|量级可疑)[^<]*<\/td>/g,
      '<td>⛔ 基准不可靠</td>')
    const injected = html !== base
    html = html.replace(/不可用/g, '—')
    const stripped = html !== base
    check('K 该用例确实注入了不可靠判定并抹掉不可用',
      injected || stripped,
      `injected=${injected} stripped=${stripped}`)
    const r = auditDashboard(html, probe, slugSet)
    check('K 不可靠但未标不可用 → 抓出',
      r.problems.some((p) => p.msg.includes('未标')),
      r.problems.map((p) => p.msg).join(' | '))
  }

  const fail = cases.filter((c) => !c.ok).length
  console.log(`\n自检 ${cases.length} 项｜通过 ${cases.length - fail}｜失败 ${fail}`)
  process.exit(fail > 0 ? 1 : 0)
}

/* ═══════════ CLI ═══════════ */

const _self = fileURLToPath(import.meta.url)
const _argv1 = process.argv[1] ? resolve(process.argv[1]) : ''
const invokedDirectly = _argv1 !== '' && (_self.toLowerCase() === _argv1.toLowerCase())

if (invokedDirectly) {
  if (process.argv.includes('--self-test')) {
    await selfTest()
  } else {
    const dir = process.argv[2]
    if (!dir) {
      console.error('用法：node tools/audit-dashboard.mjs <输出目录>  |  --self-test')
      process.exit(2)
    }

    const htmlPath = (() => {
      const b = basename(dir)
      const cand = join(dir, `${b}.html`)
      if (existsSync(cand)) return cand
      const any = readdirSync(dir).find((f) => f.endsWith('.html') && f !== 'map.html' && !f.includes('probe'))
      return any ? join(dir, any) : null
    })()
    const probePath = join(dir, 'probe.json')

    if (!htmlPath) {
      console.error(`目录里找不到报告 HTML：${dir}`)
      process.exit(2)
    }
    if (!existsSync(probePath)) {
      console.error(`目录里找不到 probe.json：${probePath}`)
      process.exit(2)
    }

    const html = readFileSync(htmlPath, 'utf8')
    const probe = JSON.parse(readFileSync(probePath, 'utf8'))
    const { problems, warns, passes } = auditDashboard(html, probe, loadProfileSlugs())

    const total = passes.length + warns.length + problems.length
    console.log('看板与报告审查')
    console.log(`  报告 ${htmlPath}`)
    console.log(`  数据 ${probePath}`)
    console.log(`  检查 ${total} 项｜✅ ${passes.length}｜⚠️ ${warns.length}｜❌ ${problems.length}`)
    console.log('')

    if (problems.length) {
      console.log('❌ 必须修：')
      for (const p of problems) console.log(`  [${p.scope}] ${p.msg}`)
      console.log('')
    }
    if (warns.length) {
      console.log('⚠️ 建议看：')
      for (const w of warns) console.log(`  [${w.scope}] ${w.msg}`)
      console.log('')
    }
    if (passes.length) {
      console.log('✅ 通过：')
      for (const p of passes) console.log(`  [${p.scope}] ${p.msg}`)
    }

    process.exit(problems.length > 0 ? 1 : 0)
  }
}
