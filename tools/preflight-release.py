#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""发版前置总检查：任何一项失败即阻止发版。

存在原因：`npm run check` 只覆盖 typecheck + 4 个测试，不含锁步与发布验收，
曾出现「本地全绿、发版时 verify-release 报源树↔包内差异」的情况。本脚本把
发版相关的全部前置条件收拢为一条命令。

检查项：
  1. README 同步    线上（去赏节）与包内 README 逐字节一致
  2. 版本口径       package.json / manifest.json / SKILL.md / README 同版本
  3. 跨包锁步       check-lockstep.py（01↔03 同源、README 全文、工作副本↔03）
  4. 发布验收       verify-release.mjs --no-online（包字节/条目/SHA、包↔_src）
  5. 看板自洽       看板登记的 SHA-12 / 体积 / 条目数与两个 zip 实算一致

用法：
  python _patches/preflight-release.py
  python _patches/preflight-release.py --skip-online-readme   # 完全离线时跳过第 1 项
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
PKG_DIR = os.path.join(ROOT, 'dist', 'site-selection')
UPLOAD = os.path.join(ROOT, 'dist', 'upload')
DASH = os.path.join(UPLOAD, 'README-先看我.md')
PATCHES = os.path.join(ROOT, '_patches')

ZIPS = ['01-skill-导入技能.zip', '03-github-仓库源码.zip']
results = []


def record(name, ok, detail=''):
    results.append((name, ok, detail))
    print('%s  %-14s %s' % ('OK  ' if ok else 'FAIL', name, detail))


def run(cmd, cwd=None, timeout=300):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, (p.stdout or '') + (p.stderr or '')


def sha12(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()[:12]


def pkg_version():
    pkg = json.load(open(os.path.join(PKG_DIR, 'package.json'), encoding='utf-8'))
    return pkg['version']


def check_readme_sync(ver):
    """优先比对「待推送的线上稿」，没有则退回当前线上。

    理由：升版后包内是 v2.10.55、线上仍是 v2.10.54，直接比对当前线上必然报分叉。
    发版前真正要保证的是「待推送稿去掉赏节 == 包内稿」。
    """
    if '--skip-online-readme' in sys.argv:
        record('README 同步', True, '已按参数跳过')
        return
    candidate = os.path.join(ROOT, '_tmp-readme', 'README-online-v%s.md' % ver)
    cmd = [sys.executable, os.path.join(PATCHES, 'check-readme-sync.py'), '--strict']
    if os.path.exists(candidate):
        cmd += ['--online', candidate]
        target = '待推送稿 v%s' % ver
    else:
        target = '当前线上'
    code, out = run(cmd)
    tail = [l for l in out.strip().splitlines() if l.strip()][-1:] or ['']
    record('README 同步', code == 0, '%s：%s' % (target, tail[0][:70]))


def check_version():
    pkg = json.load(open(os.path.join(PKG_DIR, 'package.json'), encoding='utf-8'))
    ver = pkg['version']
    problems = []

    manifest_p = os.path.join(PKG_DIR, 'manifest.json')
    manifest = json.load(open(manifest_p, encoding='utf-8'))
    if manifest.get('version') != ver:
        problems.append('manifest.json=%s' % manifest.get('version'))

    skill = open(os.path.join(PKG_DIR, 'SKILL.md'), encoding='utf-8').read()
    m = re.search(r'^version:\s*([0-9.]+)', skill, re.M)
    if not m or m.group(1) != ver:
        problems.append('SKILL.md=%s' % (m.group(1) if m else '未找到'))

    readme = open(os.path.join(PKG_DIR, 'README.md'), encoding='utf-8').read()
    if 'v%s' % ver not in readme:
        problems.append('README 未出现 v%s' % ver)

    record('版本口径', not problems, ('v%s 四处一致' % ver) if not problems else ' / '.join(problems))
    return ver


def check_lockstep():
    code, out = run([sys.executable, os.path.join(PKG_DIR, 'tools', 'check-lockstep.py')], cwd=PKG_DIR)
    lines = [l for l in out.strip().splitlines() if l.strip()]
    tail = lines[-1] if lines else ''
    record('跨包锁步', code == 0, tail[:90])


def check_verify():
    code, out = run(['node', os.path.join(PKG_DIR, 'tools', 'verify-release.mjs'), '--no-online'],
                    cwd=PKG_DIR)
    fails = [l for l in out.splitlines() if l.strip().startswith('❌')]
    if code == 0 and not fails:
        record('发布验收', True, '本地项全部通过（--no-online）')
    else:
        record('发布验收', False, '%d 项失败%s' % (len(fails), ('：' + fails[0][:60]) if fails else ''))


def check_dashboard():
    if not os.path.exists(DASH):
        record('看板自洽', False, '看板文件缺失')
        return
    text = open(DASH, encoding='utf-8').read()
    problems = []
    for name in ZIPS:
        zp = os.path.join(UPLOAD, name)
        if not os.path.exists(zp):
            problems.append('%s 缺失' % name)
            continue
        real_sha, real_size = sha12(zp), os.path.getsize(zp)
        with zipfile.ZipFile(zp) as z:
            real_entries = len([n for n in z.namelist() if not n.endswith('/')])
        m = re.search(r'\|\s*`%s`\s*\|\s*`([0-9a-f]{12})`\s*\|\s*([\d,]+)\s*\|\s*(\d+)\s*\|'
                      % re.escape(name), text)
        if not m:
            problems.append('%s 未在看板登记' % name)
            continue
        d_sha, d_size, d_entries = m.group(1), int(m.group(2).replace(',', '')), int(m.group(3))
        if (d_sha, d_size, d_entries) != (real_sha, real_size, real_entries):
            problems.append('%s 看板(%s/%d/%d)≠实算(%s/%d/%d)'
                            % (name, d_sha, d_size, d_entries, real_sha, real_size, real_entries))
    record('看板自洽', not problems, '两包 SHA/体积/条目与看板一致' if not problems else '；'.join(problems)[:110])


def main():
    print('发版前置检查  %s\n' % ROOT)
    ver = check_version()
    check_readme_sync(ver)
    check_lockstep()
    check_verify()
    check_dashboard()

    bad = [r for r in results if not r[1]]
    print('\n汇总：%d 项通过 / %d 项失败（版本 %s）' % (len(results) - len(bad), len(bad), ver))
    if bad:
        print('阻止发版：' + '、'.join(r[0] for r in bad))
        return 1
    print('可以发版。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
