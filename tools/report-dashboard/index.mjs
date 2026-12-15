/**
 * report-dashboard/index.mjs —— 看板视图入口（汇总各区块 + 视图切换挂载）
 *
 * 为什么单独一个模块：
 *   正文 report.mjs 走的是「逐章 Markdown 式」排版，适合细读与打印；
 *   看板是「先看结论、再下钻」的扫读形态（KPI 卡 + 图 + 表）。
 *   两者用的是同一份 probe.json，渲染层不做任何再计算。
 *
 * 硬约束（与正文一致）：
 *   · 不引任何外链（CDN 字体/脚本一律不用）—— ECharts 库全文内联
 *   · 不出现裁决词（能开/不能开/建议签约/不推荐/达标），连否定式也不写
 *   · 数字口径与正文一致：四舍五入到 2 位（roundHalfUp），千分位
 *   · 免责声明原样出现，供 check-dual-render 双侧比对
 *
 * 图表：ECharts 5.5.1（1006.7 KB，全文内联在 tools/vendor/echarts.min.js）。
 * 为什么内联而不走 CDN：报告必须离线可打开，断网不能白屏。
 * 代价是报告从 568 KB 涨到约 1.6 MB —— 换离线可用 + 13 个真图表。
 *
 * 结构：本目录按区块拆文件（kpi / scen / mix / rent / map / spacesens /
 * demand / space / bench / src），本文件只做汇总与挂载。
 * （参数敏感度只在完整报告里，看板不再重复展示；sens.mjs 已随之删除。）
 */
import { readFileSync } from 'node:fs'
import { formatDisplayName } from '../report-labels.mjs'
import { DASH_CSS } from './css.mjs'
import { buildModel } from './model.mjs'
import { createChartContext } from './charts.mjs'
import { renderKpi } from './kpi.mjs'
import { renderScen } from './scen.mjs'
import { renderMix } from './mix.mjs'
import { renderRent } from './rent.mjs'
import { renderMap } from './map.mjs'
import { renderSpaceSens } from './spacesens.mjs'
import { renderDemand } from './demand.mjs'
import { renderSpace } from './space.mjs'
import { renderBench } from './bench.mjs'
import { renderPayback } from './payback.mjs'
import { renderSrc, buildDisclaimerBlock } from './src.mjs'

export { DASH_CSS }

/**
 * 数据源模式的中文名。
 * `source_mode` 是引擎内部枚举（dual / single / tencent / amap），
 * 直接印出来客户看到的是英文单词（实测「数据源 single」）。
 */
function sourceModeLabel(mode) {
  const key = String(mode ?? '').trim()
  if (!key) return '—'
  const MAP = {
    dual: '高德 + 腾讯 双源',
    single: '单源（高德）',
    amap: '单源（高德）',
    tencent: '单源（腾讯）',
  }
  return MAP[key] ?? key
}

/**
 * 内联 ECharts 库源码（1006.7 KB）。
 *
 * 为什么读文件而不是 import：echarts.min.js 是 UMD 浏览器包，
 * 在 Node 里 import 会先执行它（找不到 window 直接抛错）。
 * 这里只当**文本**读进来塞进 <script>，由浏览器执行。
 *
 * 懒加载 + 缓存：只在真正生成看板时读一次，避免模块顶层就吃 1 MB 磁盘 IO。
 * 找不到文件时返回空串并给出降级提示 —— 图表区会显示占位文字，
 * 报告本身仍然可用（不因缺库整份失败）。
 */
let _echartsCache = null
function echartsSource() {
  if (_echartsCache !== null) return _echartsCache
  try {
    const p = new URL('../vendor/echarts.min.js', import.meta.url)
    _echartsCache = readFileSync(p, 'utf8')
  } catch (error) {
    console.warn(`⚠️ 未找到 tools/vendor/echarts.min.js（${error.message}），看板图表将不可用`)
    _echartsCache = ''
  }
  return _echartsCache
}

/**
 * 生成看板视图（返回 HTML 片段，不含 <html>/<body>）。
 * helpers = { esc, num, n2, scenLabel, roundHalfUp, disclaimerLines }
 *
 * 返回值额外带 charts（图表容器 id + ECharts 配置），由 attachDashboard
 * 序列化进挂载脚本。这样才能把「渲染」与「浏览器初始化」分开：
 * 服务端只产出配置对象，页面加载后再交给 echarts.init。
 */
export function buildDashboard(data, profile, helpers) {
  const m = buildModel(data, profile, helpers)
  const h = helpers
  const { esc, num } = helpers
  // 图表上下文：各区块通过 ctx.slot() 注册容器与配置
  const ctx = createChartContext('dch')


  const dq = m.dq
  const disclaimerBlock = buildDisclaimerBlock(helpers.disclaimerLines, esc)

  /* 先渲染各区块，再据「实际产出了哪些 section」生成导航。
     这样空态区块（如流量驱动业态永远没有「空间侧敏感度」）既不出现在
     页面里，也不在导航里留一个点了没内容的链接。

     导航项从 11 个减到 10 个：**空间敏感度只有在真的产出数据时**才单独占
     一项；没数据时它整段不渲染，也不占导航 —— 但「空间容量」这一项始终在，
     所以用户不会丢了空间相关的入口。 */
  const spaceSensHtml = renderSpaceSens(m, h, ctx)
  const hasSpaceSens = String(spaceSensHtml).trim().length > 0

  const sections = [
    ['s-dash-kpi', '经营概览', renderKpi(m, h)],
    ['s-dash-map', '地图与竞品', renderMap(m, h, ctx)],
    ['s-dash-scen', '三档情景', renderScen(m, h, ctx)],
    ['s-dash-mix', '收入分配', renderMix(m, h, ctx)],
    ['s-dash-rent', '租金红线', renderRent(m, h, ctx)],
    // 参数敏感度只保留在完整报告里（v2026-12-16 用户要求：看板不重复展示）
    // 只有真有数据时才给导航项；没数据时区块本身也不渲染
    ['s-dash-spacesens', '空间敏感度', spaceSensHtml, { noNav: !hasSpaceSens }],
    ['s-dash-demand', '需求侧', renderDemand(m, h, ctx)],
    ['s-dash-space', '空间容量', renderSpace(m, h)],
    ['s-dash-bench', '行业对标', renderBench(m, h, ctx)],
    ['s-dash-payback', '回本口径', renderPayback(m, h, ctx)],
    ['s-dash-src', '数据来源', renderSrc(m, h)],
  ]

  // 导航：只要「区块真的渲染出了内容」且没被标记 noNav
  const nav = sections
    .filter(([, , html, opt]) => !opt?.noNav && String(html).trim().length > 0)
    .map(([id, title]) => [id, title])

  const bodyHtml = sections.map(([, , html]) => html).join('\n\n')

  const body = `<div class="dhead"><div class="dhead-in">
  <div class="dbrand"><b>选址数据看板</b><span>${esc(m.addr)} · ${esc(m.fmtName)}</span></div>
  <nav>${nav.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
</div></div>

<div class="dwrap">
  <div class="dlead">
    <div class="it"><span>点位</span><span>${esc(m.addr)}</span></div>
    <div class="it"><span>业态</span><span>${esc(m.fmtName)}</span></div>
    <div class="it"><span>建筑面积</span><span>${num(m.sm.area_sqm)} ㎡</span></div>
    <div class="it"><span>产能模型</span><span>${esc(m.modeLabel)}</span></div>
    <div class="it"><span>截流定级</span><span>${esc(m.catchCode)} ${esc(m.catchLabel)}</span></div>
    <div class="it"><span>数据源</span><span>${esc(sourceModeLabel(dq.source_mode))}</span></div>
    <div class="it"><span>生成时间</span><span>${esc(m.nowText)}</span></div>
  </div>

  ${disclaimerBlock}

  ${bodyHtml}
</div>

<div class="dnav">
  <a href="#s-dash-kpi" title="回到顶部">↑</a>
</div>
`
  // 图表配置随 HTML 一并返回：服务端只产配置对象，浏览器里再 init
  return { html: body, charts: ctx.charts }
}

/* ────────────────────────── 挂载：把看板与正文合成一份 HTML ────────────────────────── */

/**
 * 在正文 HTML 顶部插入视图切换器，把正文包进 #view-report，看板放 #view-dash。
 * 默认显示看板（扫读优先），选择记在 localStorage，下次打开沿用。
 */
export function attachDashboard(html, data, profile, helpers) {
  const bodyOpen = html.indexOf('<body>')
  if (bodyOpen < 0) return html
  const head = html.slice(0, bodyOpen + '<body>'.length)
  const rest = html.slice(bodyOpen + '<body>'.length)
  const bodyClose = rest.lastIndexOf('</body>')
  const inner = bodyClose >= 0 ? rest.slice(0, bodyClose) : rest
  const tail = bodyClose >= 0 ? rest.slice(bodyClose) : ''

  const dashView = buildDashboard(data, profile, helpers)
  const dash = dashView.html
  /* 图表配置序列化：**不含任何函数**。
     微信 X5 内核对 new Function 与新语法支持不稳 —— 曾导致视图切换、
     图表、地图全部空白（用户实测）。现在格式化全部用声明式描述
     （fmt / labelRows / tipRows），页面侧用 ES5 解释器处理，绝不 eval。 */
  const chartJson = JSON.stringify(dashView.charts)
  const addr = helpers.esc(data.address ?? '—')
  const fmt = helpers.esc(formatDisplayName(data, profile))

  /* 顶栏是所有操作的唯一入口。两个视图共用同一套按钮位置，
     只按视图切换「哪些按钮在这一视图下有意义」：
       两个视图都有：另存为（内容随视图不同，见 __saveReport）
       只在完整报告：存为 PDF、怎么发（打印与分发的说明）
     这样切换视图时按钮不会跳位置，视觉统一。 */
  const bar = `<div id="rpt-topbar">
  <div class="sw-brand">选址报告<small>${addr} · ${fmt}</small></div>
  <div class="tb-actions">
    <button id="btn-pdf" type="button" class="tb-btn tb-report-only" onclick="window.print()">🖨 存为 PDF</button>
    <button id="btn-save" type="button" class="tb-btn" onclick="__saveReport()"
      title="把当前视图存成一份 .html 到本地">💾 另存为</button>
    <button id="btn-help" type="button" class="tb-btn tb-report-only"
      onclick="var h=document.getElementById('savehint');if(h)h.style.display=(h.style.display==='block'?'none':'block')">? 怎么发</button>
  </div>
  <div class="sw" role="tablist" aria-label="视图切换">
    <button id="tab-dash" role="tab" onclick="__setView('dash')">📊 数据看板</button>
    <button id="tab-report" role="tab" onclick="__setView('report')">📄 完整报告</button>
  </div>
</div>`

  const script = `<script>
(function(){
  var KEY='ss-report-view';
  /* 地图只内联一份（在正文里，380KB+）。看板需要看图时把那份克隆过来，
     原图仍留在正文，两处都能看，文件体积不翻倍。 */
  var mapCloned=false;
  function cloneMap(){
    if(mapCloned) return;
    var slot=document.getElementById('dash-map-slot');
    if(!slot) return;
    var src=document.querySelector('#view-report .mapinner svg')
         || document.querySelector('#view-report .staticmap svg')
         || document.querySelector('#view-report svg');
    if(!src){ slot.textContent='本次报告未内联底图'; mapCloned=true; return; }
    var c=src.cloneNode(true);
    c.setAttribute('width','100%');
    c.removeAttribute('height');
    slot.innerHTML='';
    slot.style.minHeight='0';
    slot.style.display='block';
    slot.appendChild(c);
    mapCloned=true;
    bindPoi();
  }

  /* 竞品行 ↔ 地图圆点联动。
     静态 SVG 里每个门店是 <circle class="poi" data-name="店名">，
     行上的 data-poi 与它同名。点一行：把对应圆点放大 + 描边 + 上方标名，
     其余行取消高亮。再点同一行取消。
     第 11 家起在 details 里 —— 选择器是后代匹配，展开后同样能定位。 */
  var pinned=null, labelLayer=null;
  function circlesByName(name){
    if(!mapCloned) return [];
    var slot=document.getElementById('dash-map-slot');
    if(!slot) return [];
    var all=slot.querySelectorAll('circle.poi');
    var hit=[];
    for(var i=0;i<all.length;i++){
      if(all[i].getAttribute('data-name')===name) hit.push(all[i]);
    }
    return hit;
  }
  function clearPins(){
    var slot=document.getElementById('dash-map-slot');
    if(slot){
      var all=slot.querySelectorAll('circle.poi');
      for(var i=0;i<all.length;i++){
        var c=all[i];
        // 用 hasAttribute 判断，不写「值不等于空」的三元式 —— 报告里出现字面
        // 的未定义占位串会被 test-tools-smoke 的「无未渲染模板占位」断言判失败。
        if(c.hasAttribute('data-r0')){ c.setAttribute('r',c.getAttribute('data-r0')); c.removeAttribute('data-r0'); }
        c.setAttribute('stroke','#fff');
        c.setAttribute('stroke-width', c.hasAttribute('data-w0') ? c.getAttribute('data-w0') : '0.8');
        if(c.hasAttribute('data-w0')) c.removeAttribute('data-w0');
      }
      var lb=slot.querySelector('.poi-label-layer');
      if(lb) lb.remove();
    }
    var rows=document.querySelectorAll('#dash-poi-list .poi-row');
    for(var j=0;j<rows.length;j++) rows[j].classList.remove('pin');
    var hint=document.getElementById('dash-poi-hint');
    if(hint) hint.textContent='点任一名称，地图上对应门店会放大描边并标注。';
    pinned=null;
  }
  function pinPoi(name){
    var cs=circlesByName(name);
    var hint=document.getElementById('dash-poi-hint');
    if(!cs.length){
      if(hint) hint.textContent='「'+name+'」不在当前地图可视范围内（可能在本圈层外）。';
      return;
    }
    var slot=document.getElementById('dash-map-slot');
    var svg=slot.querySelector('svg');
    for(var i=0;i<cs.length;i++){
      var c=cs[i];
      c.dataset.r0=c.getAttribute('r');
      c.dataset.w0=c.getAttribute('stroke-width')||'0.8';
      c.setAttribute('r',String(Number(c.getAttribute('r'))*2.2+3));
      c.setAttribute('stroke','#e65100');
      c.setAttribute('stroke-width','2');
    }
    // 标名：取第一个命中点，向上偏移画文字
    var first=cs[0];
    var cx=Number(first.getAttribute('cx')), cy=Number(first.getAttribute('cy'));
    var ns='http://www.w3.org/2000/svg';
    var g=document.createElementNS(ns,'g');
    g.setAttribute('class','poi-label-layer');
    g.setAttribute('pointer-events','none');
    var t=document.createElementNS(ns,'text');
    t.setAttribute('x',String(cx));
    t.setAttribute('y',String(cy-12));
    t.setAttribute('text-anchor','middle');
    t.setAttribute('font-size','11');
    t.setAttribute('font-weight','700');
    t.setAttribute('fill','#b42318');
    t.setAttribute('stroke','#fff');
    t.setAttribute('stroke-width','3');
    t.setAttribute('paint-order','stroke');
    t.textContent=name;
    g.appendChild(t);
    svg.appendChild(g);
    if(hint) hint.textContent='已定位：'+name+(cs.length>1?('（同名 '+cs.length+' 处）'):'');
  }
  function bindPoi(){
    var rows=document.querySelectorAll('#dash-poi-list .poi-row');
    for(var i=0;i<rows.length;i++){
      (function(row){
        if(row.dataset.bound) return;
        row.dataset.bound='1';
        row.addEventListener('click',function(){
          var name=row.getAttribute('data-poi');
          if(pinned===name){ clearPins(); return; }
          clearPins();
          pinPoi(name);
          pinned=name;
          row.classList.add('pin');
        });
        row.addEventListener('keydown',function(e){
          if(e.key==='Enter'||e.key===' '){ e.preventDefault(); row.click(); }
        });
      })(rows[i]);
    }
  }
  window.__dashBindPoi=bindPoi;

  /* ── ECharts 图表初始化 ──
     为什么延迟到「切到看板」才 init：图表容器在隐藏视图里尺寸为 0，
     ECharts 会按 0×0 画布渲染，切回来就是空白。
     所以首次进入看板时才初始化，并在窗口 resize 时 resize。
     已初始化的图记在 inited 里，重复切换不重建（避免动画重播）。 */
  var CHART_OPTIONS=${chartJson};
  var chartsInited=false;
  var chartInstances=[];

  /* ── 声明式格式解释器（纯 ES5，不 eval 任何字符串）──
     微信 X5 内核对 new Function / 可选链 / 空值合并支持不稳，
     曾导致整块脚本语法错误 → 视图切换、图表、地图全部空白。
     所以配置里只传「怎么格式化」的描述，格式化逻辑写死在这里。
       {fmt:['num']}                 千分位整数
       {fmt:['num',0,' 家']}          千分位 + 后缀
       {fmt:['fixed',2]}             固定小数
       {fmt:['fixed',2,' 万元']}      固定小数 + 后缀
       {fmt:['pct',1]}               百分比 1 位
       {fmt:['signedPct',1]}         带符号百分比
       {fmt:['wanShort']}            10000 以上折成「N万」
       {fmt:['text','原样文字']}      固定文案
     另有两个平行字段（都不含函数）：
       labelRows: [ ... ]            与数据等长的标签文案（按 dataIndex 取）
       tipRows:   [ ... ]            与数据等长的 tooltip 附加行（按 dataIndex 取）
  */
  function toNum(v){
    if(v===null||v===undefined) return 0;
    var n=Number(v);
    return isFinite(n)?n:0;
  }
  function comma(n){
    var s=String(Math.round(toNum(n)));
    var neg=s.charAt(0)==='-';
    if(neg) s=s.slice(1);
    s=s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg?'-':'')+s;
  }
  function applyFmt(spec, value){
    // spec 可以是「带 fmt 字段的对象」或「fmt 数组本身」。
    // 支持后者是因为 compileOption 里会 delete 掉对象的 fmt 字段，
    // 若只传对象引用，delete 之后 spec.fmt 变 undefined，格式化直接失效
    // （实测：「10.38 万元」会退化成裸的「10.38」）。
    const f = Array.isArray(spec) ? spec : (spec && spec.fmt)
    if(!f) return String(value);
    var kind=f[0];
    var arg=f[1];
    var suffix=f[2]!==undefined?f[2]:'';
    // text 类型是「固定文案」，与 value 无关；arg 必须是字符串本身
    if(kind==='text') return arg===undefined||arg===null?'':String(arg);
    var n=toNum(value);
    if(kind==='num') return comma(n)+suffix;
    if(kind==='fixed') return n.toFixed(arg===undefined?2:toNum(arg))+suffix;
    if(kind==='pct') return n.toFixed(arg===undefined?1:toNum(arg))+'%'+suffix;
    if(kind==='signedPct') return (n>0?'+':'')+n.toFixed(arg===undefined?1:toNum(arg))+'%'+suffix;
    if(kind==='wanShort') return Math.abs(n)>=10000?(n/10000).toFixed(0)+'万'+suffix:String(Math.round(n))+suffix;
    return String(value);
  }

  /* 把 option 里的 fmt / labelRows / tipRows 就地翻译成 ECharts 认的
     formatter（函数），并清掉这三个自定义字段 —— 之后才交给 setOption。

     ⚠️ 必须作用在**深拷贝**上，不能改原对象。
     曾经直接改 CHART_OPTIONS 里的 option：第一次 compileOption 就把 fmt
     删掉了，若 initCharts 被调用第二次（视图来回切、或图表在隐藏容器里
     初始化失败后重试），第二次拿到的 option 已经没有 fmt，formatter 变成
     空函数 → 图上印出原始数字（实测：租金图显示 42457.82 而不是「安全 4.25万」）。 */
  function cloneOpt(o){
    if(o===null||typeof o!=='object') return o;
    if(Array.isArray(o)){
      var a=[]; for(var i=0;i<o.length;i++) a.push(cloneOpt(o[i])); return a;
    }
    var r={}; for(var k in o){ if(Object.prototype.hasOwnProperty.call(o,k)) r[k]=cloneOpt(o[k]) }
    return r;
  }

  function compileOption(src){
    var opt=cloneOpt(src);
    if(!opt||typeof opt!=='object') return opt;

    // tooltip：trigger=axis 时展示所有系列，item 时展示单个
    if(opt.tooltip){
      var tp=opt.tooltip;
      // 先把 fmt 复制出来再 delete：tipSpec 若只持有 tp 的引用，
      // 后面 delete tp.fmt 会让 tipSpec.fmt 也变成 undefined
      // （实测导致「10.38 万元」退化成裸的「10.38」）。
      var tipSpec=tp.fmt?(Array.isArray(tp.fmt)?tp.fmt.slice():null):null;
      var rows=tp.tipRows;
      if(tipSpec||rows){
        tp.formatter=function(params){
          var arr=Array.isArray(params)?params:[params];
          if(!arr.length) return '';
          var idx=arr[0].dataIndex;
          var out=arr[0].name!==undefined&&arr[0].name!==''?'<b>'+arr[0].name+'</b>':'';
          /* 有 tipRows 时**完全接管** tooltip 内容，不再按系列逐行输出。
             为什么：trigger=axis 且多系列（如敏感度图的「起点/区间/基准」三条）
             时，逐系列会打出「起点：30937.68 / 区间：23040.27 / 基准：42457.82,3」
             这种内部数据结构的裸值 —— 读者看到的是「23040.27」这种无意义数字。

             标题行处理：类目名（arr[0].name）要不要作为粗体标题？
             看 tipRows 里是否已经提到它 —— 提到了就不再重复，
             否则会得到「人力成本 ±20%人力成本 ±20% 时…」这种叠字。 */
          if(rows&&rows[idx]!==undefined){
            var row=String(rows[idx]);
            if(!out) return row;
            // 类目名单独一行（<b>），正文另起一行 —— 直接拼会变成
            // 「租金28,000 元/月」这种贴在一起的样子。
            return row.indexOf(arr[0].name)>=0 ? row : (out+'<br/>'+row);
          }
          if(tipSpec){
            if(arr.length===1){
              out+=(out?'<br/>':'')+applyFmt(tipSpec, arr[0].value);
            }else{
              for(var i=0;i<arr.length;i++){
                out+=(out?'<br/>':'')+arr[i].marker+' '+(arr[i].seriesName||'')
                  +'：'+applyFmt(tipSpec, arr[i].value);
              }
            }
          }
          return out;
        };
      }
      delete tp.fmt;
      delete tp.tipRows;
    }

    // 系列级：label.fmt / labelRows / label.formatter
    function fixLabel(label, rows){
      if(!label) return;
      if(rows&&rows.length){
        label.formatter=function(p){
          var i=p.dataIndex;
          return rows[i]!==undefined?rows[i]:p.value;
        };
      }else if(label.fmt){
        var spec=label.fmt;
        label.formatter=function(p){ return applyFmt(spec, p.value) };
      }
      delete label.fmt;
    }

    if(opt.xAxis){
      var xs=Array.isArray(opt.xAxis)?opt.xAxis:[opt.xAxis];
      for(var xi=0;xi<xs.length;xi++){
        if(xs[xi]&&xs[xi].axisLabel&&xs[xi].axisLabel.fmt){
          var xa=xs[xi].axisLabel.fmt;
          xs[xi].axisLabel.formatter=function(v){ return applyFmt(xa,v) };
          delete xs[xi].axisLabel.fmt;
        }
      }
    }
    if(opt.yAxis){
      var ys=Array.isArray(opt.yAxis)?opt.yAxis:[opt.yAxis];
      for(var yi=0;yi<ys.length;yi++){
        if(ys[yi]&&ys[yi].axisLabel&&ys[yi].axisLabel.fmt){
          var ya=ys[yi].axisLabel.fmt;
          // 闭包捕获：用 IIFE 固定每次的 spec
          (function(spec,yl){ yl.formatter=function(v){ return applyFmt(spec,v) } })(ya, ys[yi].axisLabel);
          delete ys[yi].axisLabel.fmt;
        }
      }
    }
    if(opt.series){
      var ss=Array.isArray(opt.series)?opt.series:[opt.series];
      for(var si=0;si<ss.length;si++){
        var sr=ss[si];
        if(!sr) continue;
        fixLabel(sr.label, sr.labelRows);
        delete sr.labelRows;
        /* markLine 的 label 也可能是 fmt（固定文案，如「保本 19.1 万」）。
           注意：把它算好的字符串直接赋给 formatter 是错的 —— ECharts 的
           formatter 必须是**函数或模板字符串**，赋普通字符串会被当模板解析，
           实测渲染成字面 "null"。这里包一层无参函数。 */
        if(sr.markLine&&sr.markLine.label&&sr.markLine.label.fmt){
          var ms=sr.markLine.label;
          // 注意传的是 label 对象本身（{fmt:[...]}），不是 ms.fmt 数组 ——
          // applyFmt 约定入参是「带 fmt 字段的说明对象」，直接传数组会走
          // 兜底分支返回 String(value)，实测渲染成字面 "null"。
          var msText=applyFmt(ms, null);
          ms.formatter=function(){ return msText };
          delete ms.fmt;
        }
      }
    }
    return opt;
  }

  function initCharts(){
    if(chartsInited) return;
    if(typeof echarts==='undefined'){
      var hint=document.getElementById('chart-missing');
      if(hint) hint.style.display='block';
      return;
    }
    chartsInited=true;
    for(var i=0;i<CHART_OPTIONS.length;i++){
      var item=CHART_OPTIONS[i];
      var el=document.getElementById(item.id);
      if(!el) continue;
      try{
        var c=echarts.init(el,null,{renderer:'svg'});
        c.setOption(compileOption(item.option));
        chartInstances.push(c);
      }catch(e){
        el.textContent='图表渲染失败：'+(e&&e.message?e.message:'未知');
      }
    }
    window.addEventListener('resize',function(){
      for(var j=0;j<chartInstances.length;j++){
        try{ chartInstances[j].resize() }catch(e){}
      }
    });
  }
  /* 打印前强制 resize 一次：打印用 @media print 去掉了部分留白，
     画布尺寸会变，不 resize 会按屏幕尺寸出图导致文字挤压。 */
  window.addEventListener('beforeprint',function(){
    for(var j=0;j<chartInstances.length;j++){
      try{ chartInstances[j].resize() }catch(e){}
    }
  });

  function set(m){
    var dash=document.getElementById('view-dash');
    var rep=document.getElementById('view-report');
    var td=document.getElementById('tab-dash');
    var tr=document.getElementById('tab-report');
    if(!dash||!rep) return;
    var isDash=(m!=='report');
    dash.hidden=!isDash; rep.hidden=isDash;
    /* 正文自带一套固定悬浮工具栏（存 PDF / 另存为 / 怎么发）。
       现在按钮统一放在顶栏，正文那套只作无顶栏时的兜底 ——
       给 html 加 has-topbar 让 CSS 隐藏它。 */
    try{
      var cls = isDash ? 'has-topbar dash-on' : 'has-topbar report-on';
      document.documentElement.className = cls;
    }catch(e){}
    if(td) td.className=isDash?'on':'';
    if(tr) tr.className=isDash?'':'on';
    if(td) td.setAttribute('aria-selected',isDash?'true':'false');
    if(tr) tr.setAttribute('aria-selected',isDash?'false':'true');
    try{ localStorage.setItem(KEY,isDash?'dash':'report') }catch(e){}
    if(isDash){
      cloneMap();
      initCharts();
      bindNav();
      // 图表在隐藏容器里初始化会得到 0 宽，切回来必须 resize 一次
      for(var k=0;k<chartInstances.length;k++){
        try{ chartInstances[k].resize() }catch(e){}
      }
    }
    window.scrollTo(0,0);
  }
  window.__setView=set;

  /* ── 微信内置浏览器提示 ──
   * 微信 X5/WKWebView 对现代 JS 与部分 CSS 支持不稳，即使做了降级也可能
   * 有细节偏差。这里检测 UA，在顶部给一条「建议用浏览器打开」的提示。
   * 微信没有「用系统浏览器打开」的通用 JS 接口（必须走右上角菜单），
   * 所以只做提示、不给按钮 —— 假按钮比没按钮更糟。 */
  (function(){
    var ua=navigator.userAgent||'';
    if(ua.indexOf('MicroMessenger')<0) return;
    var tip=document.createElement('div');
    tip.id='wx-tip';
    tip.innerHTML='<b>建议用浏览器打开</b>：点右上角「…」→「在浏览器打开」，'
      +'可获得完整交互（地图缩放、图表详情、视图切换更稳）。当前为微信内置浏览器，'
      +'部分交互可能受限。';
    var bar=document.getElementById('rpt-topbar');
    if(bar&&bar.parentNode) bar.parentNode.insertBefore(tip,bar.nextSibling);
  })();

  /* ── 导航点击：自己算滚动位置 ──
   * 为什么不只靠 CSS 的 scroll-margin-top：
   *   两个 sticky 栏（顶栏 + 看板标题栏）叠在一起，高度是动态的 ——
   *   窗口窄时顶栏会和按钮换行变高，写死的补偿值就不够了。
   *   实测就是「点了导航，标题被压住，还要手动再滚一下」。
   * 这里用 getBoundingClientRect 实时量两个栏的高度，精确滚到标题上方。
   */
  function bindNav(){
    var links=document.querySelectorAll('#view-dash nav a[href^="#"]');
    for(var i=0;i<links.length;i++){
      (function(a){
        if(a.dataset.navBound) return;
        a.dataset.navBound='1';
        a.addEventListener('click',function(ev){
          var id=a.getAttribute('href').slice(1);
          var target=document.getElementById(id);
          if(!target) return;
          ev.preventDefault();
          var tb=document.getElementById('rpt-topbar');
          var dh=document.querySelector('#view-dash .dhead');
          var stack=(tb?tb.getBoundingClientRect().height:0)
                  + (dh?dh.getBoundingClientRect().height:0);
          var y=target.getBoundingClientRect().top+window.pageYOffset-stack-12;
          window.scrollTo({top:Math.max(0,y),behavior:'smooth'});
          // 地址栏同步锚点，刷新后仍在同一位置
          try{ history.replaceState(null,'','#'+id) }catch(e){}
        });
      })(links[i]);
    }
  }
  bindNav();
  // 视图切换后重绑（看板 DOM 不变，但保险起见）
  window.__dashBindNav=bindNav;

  /* ── 另存为 ──
   * 正文视图有自己的 __saveHtml（克隆 documentElement → Blob）。
   * 看板不能直接复用：ECharts 用 SVG 渲染器画在 .chartbox 里，
   * 克隆 DOM 会把这些 SVG 一起带走，但**另存后在新页面里还会再 init 一次**，
   * 图表容器里已有的 SVG 会被清掉重画 —— 而且 ECharts 库本身也在页面里，
   * 重画没问题。真正的问题是：如果另存时把 <script> 里的 CHART_OPTIONS
   * 一起存了，新文件仍然能正常渲染；但这样文件里有 1MB 库 + 全部数据，
   * 等于把整份报告（含正文）又存一遍，体积翻倍且容易和原报告混淆。
   *
   * 这里选更实用的做法：**把当前视图的图表 SVG 固化成静态内容**，
   * 存出的文件是「无脚本的纯静态快照」——图表能看、地图能看、
   * 但不再交互（点击竞品、切视图都不生效）。这与「另存为一份能发给别人看的
   * 报告」的用途一致：接收方不需要脚本，也不需要 1MB 库。
   */
  window.__saveReport=function(){
    try{
      var clone=document.documentElement.cloneNode(true);

      // ① 把图表容器里的 SVG 保留为静态图（已经画好的就在里面）
      //    并加上 none 的交互抑制，避免残留的 hover 脚本
      var boxes=clone.querySelectorAll('.chartbox');
      for(var i=0;i<boxes.length;i++){
        var svg=boxes[i].querySelector('svg');
        if(svg){ svg.style.maxWidth='100%'; svg.style.height='auto' }
      }

      // ② 去掉所有脚本：接收方不需要 1MB 的 echarts 库，也不需要切换逻辑
      var scripts=clone.querySelectorAll('script');
      for(var j=0;j<scripts.length;j++) scripts[j].remove();

      // ③ 去掉顶栏的全部操作按钮（静态快照没有视图切换与再导出能力），
      //    但保留品牌标题，让文件打开后还知道是什么
      var sw=clone.querySelector('#rpt-topbar .sw');
      if(sw) sw.remove();
      var acts=clone.querySelector('#rpt-topbar .tb-actions');
      if(acts) acts.remove();

      // ④ 只保留「当前正在看的」那个视图，另一个从文件里删掉，避免空白区
      var isDash=!document.getElementById('view-dash').hidden;
      if(isDash){
        var rep=clone.querySelector('#view-report');
        if(rep) rep.remove();
        var dsh=clone.querySelector('#view-dash');
        if(dsh) dsh.hidden=false;
      }else{
        var d2=clone.querySelector('#view-dash');
        if(d2) d2.remove();
        var r2=clone.querySelector('#view-report');
        if(r2) r2.hidden=false;
      }

      // ⑤ 标注是静态快照，接收方不会误以为按钮坏掉
      var bar=clone.querySelector('#rpt-topbar');
      if(bar){
        var tag=document.createElement('span');
        tag.textContent='（静态快照 · '+new Date().toLocaleString('zh-CN')+'）';
        tag.style.cssText='font-size:11px;color:#98a2b3;margin-left:10px';
        bar.appendChild(tag);
      }

      var html='<!DOCTYPE html>'+clone.outerHTML;
      var blob=new Blob([html],{type:'text/html;charset=utf-8'});
      var a=document.createElement('a');
      var base=(document.title||'选址评估报告').replace(/[\\/:*?"<>|]/g,'_');
      a.href=URL.createObjectURL(blob);
      a.download=base+(isDash?'-数据看板':'-完整报告')+'.html';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(a.href) },4000);
    }catch(e){
      alert('另存失败：'+(e&&e.message?e.message:'未知')+'；可改用 Ctrl+S');
    }
  };
  var saved='dash';
  try{ saved=localStorage.getItem(KEY)||'dash' }catch(e){}
  set(saved);
})();
</script>`

  return `${head}
<style>${DASH_CSS}</style>
${bar}
<div id="view-dash" class="dview">${dash}</div>
<div id="view-report" class="dview">${inner}</div>
<script>${echartsSource()}</script>
${script}
${tail}`
}
