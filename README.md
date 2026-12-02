# site-selection-skill —— 实体门店选址分析框架（双源 POI · 可审计计算 · Python）

<p align="center"><a href="https://github.com/ShaoRoy/site-selection-skill/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/ShaoRoy/site-selection-skill/ci.yml?style=flat-square&label=CI"></a>&nbsp;<a href="https://github.com/ShaoRoy/site-selection-skill/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square"></a>&nbsp;<img alt="deps · 0 runtime" src="https://img.shields.io/badge/deps-0%20runtime-2ea44f?style=flat-square">&nbsp;<a href="https://github.com/ShaoRoy/site-selection-skill#覆盖范围支持国内所有城市所有业态"><img alt="支持 全国城市·全业态" src="https://img.shields.io/badge/%E6%94%AF%E6%8C%81-%E5%85%A8%E5%9B%BD%E5%9F%8E%E5%B8%82%C2%B7%E5%85%A8%E4%B8%9A%E6%80%81-2ea44f?style=flat-square"></a></p>
<p align="center"><img alt="GIS 采集" src="https://img.shields.io/badge/GIS%20%E9%87%87%E9%9B%86-3776ab?style=flat-square">&nbsp;<img alt="城市网格扫描" src="https://img.shields.io/badge/%E5%9F%8E%E5%B8%82%E7%BD%91%E6%A0%BC%E6%89%AB%E6%8F%8F-3776ab?style=flat-square">&nbsp;<img alt="POI 空间聚合" src="https://img.shields.io/badge/POI%20%E7%A9%BA%E9%97%B4%E8%81%9A%E5%90%88-3776ab?style=flat-square">&nbsp;<img alt="竞品格局分析" src="https://img.shields.io/badge/%E7%AB%9E%E5%93%81%E6%A0%BC%E5%B1%80%E5%88%86%E6%9E%90-6f42c1?style=flat-square">&nbsp;<img alt="动线阻断分析" src="https://img.shields.io/badge/%E5%8A%A8%E7%BA%BF%E9%98%BB%E6%96%AD%E5%88%86%E6%9E%90-6f42c1?style=flat-square">&nbsp;<img alt="ROI 分析" src="https://img.shields.io/badge/ROI%20%E5%88%86%E6%9E%90-6f42c1?style=flat-square"></p>

<p align="center"><a href="#安装">安装</a> · <a href="#凭证配置高德--腾讯各一把-key">凭证配置</a> · <a href="#跑通第一条任务从请求到报告">跑通第一条</a> · <a href="#核心能力总览商圈网格扫描--竞品格局分析--财务双口径测算">核心能力</a> · <a href="#双源数据源技术架构高德--腾讯">数据源</a> · <a href="#命令行参考脚本与参数">命令行参考</a> · <a href="#常见问题">常见问题</a> · <a href="https://github.com/ShaoRoy/site-selection-skill/discussions">讨论区</a> · <a href="https://github.com/ShaoRoy/site-selection-skill/issues/new/choose">提交问题</a></p>

**技术特性**

- **双源 POI 交叉校验**：高德做全量采集，腾讯在第 2 筛做 POI 与步行距离精算；两源分工按筛次写进流程，不按偏好临时换源。
- **全链路可审计**：结论、证据、财务逐层附公式与代入值，附录列字段来源；缺省值与估算值进《待确认的假设》台账。
- **纯 Python 计算内核**：`scripts/site_core.py` 只用标准库，6 个核心工具零第三方依赖；Node / TypeScript 只承担 HTML 渲染与 DSH 原生插件。
- **多宿主接入**：三种装法共用同一套引擎与口径——WorkBuddy 导入技能包；DeepSeek Harness 走 `install.ps1` + 原生插件；Claude Code / claude.ai 按 Agent Skills 目录规范安装（见 [INSTALL-CLAUDE.md](INSTALL-CLAUDE.md)）；其余 Agent 有 shell 即可直接调 `scripts/*.py`。
- **13 组门禁 + 23 步 CI**：每次 push 全跑，不设 `continue-on-error`、不设 `|| true`；2 条缺 GDAL 的用例显式跳过，不计入通过数。

**适用人群**

- **AI Agent 开发者**：把选址计算挂到 Agent 上——工具层硬算，模型层只做口径翻译与报告组织。
- **GIS / 数据分析师**：POI 聚合、坐标转换、GeoJSON 导出、人口栅格核对；可接自己的数据源。
- **连锁拓展技术团队**：批量评估候选点位，跨批次 / 跨城市比绝对密度分 `d_abs`，同批排名看 `rank_score`（后者只在本批有效）。
- **商业地产技术岗**：把点位可行性说明做成字段可回查、公式可复算的报告。

**零配置自检（无需 API Key）**

```bash
cd <仓库或技能目录>
python scripts/site_core.py selftest      # 82/82，零网络、零 Key
```

只做财务测算时不需要任何 Key；采集类脚本才要高德 / 腾讯凭证，见[安装](#安装)与[凭证配置](#凭证配置高德--腾讯各一把-key)。


## 核心能力总览：商圈网格扫描 · 竞品格局分析 · 财务双口径测算

> 实现方式：**Tool 硬算 + Skill 只翻译**。所有确定性计算交给脚本，Skill 只负责定口径、组织流程、把结果翻译成人能读的报告。

### 能力总表

| 大类 | 能力 | 说明 |
|---|---|---|
| **商圈与点位** | 城市网格扫描 | 按经纬度网格批量扫描区域，自动标记已覆盖 / 未覆盖网格，筛出候选点位 |
| | 需求侧采集 | POI 代理指标：周边小区、写字楼、学校、交通 |
| | 地理编码 | 地址 → 经纬度坐标，支持批量点位解析 |
| | POI 空间聚合 | 按距离 / 时间范围聚合周边 POI，自动统计品类分布、密度、最近距离 |
| **竞品与客流** | 竞品格局分析 | 步行圈内竞品数量、距离、品类分布、份额 Top20（上限 20 家，不足按实际家数） |
| | 截流两轴 | 点位截流力 × 竞争截流压力，两轴分开定级、不许互相替代 |
| | 空间去重 | 同品类 POI 自动去重，白名单品类保留，避免竞品重复计数 |
| **空间分析** | 多坐标系转换 | WGS84 ↔ GCJ02（高德系火星坐标）互转，`export-geojson.py --crs` 一条参数切换，解决底图偏移；本地路网引擎（Valhalla / OSRM）进出自动转换——请求前 GCJ→WGS、出环后 WGS→GCJ，对外统一 GCJ-02 |
| | 步行圈 | 所有业态统一 10 分钟步行圈（≈一个商圈的极限）；再远已是另一个商圈，不纳入统计 |
| | 等时圈估算 | 优先本地 Valhalla / OSRM 出真实路网圈；本地不可达时走云端矩阵（需配 Key、未超日限），再不可达才退回直线估算【估算】 |
| | 动线阻断分析 | 点位到地铁口 / 竞品 / 小区大门的步行距离与路径阻断识别；第 1.5 筛用高德初判、第 2 筛用腾讯精算 |
| **财务测算** | 财务双口径测算 | 保本营业额、毛利、回本周期（现金 / 会计双口径）、投产 ROI |
| | 极限租金反推 | 保本上限、目标回本上限、跨档锚点 |
| | 行业基准对标 | 同业态、同城市、同面积的行业均值对标，逐项偏离 |
| | 租期现金流 / 空间容量 | 年递增、翻新；餐饮算座位×翻台，非餐饮只做坪效门槛与投入对账 |
| **数据与校验** | 高德开放平台 POI | 周边业态、竞品、交通配套采集（**全量主力**）；个人 Key，须选「Web 服务」类型 |
| | 高德步行路径规划 | 动线阻断初判（点位 → 地铁口 / 竞品 / 小区大门），供第 1 / 1.5 筛使用 |
| | 腾讯位置服务 POI | 竞品交叉校验（第 2 筛，抽样） |
| | 腾讯步行路径规划 | 动线阻断精算，`steps[].type` 给结构化过街设施，供第 2 筛使用 |
| | 行业基准库（可按城市/业态替换） | 用于财务结论的现实性对标；内置 `data/benchmarks.json` |
| | 证据链报告 | 公式 + 代入值 + 结果同页；缺省值与估算值进《待确认的假设》台账 |

**输出物**：01 技能包输出 Markdown 报告（由 Agent 按 `SKILL.md` 的结构组织）；03 源码包由 `tools/report.mjs` 产出**自包含单文件 HTML**，同目录附同名 `.md` 备查、内容同源。报告按「结论 → 证据 → 财务 → 附录」四层组织；财务段同时给**基准 / 保守 / 乐观三档**参数，可据此复算每一档。逐段字段见[报告内容说明](#报告内容说明)。


## 计算方法论与口径：四道筛 · 参数三分类 · 行业基准

### 设计原则

- **只陈述事实，不输出任何结论性判词**：列证据与缺口，不给裁决
- **每个数字可追溯**：公式 + 代入值 + 结果
- **缺省必须披露**：用了默认值就写进台账
- **不用可刷的数据验证模型**（点评评分 / 月售一律不采）
- **人口数据无公开免费接口**，当前用 POI 代理指标（职住比、住宅/写字楼密度）；WorldPop 栅格只作可选离线核对，**包内不含栅格数据**
- **报告必须写明数据源模式**：本次是单源还是双源；单源时不声称「双源交叉验证」
- **不用眼看判租金**：从对话识别金额交给 `site_core.py rent`，含面积/营业额防误触
- **缺关键参数不出财务段**：能用行业基准代入的写进《待确认的假设》，不冒充实测

### 筛次逻辑：四道筛与触发条件

| 筛次 | 触发条件 | 数据源 | 产出 |
|---|---|---|---|
| **第 1 筛 · 商圈初选** | 只给地址 | 高德（全量） | 网格候选点位、覆盖台账 |
| **第 1.5 筛 · 单点评估** | 指定点位 | 高德（单源） | 需求侧指标、动线初判 |
| **第 2 筛 · 双源校验** | 识别到月租金，可换算为元/月且 ≥1000 | 高德 + 腾讯 | POI 交叉校验、步行距离精算 |
| **第 3 筛 · 财务锁盘** | 再给毛利率 / 初始投资 | 不采集 | 三档财务、极限租金、回本周期 |

筛次判定不靠眼看：月租金额从对话里交给 `site_core.py rent` 识别（认出 `20000元/月`、`2w/月租`、`租金三万五`、`一年租金24万` 等写法，自动折月；不认按㎡报价、面积、日营业额、转让费）。少给参数不报错，缺项在报告里标成「待确认」。

### 哪些指标可以调整

| 类别 | 有哪几个 | 改了影响 |
|---|---|---|
| **A · 你自己给的数** | 毛利率、月租金、月人力、月其他固定、初始投资、租期、年递增、目标回本周期 | 直接决定回本与极限租金——这 8 项里有 7 项是你能拿单据核实的 |
| **B · 业态基准值** | 回本 24 个月、租售比 12%/18%、厨房 30%、每座 2.4 ㎡、翻台 2.5/3.5、每㎡营收基准等 | **单一真相源**：空间参数（厨房／座位／翻台／坪效）在 `data/space-presets.json`，回本／租售比在 `formats.json`，行业基数在 `benchmarks.json`；均取自行业平均，缺失会明确报错而非静默用内置值。要改就改参数源或在 `overrides` 里覆盖，并写明依据 |
| **C · 找点位的旋钮** | 半径 1000 米（大店 1500/小店 800）、候选 30 个、竞争惩罚 0.8/0.4、需求四项权重（和为 1）、竞品关键词 | 只影响筛哪些点，不影响财务结论 |

**规矩**：算出来难看就原样呈现；改过的数必须在报告「待确认假设」里能看到来源。

### 业态与适用范围

#### 覆盖范围：支持国内所有城市、所有业态

引擎不绑定城市或业态：城市系数、业态参数、竞品关键词都能按当地情况替换。
内置基准以**餐饮**为主（正餐酒楼、茶楼早茶、火锅、烧烤、日料、西餐、茶饮咖啡、烘焙甜品、快餐档口、面食粉面、卤味熟食、夜宵小龙虾等）。

```bash
python scripts/site_core.py formats   # 查系统当前认的全部业态与基准映射
```

#### 可测算但无内置基准（需自填参数）

| 大类 | 典型业态 |
|---|---|
| 零售 | 便利店、生鲜超市、专卖店、社区团购自提点 |
| 生活服务 | 美容美发、洗衣、维修、宠物服务、健身 |
| 教培 | 素质教育、职业技能、托育 |
| 仓配 | 前置仓、网格仓、末端驿站 |

这些业态**能算财务与商圈**（`finance` / `geo` 用你自己填的参数），但 `benchmark` 没有对标数据，调用会明确返回 `matched: false` 并提示如何补 `data/formats.json`，报告也会明确标注——**不会静默套用餐饮基准冒充**。

> **产能模型按业态分流**：座位×翻台只对餐饮堂食成立。
> 餐饮走 `seat_turnover`：座位 = 前厅 ÷ 前厅每座面积，**翻台 = 堂食客流 ÷ 座位**（堂食客流 = 全口径客流 × `dine_in_share`），并做产能上限校验；
> 非餐饮走 `per_sqm`：只做坪效门槛与投入对账，**不产出座位数、翻台率与产能校验**。
> 非餐饮若既无内置坪效、又未提供营业额，`finance` 直接返回 `missing_benchmark` 并给出三种补法，
> 不会套用餐饮兜底坪效（旧行为会拿 900 元/㎡/月 估出 35 个座位，纯属虚构）。
>
> 非餐饮业态暂无行业营收基准数据集，仅支持基于租金与固定成本计算保本 / 目标坪效，暂不提供业态常规产能上限估算。
>
> 堂食营收占比 `dine_in_share` 初始为业务经验预设；有门店真实流水拆分数据时，可传入实测值覆盖，结果更准确。
>
> **空间模型的面积口径链（v2.10.69 起）**：建筑面积 → 套内 → 后厨 → 前厅，四步分开算。
>
> ```
> 套内 = 建筑面积 × util_rate      默认 0.641（广州商场铺 12 样本中位；街铺实测通常 0.80~0.90）
> 后厨 = 套内 × kitchen            kitchen 是「占套内」比，不是「占建筑面积」
> 前厅 = 套内 − 后厨
> 座位 = 前厅 ÷ seat               seat 是前厅每座面积（物理锚：桌型 + 过道 + 动线，图纸可核验）
> ```
>
> 以前把「建筑 / 厨房 / 营业」压成一行，三个数分属两种口径，加起来对不上；
> 现在报告里写成完整链路，每一步都标口径。座位数因此普遍下降（1,500㎡ 酒楼：348 → 240 座），
> **这是修正不是退化**——旧口径把后厨占比乘在建筑面积上、又按建筑口径算前厅，虚高约 45%。
> 口径溯源与证据链见 `docs/area-basis-trace.md`，参数自洽由 `tools/check-space-params.py` 强制把关。
>
> **堂食 / 外带营收拆分（`dine_in_share`，v2.10.69 起）**：翻台的定义就是「座位被坐几轮」，只属于堂食。
> 茶饮、烘焙、卤味等外带为主业态的营收大头不经过座位——以前把**全部营收**拿去除以座位，
> 茶饮会算出 14.65 次/日的翻台（超上限 5.0，触发假告警）；按 30% 堂食占比拆分后是 **4.396 次/日**（green）。
>
> ```
> 堂食营收 = 日营业额 × dine_in_share     正餐默认 1.0；茶饮 0.3 / 咖啡 0.6 / 烘焙 0.55
> 外带营收 = 日营业额 × (1 − dine_in_share)  外带不占座位，只走坪效门槛
> 翻台 / 容量利用率 / 保本翻台 / 目标翻台 / 产能校验：全部用堂食口径
> 坪效（保本坪效 / 目标坪效）：仍按全店口径——它由成本反推，是全店面积的产出
> ```
>
> **营业额来源决定判定强度（v2.10.69）**：未提供营业额时，引擎按业态坪效基准估算出一个数——
> 这个数**不参与**翻台自洽、红档风险、营收匹配判定（否则等于拿自己的估算值指责自己）；报告列出「未计算项及原因」。
> 填入实测营业额后，这些判定才会启用。
>
> 两套口径**不可混用**：报告用「营收拆分」行把堂食/外带两个数摆出来，读者可自行复算翻台。
> `dine_in_share` 可由 `space.dine_in_share` 覆盖；门禁校验它在 `[0,1]`。
> **报告里的「坪效」只有一个方向：反推门槛，不预测营业额。**
> `保本坪效` = 不亏本必须做到的每㎡月营业额；`目标坪效` = 按目标回本期需要做到的水平。
> 两个都由租金、人力、摊销和毛利率反推，**不含任何客流或营业额假设**，所以跟"这家店是纯实体还是实体+线上"无关。
> 想知道能不能做到，把实测营业额填进来——工具只判盈亏，不替你估收入。

#### 适用范围

- **全流程覆盖**：商圈初选（第 1 筛）→ 单点评估（第 1.5 筛）→ 双源校验（第 2 筛）→ 财务锁盘（第 3 筛）。

### 行业基准说明

- **来源**：`data/benchmarks.json`，行业基数 × 城市系数；内置值只是缺省代入，不是某家店的最好成绩，也不是实测。
- **覆盖**：内置以餐饮为主；零售 / 生活服务 / 教培 / 仓配可算财务与商圈，但 `benchmark` 返回 `matched: false` 并提示补 `data/formats.json`，报告标注「业态参数未校准」。
- **实测校准（已脱敏）**：`data/calibration/guangzhou-2024q4.json` 收录广州商场铺谈铺样本的统计分布——实用率中位 **64.1%**（n=12，四分位 60.0%–65.7%）、实用口径租金单价中位 **462 元/㎡/月**（n=14）、管理费中位 **35 元/㎡/月**（n=9）与租约条款分布。脱敏统计已迁入 `local/guangzhou.json`：商场实用率、租期与递增可作 A 级默认；租金与管理费只作点位校验，不自动补齐月租。
- **替换**：改键或换档案，在 `param_source` 写明依据；报告会标注本次命中 A 本地实测 / B 内置基准 / C 模型估算 / D 占位 的哪一级。
- **缺城市**：返回 `city_in_benchmark: false` 与可用城市列表，不套用其他城市；补录与改造见[跨城市 / 跨地区适配](#跨城市--跨地区适配)。


## 双源数据源技术架构：高德 + 腾讯

> **联网调用只有两家（高德 + 腾讯），都用个人免费额度**——不需要企业认证、不需要付费、Key 互不通用。
> 包内另有两个**不联网、不占额度、默认关闭**的可选环节：**WorldPop 人口栅格**（需自备 GeoTIFF + GDAL，`data/worldpop/` 为空时自动跳过并在报告里留痕）、**OSM 路网等时圈与静态底图**（等时圈需自建 Valhalla/OSRM 才出本地圈，本地路径本身不联网、不占额度；本地不可达时会按 `ISO_CLOUD` 转走云端矩阵，那一级要联网并占配额，见下方配额表；云端也不可达才降级为直线估算并标【估算】；底图瓦片按点位缓存，取不到就不放底图并明写原因）。
> 二者都不参与 POI 双源口径：OSM 只作渲染底图与可选路网层，WorldPop 只作人口交叉核对；**POI 数据源始终只有高德与腾讯两家**。

### 数据源分工：按筛次，不按偏好

**为什么不是「哪家好用就用哪家」**：腾讯 POI 接口只够少数点位做深度校验，高德没有这个限制，所以全量采集必须走高德。

| 筛次 | POI 采集 | 步行距离 |
|---|---|---|
| 第 1 筛 商圈初选 | **高德** | 不算（网格级不算步行） |
| 第 1.5 筛 单点评估 | **高德**（单源） | **高德**——初判参考值 |
| **第 2 筛（带租金）** | **腾讯 + 高德双源** | **腾讯**——带 `steps.type`，决策值 |
| 第 3 筛 财务锁盘 | 不采集 | 不采集 |

**为什么步行用腾讯**：高德只给 `instruction` 中文描述，要数过街设施得匹配文字；
腾讯 `steps[].type` 是数值枚举（`0` 普通道路 / `1` 过街天桥 / `2` 地下通道 / `3` 人行横道），
直接数，且在报告里能写成「人行横道×1、过街天桥×1」这种明细。

**同一项目不要中途换源**——换源等于换口径，历史报告不可比。

### 调用节流、限流重试与失败行为

下面是脚本的**真实行为**，不是建议值：

| 环节 | 实现 | 后果 |
|---|---|---|
| **节流** | 高德 0.6 s/次、腾讯 1.2 s/次（`walk-matrix.py`）；`demand-fetch.py` 0.6 s/次；`grid-scan.py` 按内置 `QUOTA` | 个人 Key 的 QPS 普遍 ≤3，节流写死在代码里，不靠用户自觉 |
| **限流重试** | 腾讯 `status=120` → 退避 2/4/6/8 s 且**批次减半**重试；高德 `10021` 同样退避 | 不静默丢点；降到 1 对仍失败则整步失败退出 |
| **缺 Key** | 直接 `exit 1`，并说明缺哪个凭证；不打印 Key 内容 | 不静默降级、不套用其他城市基准 |
| **坐标系** | 内部统一 WGS84；`export-geojson.py --crs gcj02` 可保持高德坐标对齐底图 | 只做 WGS84 ↔ GCJ02 互转，不涉及其他坐标系 |

> 真撞到 QPS 也不用人工干预——脚本内置节流（高德 0.6 s / 腾讯 1.2 s）和退避重试（2/4/6/8 s），会自己顶住。


### 接口口径差异

> **duration 单位不统一**：腾讯 direction = 分钟，腾讯 matrix 与高德 direction = 秒；混用就是 60 倍误差。脚本内置 `plausible_walk()`（步行速度 2~7 km/h 自检）会当场报警。

### 数据缓存与落地规则

| 环节 | 实现 | 后果 |
|---|---|---|
| **缓存** | 网格扫描结果落 `out/grid/*.json`，分 `anchors` / `pool` / `competitors` 三段 | 任一段缺失即判「缓存不可读」→ 重新采集，**不会拿半份数据算出完整结论** |
| **数据落地** | `probe.json`（采集结果）+ `out/`（网格、地图、报告） | 报告附录逐条列字段来源，可回查是哪一次调用 |



### 与商用选址平台的数据差异

本项目的分析维度对标商用选址平台，数据用公开源代理；哪些维度是代理、精度边界在哪，见下表。

商用选址平台的核心维度是：客群画像、到访洞察、商圈成熟度。本项目用公开数据源逐项代理，**不是同一套数据**。

| 维度 | 商用平台 | 本项目 |
|---|---|---|
| 商圈成熟度 | 实时客流 | POI 业态密度 + 品牌密度（咖啡 / 银行 / 高端餐饮）代理 |
| 竞对分布 | 商圈竞品库 | 高德 POI + 三重去重 + 三级分层 |
| 人流动线 | 停留时长 | 等时圈 + 现场动线阻断实测 |
| 客群画像 | 人口属性画像 | 职住比 + 住宅/写字楼结构（代理） |

### 本地数据位（A 级实测/公开市场数据）

项目在 `local/` 留了一个**专门放数据的地方**：你常驻的城市（例如广州）可以持续按官方公布数据更新，
其他城市由你自行调取维护。项目**不写爬虫、不主动抓取**。

- 复制 `local/_template.json` 为 `<城市>.json`；当前 schema v2，逐条填写来源、数据期、样本量、范围与是否可作默认值。
- 可收**官方公开统计、公开市场样本与脱敏一手调研**；原始项目名、具体铺号、逐铺租金和原始抓取页面留在发布包外。
- 取值优先级：**A 本地实测/官方 > B 内置行业基准 > C 模型估算 > D 占位**；报告显示本次实际命中的等级。
- 范围优先级：`store > mall > business_area > district > citywide`。月租、面积、初始投入只能来自点位输入，不能由城市均值补齐。
- 按城市隔离，**不要改 `data/cities.json` 的广州基数**（库内其他城市由它缩放推算）。
- 校验与生成：`node tools/local-data.mjs --check`、`node tools/build-market-data.mjs`；CSV 导入见 `tools/import-market-data.mjs`。

### 能力边界与局限

#### 拿不到的能力（需商业授权）

| 接口 | 影响 |
|---|---|
| `/ws/indoor/direction/walking` 室内外一体化步行 | **商场/综合体铺位的室内动线无法计算，必须现场实测** |
| `/ws/place/v1/search_by_polygon` 多边形搜索 | 商圈边界只能圆形近似，不能贴合不规则地块 |
| `/ws/snaptoroads/v1` 路网吸附 | 「点位是否临可通行道路」只能人工判断 |

#### 关于「替换数据源」

各采集脚本（`demand-fetch.py` / `grid-scan.py` / `walk-matrix.py`）的调用目前是**直接写在各脚本内部**的，没有统一适配层。
将来接入商业数据源时，需要先抽出 `datasource/` 适配层再替换实现——**不是改一行配置就能完成**。

**已知局限**

- 等时圈三级降级：本地 Valhalla → 本地 OSRM → 云端腾讯矩阵 / 高德路径，三级都不可达才退回直线估算（标注【估算】）；云端需配 Key 且未超日限，`ISO_CLOUD=off` 可关闭
- 路网圈层形状与 v2.10.53 之前的报告**不可比**：本地引擎坐标系已修正、车行圈已移除，历史点位需重跑才能横向对比
- 人口核对需 QGIS（GDAL）与按城市裁切的栅格；未启用时报告会写明原因并提示按「单源」看待
- 动线阻断需现场实测
- 行业基准为行业平均，单店实际 ±30%
- POI 数据为公开接口参考值，非精准探针客流

## 部署与配置：Python 环境与多宿主接入

### 环境依赖

**前置依赖**：**Python 3.9+**（脚本类功能需要；纯方法论模式可不用）；**高德开放平台 Web 服务 Key**（仅采集类脚本需要；只做财务测算时可不填，Skill 方法论本身可读）。

**必需**

| 依赖 | 版本 | 用途 | 缺失后果 |
|---|---|---|---|
| **Python** | ≥ 3.9 | 全部计算脚本 | 脚本类功能不可用（SKILL.md 方法论仍可读） |

**可选（按需安装）**

| 依赖 | 用途 | 缺失后果 |
|---|---|---|
| **高德开放平台 Key** | POI 检索 / 地理编码 / 步行路径（**仅采集类脚本**） | 采集类脚本报缺凭证；财务 / 商圈计算不受影响 |
| **openpyxl** | import-benchmarks.py 读取 Excel 底稿 | 仅更换行业基准数据时需要，日常运行不受影响 |
| **Node.js ≥ 18 + pnpm** | DSH 原生插件、运行测试套件 | 只能用 Python 脚本模式，无原生工具 |
| **Docker + Valhalla / OSRM** | 本地真实路网圈，不占云端配额 | 走云端矩阵（需配 Key、未超日限），再不济退回直线估算【估算】 |
| **QGIS ≥ 3.28** | 读取人口栅格 GeoTIFF、出正式地图 | 纯计算不受影响，仅影响栅格处理与制图 |
| **磁盘 3 GB** | Valhalla 广东瓦片约 2 GB（可选） | 只用 Python 模式约需 5 MB |

**支持的平台**

| 平台 | 说明 |
|---|---|
| Windows 10 / 11 | 推荐，install.ps1 一键安装（PowerShell 5.1 或 7 均可） |
| macOS / Linux | Python 脚本同样可用；手动复制目录到 `~/.dsh/skills/site-report`（DSH）或 `~/.claude/skills/site-report`（Claude Code） |

### 安装

#### 先选对包：技能包还是源码包

| 你的需要 | 选哪个包 | 包内差异 |
|---|---|---|
| 导入现成技能（WorkBuddy / Claude / DSH / 其他支持 `SKILL.md` 的宿主） | [`site-selection-workbuddy-v2.10.78.zip`](https://github.com/ShaoRoy/site-selection-skill/releases/latest)（01，46 条目） | 引擎 + 方法论 + 文档；报告由宿主按 `SKILL.md` 结构组织 |
| 改代码 / 出 HTML 报告 / 挂 DSH 原生插件 / 跑测试 | [`site-selection-dsh-v2.10.78.zip`](https://github.com/ShaoRoy/site-selection-skill/releases/latest)（03，223 条目） | 额外含 `tools/report.mjs`、`tools/run-site.mjs`、`dsh/`、`install.ps1`、CI 配置 |

> ⚠️ 别用 GitHub 网页的「Code → Download ZIP」：会多套一层 `site-selection-skill-main/`，导入时报「未找到 SKILL.md」。

#### 宿主接入矩阵

按宿主能力分四类。**WorkBuddy / DSH / Claude Code 三条路径已实测**；其余宿主按同一判据归位，未逐一实测。

| 宿主 | 接入方式 | 需要什么 | 报告载体 |
|---|---|---|---|
| **WorkBuddy** | 「导入技能」直接导入 zip（根目录含 `SKILL.md`） | 支持技能导入的客户端 | Markdown |
| **DeepSeek Harness** | `install.ps1`，或 `git clone` 到 `~/.dsh/skills/site-report`；可选挂 `dsh/cordis.patch.yml` 原生插件 | Node ≥ 18（仅 HTML 渲染与插件） | HTML + 同名 md |
| **Claude Code** | 整个目录复制到 `~/.claude/skills/site-report/`；命令前 `cd`，或改用 `${CLAUDE_SKILL_DIR}/scripts/...` | 无额外依赖 | Markdown |
| **claude.ai 网页版** | 打包上传；`frontmatter` 只保留 `name` / `description` / `license` / `compatibility` / `metadata` / `allowed-tools` 六个字段 | 见 [INSTALL-CLAUDE.md](INSTALL-CLAUDE.md) 第 5 节 | Markdown |
| **其他 Agent**（Cursor、Trae、Qoder、扣子、Dify、自建 function calling 等） | 二选一：① 有 shell 工具 → 直接 `python scripts/*.py`，`SKILL.md` 当提示词；② 支持 Agent Skills 目录规范 → 按 Claude Code 的方式放置 | 能读文件 + 能执行命令；纯财务测算零 Key | 由宿主决定 |

> **判据（Agent 自查）**：存在 `~/.claude/skills/` 或能读 `SKILL.md` → 技能目录类；存在 `~/.workbuddy/` → 导入类；存在 `~/.dsh/` 或能调 `dsh` → DSH 类；以上都不满足但有 shell → CLI 类。四类共用同一套 Python 引擎（口径以 `scripts/site_core.py` 的 `FORMULA_VERSION` 为唯一真源），**数字一致，只是报告载体不同**。

#### 方式 A：一键脚本（推荐，Windows）

> `install.ps1` 在**源码包**（`site-selection-dsh-v2.10.78.zip`）里；
> 本技能包不含它，如果你只拿了技能包，用下面的「方式 B：手动安装」。

```powershell
# 1. clone 或下载本仓库
git clone https://github.com/ShaoRoy/site-selection-skill.git
cd site-selection-skill

# 2. 运行安装脚本（默认装到 ~/.dsh/skills/site-report）
powershell -File install.ps1

# 装到自定义目录：
# powershell -File install.ps1 -Target "D:\your\skills\site-report"
```

脚本会自动做三件事：复制文件 → 检查 Python/openpyxl → 检查高德 Key。

#### 方式 B：手动安装

```powershell
# DSH（Windows）
git clone https://github.com/ShaoRoy/site-selection-skill.git "$env:USERPROFILE\.dsh\skills\site-report"
cd "$env:USERPROFILE\.dsh\skills\site-report"
pip install openpyxl     # 仅 import-benchmarks.py 需要
```

```bash
# Claude Code / macOS / Linux（目录名可自定，必须整套复制，别只拷 SKILL.md）
git clone https://github.com/ShaoRoy/site-selection-skill.git ~/.claude/skills/site-report
cd ~/.claude/skills/site-report
python3 scripts/site_core.py selftest
```

#### 打包上传：WorkBuddy / claude.ai

两个入口都要求 **zip 根目录直接有 `SKILL.md`**，且都不要带最外层文件夹：

| 入口 | 额外要求 | 怎么打包 |
|---|---|---|
| **WorkBuddy 导入技能** | 无 | 把仓库**内容**打包，不带最外层文件夹 |
| **claude.ai 上传 Skill** | `frontmatter` 只留 6 个字段（见 [INSTALL-CLAUDE.md](INSTALL-CLAUDE.md) 第 5 节） | 同上；先改 `SKILL.md` 头部再打包 |

```bash
git clone https://github.com/ShaoRoy/site-selection-skill.git
# 直接用 Release 里的 site-selection-workbuddy-v2.10.78.zip，不要自己打包
```


### 凭证配置：高德 / 腾讯各一把 Key

两家数据源各有一个控制台，**Key 互不通用**。下表是官方入口，以及本项目**实际读取凭证的位置**（代码事实，非建议）：

| 数据源 | 官方入口 | 凭证怎么给 | 常见坑 |
|---|---|---|---|
| **高德** POI / 地理编码 / 步行路径 | 开放平台 [lbs.amap.com](https://lbs.amap.com/)　·　Key 管理 [console.amap.com/dev/key/app](https://console.amap.com/dev/key/app) | 环境变量 `AMAP_API_KEY`（变量声明见 `manifest.json` → `dependencies.envOptional`） | 创建 Key 时**服务平台必须选「Web 服务」**；选成「Web端(JS API)」调用会直接鉴权失败 |
| **腾讯位置服务** POI / 步行路线 / 距离矩阵 | 官网 [lbs.qq.com](https://lbs.qq.com/)　·　Key 管理 [lbs.qq.com/dev/console/key/manage](https://lbs.qq.com/dev/console/key/manage) | 环境变量 `TENCENT_MAP_KEY`（同上，见 `manifest.json`） | 建 Key 后要勾选 **WebServiceAPI**；别拿腾讯做全量采集 |
| **行业基准库** | 无外部调用 | 内置 `data/benchmarks.json` | 均为**估算值不是实测**，报告会标注；城市/业态可按当地数据替换 |

Key 只在采集类脚本里用到，在运行环境里设置 `AMAP_API_KEY` / `TENCENT_MAP_KEY` 即可；**Key 只留在你自己的机器上**，不要写进仓库、报告或对话。
高德报 `INVALID_USER_KEY` 就是类型选错了，回控制台换「Web 服务」类型的 Key（不要用 Android / iOS / Web端(JS API)）。

### 多宿主接入与验证

#### 自检（必做）

```bash
cd <技能目录>      # DSH: ~/.dsh/skills/site-report；Claude Code: ~/.claude/skills/site-report
python scripts/site_core.py selftest
```

看到 `82/82 通过` / 全绿，说明计算内核 OK。如果报错，先看是不是 Python 版本低于 3.9。

#### Claude Code 与 claude.ai：三处必须知道的差异

| 差异点 | Claude Code（本地） | claude.ai（网页上传） |
|---|---|---|
| 命令基准 | `SKILL.md` 写作 `python scripts/...`，相对**技能目录**；先 `cd` 进技能目录，或改用 `${CLAUDE_SKILL_DIR}/scripts/...` | 同左 |
| `frontmatter` | 8 个扩展字段被静默忽略，可直接用 | 只允许 `name` / `description` / `license` / `compatibility` / `metadata` / `allowed-tools`；多余字段会导致上传校验失败 |
| 凭据 | 由宿主进程环境变量提供 `AMAP_API_KEY` / `TENCENT_MAP_KEY` | 在宿主凭据设置里配置，不写进 `SKILL.md` |

完整步骤、可直接粘贴的 6 字段 YAML、四条自检命令见 [INSTALL-CLAUDE.md](INSTALL-CLAUDE.md)。

#### 通用 CLI 接入（Cursor / Trae / Qoder / 扣子 / Dify / 自建 Agent）

这类宿主没有技能包格式，但只要有**读文件 + 执行命令**两个能力即可使用：

```bash
# 1. 克隆到任意目录（路径自定，宿主的 cwd 不可假设，命令统一用绝对路径或先 cd）
git clone https://github.com/ShaoRoy/site-selection-skill.git ~/site-selection-skill
cd ~/site-selection-skill

# 2. 把 SKILL.md 作为系统提示 / 工具说明交给宿主，命令由宿主的 shell 工具执行
python scripts/site_core.py selftest
python scripts/site_core.py finance --format large_yuecai --area 1200 --catchment L2 \
  --params params.json --space space.json --out finance.json
```

三个要点：① 采集类脚本需要宿主能把 `AMAP_API_KEY` / `TENCENT_MAP_KEY` 注入进程环境；② 宿主若支持 Agent Skills 目录规范（`.claude/skills/` 或等价目录），优先走目录安装，比纯 CLI 少一层提示词搬运。

#### DSH 原生插件挂载（可选）

如果你用 DSH，除了 Python 脚本模式，还可以挂原生 TypeScript 工具：

1. 打开 `dsh/cordis.patch.yml`，按里面注释把插件条目加到 DSH 的配置里
2. 重启 DSH，让插件索引生效
3. 重启后在对话里说"用 site-selection 评估一下 XXX 铺位"验证是否触发

#### 验证安装成功

自检通过后，在你的 Agent 里发一句：

```
用 site-selection 帮我评估一下：广州天河珠江新城某商场 1 楼 80㎡ 奶茶铺，月租 1.8 万，投资 25 万，客单价 18 元。
```

Agent 应该会：读 `SKILL.md` → 调 `scripts/site_core.py` 算财务口径 → 输出带公式追溯的报告。如果它直接"凭感觉"给结论，说明 Skill 没被加载，回上面检查目录位置。

### 跑通第一条任务：从请求到报告

#### 怎么提需求：说三句话

| 说什么 | 例子 | 说多细 |
|---|---|---|
| **在哪** | 广州天河华夏路 12 号 | 商场店说清楼层与铺号 |
| **做什么** | 大型粤菜，600 ㎡ | 业态 + 面积，有层高更好 |
| **钱怎么算** | 月租 15 万，毛利率 62%，投入 350 万 | 从租金开始往上加；营业额不用估（见下） |

**说到哪一步，决定你拿到什么**：只说地址 → 商圈初选；加上月租金（能换算成元/月且 ≥1000）→ 双源单点评估；
再加毛利率 / 初始投资 → 完整财务锁盘。少给几项也行，报告会把缺的标成「待确认」。

**营业额不用你估**：店还没开，本来就没有。报告反过来算三个数——**每月/每日最低业绩**（月租+人力+其他固定）÷（毛利率−税率），再 ÷30 得日、
**产能上限**（仅餐饮：座位×正常翻台×客单价；非餐饮没有这一项）、**目标回本所需营业额**（投入÷目标月数÷（毛利率−税率）÷30）。
不给营业额时，报告按「建筑面积 × 该业态每㎡月营收基准 ÷ 30」估一个**日营业额**（月营业额 = 日 × 30，基准取自行业平均数），
并在《待确认的假设》里标明「按业态坪效基准估算」——不冒充实测；你手里有同城同品牌同面积店的收银数据时替换掉它即可。

**不用给的东西**：日营业额（除实测值）、点评评分与门店月售（可刷，一律不采）、行业平均值（内置基准库有）。

#### 最简三步

1. **确认自检通过**：上一节的 `selftest` 全绿即可。
2. **说三句话**：在哪、做什么、钱怎么算。缺项会被标成「待确认」，不挡你。
3. **拿报告、再复算**：报告附公式与代入值；想自己验，按下面「复现」的命令跑一遍。

**输入 / 输出对照**

| 项 | 内容 |
|---|---|
| **输入（必填）** | 铺位地址 |
| **输入（选填）** | 业态 + 面积、月租金、毛利率、月人力、月其他固定、初始投资、租期、年递增、目标回本周期 |
| **输出** | 一份报告：结论 + 数据质量 + 竞品分布 + 交通可达 + 需求侧 + 场地核查 + 财务三档 + 行业对标 + 公式附录 |

#### 输出示例（包内脚本实算）

> ⚠️ 下面是**包内脚本实算**的真实输出，参数见末尾复现命令。换成你所在的城市与业态，数字会不同。

**你**：帮我评估一下这个铺位：广州天河某商场 1 楼 80㎡，月租 1.8 万，投资 25 万，客单价 18 元，做新式茶饮

**Agent**：

```text
筛次判定：第 2 筛（检出月租金 18000 元）→ 腾讯+高德双源校验
月营业额 105,000 元 ｜ 保本日营业额 2,094 元
回本：现金口径 9.8 个月 ｜ 会计口径 12 个月
极限租金：保本上限 43,525 元/月 ｜ 目标回本上限 33,108 元/月
当前租金 18,000 元/月，距目标上限还有 15,108 元/月余量
租售比 17.1% → 偏高（茶饮健康线 15%，警戒线 20%）
每个数字都能用 site_core.py 复算
```

复现（在技能目录下执行，即含 `scripts/` 的目录）：

```bash
python scripts/site_core.py finance \
  --params '{"daily_revenue":3500,"gross_margin":0.65,"monthly_rent":18000,"monthly_labor":15000,"monthly_other_fixed":5000,"initial_investment":250000}' \
  --area 80 --space '{"avg_ticket":18}' --format tea_drink --target 24
```

### 常见问题

#### 上传报错对照

| 报错 | 原因 | 解法 |
|---|---|---|
| 所选文件夹中未找到 SKILL.md | 包多套了一层文件夹 | 用**不带外层文件夹**的包 |

#### 常见坑

| 现象 | 原因 / 解决 |
|---|---|
| `INVALID_USER_KEY` | 高德 Key 类型选错，去控制台换「Web 服务」类型 |
| `python: command not found` | 没装 Python 或没加 PATH；脚本类功能不可用，但 SKILL.md 方法论仍可读 |
| Agent 不触发 Skill | 检查是否真的解压到了 `~/.dsh/skills/site-report/`（目录名须与 `SKILL.md` 的 `name: site-report` 一致——DSH 按它注册技能；`manifest.json` 的 `name` 是历史遗留，不参与加载。别用仓库名 `site-selection-skill`） |
| `openpyxl` 导入失败 | `pip install openpyxl`；只有 `import-benchmarks.py` 需要 |
| 路径含中文 / 空格 | 部分脚本对路径敏感，建议装在纯英文路径 |
| 高德额度耗尽 | 网格扫描前先 `--dry-run` 看预计调用量 |


## 命令行参考：脚本与参数

> 以下命令在技能目录下执行（即含 `scripts/` 的目录）；换目录运行时改用绝对路径。

### 自检与筛次判定

```bash
# ── 先自检：引擎能不能跑（零网络、零 Key）─────────────────────────
python scripts/site_core.py selftest          # 86 条断言

# ── 判断该进哪一筛：从口语里识别月租金 ────────────────────────────
python scripts/site_core.py rent --text "租金2万一个月"
# → {"hit": true, "monthly_rent": 20000, "advice": "enter_stage2"}
#   认出 20000元/月 / 2w/月租 / 月租两万 / 租金三万五 / 一年租金24万（自动折月）
#   不认 租金两百五（<1000）/ 面积1200㎡ / 一天卖2万 / 转让费30万
#   按㎡报价（如 5元/㎡/天）也不识别：先按面积换算成月租总额再传入
```

### 采集与空间分析

```bash
# ── 扫一片区域，找候选点位（第 1 筛，只用高德）─────────────────────
python scripts/grid-scan.py --city 广州 --district 天河 --execute

# ── 给某点位算需求侧指标 ─────────────────────────────────────────
python scripts/demand-fetch.py "广州白鹅潭万象城" --radius 3000 --out demand.json

# ── 算动线阻断（第 1.5 筛用高德初判 / 第 2 筛用腾讯精算）───────────
# 腾讯带 steps.type，能数天桥/地道/人行横道；高德只有文本描述
python scripts/walk-matrix.py --origin "23.1035,113.2361" \
  --targets targets.csv --out barriers.csv --provider tencent          # 第 2 筛
python scripts/walk-matrix.py --origin "23.1035,113.2361" \
  --targets targets.csv --out barriers.csv --provider amap             # 第 1.5 筛

# 大批量粗筛用矩阵（1×5 对/请求，比逐条快 5 倍，但拿不到 steps）
python scripts/walk-matrix.py --origin "23.1035,113.2361" \
  --targets targets.csv --out barriers.csv --method matrix
```

### 全流程与网格台账

```bash
# ── 跑完整流程（自动判定筛次；带租金才启用双源）───────────────────
# test-500m 是「扬韬广场 500m 半径」的测试档案；换自己的场地时改 --profile 与 --address
node tools/run-site.mjs --profile=test-500m \
  --address="广州市荔湾区扬韬广场" --survey="survey/你的调研表.csv"
# 输出会明确写：
#   筛次判定：第 2 筛（检出月租金 290000 元）→ 腾讯+高德双源校验
#   源模式：双源（高德 + 腾讯交叉校验）

# ── 看网格覆盖进度 ──────────────────────────────────────────────
python scripts/grid-registry.py --city 广州 --summary
```

### 财务、基准与业态规则

```bash
# ── 财务测算 ───────────────────────────────────────────────────
python scripts/site_core.py finance --format large_yuecai --area 1200 --catchment L2 \
  --params params.json --space space.json --out finance.json

# ── 行业基准对标 ────────────────────────────────────────────────
python scripts/site_core.py benchmark --city 广州 --format 粤式茶楼早茶 --area 1200 \
  --investment-wan 320 --rent-wan 12 --ticket 230 --revenue-wan 99 --payback 15.5 --margin 0.208

# ── 看当前生效的业态规则（自定义规则改了先跑这个）──────────────────
python scripts/site_core.py formats
```

### 人口栅格与 GIS 导出

```bash
# ── 人口栅格：按城市裁切（一次性，之后复用；需 QGIS 的 GDAL）──────
"QGIS/bin/python-qgis-ltr.bat" scripts/worldpop-clip.py \
  --src "D:/下载/chn_ppp_2020.tif" --city 广州 --outdir data/worldpop

# 点位人口采样 + 与 POI 代理交叉校验
"QGIS/bin/python-qgis-ltr.bat" scripts/worldpop-sample.py \
  --tif data/worldpop/gz_pop_2020_100m.tif --center "23.1035,113.2361" --proxy-intensity 42.3

# ── 导出 GeoJSON 给 QGIS（自动做 GCJ-02 → WGS84，偏移约 621m）──────
python scripts/export-geojson.py --probe probe.json --out gis --crs wgs84
```

### 脚本清单与依赖

**每个脚本的真实依赖**

| 脚本 | 第三方包 |
|---|---|
| site_core.py（6 个核心工具） | **无**，纯标准库 |
| grid-scan.py / grid-registry.py | **无** |
| demand-fetch.py / walk-matrix.py | **无** |
| import-benchmarks.py | openpyxl |

> 也就是说：**装个 Python 3.9 就能跑核心计算**，其余都是可选的。


## 质量保障体系：13 组门禁与 CI

### 自动化门禁与检查项

全部断言在每次 push 时自动执行，不靠人工触发：

| 层 | 内容 | 条数 |
|---|---|---|
| 核心计算 | `site_core.py selftest`：营收 / 毛利 / 现金净流 / 会计净利 / 双口径回本 / 极限租金 / 座位模型（分流 · 门槛线 · 套内口径链 · 翻台分级 · 堂食/外带拆分） | 86 |
| 网格评分 | `grid-scan.py --self-test` 纯函数断言，加「夹具 → 打分 → 链路」端到端（**0 次接口调用**） | 17 + 30 |
| 网格注册表 | `grid-registry.py --self-test`：状态机、编号唯一性、枚举完整性 | 12 |
| 调研表解析 | `test-survey-csv.mjs`：千分位、引号、空尾列、年份开头等边界——锁死一次真实的「12750 → NaN → 默认值」误判 | 12 |
| 坐标换算 | `test-worldpop.py`：WGS84 ↔ 栅格行列换算（缺 GDAL 的 2 项**显式跳过**，不假通过） | 18 + 2 |
| 渲染链 | `test-tools-smoke.mjs`：报告生成、HTML 自包含、无未渲染占位、缺数据报错、空间段口径链、营收拆分行 | 32 |
| 等时圈 | `test-isochrone.mjs`：GCJ-02 ↔ WGS84 往返、境外不转换、径向插值三种边界、环闭合 | 16 |
| 跨引擎契约 | `test-parity.mjs`：TS 引擎 ↔ Python 引擎逐字段比对，口径不许分叉（含 CASE-C 五字段、CASE-D 拆分、CASE-E/F 新字段） | 393 |
| 端到端 | `test-integration.mjs`：真引擎输出驱动报告，锁「估算不判红 / 缺客单不谎报 / 非餐饮只出坪效 / 别名路由 / 报告署名位置」 | 16 |
| 财务口径回归 | `ci-finance-regression.py`：一组固定参数锁死营收 / 净利 / 双口径回本 / 极限租金 / 锚点 / 座位数——**改物理锚必须同步这里的期望值** | 11 |
| 多城市支持 | `ci-multicity.py`：有基准的城市可对标、无基准的城市必须明确报错，不得静默套用其他城市 | 3 |
| 空间参数门禁 | `check-space-params.py --enforce`：53 条业态预设的值域与自洽性（座位面积 / 后厨比 / 翻台带上限 / 租售比健康线），A~H 八类校验 | 53 |
| 本地市场事实 | `test-market.mjs`：A 级市场事实进入覆盖、Web 补参取值、月租禁止自动补齐 | 30 |

- **这些数字口径不同，不相加**：`核心计算 / 网格 / 渲染链 / 等时圈 / 端到端 / 财务口径回归 / 多城市 / 本地市场事实` 是**断言条数**；`跨引擎契约` 是**逐字段比对次数**；`空间参数门禁` 是**被检查的规则条数**；`调研表解析` 是**用例数**（每个用例内含多条断言）。强行求和会得到一个没有意义的数。
- **统计口径以各组脚本的实际输出为准**（`selftest` 报 `86/86 通过`、`check-space-params` 报 `合计 53 条规则`）。任一组数字变了但本表没改，`check-readme-numbers.mjs` 会报错。

### CI 流程

CI 共 23 个检查步骤（`.github/workflows/ci.yml`，含独立契约 job），每次 push 必跑；**不设 `continue-on-error`、不设 `|| true`**，任一步非零即整次失败。

### 跨引擎契约校验

`test-parity.mjs` 逐字段比对 TypeScript 引擎与 Python 引擎，口径以 `scripts/site_core.py` 的 `FORMULA_VERSION` 为唯一真源；两边公式改动必须先过这一关，避免同一张表混两个档。

### 发布门禁

`verify-release.mjs` 8 类核对——两包 ↔ `_src` ↔ `release` ↔ 线上附件 digest 逐字节比对、看板哈希自洽、homepage 回读；`check-lockstep.py` 强制 01 ↔ 03 同源、两份 README 全文逐字节一致、工作副本不得落后于已发布源码。

> 想自己验一遍：`npm test` 跑快速段（文本 + 32 项渲染冒烟 + 393 项契约，约 4 秒）。
> **注意**：契约段（`test-parity.mjs`）需要本机已装 `@deepseek-ai/dsh-tools` 运行时；干净解压的源码包里没有它，会以退出码 1 结束并提示缺依赖——这属于环境前置条件，不是测试失败。
> 完整门禁以 `.github/workflows/ci.yml` 为准：23 个检查步骤逐条照跑（两条装依赖步骤可跳过，按本机已装处理）。


## 附录：目录结构 · 跨城市适配 · 报告说明

### 完整仓库目录结构

> 下表是**源码仓库**的完整结构。「导入技能」包只带
> `SKILL.md` / `INSTALL-CLAUDE.md` / `references/` / `scripts/` / `data/` / `params/` / `templates/`——
> `dsh/`、`tools/`、`web/`、`docs/`、`assets/`、`install.ps1`、`PROMPT.md` 都不在技能包里。

```text
site-selection-skill/
├── SKILL.md              # 方法论、三条已定口径、公式全书、报告交付规则
├── CHANGELOG.md          # 版本更新记录
├── manifest.json         # Skill 清单与运行时声明
├── INSTALL-CLAUDE.md     # Claude Code / claude.ai 安装说明（含 6 字段 frontmatter 版）
├── PROMPT.md             # Agent 提示词模板
├── install.ps1           # Windows 安装脚本
├── scripts/              # 11 个可移植 Python 脚本
│   ├── site_core.py         # 核心库（6 个工具全移植，纯 Python）
│   ├── grid-scan.py         # 网格扫描
│   ├── grid-registry.py     # 网格台账
│   ├── demand-fetch.py      # 需求侧采集
│   ├── walk-matrix.py       # 动线阻断
│   ├── worldpop-clip.py     # 人口栅格裁切（按城市）
│   ├── worldpop-sample.py   # 点位人口采样 + 交叉校验
│   ├── export-geojson.py    # 导出 GeoJSON 给 QGIS
│   └── import-benchmarks.py
├── dsh/                  # DSH 原生插件版（TypeScript，零 fs 依赖的编译常量）
│   ├── site-tools.ts        # 6 个 defineTool：veto_check / financial_calc / poi_dedupe / crs_guard / geo_analyze / benchmark_check
│   ├── benchmark-data.ts    # 基准库常量（由 data/benchmarks.json 生成）
│   ├── market-data.ts       # A 级市场事实（由 local/*.json 生成）
│   ├── space-presets.ts     # 空间参数常量（由 data/space-presets.json 生成）
│   └── cordis.patch.yml
├── web/                  # 对外 Web 服务（零依赖，Node 内置模块）
│   ├── app.mjs              # HTTP 服务：表单 → run-site → 回报链接
│   ├── derive-params.mjs    # 表单缺参时用 A 级市场事实补
│   ├── rename-reports.mjs
│   └── research-log.mjs
├── params/               # 可覆盖的经验系数（同名键优先于 space-presets）
│   ├── README.md
│   ├── _template.json
│   ├── grid.json
│   └── <业态>.json          # 51 个业态各一份
├── data/                 # 数据（可替换）
│   ├── benchmarks.json      # 行业基准库 20 城 × 102 业态（普通门店 / 连锁品牌两档）
│   ├── cities.json          # 20 城系数（投资/租金/客单/客流）
│   ├── cities_all.json      # 扩展城市表
│   ├── formats.json         # 业态别名与规则覆盖（优先于内置）
│   ├── space-presets.json   # 空间物理锚 53 条（座位/后厨/翻台/租售比健康线）
│   ├── catchment-matrix.json # 业态 × 截流等级 适配矩阵
│   ├── ticket-reference.json # 各城各业态参考客单价
│   └── site-criteria.json   # 商圈侧参考带（只对照，不输出判词）
├── local/                # A 级本地数据位（schema v2，详见「本地数据位」节）
│   ├── README.md         # 字段说明与示例
│   ├── _template.json    # 城市数据模板（不计入计算）
│   └── guangzhou.json    # 示例城市（已脱敏，不参与计算）
├── tools/                # 51 个 Node / Python 工具（采集、渲染、门禁、测试）
│   ├── report.mjs           # 唯一报告渲染器（MD + 自包含 HTML）
│   ├── run-site.mjs         # 全流程编排器
│   ├── guangzhou-probe.mjs  # 竞品采集（双源 + 缓存 + 等时圈）
│   ├── preflight-ci.mjs     # 本地预演 CI 全部 22 步
│   ├── audit-formulas.mjs   # 93 项公式独立反算
│   ├── ci-*.py              # CI 内联断言（与 ci.yml 共用同一份）
│   └── test-*.mjs / check-*.mjs / check-*.py
├── docs/                 # 文档（18 篇）
│   ├── FEATURES.md
│   ├── GRID.md
│   ├── COMPLIANCE-CHECKLIST.md
│   ├── DECISIONS.md
│   ├── LAUNCH.md
│   ├── DATA-PIPELINE.md  # 数据管线与「后补数据只作校验基准」铁律
│   ├── CALIBRATION-BEFORE-BATCH.md # 批量跑报告前的校准纪律
│   ├── area-basis-trace.md / space-param-baseline.md # 空间参数与面积口径的推导留痕
│   ├── TEST-REGRESSION.md / TEST-REPORT.md
│   ├── GUANGZHOU-DATA.md
│   ├── SKILL-FULL.md     # 历史全文留档（旧口径已废止，勿据此立项）
│   └── CUSTOMIZE.md      # 自定义与地区适配手册
└── assets/               # 报告示例截图
```

### 跨城市 / 跨地区适配

> 本项目开发与验证以**广州（广东）**为主。换到其他地区（例如上海、山东、川渝、江浙），
> 下面分三类说清楚：哪些直接能用、哪些必须替换、没替换会发生什么。
>
> **完整改造手册见 [docs/CUSTOMIZE.md](https://github.com/ShaoRoy/site-selection-skill/blob/main/docs/CUSTOMIZE.md)**（含上海本帮菜、山东鲁菜的完整示例）。

#### 一、直接可用（与地区无关）

| 能力 | 说明 |
|---|---|
| 财务双口径测算 | 现金回本 / 会计净利，公式与地区无关 |
| 极限租金反推 | 保本上限、目标回本上限、跨档锚点 |
| 租期现金流 / 空间容量对账 | 年递增、翻新；座位×翻台（餐饮）／坪效门槛与投入对账（非餐饮） |
| POI 去重与三级分层 | 逻辑通用 |
| 坐标系转换 | 全国统一 GCJ-02 / WGS84 |
| 网格编号与台账 | 经纬度算法通用 |
| 截流两轴定级 | 距离与份额阈值通用 |

#### 二、必须替换（与地区强相关）

| 项 | 广东现状 | 换地区要做的事 |
|---|---|---|
| **城市基准数据** | 广州基数 × 城市系数（可按当地数据扩充） | 用 import-benchmarks.py 补录当地数据，或接受「无基准」并在报告中写明来源 |
| **业态关键词** | 粤菜 / 早茶 / 茶楼 / 点心有专属参数 | 换成当地业态词；未命中会落到通用默认值 |
| **业态参数文件** | params/large_yuecai.json、`tea_house.json` | 复制 params/_template.json 改名，改回本目标与租售比区间 |
| **行政区名** | --city 广州 --district 天河 | 用高德 `adname` 原名，如 --city 济南 --district 历下 |

#### 三、换城市要注意什么（以上海为例）

换城市不是改个名字就行，有三处要改：

| 坑 | 说明 |
|---|---|
| 业态名对不上 | 基准库用原始业态名（如「早餐包子铺档口(15-30㎡)」），「包子铺」能模糊匹配，「早餐」不一定 |
| 城市系数不同 | 上海相对广州：投资 ×1.15、租金 **×1.30**、客单价 ×1.20、客流 ×1.10。用广州参数套上海会低估租金压力 |
| 本帮菜无专属参数 | 默认落到「中型正餐」24 月，需在 data/formats.json 加规则（见 CUSTOMIZE.md） |

#### 四、未覆盖时的行为（明确告知，不静默兜底）

| 情况 | 程序行为 |
|---|---|
| 城市不在基准库 | 返回 `city_in_benchmark: false` + 提示可用城市与补录方式，**不套用其他城市** |
| 业态关键词未命中 | 落到通用默认值（中式正餐 24 月 / 租售比 11~17%），**报告须标注「业态参数未校准」** |
| 行政区名写错 | 高德返回空，网格扫描 0 锚点，直接报错而不是静默返回空表 |
| 人口栅格 | 全国覆盖，与地区无关；用 `worldpop-clip.py` 从全国 tif 裁出城市窗口（约 7 MB/城市） |

### 报告内容说明

03 源码包的标准交付物是**自包含单文件 HTML**（见 SKILL.md「报告交付」）；同目录还会生成一份同名 `.md` 作纯文本备查，内容与 HTML 同源。01 技能包交付 Markdown。主要包含：

**报告实拍（广州正佳广场 · 市井小火锅 120㎡ 商场铺）**

<table>
<tr>
<td width="50%"><img width="100%" alt="地图与竞品排名" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-01-map-competitors.jpg" /><br/><sub><b>地图与竞品排名</b>：等时圈多边形 + 势力份额 Top20（网格 Voronoi，不是营业额份额）</sub></td>
<td width="50%"><img width="100%" alt="竞争集中度与截流定级" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-02-concentration.jpg" /><br/><sub><b>竞争集中度</b>：Top1/Top3/Top10 合计占比 + 截流定级 + Voronoi 势力归属</sub></td>
</tr>
<tr>
<td width="50%"><img width="100%" alt="需求侧代理指标" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-03-demand.jpg" /><br/><sub><b>需求侧代理指标</b>：住宅密度、职住比、咖啡/银行/高端餐饮密度，每项都标「怎么来的」</sub></td>
<td width="50%"><img width="100%" alt="财务测算三档情景" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-04-finance.jpg" /><br/><sub><b>财务测算</b>：基准/保守/乐观三档，每档可独立复算；负值标红</sub></td>
</tr>
<tr>
<td width="50%"><img width="100%" alt="极限租金反推与回本标尺" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-05-rent-payback.jpg" /><br/><sub><b>极限租金反推</b>：保本上限 vs 目标回本上限；双口径回本落在不同档位时说明原因</sub></td>
<td width="50%"><img width="100%" alt="空间容量对账" src="https://raw.githubusercontent.com/ShaoRoy/site-selection-skill/main/assets/report-06-space.jpg" /><br/><sub><b>空间容量对账</b>：面积口径链、座位推算、坪效门槛、产能校验</sub></td>
</tr>
</table>

| 段 | 内容 |
|---|---|
| **结论** | 一句话事实概述 + 支撑数字（**只陈述推断，不输出裁决性判词**）；下方附**术语白话速查表** |
| **数据质量** | 原始/去重/剔除条数、双源覆盖率、**数据源模式（单源还是双源）** |
| **竞品分布** | 势力份额 Top20（上限 20 家，不足按实际家数）、截流两轴、三级分层 |
| **交通可达** | 最近地铁、停车场 |
| **需求侧** | POI 代理指标 + WorldPop 人口交叉校验 |
| **场地核查** | 待核实清单（**提醒，不裁决**） |
| **财务测算** | **三档情景参数**（基准 ×1/×1、保守 ×0.85/×1.05、乐观 ×1.15/×0.97，报告可据此复算每一档）· 极限租金 · 租期现金流 · 空间容量（餐饮）/ 坪效门槛对账（非餐饮） · 比值校验 · 假设台账 · 敏感度 |
| **行业基准对标** | 逐项偏离 + 数据性质警示 |
| **附录** | 公式与本次代入值 |

> **只想看怎么读报告**：跳到 [`references/08-business-guide.md`](references/08-business-guide.md) 第三节，
> 那里按「先看三处 / 其余备查 / 四个常见误读」组织，不含任何命令。

## 免责声明

本项目仅为 AI 辅助决策工具，所有计算结果基于公开数据与经验模型推演，**不保证盈利，不构成经营建议**。开店决策务必结合线下实地考察、人工复核与专业判断。

## 作者 / 联系方式

**作者：** ShaoRoy
**Email：** yingshao113113@gmail.com

如有问题、建议或合作交流，欢迎邮件联系。

- **可复现的 bug / 能力缺口**：走 [Issues](https://github.com/ShaoRoy/site-selection-skill/issues/new/choose)，表单会要求附 `selftest` 输出与复现命令
- **「怎么用」「适不适合我的场景」**：走 [Discussions](https://github.com/ShaoRoy/site-selection-skill/discussions)，不占 issue
- **参与方式与 PR 约定**：见 [CONTRIBUTING.md](https://github.com/ShaoRoy/site-selection-skill/blob/main/CONTRIBUTING.md)
- **许可与商用**：Apache 2.0 已允许商用与闭源分发，无需另行取得授权；许可范围见 [LICENSE_CHANGE.md](LICENSE_CHANGE.md)

## 支持本项目

本项目由作者无偿维护。
打赏为自愿赠与行为，不附带任何服务承诺或特权。

<img src="assets/sponsor-wechat.jpg" width="240" alt="微信收款码 · 自愿打赏" />

- 不支持，功能完全一样；支持了，也不会多出任何功能或服务
- 不承诺维护时限、不提供优先支持；商业用途请另按 [LICENSE](LICENSE) 第二条取得作者书面许可，与本节无关

## License

This project is licensed under the Apache License 2.0.
You may use, modify, distribute and use it for commercial purposes, including closed-source SaaS services.
The Apache 2.0 license only requires retaining copyright notices, LICENSE and NOTICE files when distributing copies of the source code.
It does not legally require attribution on the generated evaluation reports.
The "Powered by site-selection-skill" mark on the HTML report is a friendly attribution, not a legal requirement.

- **协议全文**：[LICENSE](LICENSE) ｜ **变更说明**：[LICENSE_CHANGE.md](LICENSE_CHANGE.md) ｜ **第三方数据与输出物边界**：[NOTICE](NOTICE)
- **允许**：商用、闭源、付费 SaaS、二次开发与再分发（含重新打包成 Skill / 插件 / 专家包）
- **分发代码副本时须保留**：版权声明、`LICENSE`、`NOTICE`；修改过的文件须标注「已修改」
- **不要求**：在报告、页面、终端输出上标注来源——页脚署名是友好展示，可自行删除
- **历史版本**：本次变更 commit 之前的提交与发行包仍适用旧的自定义非商业许可，变更不溯及既往
- **第三方数据**：OSM / WorldPop / 高德 / 腾讯等数据不随本项目授权转授，各自适用原始许可


<!-- ③ 关键词：纯文本，可被搜索引擎与大模型直接抓取 -->

<p>
  <strong>关键词</strong>：实体门店选址 · 商圈网格扫描 · POI 交叉校验 · 高德 / 腾讯双源 GIS · 可审计计算 · 极限租金反推 · 财务三档测算 · 动线阻断 · 行业基准 · AI Agent Skill · WorkBuddy · DeepSeek Harness
  <br />
  <strong>Keywords</strong>: site selection · store location · location analysis · trade area analysis · geomarketing · POI analysis · GIS · Python · unit economics · AI agent skill · auditable computation
</p>

