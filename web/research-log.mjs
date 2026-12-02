#!/usr/bin/env node
/**
 * research-log.mjs —— 用户调研日志查看器（命令行）
 *
 * 直接读 web/state/research-log.jsonl，不需要服务在跑。
 *
 * 用法：
 *   node web/research-log.mjs                      最近 30 条，表格显示
 *   node web/research-log.mjs --limit=100          最近 100 条
 *   node web/research-log.mjs --city=广州           只看某城市
 *   node web/research-log.mjs --profile=noodle     只看某业态
 *   node web/research-log.mjs --from=2026-12-01 --to=2026-12-31
 *   node web/research-log.mjs --stats              只看分布汇总
 *   node web/research-log.mjs --csv > 日志.csv      导出 CSV（Excel 可直接开）
 *   node web/research-log.mjs --detail 6401b3ab    看某条完整明细
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = dirname(fileURLToPath(import.meta.url));
const LOG = join(WEB, 'state', 'research-log.jsonl');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    return m ? [m[1], m[2] ?? 'true'] : [a, 'true'];
  }),
);

if (!existsSync(LOG)) {
  console.log('还没有调研日志。');
  console.log('日志位置：' + LOG);
  console.log('用户每提交一次测算，这里就会追加一条记录。');
  process.exit(0);
}

const all = [];
for (const line of readFileSync(LOG, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  try { all.push(JSON.parse(line)); } catch { /* 跳过损坏行 */ }
}

// ── 明细模式 ──
if (args.detail) {
  const r = all.find((x) => x.id === args.detail);
  if (!r) { console.log('未找到 id=' + args.detail); process.exit(1); }
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}

// 过滤
let rows = all;
if (args.city) rows = rows.filter((r) => (r.input?.city || '') === args.city);
if (args.profile) rows = rows.filter((r) => (r.input?.profile || '') === args.profile);
if (args.status) rows = rows.filter((r) => r.status === args.status);
if (args.from) rows = rows.filter((r) => String(r.createdAt || '') >= args.from);
if (args.to) rows = rows.filter((r) => String(r.createdAt || '') <= args.to + 'T23:59:59');

// ── 统计模式 ──
if (args.stats) {
  const byCity = {}, byProfile = {}, byDay = {};
  let failed = 0;
  for (const r of rows) {
    if (r.status === 'failed') failed += 1;
    const c = r.input?.city || '未填';
    const p = r.input?.profile || '未填';
    const d = String(r.createdAt || '').slice(0, 10) || '未知';
    byCity[c] = (byCity[c] || 0) + 1;
    byProfile[p] = (byProfile[p] || 0) + 1;
    byDay[d] = (byDay[d] || 0) + 1;
  }
  const show = (title, o) => {
    console.log('\n' + title);
    Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 20)
      .forEach(([k, v]) => console.log('  ' + String(k).padEnd(18) + String(v).padStart(5) + ' 次'));
  };
  console.log('=== 调研日志汇总 ===');
  console.log('总计：' + rows.length + ' 次（失败 ' + failed + ' 次）');
  show('按城市：', byCity);
  show('按业态：', byProfile);
  show('按日期：', byDay);
  process.exit(0);
}

// ── CSV 导出 ──
if (args.csv) {
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['时间', '任务ID', '地址', '城市', '业态', '截流', '铺位类型', '建筑面积', '月租金',
    '初始投入', '月人力', '月其他', '毛利率', '目标回本', '客单价', '日营业额', '填写项数', '状态', 'IP'];
  const out = [head.map(esc).join(',')];
  for (const r of rows) {
    const i = r.input || {};
    out.push([r.createdAt, r.id, i.address, i.city, i.profile, i.catchment, i.propertyType,
      i.area, i.rent, i.investment, i.labor, i.other, i.margin, i.payback, i.ticket, i.revenue,
      r.filledCount, r.status, r.ip].map(esc).join(','));
  }
  console.log('\ufeff' + out.join('\r\n'));   // BOM 让 Excel 正确识别 UTF-8
  process.exit(0);
}

// ── 默认：表格 ──
const limit = Math.min(Number(args.limit) || 30, 500);
const view = rows.slice().reverse().slice(0, limit);

const pad = (s, n) => {
  const str = String(s ?? '');
  let w = 0;
  for (const ch of str) w += /[\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? 2 : 1;
  return str + ' '.repeat(Math.max(0, n - w));
};
const trunc = (s, n) => {
  const str = String(s ?? '');
  let w = 0, out = '';
  for (const ch of str) {
    const cw = /[\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? 2 : 1;
    if (w + cw > n) return out + '…';
    w += cw; out += ch;
  }
  return out;
};

console.log('=== 调研日志（共 ' + rows.length + ' 条，显示最近 ' + view.length + ' 条）===\n');
console.log(pad('时间', 17) + pad('城市', 8) + pad('业态', 18) + pad('地址', 30)
  + pad('面积', 7) + pad('月租', 10) + pad('投入', 11) + pad('状态', 7) + 'ID');
console.log('-'.repeat(125));
for (const r of view) {
  const i = r.input || {};
  console.log(
    pad(String(r.createdAt || '').replace('T', ' ').slice(0, 16), 17)
    + pad(i.city || '-', 8)
    + pad(trunc(i.profile || '-', 16), 18)
    + pad(trunc(i.address || '-', 28), 30)
    + pad(i.area || '-', 7)
    + pad(i.rent || '-', 10)
    + pad(i.investment || '-', 11)
    + pad(r.status === 'done' ? '完成' : r.status === 'failed' ? '失败' : r.status, 7)
    + (r.id || ''),
  );
}
console.log('\n提示：');
console.log('  --stats              看城市/业态/日期分布');
console.log('  --city=广州          只看某城市');
console.log('  --csv > 日志.csv     导出 Excel');
console.log('  --detail=<ID>        看某条完整参数');
