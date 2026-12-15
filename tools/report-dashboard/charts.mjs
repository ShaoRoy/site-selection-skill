/**
 * report-dashboard/charts.mjs —— 看板图表层（ECharts 配置构造 + 容器注册）
 *
 * 为什么换 ECharts：手写内联 SVG 只能做条形和环形，做不出参考看板里那些
 * 「一眼看清量级关系」的图 —— 带参考线（markLine）的柱状、正负偏离条形、
 * 区间条、堆叠构成。
 *
 * 硬约束：报告必须自包含、零外链。echarts.min.js 全文内联进 <script>。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【关键约束】配置里绝对不能出现函数
 * ══════════════════════════════════════════════════════════════════
 * 图表配置要经 JSON.stringify 送进浏览器执行。曾经的做法是「函数转源码字符串
 * + 页面侧 new Function 还原」，实测在**微信内置浏览器里全线失效**：
 * 视图切换、图表、地图全部空白，还提示无法切换「完整报告」。
 *
 * 原因是微信 X5 内核对新语法的支持不稳定，且 new Function 容易被拦。
 * 现在的做法：**格式全部用声明式描述**，由页面侧一个 ES5 的通用
 * formatter 解释，绝不 eval 任何字符串。
 *
 *   { fmt: ['wan', 1] }              万元，1 位小数
 *   { fmt: ['num'] }                 千分位整数
 *   { fmt: ['pct', 1] }              百分比，1 位小数
 *   { fmt: ['fixed', 2] }            固定小数
 *   { fmt: ['text', '自定义前缀'] }   原样文字
 *   { fmt: ['map', 索引字段名] }      按 dataIndex 取 __scope 里数组的某字段
 *
 * 需要「按行显示不同文案」的地方，用 series.labelRows 传与数据等长的
 * 字符串数组，页面侧按 dataIndex 取值 —— 也不涉及任何函数。
 */
import { readFileSync } from 'node:fs'

export const PALETTE = {
  teal: '#0f766e',
  teal2: '#14b8a6',
  blue: '#1d4ed8',
  amber: '#b45309',
  brick: '#b42318',
  violet: '#7c3aed',
  slate: '#64748b',
  grey: '#94a3b8',
  ink: '#101828',
  ink2: '#475467',
  ink3: '#98a2b3',
  line: '#e5e8ee',
  grid: '#f1f3f6',
  soft: '#f8fafb',
}

export const fmtWan = (v) => (typeof v === 'number' && Number.isFinite(v) ? (v / 10000) : null)

/* ────────────── 通用样式片段 ────────────── */

export const AX = {
  axisLine: { lineStyle: { color: PALETTE.line } },
  axisTick: { show: false },
  axisLabel: { color: PALETTE.ink2, fontSize: 11 },
  splitLine: { lineStyle: { color: PALETTE.grid } },
}

export const GRID = { left: 6, right: 16, top: 34, bottom: 26, containLabel: true }

export function catAxis(data, extra = {}) {
  return { type: 'category', data, axisTick: { show: false },
    axisLine: { lineStyle: { color: PALETTE.line } },
    axisLabel: { color: PALETTE.ink2, fontSize: 11 }, ...extra }
}

export function valAxis(extra = {}) {
  return { type: 'value', ...AX, ...extra }
}

/* ────────────── 声明式格式（替代函数） ────────────── */

/** 万元 */
export const FMT_WAN = { fmt: ['wan', 2] }
/** 千分位整数 */
export const FMT_NUM = { fmt: ['num'] }
/** 百分比 1 位 */
export const FMT_PCT1 = { fmt: ['pct', 1] }

/**
 * 图表上下文：登记图表容器与配置。
 */
export function createChartContext(prefix = 'dch') {
  const charts = []
  const seen = new Map()
  return {
    charts,
    chart(name, option, height = 220) {
      const id = `${prefix}-${name}`
      const item = { id, option, height }
      if (seen.has(id)) {
        charts[seen.get(id)] = item
      } else {
        seen.set(id, charts.length)
        charts.push(item)
      }
      return { id, height }
    },
    slot(name, option, height = 220) {
      const { id } = this.chart(name, option, height)
      return `<div class="chartbox" id="${id}" style="height:${height}px"></div>`
    },
  }
}

/**
 * 内联 ECharts 库源码（1006.7 KB）。
 * 单独放这里，index.mjs 只管拼装。
 */
let _echartsCache = null
export function echartsSource() {
  if (_echartsCache !== null) return _echartsCache
  try {
    _echartsCache = readFileSync(new URL('../vendor/echarts.min.js', import.meta.url), 'utf8')
  } catch (error) {
    console.warn(`⚠️ 未找到 tools/vendor/echarts.min.js（${error.message}），看板图表将不可用`)
    _echartsCache = ''
  }
  return _echartsCache
}
