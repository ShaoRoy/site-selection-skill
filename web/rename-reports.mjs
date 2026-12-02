#!/usr/bin/env node
/**
 * rename-reports.mjs —— 把历史报告从 report-<id>.html 改名为「地址-业态-时间-ID.html」
 *
 * 只改文件名与 job 里的 report 字段，不动报告内容。
 * /report/<id> 路由靠 job 查文件名，所以改名后访问照常可用。
 *
 * 用法：node web/rename-reports.mjs [--dry]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(WEB, '..');
const STATE = join(WEB, 'state');
const DRY = process.argv.includes('--dry');

const clean = (s) => String(s ?? '')
  .replace(/[\\/:*?"<>|\r\n\t]/g, '')
  .replace(/\s+/g, '')
  .trim();

function stampOf(iso, fallback) {
  const d = iso ? new Date(iso) : fallback;
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '00000000-0000';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function profileName(slug) {
  if (!slug) return '未选业态';
  const p = join(ROOT, 'profiles', slug + '.json');
  if (existsSync(p)) {
    try {
      const nm = JSON.parse(readFileSync(p, 'utf8')).name;
      if (nm) return clean(String(nm).replace(/[（(].*?[)）]/g, '')) || slug;
    } catch { /* 用 slug */ }
  }
  return slug;
}

let renamed = 0, skipped = 0;
const files = readdirSync(STATE).filter((f) => /^report-.+\.html$/.test(f));

for (const f of files) {
  const id = f.replace(/^report-/, '').replace(/\.html$/, '');
  const jobPath = join(STATE, 'job-' + id + '.json');
  if (!existsSync(jobPath)) { skipped++; continue; }

  let j;
  try { j = JSON.parse(readFileSync(jobPath, 'utf8')); } catch { skipped++; continue; }

  const addr = clean(j.input?.address).slice(0, 40) || '未命名点位';
  const prof = profileName(j.input?.profile);
  const stamp = stampOf(j.finishedAt, new Date());
  const newName = `${addr}-${prof}-${stamp}-${id}.html`;

  if (newName === f) { skipped++; continue; }
  const to = join(STATE, newName);
  if (existsSync(to)) { skipped++; continue; }

  console.log((DRY ? '[预览] ' : '[改名] ') + f + '  →  ' + newName);
  if (!DRY) {
    renameSync(join(STATE, f), to);
    j.report = newName;
    writeFileSync(jobPath, JSON.stringify(j, null, 2));
  }
  renamed++;
}

console.log(`\n${DRY ? '将改名' : '已改名'} ${renamed} 份，跳过 ${skipped} 份。`);
if (DRY) console.log('确认无误后去掉 --dry 再跑一次。');
