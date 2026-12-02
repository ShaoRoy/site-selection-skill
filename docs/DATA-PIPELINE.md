# 数据链路铁律：调研走公式化调取，后补数据只作校验

> 2026-11-08 用户明确指定，**后续所有调研都按这条走**。
> 原文：「所有调研，都按照项目公式化 poi 调取，我所提供的所有后补数据，都是为了，让你校验基准数。记住这条」

## 一、主链与辅料的分工

```
主链（唯一的调研数据来源）
    ↓
scripts/demand-fetch.py        高德 POI → 需求侧代理指标
scripts/worldpop-sample.py     WorldPop 栅格 → 人口（500m / 1000m / 3000m）
tools/render-map.mjs           高德 → 竞品地图与排名
scripts/grid-scan.py           网格扫描 → 候选点位池
    ↓
data/benchmarks.json           行业基准（用于对标）
params/<业态>.json             财务参数（用于测算）
local/<城市>.json              A 级实测/公开市场事实（可审核后覆盖业务默认值）
    ↓
tools/report.mjs               出 24 章节 HTML 报告

辅料（只用于校验，不进入计算）
    ↓
data/site-criteria.json        商圈客群参考带（用户后补）
params/*.json 的 _本店基准      单店参数反推核对（用户后补）
```

**一句话**：`demand-fetch.py` 与 `worldpop-sample.py` 算出「这个点位实际是什么样」，用户提供的调研数据回答「这类店通常长什么样」，两者对比才是有意义的分析。

A 级事实同样不能替代点位输入：月租、面积、初始投入只能来自调研表或单店参数；`local/` 中的城市租金中位只用于校验量级。

## 二、四条不许破的规则

### 1. 人口只能来自 WorldPop 栅格

```bash
# 唯一正确的取数方式
& "D:\QGIS 3.44.8\bin\python-qgis-ltr.bat" scripts/worldpop-sample.py `
  --tif "F:\Claude Roy\site-selection\data\worldpop\<城>_pop_2020_100m.tif" `
  --center "lat,lng" --radii "500,1000,3000" --out "survey/demand/<id>.worldpop.json"
```

- **不许**用「住宅 POI 数 × 每 POI 折合人数」倒推人口。那会造出看起来精确、实际是编的数。
- 没有栅格数据 → 输出「无数据」，标注需补 WorldPop 裁剪。

### 2. 用户后补数据只作参考带，不作阈值

| 数据 | 允许的用法 | 禁止的用法 |
|---|---|---|
| 商住比 3.5%~6% | 打印出来供人工对照 | 拿 POI 算出的数去比，判「达标/不达标」 |
| 职住比 0.67~1.0 | 陈述「在参考带内 / 偏离 / 无数据」 | 判 PASS / FAIL |
| 住宅人口 ≥4500 | 同上（事实陈述） | 输出「符合 / 不符合」结论 |
| 单店参数（投资 50 万等） | 反推核对本店（`_本店基准` 段） | 直接当点位实测值写进报告 |

**原因**：用户已说明「我给的数据不是固定的」。固定阈值会随城市、店型、年份变化，当成硬门槛会误伤。

### 3. 估算区间跨过参考值时，输出「无数据」

例：写字楼 POI 6.4 个 × 每栋 [500, 5000] 岗位 = `[3,208, 32,083]`。若参考下限是 2000，这个区间包含 2000，就不能说「达标」——只能说「区间跨阈值，需实测缩小」。

**宁可说不知道，不给假精确。**

### 4. 报告不出现任何结论性判词

禁止词：`能开`、`不能开`、`建议签约`、`不推荐`、`达标`、`不达标`、`PASS`、`FAIL`。

允许的说法：`在参考带内`、`偏离参考带`、`无数据`、`需现场核`、`N 项在带内 / N 项偏离 / N 项无数据`。

**自检方式**：跑完工具后对输出做正则统计，上述词应全部为 0 次。

## 三、校验基准数怎么用

用户后补数据最典型的用途，是验证 POI 调取算出来的数是否落在合理区间：

```bash
# 1. 先跑 POI 调取
python scripts/demand-fetch.py "北京市朝阳区望京SOHO" --radius 3000 --out survey/demand/BJ-WJ-001.json

# 2. 再采人口
& "D:\QGIS 3.44.8\bin\python-qgis-ltr.bat" scripts/worldpop-sample.py `
  --tif "F:\Claude Roy\site-selection\data\worldpop\bj_pop_2020_100m.tif" `
  --center "39.9968,116.4812" --radii "500,1000,3000" `
  --out "survey/demand/BJ-WJ-001.worldpop.json"

# 3. 用参考带对照（不给结论）
python scripts/site-criteria-check.py `
  --demand survey/demand/BJ-WJ-001.json `
  --worldpop survey/demand/BJ-WJ-001.worldpop.json `
  --format all

# 4. 需要单店财务测算时，用 params/ 里的财务参数
node tools/run-site.mjs --profile=wuhan-reganmian --address="北京市朝阳区望京SOHO"
```

**顺序不能反**：先调取、后对照。反过来就成了「拿常识凑数据」。

## 四、这套规则防的是什么

| 失败模式 | 后果 | 本规则怎么防 |
|---|---|---|
| 用 POI 数量折人口 | 造出精确的假数，报告显得严谨实际不可复核 | 人口只走 WorldPop |
| 把用户区间当硬阈值 | 换个城市/店型就误判 | 只陈述事实，不判结论 |
| 估算跨阈值仍下结论 | 读者以为已经验证过 | 输出「无数据，需实测缩小」 |
| 报告写「建议签约」 | 越权替决策人做决定，且责任不清 | 禁止结论性判词 |

## 五、相关文件

- 取数：`scripts/demand-fetch.py`、`scripts/worldpop-sample.py`、`scripts/grid-scan.py`、`tools/render-map.mjs`
- 基准：`data/benchmarks.json`、`data/cities.json`
- 参考带（后补，仅对照）：`data/site-criteria.json`
- 财务参数：`params/*.json`（结构与口径见 `params/README.md`）
- 对照工具：`scripts/site-criteria-check.py`
- 报告：`tools/report.mjs`
