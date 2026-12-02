#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""ci-json-valid.py —— 基准库与参数文件为合法 JSON

从 .github/workflows/ci.yml 的内联 heredoc 抽出，让 CI 与本地 preflight 共用同一份。
覆盖 manifest.json + data/*.json + data/calibration/*.json + params/*.json + local/*.json。

注意：用 `utf-8-sig` 读取 —— 项目里有文件带 BOM，用 utf-8 会误报。

用法：python tools/ci-json-valid.py
"""
import glob
import json
import sys

files = (['manifest.json']
         + glob.glob('data/*.json')
         + glob.glob('data/calibration/*.json')
         + glob.glob('params/*.json')
         + glob.glob('local/*.json'))

bad = []
for f in files:
    try:
        json.load(open(f, encoding='utf-8-sig'))
    except Exception as e:
        bad.append(f'{f}: {e}')

print(f'检查 {len(files)} 个 JSON 文件')
if bad:
    print('\n'.join(bad))
    sys.exit(1)
print('全部合法')
