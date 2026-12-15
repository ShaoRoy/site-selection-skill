/**
 * report-dashboard/css.mjs —— 看板视图样式（注入到报告 HTML 的 <style>）
 *
 * 全部作用域限定在 #view-dash / #rpt-topbar / .dview 之下，
 * 不影响正文（#view-report）的样式。
 */

export const DASH_CSS = `
#rpt-topbar{position:sticky;top:0;z-index:80;background:rgba(255,255,255,.96);
  backdrop-filter:saturate(1.4) blur(10px);border-bottom:1px solid #e5e8ee;
  display:flex;align-items:center;gap:14px;padding:9px 20px;flex-wrap:wrap;
  font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
#rpt-topbar .sw-brand{font-size:13px;font-weight:700;letter-spacing:.2px;color:#101828}
#rpt-topbar .sw-brand small{font-weight:500;color:#98a2b3;margin-left:6px;font-size:11.5px}
#rpt-topbar .sw{display:flex;gap:4px;background:#f1f3f6;border-radius:10px;padding:3px}
#rpt-topbar .sw button{border:0;background:transparent;font:inherit;font-size:12.5px;
  padding:6px 14px;border-radius:8px;cursor:pointer;color:#475467;transition:.15s;white-space:nowrap}
#rpt-topbar .sw button:hover{color:#0f766e}
#rpt-topbar .sw button.on{background:#fff;color:#0f766e;font-weight:700;box-shadow:0 1px 2px rgba(16,24,40,.10)}
#rpt-topbar .sw-addr{font-size:11.5px;color:#98a2b3;max-width:38vw;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
/* 顶栏操作按钮：两个视图共用同一组位置，只按视图切换哪些可见。
   样式与视图切换按钮区分开（次要操作用描边、不加底色）。 */
#rpt-topbar .tb-actions{display:flex;gap:8px;align-items:center;margin-left:auto}
#rpt-topbar .tb-btn{border:1px solid #d0d5dd;background:#fff;color:#475467;
  font:inherit;font-size:12.5px;padding:6px 12px;border-radius:8px;cursor:pointer;
  transition:.15s;white-space:nowrap}
#rpt-topbar .tb-btn:hover{color:#0f766e;border-color:#0f766e;background:#f8fafb}
#rpt-topbar .tb-btn:active{transform:translateY(1px)}
/* 「存为 PDF」「怎么发」只在完整报告视图有意义；数据看板不打印、不需要分发说明 */
html.dash-on #rpt-topbar .tb-report-only{display:none !important}
/* 有顶栏时，正文自带的悬浮工具栏不再出现（按钮已统一到顶栏） */
html.has-topbar .toolbar{display:none !important}
html.has-topbar .savehint{top:auto;bottom:24px;right:18px}
@media print{#rpt-topbar{display:none} .toolbar{display:none !important} .savehint{display:none !important}}
/* 正文里有自己的工具栏（存 PDF / 另存为 / 怎么发）。看板视图的顶栏已经提供
   视图切换与另存为，两套并存会重复。
   不用 :has（微信 X5 不支持），改由挂载脚本按当前视图加 class 控制：
   给 <html> 加 dash-on / report-on。 */
html.dash-on .toolbar,html.dash-on .savehint{display:none !important}
/* 微信提示条：只在微信内置浏览器里由 JS 插入 */
#wx-tip{background:#fff8e1;border-bottom:1px solid #f3d9a4;color:#8a5a00;
  font-size:12px;line-height:1.6;padding:9px 16px;
  font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
#wx-tip b{color:#7a4d00}
@media print{#wx-tip{display:none}}
.dview[hidden]{display:none}

#view-dash{--dbg:#f4f6f8;--dcard:#fff;--dink:#101828;--dink2:#475467;--dink3:#98a2b3;
  --dline:#e5e8ee;--dteal:#0f766e;--dteal2:#14b8a6;--damber:#b45309;--dbrick:#b42318;
  --dblue:#1d4ed8;--dsoft:#f8fafb;
  background:var(--dbg);color:var(--dink);min-height:100vh;
  font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
  line-height:1.6;font-size:14px;-webkit-font-smoothing:antialiased}
#view-dash *{box-sizing:border-box}
/* 顶栏与看板自己的标题栏都是 sticky，两层叠起来的高度决定：
   · 看板标题栏该贴在什么位置（top）
   · 锚点跳转要留多少补偿（scroll-margin-top）
   用 CSS 变量集中定义，避免「顶栏改了 padding 但 top 没跟着改」这种硬编码漂移。
   ⚠️ 47px 是错的（实测顶栏 59px、看板标题栏 67px，合计 126px）——
      曾因写死 47px 导致点导航后标题被两层固定栏压住，要手动再滚。
      注意：导航点击还有 JS 兜底（index.mjs 的 bindNav），实时量高度，
      所以顶栏换行变高时也不会遮。这里给的是「无 JS 时」的稳妥值。 */
#rpt-topbar{--rpt-tb-h:59px}
#view-dash{--dash-hd-h:67px;--dash-stack:calc(var(--rpt-tb-h) + var(--dash-hd-h))}
#view-dash .dhead{background:rgba(255,255,255,.94);border-bottom:1px solid var(--dline);
  position:sticky;top:var(--rpt-tb-h);z-index:40;backdrop-filter:blur(8px)}
#view-dash .dhead-in{max-width:1240px;margin:0 auto;padding:11px 22px;display:flex;
  align-items:center;gap:18px;flex-wrap:wrap}
#view-dash .dbrand{display:flex;flex-direction:column}
#view-dash .dbrand b{font-size:16px;letter-spacing:.2px}
#view-dash .dbrand span{font-size:11.5px;color:var(--dink3);letter-spacing:.3px}
/* 导航：单行横排，放不下时横向滚动而不是换行。
   换行会把标题栏撑高两倍，挤压下方内容；横向滚动只占一行高度。
   滚动条本身隐藏（-webkit-scrollbar + scrollbar-width），避免视觉噪音。 */
#view-dash nav{display:flex;gap:14px;margin-left:auto;flex-wrap:nowrap;
  overflow-x:auto;overflow-y:hidden;max-width:100%;
  scrollbar-width:none;-ms-overflow-style:none}
#view-dash nav::-webkit-scrollbar{display:none}
#view-dash nav a{flex:0 0 auto}
#view-dash nav a{color:var(--dink2);text-decoration:none;font-size:12.5px;padding:3px 0;
  border-bottom:2px solid transparent}
#view-dash nav a:hover{color:var(--dteal);border-bottom-color:var(--dteal)}
#view-dash .dwrap{max-width:1240px;margin:0 auto;padding:20px 22px 60px}
#view-dash .dlead{background:var(--dcard);border:1px solid var(--dline);border-radius:14px;
  padding:14px 18px;display:flex;gap:28px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
#view-dash .dlead .it{display:flex;flex-direction:column}
#view-dash .dlead .it span:first-child{font-size:11px;color:var(--dink3);letter-spacing:.4px}
#view-dash .dlead .it span:last-child{font-size:13px;font-weight:600}
#view-dash .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
#view-dash .kpi{background:var(--dcard);border:1px solid var(--dline);border-radius:14px;
  padding:14px 16px;box-shadow:0 1px 2px rgba(16,24,40,.04);position:relative;overflow:hidden}
#view-dash .kpi::after{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--dteal)}
#view-dash .kpi.warn::after{background:var(--damber)}
#view-dash .kpi.bad::after{background:var(--dbrick)}
#view-dash .kpi .lab{font-size:11.5px;color:var(--dink2)}
#view-dash .kpi .num{font-size:24px;font-weight:700;letter-spacing:-.4px;margin:1px 0 0;
  font-variant-numeric:tabular-nums}
#view-dash .kpi .num small{font-size:12.5px;font-weight:600;color:var(--dink2);margin-left:3px}
#view-dash .kpi .sub{font-size:11px;color:var(--dink3)}
#view-dash section{margin-top:26px;
  /* 锚点跳转补偿 = 顶栏 + 看板标题栏 + 一点呼吸空间。
     用变量而不是写死数字，顶栏改高度时自动跟着变。 */
  scroll-margin-top:calc(var(--dash-stack) + 12px)}
#view-dash .sec-h{display:flex;align-items:baseline;gap:10px;margin-bottom:10px;flex-wrap:wrap}
#view-dash .sec-h h2{font-size:16px;margin:0;letter-spacing:.2px}
#view-dash .sec-h em{font-style:normal;font-size:11.5px;color:var(--dink3)}
#view-dash .g2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
#view-dash .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
/* 地图与竞品并排：地图占左 56%，竞品列表右 40%。
   地图不能铺满整屏 —— 它只是分布速览，读者要看的是右边的名单与份额。
   SVG 按容器宽度缩放，并给一个高度上限，避免竖长的静态图把整段推得很高。 */
#view-dash .maprow{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap}
#view-dash .maprow > .card{flex:1 1 0;min-width:0}
#view-dash .maprow #dash-map-slot svg,
#view-dash .maprow .staticmap svg{width:100%;height:auto;display:block;max-height:340px}
#view-dash .card{background:var(--dcard);border:1px solid var(--dline);border-radius:14px;
  padding:15px 17px}
#view-dash .card h3{font-size:13px;margin:0 0 10px;color:var(--dink2);font-weight:700;letter-spacing:.2px}
#view-dash .card h3 em{font-style:normal;font-weight:500;color:var(--dink3);font-size:11px;margin-left:6px}
/* 表格：只有行间横线，没有外框。
   旧版把末行的 border-bottom 设成 0 想做「收口」，但表本身没有外框，
   末行线一去，整张表看着像被切断 —— 每张表都缺底线。
   现在保留末行横线，并给整张表补一条上边框做封顶，上下都有边界。
   左右两侧不加框：卡片已有圆角边框，再套一圈会显得局促。 */
#view-dash table{width:100%;border-collapse:collapse;font-size:12.5px;
  border-top:1px solid var(--dline)}
#view-dash th,#view-dash td{padding:7px 8px;text-align:left;
  border-bottom:1px solid var(--dline);vertical-align:top}
#view-dash th{font-size:11px;color:var(--dink3);font-weight:600;letter-spacing:.3px;
  background:var(--dsoft);white-space:nowrap}
#view-dash td.n,#view-dash th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
/* 末行保留下边框（默认就是 1px），这里显式写出来防止后续又被覆盖 */
#view-dash tbody tr:last-child td{border-bottom:1px solid var(--dline)}
#view-dash .big{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
/* ECharts 图表容器：高度由内联 style 给（避免脚本算出前塌陷），
   宽度撑满卡片；margin 给坐标轴标签留呼吸空间。 */
#view-dash .chartbox{width:100%;position:relative;margin:4px 0 2px}
#view-dash .mut{color:var(--dink3);font-size:11.5px}
#view-dash .tag{display:inline-block;font-size:10.5px;padding:1px 7px;border-radius:999px;
  border:1px solid var(--dline);color:var(--dink2);background:var(--dsoft);white-space:nowrap}
#view-dash .tag.ok{color:#0f6b46;border-color:#b7e4cd;background:#eefaf3}
#view-dash .tag.warn{color:#8a5a00;border-color:#f3d9a4;background:#fff8e1}
#view-dash .tag.bad{color:#a3170f;border-color:#f3c2bd;background:#fdecea}
#view-dash .barwrap{display:flex;flex-direction:column;gap:9px}
#view-dash .brow{display:grid;grid-template-columns:104px 1fr 96px;gap:10px;align-items:center;font-size:12px}
#view-dash .brow .bl{color:var(--dink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#view-dash .brow .bt{height:9px;background:#eef1f5;border-radius:999px;overflow:hidden;position:relative}
#view-dash .brow .bt i{display:block;height:100%;border-radius:999px;background:var(--dteal2)}
#view-dash .brow .bv{text-align:right;font-variant-numeric:tabular-nums;color:var(--dink)}
#view-dash .poi-row{border-radius:8px;padding:4px 6px;margin:0 -6px;cursor:pointer;
  transition:background .12s,border-left-color .12s;border-left:3px solid transparent}
#view-dash .poi-row:hover{background:var(--dsoft);border-left-color:var(--dteal2)}
#view-dash .poi-row:focus-visible{outline:2px solid var(--dteal2);outline-offset:1px}
#view-dash .poi-row.pin{background:#fff4ec;border-left-color:#e65100}
#view-dash .poi-row.pin .bl{color:#b42318;font-weight:700}
/* 竞品名录第 11 家起折叠（「显示全部 N 家」） */
#view-dash .poi-more{margin-top:2px}
#view-dash .poi-more summary{cursor:pointer;font-size:11.5px;color:var(--dteal);
  padding:4px 0;list-style:none}
#view-dash .poi-more summary::-webkit-details-marker{display:none}
#view-dash .poi-more summary::before{content:"▸ ";font-size:10px}
#view-dash .poi-more[open] summary::before{content:"▾ "}
#view-dash .poi-more[open] summary{color:var(--dink2)}
#view-dash .poi-more > .barwrap{margin-top:6px}
#view-dash .axis{display:flex;justify-content:space-between;font-size:10.5px;color:var(--dink3);
  margin-top:4px;padding-left:114px;padding-right:106px}
#view-dash .legend{display:flex;flex-wrap:wrap;gap:10px 16px;font-size:11.5px;color:var(--dink2);
  margin-top:8px}
#view-dash .legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px}
#view-dash .note{font-size:11.5px;color:var(--dink3);margin-top:8px;line-height:1.55}
#view-dash .kv{display:grid;grid-template-columns:1fr auto;gap:6px 12px;font-size:12.5px}
#view-dash .kv .k{color:var(--dink2)}
#view-dash .kv .v{text-align:right;font-variant-numeric:tabular-nums}
#view-dash .chain{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
#view-dash .chain .st{flex:1 1 92px;background:var(--dsoft);border:1px solid var(--dline);
  border-radius:10px;padding:9px 10px;min-width:92px}
#view-dash .chain .st b{display:block;font-size:16px;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
#view-dash .chain .st span{font-size:10.5px;color:var(--dink3)}
#view-dash .dev{display:grid;grid-template-columns:118px 1fr 74px;gap:9px;align-items:center;
  font-size:12px;padding:5px 0;border-bottom:1px dashed var(--dline)}
#view-dash .dev:last-child{border-bottom:0}
#view-dash .dev .dt{height:8px;background:#eef1f5;border-radius:999px;position:relative;overflow:hidden}
#view-dash .dev .dt i{position:absolute;top:0;bottom:0;border-radius:999px}
#view-dash .dev .dt .mid{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#c8ced6}
#view-dash .dnav{position:fixed;right:16px;bottom:16px;z-index:60;display:flex;flex-direction:column;gap:6px}
#view-dash .dnav a{width:34px;height:34px;border-radius:10px;background:#fff;border:1px solid var(--dline);
  display:flex;align-items:center;justify-content:center;color:var(--dink2);text-decoration:none;
  font-size:15px;box-shadow:0 1px 3px rgba(16,24,40,.10)}
#view-dash .dnav a:hover{color:var(--dteal);border-color:var(--dteal)}
@media (max-width:900px){
  #view-dash .kpis{grid-template-columns:repeat(2,1fr)}
  #view-dash .g2,#view-dash .g3{grid-template-columns:1fr}
  #view-dash .brow{grid-template-columns:84px 1fr 78px}
  #view-dash .dev{grid-template-columns:96px 1fr 64px}
  #view-dash .axis{padding-left:94px;padding-right:88px}
  #view-dash .maprow{flex-direction:column}
  #view-dash .maprow > .card{flex:1 1 auto;width:100%}
}
/* 手机竖屏（微信内置浏览器常见宽度 375~430）：
   · backdrop-filter 在微信 X5 内核里支持不稳定，会退化成纯白/纯透明，
     这里直接关掉，改用接近实色的半透明白底，视觉上差别很小但不会糊。
   · sticky 定位在 iOS 微信里滚动时容易「粘住不动」，改回 static。
   · 表格横向滚动而不是压扁：压实了数字就读不清。
   · 字号略降但不下 11px，太小小程序里无法选中复制。 */
@media (max-width:520px){
  #rpt-topbar{position:static;backdrop-filter:none;-webkit-backdrop-filter:none;
    background:#fff;padding:8px 12px;gap:8px}
  #rpt-topbar .sw-brand{font-size:12px}
  #rpt-topbar .sw-brand small{display:none}
  #rpt-topbar #btn-save{font-size:11.5px;padding:5px 10px;margin-left:auto}
  #rpt-topbar .sw button{font-size:11.5px;padding:5px 10px}
  #view-dash .dhead{position:static;top:auto;backdrop-filter:none;-webkit-backdrop-filter:none;
    background:#fff}
  #view-dash .dhead-in{padding:9px 12px;gap:8px}
  #view-dash .dbrand b{font-size:14px}
  /* 窄屏：导航仍是一行，横向滑动（不换行、不压字号） */
  #view-dash nav{gap:12px;margin-left:0;width:100%;flex-wrap:nowrap}
  #view-dash nav a{font-size:11.5px}
  #view-dash .dwrap{padding:14px 12px 44px;overflow-x:hidden}
  /* .poi-row 有 margin:0 -6px（桌面端与卡片内边距对齐），窄屏会顶出卡片，
     这里归零，否则百分比被裁在右边界外。 */
  #view-dash .poi-row{margin:0;padding:5px 0}
  /* dlead 是「点位/业态/面积…」一排元信息：窄屏必须换成两列网格，
     否则 flex 一行排开会把内容顶出屏幕右侧（实测 375px 下「建筑面积」被裁）。 */
  #view-dash .dlead{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;
    padding:11px 13px}
  #view-dash .dlead .it span:last-child{font-size:12px;word-break:break-all}
  #view-dash .dlead .it span:first-child{font-size:10.5px}
  #view-dash .kpis{grid-template-columns:repeat(2,1fr);gap:9px}
  #view-dash .kpi{padding:11px 12px;overflow:visible}
  #view-dash .kpi .num{font-size:19px;line-height:1.25;word-break:break-all}
  #view-dash .kpi .num small{font-size:11px;display:inline-block;white-space:normal}
  /* 窄屏下「×1.10 客流乘数（现场判定）」这类副标题会超出卡片宽度，
     允许换行而不是被 overflow:hidden 裁掉 */
  #view-dash .kpi .sub{font-size:10.5px;white-space:normal;word-break:break-all}
  #view-dash .card{padding:12px 13px;min-width:0;overflow-x:auto}
  #view-dash .axis{display:none}
  /* 面积链（建筑→套内→后厨→营业→座位）：5 个 92px 卡片横排 = 460px+，
     在 375 屏上直接把整页顶宽（实测 overflow 到 593px）。
     窄屏改成 2 列网格，每格自适应。 */
  #view-dash .chain{display:grid;grid-template-columns:1fr 1fr;gap:7px}
  #view-dash .chain .st{flex:none;min-width:0;width:auto;padding:8px 9px}
  #view-dash .chain .st b{font-size:15px}
  /* .brow 是「名称 + 条形 + 数值」三列。窄屏条形太窄没意义，
     直接压成「名称 / 数值」两列，名称允许换行，数值列给固定 52px 不裁。 */
  #view-dash .brow{grid-template-columns:minmax(0,1fr) 52px;gap:4px 8px;font-size:11.5px;
    padding-right:0}
  #view-dash .brow .bl{white-space:normal;word-break:break-all;line-height:1.4}
  #view-dash .brow .bt{display:none}
  #view-dash .brow .bv{font-size:11.5px;text-align:right;white-space:nowrap}
  #view-dash .dev{grid-template-columns:1fr auto;gap:8px}
  #view-dash .dev .dt{display:none}
  #view-dash .kv .k{word-break:break-all}
  #view-dash section{scroll-margin-top:12px}
  /* 表格：窄屏横向滚动，不压扁列（压扁后数字会串行） */
  #view-dash table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}
  #view-dash table thead,#view-dash table tbody{display:table;width:100%;min-width:420px}
  #view-dash .chartbox{height:auto !important;min-height:200px}
  #view-dash .maprow #dash-map-slot svg{max-height:260px}
  #view-dash .dash-disclaimer summary{font-size:12px;padding:9px 12px}
  #view-dash .dash-disclaimer summary .mut{margin-left:4px}
  #view-dash details summary{font-size:11.5px}
}
@media (max-width:380px){
  #view-dash .kpis{grid-template-columns:1fr}
  #view-dash .brow{grid-template-columns:1fr 62px;gap:6px}
  #view-dash .brow .bt{display:none}
}
/* 打印看板：去底色、卡片改细边框、KPI 数字加重、避免跨页断开。
   彩色卡片直接打印会糊成灰块，且块被分页切开时读不懂。 */
@media print{
  #view-dash{background:#fff;color:#000}
  #view-dash .dhead{position:static;background:#fff}
  #view-dash .dnav{display:none}
  #view-dash .card,#view-dash .kpi,#view-dash .dlead{border:1px solid #bbb;box-shadow:none;
    break-inside:avoid;page-break-inside:avoid}
  #view-dash .kpi::after{display:none}
  #view-dash .kpi .num{font-weight:800}
  #view-dash section{break-inside:avoid;page-break-inside:avoid}
  #view-dash .note,#view-dash .mut{color:#333}
  #view-dash .dash-disclaimer summary{cursor:default}
  #view-dash .dash-disclaimer summary .mut{display:none}
  #view-dash details{break-inside:avoid;page-break-inside:avoid}
  #view-dash .barwrap .bt i{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`
