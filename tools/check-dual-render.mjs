#!/usr/bin/env node
/**
 * check-dual-render.mjs —— MD / HTML 双格式同文门禁（结论性短语版）
 *
 * 存在原因：v2.10.72 的正佳广场报告里，MD 有一整句
 *   「当前租金在保本线以内，但回本慢于目标周期：属「可做但偏紧」，压价空间见上表。」
 * HTML **完全没有这句**。于是「裁决词零命中」只在 HTML 上成立，MD 漏网。
 *
 * 设计取舍：不做「全句集合 diff」——MD 与 HTML 的表格结构本来就不同，strip 后
 * 必然大面积不一致，噪音淹没真信号（实测 23 条里 22 条是表格拼接）。
 * 改为只校验**结论性短语与裁决词**：每个短语在两侧必须同时出现或同时不出现。
 * 这类短语才是「一侧改了另一侧忘改」的真症状。
 *
 * 用法：
 *   node tools/check-dual-render.mjs <输出目录> [--warn-only]
 *
 * 退出码：0 全过 / 1 有单侧短语
 */

import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const args = process.argv.slice(2)
const WARN_ONLY = args.includes('--warn-only')
const dir = args.find((a) => !a.startsWith('--'))

if (!dir) {
  console.error('用法：node tools/check-dual-render.mjs <输出目录> [--warn-only]')
  process.exit(2)
}

/**
 * 结论性短语 + 裁决词。任何一个只在一侧出现，就说明两套渲染不同源。
 * 加新短语的判据：它是「结论/判断」而不是「数据/表格」。
 */
const PHRASES = [
  // 裁决类（项目铁律：两侧都必须 0）
  '能开', '不能开', '建议签约', '不推荐', '达标', '不达标',
  // 结论性表述（历史上出过单侧问题的）
  '可做但偏紧', '就能站住', '是否开店', '开不开店',
  // 口径声明（必须两侧都有）
  '不输出任何结论性判词', '不构成经营决策依据',
  '拿到实测营业额后重跑',
  // 免责声明（v2.10.77 新增，5 条必须 MD/HTML 两侧都在）
  '重要声明',
  '不构成经营、投资、法律或税务建议',
  '不对结果的准确性、完整性、时效性作任何担保',
  '由你自行承担',
  '不转售、不再分发原始数据',
  '不得转售、不得作为对外服务产品二次分发',
  // 抬头署名已移除（商用需求），两侧都不许再出现
  'Powered by site-selection-skill',
  // 数值型判读（一侧改了另一侧忘改的高危区）
  '本段只列原值', '未评价', '上限参考', '比值仅参考',
]

function pickFiles(d) {
  const ents = readdirSync(d)
  const base = basename(d)
  const md = ents.includes(`${base}.md`) ? `${base}.md` : ents.find((f) => f.endsWith('.md'))
  const html = ents.includes(`${base}.html`) ? `${base}.html` : ents.find((f) => f.endsWith('.html'))
  return { md: md ? join(d, md) : null, html: html ? join(d, html) : null }
}

const { md: mdPath, html: htmlPath } = pickFiles(dir)
if (!mdPath || !htmlPath) {
  console.error(`目录里缺同名 .md / .html：${dir}`)
  process.exit(2)
}

const mdText = readFileSync(mdPath, 'utf8').replace(/^\uFEFF/, '')
const htmlText = readFileSync(htmlPath, 'utf8')

const mismatched = []
const bothPresent = []

for (const p of PHRASES) {
  const inMd = mdText.includes(p)
  const inHtml = htmlText.includes(p)
  if (inMd && inHtml) {
    bothPresent.push(p)
  } else if (inMd !== inHtml) {
    mismatched.push({ phrase: p, md: inMd, html: inHtml })
  }
}

console.log('双格式同文检查（结论性短语 ↔ 两侧是否同时出现）')
console.log(`  MD   ${mdPath}`)
console.log(`  HTML ${htmlPath}`)
console.log(`  检查 ${PHRASES.length} 个短语｜两侧都有 ${bothPresent.length} 个｜两侧都没有 ${PHRASES.length - bothPresent.length - mismatched.length} 个`)
console.log('')

if (mismatched.length === 0) {
  console.log('✅ 每个结论性短语都两侧一致')
  process.exit(0)
}

const tag = WARN_ONLY ? '⚠️ ' : '❌ '
console.log(`${tag}单侧短语 ${mismatched.length} 个：`)
for (const m of mismatched) {
  const side = m.md ? '仅 MD 有' : '仅 HTML 有'
  console.log(`   ${side.padEnd(10)} 「${m.phrase}」`)
}
console.log('')
console.log('修法：两套渲染必须说同一句话——要么都加，要么都删。')
process.exit(WARN_ONLY ? 0 : 1)
