/**
 * app.mjs —— 极简选址报告服务（本地跑 + Cloudflare Tunnel 对外）
 *
 * 设计原则：
 *  · 零依赖：只用 Node 内置模块（http/fs/path/child_process/crypto）
 *  · 零数据库：任务状态与日限额都是本地 JSON 文件
 *  · 三道门槛：邀请码 + 日限额 + 串行队列（防并发把本机搞崩）
 *  · 不碰引擎：只是拼 CSV → spawn run-site.mjs → 返回报告
 *
 * 启动：node web/app.mjs
 * 默认监听 127.0.0.1:3000（只给 Cloudflare Tunnel 用，不直接暴露公网）
 */
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { deriveParams } from './derive-params.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'web');
const STATE = join(WEB, 'state');
const OUT = join(ROOT, 'out');
const RUNNER = join(ROOT, 'tools', 'run-site.mjs');
const PORT = Number(process.env.PORT || 3000);
const BIND = process.env.BIND || '127.0.0.1';

// ── 配置：邀请码与限额 ──────────────────────────────────────────────
// 首次启动自动生成 web/state/config.json，自己改邀请码即可
mkdirSync(STATE, { recursive: true });
const CONFIG_PATH = join(STATE, 'config.json');
if (!existsSync(CONFIG_PATH)) {
  writeFileSync(CONFIG_PATH, JSON.stringify({
    invite: 'YF-' + randomBytes(3).toString('hex').toUpperCase(),
    usage_limit: 5,
    note: '邀请码列表（invites）；每个码累计可用 usage_limit 次。改完重启服务生效。'
  }, null, 2));
  console.log('已生成配置：' + CONFIG_PATH);
}
const CONFIG = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
// 支持多邀请码：优先 invites 数组，兼容旧的单 invite
const INVITES = Array.isArray(CONFIG.invites) && CONFIG.invites.length
  ? CONFIG.invites
  : [CONFIG.invite].filter(Boolean);

/* 按码累计用量（不是按天）。
 * 文件 state/usage.json：{ "YF-B4085B": 3, "YF-TEST-100": 12 }
 * 用累计而不是每日重置，是因为要卖「每个码能用 N 次」的额度包。
 * 兼容旧字段名：usage_limit 优先，回落到 daily_limit（老配置）。 */
const USAGE_PATH = join(STATE, 'usage.json');
const USAGE_LIMIT = Number(CONFIG.usage_limit ?? CONFIG.daily_limit ?? 5);

/* 个别码单独设额度（覆盖默认）。用于本地测试码，避免占掉客户额度。
 * 配置里可写 test_invites / custom_limits，未列的走 USAGE_LIMIT。 */
const CUSTOM_LIMITS = Object.assign(
  { 'YF-TEST-100': 100 },                     // 本地测试码：100 次
  CONFIG.custom_limits || {},                 // 配置文件可再覆盖
);
function limitOf(code) {
  const n = Number(CUSTOM_LIMITS[code]);
  return Number.isFinite(n) && n > 0 ? n : USAGE_LIMIT;
}

function readUsage() {
  if (!existsSync(USAGE_PATH)) return {};
  try { return JSON.parse(readFileSync(USAGE_PATH, 'utf8')) || {}; } catch { return {}; }
}
function writeUsage(u) {
  writeFileSync(USAGE_PATH, JSON.stringify(u, null, 2));
}
// 单个码剩余次数
function remainingOf(code) {
  const u = readUsage();
  return Math.max(0, limitOf(code) - (Number(u[code]) || 0));
}
function bumpUsage(code) {
  const u = readUsage();
  u[code] = (Number(u[code]) || 0) + 1;
  writeUsage(u);
  return u[code];
}

// ── 任务状态（内存 + 落盘，重启后查询仍能返回已完成的任务）──────────
const jobs = new Map();
function jobPath(id) { return join(STATE, 'job-' + id + '.json'); }
function saveJob(id) {
  writeFileSync(jobPath(id), JSON.stringify(jobs.get(id), null, 2));
}
function getJob(id) {
  if (jobs.has(id)) return jobs.get(id);
  const p = jobPath(id);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

// 历史报告：扫描 state/job-*.json，返回仍存有报告文件的已完成任务（新→旧，最多 20 条）。
// 跨重启也能查到（不依赖内存 jobs，直接读落盘的 job 文件）。
function listDoneJobs() {
  const list = [];
  let files = [];
  try { files = readdirSync(STATE); } catch { /* 目录缺失则返回空 */ }
  for (const f of files) {
    if (!f.startsWith('job-') || !f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(readFileSync(join(STATE, f), 'utf8'));
      if (j.status !== 'done' || !j.report) continue;
      if (!existsSync(join(STATE, j.report))) continue;   // 报告文件已被清理的不算
      list.push({
        id: j.id,
        address: j.input?.address || '',
        profile: j.input?.profile || '',
        createdAt: j.createdAt || '',
        finishedAt: j.finishedAt || '',
        report: '/report/' + j.id
      });
    } catch { /* 跳过损坏的 job 文件 */ }
  }
  list.sort((a, b) => String(b.finishedAt || '').localeCompare(String(a.finishedAt || '')));
  return list.slice(0, 20);
}

// 城市列表：读 data/cities_all.json（全国：直辖市+省会+地级市），一线在前、二线在后、其他在后。
// 该文件缺失时回退到基准库 cities.json（仅 20 城，保证服务不因缺文件而空）。
function cityList() {
  const all = join(ROOT, 'data', 'cities_all.json');
  const base = join(ROOT, 'data', 'cities.json');
  let rows = [];
  try {
    if (existsSync(all)) {
      const j = JSON.parse(readFileSync(all, 'utf8'));
      rows = (j.cities || []).map((c) => ({ name: c.name, level: c.level || '其他' }));
    } else if (existsSync(base)) {
      const j = JSON.parse(readFileSync(base, 'utf8'));
      rows = (j.cities || []).map((c) => ({ name: c.city, level: c.city_level || '其他' }));
    }
  } catch {
    return [];
  }
  const rank = (l) => (l === '一线' ? 0 : l === '二线' ? 1 : 2);
  rows.sort((a, b) => rank(a.level) - rank(b.level));   // 稳定排序，同组保持文件顺序
  return rows;
}

const queue = [];
let running = false;

function nextJob() {
  if (running || queue.length === 0) return;
  running = true;
  const id = queue.shift();
  const j = jobs.get(id);
  j.status = 'running';
  j.progress = '采集准备中';
  j.startedAt = new Date().toISOString();
  saveJob(id);

  try {
    // 1) 写调研 CSV
    const csv = buildSurveyCsv(j.input);
    const csvPath = join(STATE, 'survey-' + id + '.csv');
    writeFileSync(csvPath, csv);

    // 2) 跑引擎
    const args = [
      RUNNER,
      `--profile=${j.input.profile}`,
      `--address=${j.input.address}`,
      `--survey=${csvPath}`,
      '--no-open'
    ];
    const child = spawn(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
    let buf = '';
    let lastErr = '';
    child.stdout.on('data', (d) => {
      buf += d;
      const line = String(d).trim();
      if (line && /(采集|圈层|财务|地图|生成报告)/.test(line)) {
        j.progress = line.slice(0, 80);
        saveJob(id);
      }
    });
    child.stderr.on('data', (d) => { lastErr += String(d); });
    child.on('close', (code) => {
      if (code === 0) {
        // 从 stdout 的「报告：<绝对路径>」行取真实路径
        const m = buf.match(/报告：(.+\.html)/);
        if (!m) { fail('引擎完成但未找到报告路径'); }
        else {
          const src = m[1].trim();
          if (!existsSync(src)) { fail('报告文件不存在：' + src); }
          else {
            const now = new Date().toISOString();
            const name = reportFileName(j.input, id, now);
            const dest = join(STATE, name);
            copyFileSync(src, dest);
            j.status = 'done';
            j.report = name;
            j.finishedAt = now;
          }
        }
      } else {
        fail('引擎退出码 ' + code + (lastErr ? '：' + lastErr.slice(-300) : ''));
      }
      saveJob(id);
      // 写调研日志（完成态，补上结果）
      logJobResult(j);
      running = false;
      nextJob();
    });
    child.on('error', (e) => { fail(String(e)); saveJob(id); logJobResult(j); running = false; nextJob(); });

    function fail(msg) { j.status = 'failed'; j.error = msg; j.finishedAt = new Date().toISOString(); }
  } catch (e) {
    j.status = 'failed'; j.error = String(e && e.stack || e);
    j.finishedAt = new Date().toISOString();
    saveJob(id);
    logJobResult(j);
    running = false;
    nextJob();
  }
}

/* 报告文件名：地址 + 业态 + 时间 + 短ID
 * 例：广州市海珠区丽影广场-面馆-20261203-0433-6401b3ab.html
 * 地址和业态给人看，时间和 ID 保证唯一（同一地址同一业态多次测算不会覆盖）。
 * 必须清洗 Windows 非法字符 \\ / : * ? " < > | 与控制字符。 */
function reportFileName(input, id, isoTime) {
  const clean = (s) => String(s ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '')   // Windows 非法字符直接去掉（不换成别的，避免堆积）
    .replace(/\s+/g, '')                   // 去空白，文件名里空格容易看漏
    .trim();

  // 地址：去掉省市区这类重复前缀作用不大，整体保留但限长 40 字，避免文件系统报错
  let addr = clean(input?.address) || '未命名点位';
  if (addr.length > 40) addr = addr.slice(0, 40);

  // 业态：优先中文名（读 profiles/<slug>.json 的 name），拿不到就用 slug
  const slug = String(input?.profile || '').trim();
  let prof = slug || '未选业态';
  if (slug) {
    try {
      const pf = join(ROOT, 'profiles', slug + '.json');
      if (existsSync(pf)) {
        const nm = JSON.parse(readFileSync(pf, 'utf8')).name;
        if (nm) prof = clean(String(nm).replace(/[（(].*?[)）]/g, '').trim());
      }
    } catch { /* 档案缺失就用 slug */ }
  }

  // 时间：2026-12-03T04:33:15.456Z → 20261203-0433（本地时区）
  let stamp = '';
  try {
    const d = new Date(isoTime);
    const p = (n) => String(n).padStart(2, '0');
    stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  } catch { stamp = '00000000-0000'; }

  return `${addr}-${prof}-${stamp}-${id}.html`;
}

/* 任务结束（成功或失败）时落一条调研日志。
 * 记的是用户真实提交了什么，以及最终产出如何——用于回看需求分布。 */
function logJobResult(j) {
  const i = j.input || {};
  appendResearchLog({
    id: j.id,
    createdAt: j.createdAt || '',
    finishedAt: j.finishedAt || '',
    status: j.status,
    error: j.status === 'failed' ? String(j.error || '').slice(0, 300) : '',
    ip: j.ip || '',
    invite: maskInvite(j.invite),
    input: {
      address: i.address || '',
      city: i.city || '',
      profile: i.profile || '',
      catchment: i.catchment || '',
      propertyType: i.propertyType || '',
      area: i.area || '',
      rent: i.rent || '',
      labor: i.labor || '',
      other: i.other || '',
      investment: i.investment || '',
      margin: i.margin || '',
      payback: i.payback || '',
      ticket: i.ticket || '',
      revenue: i.revenue || '',
    },
    // 用户实际留空了几项，能看出他是「认真填了」还是「只填必填试水」
    filledCount: ['area', 'rent', 'investment', 'labor', 'other', 'margin', 'payback', 'ticket', 'revenue']
      .filter((k) => String(i[k] ?? '').trim() !== '').length,
    report: j.report || '',
  });
}

/* 把表单输入拼成项目认可的四列 CSV：type,key,value,source,confidence
 * format_code 由 profile slug 推（large-yuecai → large_yuecai）。
 * 用户留空的字段由 deriveParams 用行业基准反推填充，来源标注清楚。 */
function buildSurveyCsv(x) {
  const esc = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const fmt = x.profile.replace(/-/g, '_');
  const derived = deriveParams(x, { root: ROOT });

  // 合并：用户值优先，反推值兜底
  const merged = {};
  const addUser = (k, v, src, conf) => { if (v) merged[k] = { v: String(v), src, conf }; };
  const addDerived = (k) => { if (derived[k]) merged[k] = derived[k]; };

  addUser('monthly_rent', x.rent, '用户填写', '0.9');
  addUser('monthly_labor', x.labor, '用户填写', '0.8');
  addUser('monthly_other_fixed', x.other, '用户填写', '0.7');
  addUser('initial_investment', x.investment, '用户填写', '0.8');
  addUser('gross_margin', x.margin, '用户填写', '0.7');
  addUser('target_payback_months', x.payback, '用户填写', '0.7');
  addUser('avg_ticket', x.ticket, '用户填写（实测客单）', '0.8');
  addUser('daily_revenue', x.revenue, '用户填写（实测营业额）', '0.8');
  addDerived('daily_revenue');
  addDerived('avg_ticket');
  addDerived('gross_margin');
  addDerived('monthly_labor');
  addDerived('target_payback_months');

  const rows = [
    ['type', 'key', 'value', 'source', 'confidence'],
    ['meta', 'store_id', 'WEB-' + Date.now(), '', ''],
    ['meta', 'format_code', fmt, '', ''],
    ['meta', 'city', x.city || '广州', '', ''],
    ['meta', 'catchment_level', x.catchment || 'L3', '用户在表单中选择', '0.7'],
  ];
  // 铺位类型决定实用率（商场铺 0.641 / 街铺 0.80~0.90），不传会被按商场样本系统性低估座位数
  if (x.propertyType === 'mall' || x.propertyType === 'street') {
    rows.push(['meta', 'property_type', x.propertyType, '用户在表单中选择', '0.8']);
  }
  // area_sqm 属于 field 段（不是 param）：缺它则空间容量整段不计算
  if (x.area) rows.push(['field', 'area_sqm', x.area, '用户在表单中填写的建筑面积', '0.9']);
  for (const [k, p] of Object.entries(merged)) {
    rows.push(['param', k, p.v, p.src, p.conf]);
  }
  return rows.map(r => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

// ── 用户调研日志（供运营者查询：谁在什么点位、按什么参数做了测算）──────
// 每次提交都追加一条到 state/research-log.jsonl（JSON Lines，便于追加与逐行解析）。
// 含：时间、来源 IP、邀请码尾号、表单原始输入、反推参数、任务结果、报告路径。
// 不记录完整邀请码（只留后 4 位），避免日志泄露凭证。
const RESEARCH_LOG = join(STATE, 'research-log.jsonl');

function maskInvite(code) {
  const s = String(code || '');
  return s.length <= 4 ? s : '****' + s.slice(-4);
}

function appendResearchLog(entry) {
  try {
    writeFileSync(RESEARCH_LOG, JSON.stringify(entry) + '\n', { flag: 'a' });
  } catch (e) {
    console.error('写调研日志失败：', e && e.message);
  }
}

// 读取日志，支持按城市/业态/日期过滤与条数限制
function readResearchLog(query) {
  if (!existsSync(RESEARCH_LOG)) return { total: 0, items: [] };
  const rows = [];
  for (const line of readFileSync(RESEARCH_LOG, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); } catch { /* 跳过损坏行 */ }
  }
  let out = rows;
  const q = query || {};
  if (q.city) out = out.filter(r => String(r.input?.city || '') === q.city);
  if (q.profile) out = out.filter(r => String(r.input?.profile || '') === q.profile);
  if (q.from) out = out.filter(r => String(r.createdAt || '') >= q.from);
  if (q.to) out = out.filter(r => String(r.createdAt || '') <= q.to + 'T23:59:59');
  if (q.status) out = out.filter(r => String(r.status || '') === q.status);
  const total = out.length;
  out = out.slice().reverse();                 // 最新在前
  const limit = Math.min(Number(q.limit) || 200, 2000);
  return { total, returned: Math.min(out.length, limit), items: out.slice(0, limit) };
}

function researchStats() {
  if (!existsSync(RESEARCH_LOG)) return { total: 0, byCity: {}, byProfile: {}, byDay: {}, failed: 0 };
  const byCity = {}, byProfile = {}, byDay = {};
  let total = 0, failed = 0;
  for (const line of readFileSync(RESEARCH_LOG, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let r; try { r = JSON.parse(line); } catch { continue; }
    total += 1;
    if (r.status === 'failed') failed += 1;
    const c = r.input?.city || '未填';
    const p = r.input?.profile || '未填';
    const d = String(r.createdAt || '').slice(0, 10) || '未知';
    byCity[c] = (byCity[c] || 0) + 1;
    byProfile[p] = (byProfile[p] || 0) + 1;
    byDay[d] = (byDay[d] || 0) + 1;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([k, v]) => ({ key: k, count: v }));
  return { total, failed, byCity: top(byCity, 30), byProfile: top(byProfile, 30), byDay: top(byDay, 60) };
}

// ── HTTP ────────────────────────────────────────────────────────────
const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

/* 业态档案按「热点品类」排序（2026-12-03）。
 * 依据：全国门店密度 + 大众搜索热度 + 本项目基准库覆盖度。茶饮/咖啡/快餐小吃类
 * 开店最密集（蜜雪、瑞幸均为万店级），火锅烧烤次之，正餐与异域菜系再次。
 * 未列入的档案排在后面，按拼音兜底——新增档案不用改这个表也能正常显示。 */
const HOT_ORDER = [
  'tea', 'coffee_chain', 'tea_budget', 'noodle', 'rice_plate', 'fried_chicken',
  'hotpot-small', 'bbq', 'crayfish', 'braised_snack', 'breakfast', 'bakery',
  'luosifen', 'rice_noodle', 'dessert', 'ice_cream', 'duck_snack', 'pancake',
  'huntun', 'wuhan-reganmian', 'xiaolongbao', 'takeaway_only', 'hotpot_big',
  'japanese', 'cake_dessert', 'suancai_fish', 'grilled_fish', 'korean_bbq',
  'pizza', 'light_food', 'mid-dining', 'large-yuecai', 'shunde', 'western',
  'high_japanese', 'vietnamese', 'buffet', 'canteen', 'community_kitchen',
  'premade', 'bar', 'izakaya', 'tea-house-24h', 'tea_premium', 'coffee_shop',
  'coffee_premium', 'roast_meat',
];
const HOT_RANK = new Map(HOT_ORDER.map((s, i) => [s, i]));

function profiles() {
  const dir = join(ROOT, 'profiles');
  const list = readdirSync(dir)
    .filter(f => f.endsWith('.json') && !f.startsWith('_template') && !f.startsWith('test-'))
    .map(f => {
      const slug = basename(f, '.json');
      const p = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      let name = p.name || slug;
      // 展示名精简：去掉括号里的面积说明与「（早茶点心）」这类后缀
      name = name.replace(/[（(].*?[)）]/g, '').trim();
      if (slug === 'tea-house-24h') name = '24 小时茶楼';
      return { slug, name };
    });

  // 排序：热榜内按热度，热榜外按拼音
  list.sort((a, b) => {
    const ra = HOT_RANK.has(a.slug) ? HOT_RANK.get(a.slug) : 999;
    const rb = HOT_RANK.has(b.slug) ? HOT_RANK.get(b.slug) : 999;
    if (ra !== rb) return ra - rb;
    return a.slug.localeCompare(b.slug, 'zh-CN');
  });

  return list;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const path = u.pathname;

  if (path === '/' || path === '/index.html') {
    return send(res, 200, readFileSync(join(WEB, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
  }

  if (path === '/api/profiles') {
    return send(res, 200, profiles());
  }

  if (path === '/api/history') {
    if (!INVITES.includes(u.searchParams.get('invite'))) return send(res, 403, { error: '邀请码不正确' });
    return send(res, 200, listDoneJobs());
  }

  if (path === '/api/cities') {
    return send(res, 200, cityList());
  }

  /* 查某邀请码的剩余额度：GET /api/invite?code=YF-xxxx
   * 返回 { valid, limit, used, remaining }，用于前端输入后即时提示。 */
  if (path === '/api/invite') {
    const code = String(u.searchParams.get('code') || '');
    const lim = limitOf(code);
    if (!INVITES.includes(code)) return send(res, 200, { valid: false, limit: lim, used: 0, remaining: 0 });
    const used = Number(readUsage()[code]) || 0;
    return send(res, 200, {
      valid: true,
      limit: lim,
      used,
      remaining: Math.max(0, lim - used),
    });
  }

  /* 调研日志查询（仅运营者用，需邀请码）：
   *   GET /api/research?invite=X                      → 全部（最新在前，默认 200 条）
   *   GET /api/research?invite=X&city=广州&profile=tea&from=2026-12-01&to=2026-12-31&limit=50
   *   GET /api/research?invite=X&stats=1              → 汇总：按城市/业态/日期分布
   */
  if (path === '/api/research') {
    if (!INVITES.includes(u.searchParams.get('invite'))) return send(res, 403, { error: '邀请码不正确' });
    if (u.searchParams.get('stats')) return send(res, 200, researchStats());
    const q = {
      city: u.searchParams.get('city') || '',
      profile: u.searchParams.get('profile') || '',
      from: u.searchParams.get('from') || '',
      to: u.searchParams.get('to') || '',
      status: u.searchParams.get('status') || '',
      limit: u.searchParams.get('limit') || '',
    };
    return send(res, 200, readResearchLog(q));
  }

  if (path === '/api/jobs' && req.method === 'POST') {
    let raw = '';
    req.on('data', d => { raw += d; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(raw); } catch { return send(res, 400, { error: '请求格式错误' }); }
      if (!INVITES.includes(body.invite)) return send(res, 403, { error: '邀请码不正确' });
      // 按码累计限额：每个码总共可用 USAGE_LIMIT 次，用完不再能用
      const left = remainingOf(body.invite);
      if (left <= 0) {
        return send(res, 429, { error: `这个邀请码的 ${limitOf(body.invite)} 次额度已用完，请换新码或联系服务方` });
      }
      // 只有三项必填：地址、业态、建筑面积、月租金、初始投入。
      // 人力/毛利/客单/营业额留空 → 引擎按业态默认值估算并在报告里标注为估算。
      if (!body.address || !body.profile || !body.area || !body.rent || !body.investment) {
        return send(res, 400, { error: '地址、业态、建筑面积、月租金、初始投入为必填；其余可留空按业态估算' });
      }
      const id = randomBytes(4).toString('hex');
      // 记录来源 IP（Cloudflare 会在 CF-Connecting-IP 里给真实客户端 IP）
      const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
        .split(',')[0].trim();
      const job = {
        id, status: 'queued', progress: '排队中', input: body,
        createdAt: new Date().toISOString(), ip, invite: body.invite || '',
      };
      jobs.set(id, job); saveJob(id);
      bumpUsage(body.invite);
      queue.push(id);
      nextJob();
      return send(res, 200, { id, status: 'queued' });
    });
    return;
  }

  if (path.startsWith('/api/jobs/') && req.method === 'GET') {
    const id = path.split('/')[3];
    const j = getJob(id);
    if (!j) return send(res, 404, { error: '任务不存在' });
    return send(res, 200, { status: j.status, progress: j.progress || '', error: j.error || '' });
  }

  if (path.startsWith('/report/')) {
    const id = path.split('/')[2];
    const j = getJob(id);
    if (!j || j.status !== 'done' || !j.report) return send(res, 404, '报告不存在或尚未生成', 'text/plain; charset=utf-8');
    const p = join(STATE, j.report);
    if (!existsSync(p)) return send(res, 404, '报告文件已过期', 'text/plain; charset=utf-8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `inline; filename="report-${id}.html"`
    });
    return res.end(readFileSync(p, 'utf8'));
  }

  return send(res, 404, { error: 'Not found' });
});

server.listen(PORT, BIND, () => {
  console.log(`铺位测算服务已启动：http://${BIND}:${PORT}`);
  console.log(`邀请码：${INVITES.join(' / ')}`);
  console.log(`额度：默认每码 ${USAGE_LIMIT} 次` + Object.entries(CUSTOM_LIMITS)
    .map(([k, v]) => `；${k} ${v} 次`).join(''));
  console.log(`用 Cloudflare Tunnel 指向本端口即可对外：cloudflared tunnel --url http://localhost:${PORT}`);
});
