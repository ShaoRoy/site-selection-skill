# 本地市场数据位

`local/<城市>.json` 是唯一可编辑的 A 级市场数据源。
`data/benchmarks.json` 是 B 级行业估算库，两者不能互相覆盖或混写。

## 数据等级

| 等级 | 含义 | 运行方式 |
|---|---|---|
| A | 已审核的本地实测、一手谈铺、官方统计或公开市场样本 | 满足范围、有效期、样本量与 `eligible_as_default` 后可覆盖业务默认值 |
| B | `data/benchmarks.json` 行业估算 | A 不可用时兜底 |
| C | 模型反推或用户经验参数 | A/B 不可用时兜底 |
| D | 占位值 | 报告中必须明确不可用于判断 |

点位显式输入优先级最高。月租、面积和初始投入只能来自具体点位，不从 A 级城市均值自动补齐。

## v2 必填字段

`city`、`format_code`、`metric`、`scope`、`unit`、`source`、`source_kind`、
`published_at`、`collected_at`、`confidence`、`sample_n`、`eligible_as_default`、`primary`。

统计记录同时保存 `stats`：`sample_n / median / p25 / p75 / min / max`。

## 范围优先级

`store > mall > business_area > district > citywide`

同一城市、业态、指标、范围和物业类型下只允许一条 `primary: true`。

## 口径要求

- 商场铺租金与实用率必须写 `property_type: "mall"`；街铺不得套用商场样本。
- 实用面积单价写 `area_basis: "nfa"`，建筑面积写 `area_basis: "gfa"`，不明写 `unknown`。
- 租金是否含管理费写 `includes_management_fee` 与 `rent_basis`。
- `eligible_as_default: true` 只表示“可作运行时默认值”，不是“样本一定充分”；需同时给出 `sample_n`。
- 原始项目名、具体铺号、逐铺租金及原始抓取页面留在项目外部，不进入发布包。

## 校验与导入

```powershell
node tools/local-data.mjs --check
node tools/import-market-data.mjs --in=local/market-import-template.csv --out=local/guangzhou.json
node tools/build-market-data.mjs
```

Excel 可先另存为 UTF-8 CSV。XLSX 导入需在开发环境安装 `xlsx`。
