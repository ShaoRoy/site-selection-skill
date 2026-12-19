## 2.10.85

**README 口径表述对齐：行业基准对标改为同业态同档 49 城中位，preflight 步数说明同步。**

### README（三处副本同改）

- 能力表「行业基准对标」：「同业态、同城市、同面积的行业均值对标」→
  「同业态同档 49 城中位对标，逐项偏离；`base_error` 业态不参与中位计算」。
- 已知局限：「行业基准为行业平均，单店实际 ±30%」→
  「行业基准为业态典型值（同业态同档 49 城中位），单店实际 ±30%；`base_error` 业态不输出回本中位」。
- 「单一真相源」段补半句：`benchmarks.json` 同时携带口径元数据
  （`revenue_basis` / `daily_customers_basis` / `tier_caveat` / `resolution_method`），用于防止字段名误读。
- 目录树 `preflight-ci.mjs` 注释：「本地预演 CI 全部 28 步」→
  「本地预演 CI 全部 30 步（28 步 CI + README 硬数字 + 基准库审计）」。
- 「13 组门禁 + 28 步 CI」与质量保障体系表保持不变：实测门禁表 13 行、ci.yml 检查步骤 28 个，
  check-readme-numbers 26 处 / 偏差 0。

### 验证

- preflight-ci 30/30；check-readme-numbers 26 处 / 偏差 0；check-lockstep 全部通过。

## 2.10.84

**README 分层：易变数字下沉 docs/审计输出，README 只留入口与指向。**

### README（三处副本同改）

- `行业基准说明` 末尾补一段「口径与数据质量」：
  - 口径定义一句话 + 链接 `docs/benchmark-provenance.md`（存活口径 / revenue 月口径 /
    daily_customers 全口径 / 连锁档头部口径）；
  - 数据质量分布与行级审计指向 `node tools/audit-benchmarks.mjs`，不写死计数；
  - 两句行为说明：默认标准档解析、未命中返回 `resolution_method=default_standard_fallback`；
    `base_error` 业态不计算回本中位。
- 行级统计、分位数、行业参照数字（737/478/930、chain IQR、百胜/海底捞）不进 README，
  只留在 `docs/benchmark-provenance.md` 与审计脚本运行时输出。

### 门禁

- `tools/check-readme-numbers.mjs` 移除易变数字校验：删除「基准库离群行（回本>48月）」检查项
  与 `benchOutlierPb()` 测量函数。README 硬数字门禁回到只校验稳定事实（版本号、文件数、路径）。

### 验证

- preflight-ci 30/30；check-readme-numbers 25 处 / 偏差 0；check-lockstep 全部通过。

## 2.10.83

**基准库口径披露 P1.5：daily_customers 口径、租售比分层、存活口径、chain 分布、档位解析显式化。**

### 口径元数据

- `data/benchmarks.json` 文件级新增 `daily_customers_basis: "all_channel_daily_orders"` +
  `daily_customers_basis_note`：`daily_customers` 是日均单量（全口径，含外带/外卖/堂食），
  不是路过客流、不是堂食人数；由 `revenue_wan × 10000 ÷ 30 ÷ avg_ticket` 反推，不是实测进店客流。
- `dsh/benchmark-data.ts` 由 `_patches/build-benchmark-ts.py` 重生成，新增
  `BENCH_DAILY_CUSTOMERS_BASIS`。两引擎 `benchmark()` 输出透传 `daily_customers_basis`。

### 档位解析显式化（TS ↔ Python 两侧同改）

- 新增输出 `tier_resolved`（standard / chain）与 `resolution_method`
  （`exact_map` / `fuzzy_match` / `default_standard_fallback`）。
  输入含「连锁」但库内无对应连锁业态键时回退 standard 并标 `default_standard_fallback`，
  不再静默。
- 渲染层 `report.mjs`（MD + HTML）、`report-dashboard/bench.mjs`、`payback.mjs`：
  `resolution_method !== 'exact_map'` 时输出一行档位解析提示（`tier_resolved` 动态插值）。

### 审计脚本（只报告，不改值）

- `tools/audit-benchmarks.mjs`：
  - 恒等式输出注明「自洽性检查，非客流真实性验证——daily_customers 由营收÷客单反推」；
  - 租售比分两层：>20% 行业警戒带 737 行 / >30% 极端离群 248 行；
    >20% 按质量拆分 base_ok 478 / base_suspect 5 / base_error 254；
  - chain 净利率分布：n=3087 p25=0.10 / p50=0.13 / p75=0.14 / IQR=0.04 / 区间 0.05~0.206；
  - `daily_customers_basis` 声明状态。
- `check-benchmark-provenance.mjs` 新增 1 项（共 17 项）：`daily_customers_basis=all_channel_daily_orders`
  + note 须写明「不是路过客流」。

### 文档

- `docs/benchmark-provenance.md` 第六节补 4 条（14~17）：
  - 14 `daily_customers` 是全口径日均单量，不可与「路过客流 × 进店率」直接比较；
  - 15 `payback_median` 是「存活门店回本中位」，不是「新店期望回本」；
  - 16 chain 净利率分布 IQR=0.04 是模型生成同质数据，不代表真实连锁层级分化小；
    百胜 16.3%（餐厅利润率）与海底捞 9.35%（净利率）口径不同不可直接对标；
  - 17 档位解析显式化说明。
- 第 11 条补租售比分层与 base_ok 478 行高租金样本（方向偏保守）。

### 验证

- preflight-ci 30/30；check-benchmark-provenance 17/17；check-lockstep 全部通过。

## 2.10.82

**基准库口径修复：base_error 业态不再输出假回本中位；revenue_basis 元数据；连锁档口径标注；审计脚本。**

### 引擎（TS ↔ Python 两侧同改）

- **`payback_median` / `payback_min` / `payback_max` 不再统计 `data_quality=base_error` 的行**：
  6 个 base_error 业态（武汉热干面、轻食/沙拉健康餐、酸菜鱼专门店(太二型) 及各自连锁档）
  基数与外部实测差一个量级，算进中位会产出假基准。这些业态 `payback_median=0`、
  `payback_sample_size=0`、`compares=[]`。`base_suspect`（中式正餐川湘粤家常、烤鱼店）保留参与中位。
- **中位数两侧统一为真中位**（偶数样本取中间两数平均）：此前 Python `pbs[len//2]` 取上中位、
  TS `median()` 取平均，49 城偶数样本下两边不一致。
- **新增输出字段 `payback_sample_size`**（实际参与中位/区间的行数）与 `revenue_basis`。
- **`compares` 清空**：base_error 业态逐项偏离与判定不可用，只保留 `benchmark` 单行原值供追溯；
  两侧 `note` 改写为「该业态基准行 data_quality=base_error……不输出回本中位/区间」。

### 口径元数据

- `data/benchmarks.json` 文件级新增 `revenue_basis: "monthly"`（`revenue_wan` 是万元/月；
  字段名不含「月」是历史命名，25 处消费点均按万元/月使用，不改名）。
- `dsh/benchmark-data.ts` 由 `_patches/build-benchmark-ts.py` 重生成，新增 `BENCH_REVENUE_BASIS`。
- 3087 行 `chain` 行加 `tier_caveat`：连锁档净利率/客流为头部或理想口径
  （全库 chain 中位 13%、正餐茶饮火锅 14~16%，行业头部连锁 5~10%），不等同于加盟商实际净利率；
  `BENCH_FORMAT_MAP` 无「连锁」映射，默认走 standard 档。只标注，不收缩数值。

### 渲染层

- `report.mjs`（MD + HTML）、`report-dashboard/bench.mjs`、`payback.mjs`：
  base_error 业态不再印 `payback_median=0`，改印「回本中位不计算（该业态基准行 data_quality=base_error）」；
  偏离列与判定列一律 `— 不判定`，并补一段「本段只列原值，不作偏离判定」说明。
- 「两套标尺」段与单行基准注：`payback_median` 为 0 时不渲染（原来会印 `0 个月` 并算倍数）。

### 审计脚本（只报告，不改值）

- 新增 `tools/audit-benchmarks.mjs`：三条恒等式 / data_quality 分布 / 离群行标记
  （回本>48 月 930 行、租售比>30% 248 行、坪效<20 元 400 行）/ note 回本月数与数据矛盾 273 行 /
  note 含非本城城市名+数字 288 行 / 「未扣平台抽成与折旧」口径 294 行 / 连锁档净利率对比。
  恒等式 0 处不成立。已接入 `preflight-ci`（恒 exit 0，不阻断）。
- `check-benchmark-provenance.mjs` 新增 3 项：`revenue_basis=monthly`、`chain` 行 `tier_caveat` 齐全、
  base_error 业态在 pv 中一致（16 项）。
- `check-readme-numbers.mjs` 新增「基准库离群行（回本>48月）」实测核对。
- `docs/benchmark-provenance.md` 第六节补 5 条已知限制（revenue_basis / base_error 过滤 /
  离群不删 / 连锁档口径 / 未统一口径项）。

### 验证

- preflight-ci 30/30；check-benchmark-provenance 16/16；check-lockstep 全部通过。

## 2.10.81

**基准来源审查修复：gap 静态字段清理、烤鱼行级同步、门禁 4 项扩到 13 项。**

### 基准来源映射表

- `data/benchmark-provenance.json` 便利店两档的 `gap_decomposition` 删掉静态 `conclusion`
  （写死「约 40 万」）与 5 个静态倍数（`revenue_multiple` / `investment_multiple` /
  `net_margin_multiple` / `payback_multiple` / `rent_ratio_multiple`）。渲染层早已改为
  用 `bench.mjs` 的 `gapVars` 动态计算，静态副本全是广州标准档的写死值，换城市或换档位即错。
- 烤鱼店两键的 `provenance` 标 `base_suspect`，但 `benchmarks.json` 行级仍写 `base_ok` /
  `anchored: false`，且 TS 映射表缺这两个键。已同步 98 行的 `data_quality` / `anchored`
  （`_patches/fix-kaoyu-rows-20261216.py`），并重跑 `build-benchmark-ts.py`（22 → 24 键）。

### 门禁 `tools/check-benchmark-provenance.mjs`（4 → 13 项）

- 解析方式从逐行正则改为字符串感知的括号配对 `scanObject()`：多行条目不再被静默跳过。
- 新增 `gap_decomposition` 字段校验：不许同时存在静态 `conclusion` 与 `conclusion_template`；
  不许残留静态倍数；模板占位符必须能在 `bench.mjs` 的 `gapVars` 里找到。
- 新增 `data_quality.base_ok` 计数声明与实际一致（10 / 4）；`_default.anchored` 必须为 false。
- 新增腾讯 `by_format_category` 覆盖全部 12 个 category；`_payback_reference.bm_format`
  经 category 可命中腾讯品类组。
- 注入测试 8/8 通过：静态 conclusion、静态倍数、未知占位符、pv 与行级不一致、
  TS 多行条目、TS 缺键、恢复基线均能被抓到。

### 文档

- `docs/benchmark-provenance.md` 第六节「已知限制」补 3 条。

### 验证

- check-benchmark-provenance 13/13；preflight-ci 29/29；check-lockstep 全部通过。

## 2.10.80

**基准来源分层 + 租金红线图/基准可信度块修正 + 看板去重。**

### 基准来源分层（新增）

- `data/benchmark-provenance.json`（22+2 键）定义四档 `source_tier`、三档 `data_quality`、
  `anchored`；`benchmarks.json` 行级补齐对应字段。
- `dsh/benchmark-data.ts` 新增 `BENCH_PROVENANCE`（TS 侧读取）。
- 新增门禁 `tools/check-benchmark-provenance.mjs`：校验映射表 / benchmarks 行级 /
  TS 常量三处一致（parity 测试只比财务字段，不覆盖这四个字段）。
- 报告新增「本次基准的可信度」块：判定 / 来源层级 / 影响范围 / 锚点 / 四档口径 /
  覆盖率声明。样式按完整报告惯例（`h3` + `table.kv` + `ttline` 悬停层），
  判定值用 ✅/⚠️/⛔ 前缀，不再用看板那套圆角 tag 胶囊。
- `docs/benchmark-provenance.md` 新增第七节「外部数据源分层与引用纪律」。

### 业态参数

- **租售比分档 B**：21 个正餐/火锅业态健康线 `0.15` / 警戒线 `0.20`（confidence medium），
  快餐保持 `0.10–0.12` / `0.15–0.18`。
- TS 侧 `rentRatioLineFor()` 改读 `SPACE_PRESETS.rules`（删掉硬编码表），parity 393/393。
- 新增门禁 `tools/check-format-constraints.mjs`：反推翻台 = 日客 × 堂食占比 ÷ 座位，
  与 `space-presets.turn × 0.6` 告警线比对，四档 ok / near_warn / below_warn / far_below。

### 报告与看板

- **租金红线图重画**：色带改为「N 个月内回本」/「只能保本」语义（带宽文字移入图下色块图例）；
  租售比健康线/警戒线作为虚线叠加；三条竖线标签错开三行（不再重叠）；
  锚点不可达时整条带变保本区、表内写「不可达」；无财务参数的 probe 不再印 `NaN万`。
- **看板删掉「参数敏感度」板块**（完整报告已有），删除 `tools/report-dashboard/sens.mjs`，
  看板导航 11 → 10 项、图表 11 → 10 个。
- 品牌集中度文案「本圈内」→「扫描范围内」（品牌分组统计的是 1km 扫描范围，不是等时圈）。
- 回本判读四行口径 + 腾讯品类基准（按 `benchmark.category` 映射）。

### 引擎

- **圈内同段竞品口径**：`rings[].inside_same_type`（用 poisFinal 而非 dedupe.kept，
  避免人均重判后两套口径）；报告竞争集中度改用该字段。
- **`POSITIVE_ONLY_PARAMS`**：必填财务参数遇到 0/负值时按「未提供」处理，
  回落业态默认并记入 `defaulted`，不让 0 冒充真实成本/营收进计算。
- `run-site.mjs` 两个 `--reuse` 真 bug：`latest` 改为钉住被复用的 probe（原来扫 `out/`
  根目录会选错文件覆盖别的点位）；新增 `--out-name=<目录名>` 显式指定输出目录。
- 分段名英文 key：`report-labels.mjs` 的 `segmentLabel()` 补「按 key 拆分菜系/规模」，
  `model.mjs` 改用它（原来只查 `SEG_FALLBACK_LABEL` 会直接印 `yuecai_mid` 这类 key）。

### 验证

- preflight-ci 29/29；test-parity 393/393；test-tools-smoke 32/32；
  audit-dashboard 自检 16/16 + 31/31 份报告全绿；
  check-dual-render 24 短语两侧一致；check-lockstep 全部通过。

## 2.10.79

**铺面类型自动判断 + 业态参数校正 + 扩至 49 城。**

### 新功能

- **铺面类型自动判断**：地址解析出的高德 POI type 决定实用率，替代「按面积猜」。
  POI type 含「商场/购物中心/百货」→ mall（实用率 0.57）；含「写字楼/楼宇/产业园区」→ mall；
  其他一切（道路名、住宅区、地铁站、无结果）→ street（实用率 0.80）。
  优先级：调研表 `property_type` > 地址 POI type > A 级市场实测 > 预设。

### 数据校正

- **翻台率按行业基准平均数重校**（32 个 seat_turnover 业态），取值优先级：
  上市公司年报/招股书实测 > 行业区间中位 > 原始底稿反推。营收改为翻台链派生：
  座位 × turn × 堂食占比 × 客单 × 30。
- **烘焙面包改 per_sqm**（rps 2750）：80㎡ 按座位仅 11 座 → 坪效 150 元/㎡/月
  （行业 2000~3500），差 13 倍。面包店产能来自货架+后厨，客流不经过座位。
- **剔除高端中餐酒楼**：跨城回本 90~131 月无稳定基准；粤菜（large_yuecai）对标基准
  改指向「大型酒楼/宴会」。

### 城市扩充 20 → 49

- 一线 4 + 新一线 15（含佛山）+ 二线 30；新增 29 城按 GDP 分档映射现有城市系数；
  benchmarks 2560 → 6174 行。
- `ticket-reference` 20 → 49 城；`catchment-matrix` 50 → 63 业态；
  新增 29 城的社零增速与核心商圈按公开统计公报补齐。

## 2.10.78

**数据源与公式审计 + 报告渲染合规。**

### 数据源核对（全部 7 个 data 文件）

- **`cities.json` 客单价全量重建**：原值按「广州 × 城市系数」拍脑袋缩放，
  与红餐大数据 45 城口径差 −70%~+20%。北京 37→**124.3**、上海 33.2→**72.06**、
  深圳 38→**53.6** 等 11 城按实测值校准；其余 5 城用「年人均餐饮 ÷ 年就餐次数」
  反推（交叉验证：上海 108 次、北京 48.8 次、重庆 169 次，与「北京低频高额、
  重庆高频中额」的报道吻合）。
- **`catchment-matrix.json` 修正数学错误**：原「租金与营业额同乘截流乘数」
  → 租售比恒等于基准、五个等级全同、矩阵零区分度。改为**营业额 × mult、
  租金 × sqrt(mult)**，修正后 L1 有 23 个 fit、L5 有 0 个（49 个 unfit）。
- `ticket-reference.json` / `site-criteria.json` / `benchmarks` 各业态客单价
  核对无误（51 个值多重集完全相等；北京面馆 25.6 元与全城 124.3 看似矛盾，
  实为双峰分布）。

### 公式审计（新增常驻门禁 `tools/audit-formulas.mjs`）

不调用引擎内部函数，所有输出字段按教科书公式独立重算后逐位比对，93 项。
**test-parity 只保证 TS 与 Python 一致，两边一起写错时照样全绿**——这是唯一
能抓到「公式本身写错」的手段。已接入 `npm test` 与 `check:release`。

- **修复：毛利率 ≤ 税率时保本值返回 0**（TS/Python 同源）。贡献率为负时
  每卖一元反而亏钱，固定成本永远收不回，**保本点不存在**。返回 0 会被报告
  读成「零营业额就保本」。改为 -1 约定值 + 下游全部守卫，报告渲染「保本点
  不存在」。
- **修复：空间敏感度「厨房占比」行漏乘实用率**。用建筑面积而非套内面积
  做分母，250㎡×0.85 的店算出 71 座（实际 60 座）。
- **修复：TS 面积偏离率分母补 `Math.abs()`**，与 `judgeDeviation` 写法一致。

### 报告渲染合规

- **-1 是引擎内部约定，不进客户报告**：三档财务表、附录台账的保本日营业额
  与保本翻台率，-1 一律渲染为「无法保本」/「不存在」，不再印 `-1`。
- **Python 侧 probe 的回本判读段不再静默跳过**：`payback_verdict` 为 TS
  独有字段，Python 不产出。原 `if (pv)` 守卫导致整段消失且不报错。改为
  字段缺失时照常展示回本月数并说明判读标签来源。
- 注释统一写明「-1 表示这个数不存在，不是负一元」。

### 验证

14 项门禁全过（含新增 audit-formulas 93 项）；test-parity 393/393；
selftest 82/82；test-tools-smoke 32/32；check-trace-self / check-dual-render
全过；check-lockstep 全通过。

## 未发布 · 广州 A 级数据链

### 数据

- `local/guangzhou.json` 升级到 schema v2，迁入 34 条可追溯 A 级事实：2024Q4 商场铺谈铺统计、8 个广州公开菜单客单样本、市井小火锅/茶楼/大型粤菜的已有用户实操参数。
- 删除 `data/local` 重复镜像，`local/` 成为唯一可编辑数据源。
- A 级记录增加范围、来源类型、样本量、数据期、统计分布、口径和 `eligible_as_default`；同一主源重复时校验失败。
- 点位显式输入继续优先；月租、面积、初始投入禁止由城市均值补齐。

### 运行链

- `run-site`、Python `finance/benchmark`、Web 自动补参与 TS `financial_calc/benchmark_check` 统一读取 A 级事实；报告和 `probe.json` 显示实际命中的来源、等级、范围、样本量与回落项。
- `dsh/market-data.ts` 由 `local/*.json` 自动生成，并纳入新鲜度与跨引擎契约测试。
- 新建 `mid-dining` 标准档案及 `params/mid_dining.json`；修复 `tea.json` 误用 `tea_house` 的问题，补齐 `params/tea_drink.json`。
- 修复无客单价时附录仍把 `-1` 哨兵代入翻台/客流公式的自证失败。

### 验证

- `npm run check:release` 全过：核心自检、380 项跨引擎 parity、30 项市场数据、23 项 JS/Python/TS 市场契约、调研表、网格、空间参数与锁步。
- 用本地缓存完成市井小火锅、新式茶饮、24 小时茶楼、大型粤菜四份端到端报告；附录自证与 MD/HTML 一致性通过。
- GitHub 发布包与 Release 未重新打包发布；源码树、01/03 打包源树和项目内 `.dsh` 已同步。

## 2.10.77

> **报告合规版 + 业态档案大扩充。** 补完整免责声明、删抬头署名、精简等时圈提示；
> 按行业基准库补齐 38 个业态档案，并用大众点评广州真实数据修正 8 个业态的客单价。

### 报告改动

**免责声明（5 条，头尾各一份）**

报告头部新增「⚠️ 重要声明」折叠块（默认展开），页脚追加「免责声明」列表，MD 与 HTML 同源：

| 条目 | 内容 |
|---|---|
| 性质 | 基于公开数据 + 你录入参数的估算结果，不是实地调研，不构成经营、投资、法律或税务建议 |
| 数据不担保 | 数据源有滞后/遗漏/错误，不对准确性、完整性、时效性作任何担保 |
| 决策责任 | 商业决策及后果由你自行承担；租金/客流/证照/消防/排烟/电量必须现场核实 |
| 第三方数据 | POI 与路网来自高德、腾讯，受各自服务条款约束；不转售、不再分发原始数据 |
| 使用许可 | 仅供收到的人自用（可给合伙人、房东、投资人看），不得转售、不得二次分发 |

**抬头署名删除**

`Powered by site-selection-skill | © ShaoRoy` 整行删除（单点报告 + 多方案对比两处）。依据 `LICENSE_CHANGE.md` 该标注非协议义务。`test-integration.mjs` 断言从「含署名」改为「不含署名」。

**等时圈提示精简**

云端等时圈提示只保留「ℹ️ 等时圈为云端真实路网计算（已沿主干道走廊去除细长尖刺）」。删除供应商名、本单消耗对数、当日配额、OD 对计费口径等操作信息——对客户零价值，占版面。

**`check-dual-render.mjs` 短语表扩充**

从 17 条扩到 24 条：新增 5 条免责声明短语（要求 MD/HTML 两侧都有）+ `Powered by site-selection-skill`（要求两侧都不出现）。防止只删一侧或只在一侧加声明。

### 业态档案大扩充（38 个新档案）

**数据来源**：`data/benchmarks.json` 基准库反推（51 个业态中 38 个未映射的）。

**新增文件**：
- `profiles/*.json` — 38 个采集档案（name/archetype/keywords/segments/hardware/rings 等）
- `params/*.json` — 38 个财务参数档案（25 个标准键，从基准行反推）
- `BENCH_FORMAT_MAP`（`run-site.mjs`） — 38 条映射，51 个业态全覆盖

**反推逻辑**：
- 日营业额 → 基准行 `avg_ticket × daily_customers`
- 客单价 → 基准行 `avg_ticket`
- 毛利率 / 月人力 → 业态区间中位（RATIO_BENCH 表）
- 目标回本 → 基准行 `payback_months`
- 来源标注「行业基准反推（用户未提供）」，置信度 0.4（低置信），确保出现在报告「待确认的假设」表里

**`run-site.mjs` params 加载修复**

原来只按 `store_id` 找 `params/<storeId>.json`，profile 的 `params` 字段未被使用。新增候选路径：store_id 找不到时，按 profile 的 `params` 字段找业态名对应的 params 文件。

### 客单价修正（按大众点评广州真实数据）

用大众点评广州站真实商家页（22 品类 × 15 家 + 3 品牌搜索 × 15 家 = 375 个样本）交叉验证，修正 8 个业态：

| 业态 | 修正前 | 修正后 | 依据 |
|---|---|---|---|
| 西餐/牛排馆 | 125~232 | 78~143 | 点评中位 115 |
| 日料(中小/回转寿司) | 94~174 | 71~131 | 点评中位 101 |
| 高端日料/Omakase | 312~579 | 150~250 | 点评无 Omakase，基准 500 严重偏高 |
| 韩式烤肉 | 75~139 | 43~81 | 点评中位 62 |
| 自助餐 | 81~151 | 139~257 | 点评中位 198（酒店自助） |
| 高端直营茶饮(奈雪型) | 22~41 | 13~25 | 奈雪广州中位 19 |
| 煎饼/手抓饼档口 | 6~12 | 14~26 | 手抓饼广州中位 20 |
| 顺德私房菜 | 75~139 | 56~104 | 私房菜广州中位 80 |

**社区餐饮（面馆、小笼包、热干面、煎饼、烧腊、烧烤、螺蛳粉、早茶、甜品、茶饮）基准库与点评数据高度吻合，未修正。**

### 验证

`check-lockstep` 5 项全过（197 个文件一致）、`check-dual-render` 24 短语两侧一致、
`test-tools-smoke` 32/32、`selftest` 82/82、`check-trace-self` 全过。

## 2.10.76

> **客户可读性修复。** 回本算不出来时，报告印「无法回本（−1 为哨兵值）」——「哨兵值」是引擎内部约定
> （算不出来返回 -1），客户看到只会困惑。同一行还有「无法回本 → ⛔ 无法回本」的重复，
> 以及「无法回本 —— 账面要这么多月才回本」这种自相矛盾的尾巴。

### 改了三处

| 位置 | 旧 | 新 |
|---|---|---|
| 回本数值（6 处，MD + HTML） | `无法回本（−1 为哨兵值）` | `无法回本` |
| 会计口径的判读 | `无法回本 → ⛔ 无法回本 —— 扣掉装修折旧后，账面要这么多月才回本` | `无法回本 → 现金流或净利为负，回本周期不存在 —— 这个情景下本钱收不回来，先改租约或改营收假设` |
| 现金流口径的判读 | `无法回本 → ⛔ 无法回本 —— 只算钱进出，账面数字会更好看` | `无法回本 → 月现金流为负，回本周期不存在 —— 这个情景下每月都在贴钱` |

能算出回本的场景文案不变：`74.3 个月 → ❌ 按本次估算明显偏长 —— 扣掉装修折旧后，账面要这么多月才回本`。

### 为什么会有「哨兵值」

引擎里回本周期用 `-1` 表示「算不出来」（现金流或净利为负，除数不成立），
渲染时若直接把 -1 印出来，客户会读成「回本 1 个月」——所以 v2.10.8 起改成「无法回本（−1 为哨兵值）」。
那句话解决了「显示 -1」的问题，但把内部术语带进了客户报告。本版收掉。

### 验证

造负回本场景（`accounting_payback_months = -1` + `payback_verdict.level = 'never'`）渲染：
两行都输出原因而不是重复标签，`哨兵` 出现 0 次；正常场景（74.3 / 33.2 月）不受影响。
`test-tools-smoke` 32/32、`selftest` 82/82、`test-grid` 30/30、`check-trace-self` / `check-dual-render` 全过。

## 2.10.75

> **CI 修复版（续）。** v2.10.74 修掉「座位 278」后，CI 往下跑到「渲染链冒烟（32 项）」
> 又红了 4 条 —— v2.10.73 改了 `report.mjs` 的文案，`test-tools-smoke.mjs` 的对应断言没同步。

### 修的 4 条断言

| 断言 | 旧期望 | 新期望 | 原因 |
|---|---|---|---|
| 非餐饮报告给保本/目标坪效数值 | `达标坪效` | `目标坪效` | v2.10.73 改名（「达标」是项目铁律禁词） |
| 非餐饮 HTML 同样给保本/目标坪效 | 同上 | 同上 | 同上 |
| 面积产能校验写出公式 | `该面积常规可做 1,938 元/日` + `19 座 × 常规 1.7 次/日` | `常规产能` + `19 座 × 常态翻台 1.7 次/日` | v2.10.73 把「常规可做」改「常规产能」（同屏还有「业态上限」，原来叫上限会自相矛盾） |
| md 结论标注为参考判断 | `不构成是否开店的决定` | `不构成经营决策依据` | v2.10.73 改措辞（「是否开店」属裁决语） |

### 为什么漏了

v2.10.73 本地只跑了 `selftest` / `test-grid` / 两个新门禁 / `check-lockstep`，
**没跑 `test-tools-smoke.mjs`** —— 它不在 `npm test` 的默认链里，只在 CI 里跑。
改渲染文案时必须同步这 32 条断言，否则 CI 必红。

### 测试

本地按 CI 顺序跑完全部 16 步全过：`py_compile` 9 个脚本、`check-text`、`selftest` 82/82、
`grid-scan` 17/17、`grid-registry` 12/12、网格夹具+评分+`test-grid` 30/30、WorldPop、
`formats`、`check-space-params --enforce` 19 条、CSV 12 例、财务回归 11/11、
**`test-tools-smoke` 32/32**、`test-isochrone` 16/16、`local-data --check`。

## 2.10.74

> **CI 修复版。** 发现主分支 CI 从 v2.10.71 起就一直是红的——`财务口径回归（关键数字）`
> 里有一条断言硬编码「座位 278」，而 `data/space-presets.json` 的 `large_banquet.seat`
> 早已从 1.8 ㎡/座 改成 2.6 ㎡/座（前厅物理锚），实算是 192 座。参数改了、断言没同步。

### 修的是什么

| 项 | 内容 |
|---|---|
| 位置 | `.github/workflows/ci.yml` 第 125 行的 `("座位 278", ...)` |
| 现状 | 1200㎡ × 0.641 套内 ÷ 2.6 ㎡/座 × (1−0.35 厨房) → **192 座**，断言写 278 |
| 修法 | 断言改 192，并加注释写清算式与「改参数必须同步此断言」 |

### 为什么现在才发现

前面三版（v2.10.71 / v2.10.72 / v2.10.73）的 CI 都是 failure，但发版脚本只校验
`preflight-release.py` 的 5 项（版本口径 / README 同步 / 跨包锁步 / 发布验收 / 看板自洽），
**不含「CI 是否绿」**。本地 `selftest` / `test-grid` 全过，也覆盖不到 CI 里这条内联 Python 断言。

**后续要补的口子**：发版后应查一次 `GET /repos/{r}/actions/runs`，把「最新 CI 结论」
纳入发布验收——本版暂不实现，先记在这里。

### 测试

本地复现 CI 该步骤：11 项断言全过（`座位 192`）。其余门禁不变：`selftest` 82/82、
`test-grid` 30/30、`check-lockstep` 五项、`preflight` 5/5。

## 2.10.73

> **真实运行审查修复版。** 用一份真实报告（广州正佳广场 120㎡ 市井小火锅）逐行复算，
> 发现 5 个 P0 / 5 个 P1 / 5 个 P2：客户拿计算器就能算出错的披露级错误 3 个、
> 两套口径互证造出的假偏离 1 个、结论性判词若干。本版全部收掉，并新增两条机器门禁封死同类问题。

### 客户能当场算出错的（P0）

| 现象 | 根因 | 修法 |
|---|---|---|
| 附录「本次代入」写 `7180.8 × 1.1 × 30`，结果栏 215,424，客户实算 236,966 | `values.daily_revenue` **已含截流系数**（附录上一行「客流乘数」就是 6528 × 1.1），trace 里又乘一次 | 算式改 `7180.8 × 30`；Python 侧本来就是对的 |
| 附录印「71.8 ÷ 27 = -1」 | 估算模式下 `turnover_per_day = -1` 是「未计算」哨兵值，展示行没跟着关 | 未计算时整行输出 `—` / `未计算`，不印算式 |
| 术语表写「450 万 ÷ 60 个月＝每月 7.5 万」 | `GLOSSARY` 里硬编码示例值，本项目投入是 45 万 | 改为按 `assumption_ledger` 动态取本项目值；容量利用率同法（66.6% → 63.3%） |
| 第 7 节公式缺截流系数，客户算出 195,840 | 与附录、正文构成三套口径 | 补成「× 截流系数」，三处能对上同一个 215,424 |

### 两套坪效互证造出的假偏离（P0）

「会计回本 74.3 月 vs 基准 10.4 月 = **+614.4% ⚠️ 偏高**」——分子用本项目坪效 1,632，分母用基准行隐含的 2,400，两者差 32%。

**改为估算路径下对标段降级**：偏离列与判定列一律 `— 不判定`，表格下方加块注说明「两者不同源，偏离度会把口径差异与经营假设差异混在一起，无法归因」，拿到实测营业额重跑才输出判定。**不改 `benchmarks.json` / `space-presets.json`**——那是 20 城 × 51 业态基准库。

### 会把客户引向错误动作的（P1）

- **基准双口径**：`payback_median 10.8`（20 城中位）与 `benchmark.payback_months 10.4`（单行基准）都被称作「该业态回本中位」→ 两个数都披露并注明口径；业态名不再硬编码「高端中餐酒楼」；「差 0.6 倍」改为「目标是中位的 1.76 倍、比常态多要 76% 月数」
- **容量利用率三重矛盾**（JSON 声明未计算 / 实际算了 63.3% / 术语表写死 66.6%）→ 分母只含物理锚（座位 × 业态翻台上限），与营业额无关，从 `not_evaluated_items` 移除
- **客单价只对参数库自证** → 新增「市场同段人均」三态校验（见下）
- **租金对标只比总额**（+44%）掩盖单价偏离（300 vs 167 元/㎡/月，**+80%**）→ 对标表补单价行
- **「面积产能上限」用常态翻台 3.5 算**（9,450）却叫「上限」，同屏又有「业态上限 4.2」→ 拆成「常规产能 9,450 元/日」+「物理上限 11,340 元/日」

### 客单价市场校验：三态规则（任何门店自动套用）

高德 `biz_ext.cost` 在小餐饮品类覆盖率常只有 20~40%，2 家有价算出的「人均」不能当市场结论：

| 条件 | 报告输出 |
|---|---|
| 有价 ≥ 5 家 **且** 有价率 ≥ 30%，差异 ≥ 30% | 摆两边数字 + 差异% + 「先确认本店客单从哪来」 |
| 有价 ≥ 5 家 **且** 有价率 ≥ 30%，差异 < 30% | 不提示（视为一致） |
| 有价 1~4 家 或 有价率 < 30% | **「样本不足，未做比对」** + 实际有价家数 + 建议现场向 3~5 家同段门店询价 |
| 0 家有价 / 未填客单 | 不提（分段表已显示「—」） |

门槛常量 `TICKET_MIN_PRICED = 5` / `TICKET_MIN_COVERAGE = 30` 在 `tools/report.mjs` 顶部，某业态有价率天然偏低时调常量而不是改文案。

### 措辞与渲染一致性（P2）

- `不构成是否开店的决定` → `不构成经营决策依据`；`更不替你决定开不开店` → `更不替你作经营决策`；`靠差异化就能站住` → `差异化空间较大`
- MD 独有的「属「可做但偏紧」」整句删除（HTML 本来就没有这句）
- 「容纳目标回本所需租期 3.2 年」与「租期内回本 37 个月」不是矛盾是口径不同（目标口径 vs 现金流口径）→ 两行都保留并各自注明
- 「圈内最近竞品」改标「全品类」——26m 的盛香亭热卤属异段，贴脸不等于抢同一批客
- 替代层明细裸用技术键名（`hotpot_other 8 家`）→ 改 `scaleLabelBy(s)`，显示「其他火锅 8 家」
- 对标表 item 写「营业面积」但 `ours` 填的是建筑面积 120（真实营业面积 52.69㎡）→ 改标「建筑面积」

### 新增两条机器门禁（本轮最有价值的产出）

| 门禁 | 抓什么 | 首跑战绩 |
|---|---|---|
| `tools/check-trace-self.mjs` | 附录「本次代入」求值 vs「结果」列，容差 0.5%（整数结果允许向下取整） | **抓出 2 个审查报告没发现的 bug**：厨房面积 `120 × 0.315` 应为 `76.92 × 0.315`（须用套内面积，非建筑面积）；营业面积同理 |
| `tools/check-dual-render.mjs` | 17 个结论性短语必须 MD/HTML 双侧同时出现或同时不出现 | **抓出「不输出任何结论性判词」仅 MD 有**（HTML 用的是另一句「本系统只陈述事实」） |

两条都接在 `run-site.mjs` 的「⑥ 报告自检」段，每次出报告自动跑，失败只告警不中断。

### 其他

- 新增 `profiles/hotpot-small.json`（市井小火锅 100-150㎡ 商场/街铺，单步行 10 分圈）
- `tools/run-site.mjs` 的 `BENCH_FORMAT_MAP` 补 4 条火锅业态映射
- `--reuse` 复用的 probe 若缺等时圈多边形（`rings[].iso` 为空）明确告警「地图上不会有红圈线」——此前复用 Valhalla 不可达时生成的 probe，报告一直没圈
- `selftest` 82/82、`test-grid` 30/30、`check-assert-count` 0 违规；断言总数 617 不变
- 重打两包 39 / 113 条目（新增 `check-trace-self.mjs`、`check-dual-render.mjs`、`profiles/hotpot-small.json`）

## 2.10.72

> **渲染层与引擎口径同步修复版。** 复审发现 v2.10.71 只修了模型侧，渲染层没跟上，
> 导致客户报告上出现「给了客单价却说没给」「打印 undefined」「⛔ 不自洽与不参与评价同屏」。
> 本版把这类「引擎改了、文案和字段没同步」的问题连同它的根因一起收掉。

### 客户可见的四处错误（P0）

| 现象 | 根因 | 修法 |
|---|---|---|
| 客单价明明给了，报告说「未校验（缺客单价）」 | `site_core.py` 把 `ticket_ok` / `ticket_note` 写在 `not certified` 分支里，与营业额是否实测混在一起 | 客单价标签校验移出分支，按 ticket 三态独立算：给了且命中→匹配 / 给了但超区间→与业态标签不符 / 没给→未提供 |
| 「翻台风险判定」打印字面 `undefined` | 新增枚举值 `not_evaluated` 没进 `report.mjs` 的标记映射 | 映射补 `not_evaluated: '— 未评价'`，并把守卫改成按映射命中判断 |
| 「⛔ 不自洽」与「翻台/产能判定不参与评价」同屏 | 「面积产能校验」行只看 `input_consistency === 'ok'`，`not_evaluated` 也加警示 | `not_evaluated` 改成「（上限参考，不作匹配判定）」，措辞从「常规可做」改为「常规产能上限」 |
| JSON 里 `target_within_capacity` 恒为 `false`，报告同屏却写「✅ 门槛在上限内」 | 同一字段在 `not certified` 分支被无条件写 `False` | 改为始终按 `target_turnover ≤ cap` 计算——该判据只依赖成本/客单/座位，与实测营业额无关 |

### 回本口径 18/19 → 19/19

`payback_for('市井小火锅')` 曾返回 22（川渝火锅），因为别名预检按规则数组顺序**先到先得**：
川渝火锅的裸别名「火锅」先捕获了「市井小火锅」，它自己的 19 永远轮不到。
现改为**最长别名优先**（`_alias_match()`），「市井小火锅」（5 字）压过「火锅」（2 字），
且不再依赖规则顺序。`space_profile` / `_preset_label` / `rent_line` / `_preset_by_pattern` 四处预检统一走同一个 helper。

### 计数口径说清楚（不是改数字）

复审称「台账 617，包内实跑 599」，实测是**两条环境前置条件**，不是台账造假：

- `test-grid.mjs` 有 30 条 check，其中 **18 条依赖 `out/` 里的 grid-scan 产物**。干净解压的源码包没有 `out/`，只跑得到 12 条。此前那 3 处硬编码 `check(..., false)` 会记成 **FAIL 并让退出码变 1**，看起来像测试坏了。
  现改为 `SKIP` 三态：干净包内 `9 通过 / 0 失败 / 3 跳过`、退出码 0；工作区仍是 `30 通过 / 0 失败`。
- `test-parity.mjs` 需要本机已装 `@deepseek-ai/dsh-tools`，干净包内会因缺依赖退出。

`docs/TEST-REGRESSION.md` 已加块注写明这两条，并用「617 是开发工作区完整口径」定调。

### 文档一致性（一次性收干净）

| 位置 | 旧 | 新 |
|---|---|---|
| `docs/项目目录地图.md` L92 | 「（248 断言 + A/B 对照…）」 | 去掉数字，改指向 README + selftest |
| `docs/TEST-REGRESSION.md` L11 | 「统一为 613 通过 + 2 跳过 = 615」 | 不重复记总数，指向 06 台账与 selftest 运行输出 |
| `README.md` CI 段 | 「20 个 run 步骤」 | **21**（`ci.yml` 实测） |
| `README.md` npm test 段 | 「约 4 秒」（干净包实跑退出码 1） | 补一句「契约段需 `@deepseek-ai/dsh-tools`，干净包内会退出码 1，属环境前置条件」 |
| 看板 `npm test` 注释 | 「渲染器冒烟 14 条」 | 「快速段（文本 + 32 项渲染冒烟 + 380 契约 + 16 端到端）」 |
| 看板「版本」块 | 「当前 v2.10.69」+ 硬编码 617 | 「当前 v2.10.72」+ 断言总数指向 README/selftest |
| `SKILL.md` 速查 | 「82 条断言」 | 「自检 82 项」（82 是 case 数，断言总数另计） |
| `docs/_02README.md` | 「82 条断言全过」 | 「自检 82 项全过」 |

### 新增守卫：`tools/check-assert-count.mjs`

根因不是「忘了改某一处」，是**同一个数字散落多处静态副本**。上一版把两处改成指向说明，
同一文件里第三处（248）靠人工仍然漏了。本版加机器扫：

- 扫全部 `.md`，**权威源之外**禁止出现 `N 条断言 / N 条通过 / N 条跳过 / 断言 N 条 / N 项断言`
- 权威源白名单：`README.md`、`CHANGELOG.md`、`docs/TEST-REGRESSION.md`、`docs/项目模块清单.md`、`references/06-*`
- 已接入 `npm test` 与 `check:release`
- 首跑即抓出 3 处此前人工漏掉的（`SKILL.md` ×2、`docs/_02README.md` ×1）

### 一致性

- `selftest` **82/82**、`test-grid` **30/30**、`check-assert-count` **0 违规**
- 断言总数 617 条不变（本版没动测试用例，只动被它断言的行为）
- 工作副本 ↔ 01 包 ↔ 03 源树，`site_core.py` 三份同哈希

---

## 2.10.71

> **文档一致性修复版：断言计数不再硬编码，改指向 README 与 selftest 运行真值。功能逻辑零改动。**

### 修的问题

静态文档里的断言数与引擎运行真值长期不一致。README / SKILL.md / `docs/TEST-REGRESSION.md`
已更新为 **617 条（10 组）、selftest 82 case**，但还有三处停留在旧口径：

| 位置 | 旧内容 | 与真值差 |
|---|---|---|
| `scripts/site_core.py` 的 `USAGE_BANNER` | `selftest  引擎自检，48 条断言` | 48 → 617 |
| `docs/项目目录地图.md` L44 | `# 全量测试（596 条断言）` | 596 → 617 |
| `docs/FEATURES.md` L16 / L184 | `**200 条断言**` + 旧分项明细（veto 13 / geo 17 / …） | 200 → 617 |

根因不是「忘了改某一处」，而是**同一个数字有 N 个静态副本**：每加一条断言都要人工追遍
所有文档，追漏了不报错，读者看到的是过期数字。

### 修的方式（路线 1：去掉硬编码，改指向）

不再维护这些文档里的断言数字，统一改为指向唯一真值源：

- `USAGE_BANNER` → `selftest     引擎自检`（去数字）
- `docs/项目目录地图.md` → `# 全量测试` + 引用块「断言总数以 README 与 selftest 运行输出为准。」
- `docs/FEATURES.md` → 两处表格行改为「断言总数（、分组明细）以 README 与 selftest 运行输出为准」

**权威来源固定为**：`README.md` 的「质量保障体系」章节 + `python scripts/site_core.py selftest`
的实际输出。两者不一致时以运行输出为准。

### 维护约定

写进 `tools/preflight-release.py` 的 docstring（发版前必看的那份清单）：

> 后续迭代增减断言、修改测试 case 时，**不再需要**同步维护 `docs/FEATURES.md`、
> `docs/项目目录地图.md` 等文档里的断言数量；这些文档只写指向说明。

### 清理

删除 `site-selection/docs/项目目录地图.md`（5,066 B，SHA-256 `5B7375068627…`）：
该文件未被 Git 跟踪，内容停留在 **248 条断言**口径，是 2026-11-04 的历史快照。
保留会让检索误读到失效数字。留档见 `_archive/deleted-copies-20261130/README.txt`。

### 一致性

- `python scripts/site_core.py selftest` → **82/82 通过**（断言 617 条不变）
- 工作副本 ↔ 01 包 ↔ 03 源树，`site_core.py` 三份同哈希
- 历史注释保留：`# 历史 bug：estimate_daily_revenue 传错 fmt 触发 NameError，48 条 selftest 全漏过。`
  属事故记录，不随本次去数字一起改

---

## 2.10.70

> **许可变更版：自定义非商业许可 → Apache License 2.0（向前生效，不溯及既往）。**
> 同时给 HTML 报告加友好署名（非协议义务）。功能逻辑零改动。

### 协议变更

- **新协议**：Apache License 2.0，允许商用、闭源、付费 SaaS、二次开发与再分发。
  义务只剩「分发代码副本时保留版权声明、`LICENSE`、`NOTICE`」+「修改过的文件标注已修改」。
- **生效边界**：自 `v2.10.70` 标签指向的提交起生效；此前的历史提交与历史 Release
  继续沿用旧自定义非商业许可，变更不溯及既往（见 `LICENSE_CHANGE.md`）。
- **`LICENSE`**：全文替换为 Apache 2.0 官方原文（11,357 B）。
- **`NOTICE`（新增）**：版权归属 + 第三方数据边界（OSM / ODbL、WorldPop / CC BY 4.0、
  高德 / 腾讯 API 数据不随本项目授权转授）+ 输出物说明。
- **`LICENSE_CHANGE.md`（新增）**：变更前后、生效范围、协议义务、法律边界、涉及文件清单。

### 报告署名

- HTML 报告（评估报告 + 多方案对比）**主标题下方**增加
  `Powered by site-selection-skill | © ShaoRoy`：居中、`#666`、`0.9rem`、上下 6/16px，纯内联样式，不改原排版。
- 该署名是**友好展示，不是 Apache 2.0 的法定义务**：协议只约束代码副本分发，
  不约束工具输出的报告；使用者可自行删除。代码内已加注释说明这一点。

### 一致性

- `README.md`：License 板块改为 Apache 2.0（允许商用 / 闭源 / 付费 SaaS；
  分发代码副本才需保留版权、LICENSE、NOTICE；报告署名非强制），许可徽章改为
  `license-Apache 2.0`；「商业授权」入口改为「许可与商用：无需另行授权」。
- `CONTRIBUTING.md`：PR 贡献条款同步为 Apache 2.0。
- `package.json` / `manifest.json`：`license` 字段 → `Apache-2.0`。
- `docs/_02README.md`、`README-先看我.md`、`项目文件地图与运行流程.md` 同步。
- `tools/verify-release.mjs`：发布门禁的许可断言改为 `Apache-2.0`，
  并锁定新 `LICENSE` 的哈希与字节数（防止发布物漏带协议原文）。

### 测试

- 新增 2 条端到端断言（第 10 组）：HTML 报告含署名、署名位于主标题之后。
  断言总数 **615 通过 + 2 跳过 = 617**（10 组）。
- 分发包条目：01 技能包 39 条（+`NOTICE` / `LICENSE_CHANGE.md`），
  03 源码包 110 条。

## 2.10.69

> **本版修外部审查报告 P0 全部 6 项 + P1 关键项，不采纳「废 turn 改派生」重构方案。**
> 物理锚（seat/turn/cap）、面积口径链、dine_in_share 拆分全部保留。

### 修正（P0）

- **P0-1 自证矛盾**：营业额为 `benchmark_estimate` 时，引擎此前拿自己估的营收判自己红/不可能
  （火锅自估 3916 元判「仅为产能 39.2%」）。现 `revenue_basis` 透传到双引擎，估算来源时
  `input_consistency = not_evaluated`、不出翻台/红档，报告列「未计算项及原因」。填实测营业额后判定才启用。
  注意 TS 此前**根本没有 `revenue_basis` 字段**，report.mjs 的分支是死代码——本版补齐。
- **P0-2 回本双源**：删 `PAYBACK_BY_FORMAT` / `RENT_RATIO_BY_FORMAT` 硬编码表，
  `payback_for` / `rent_line` / TS `suggestTargetPayback` 全改读 `space-presets.json` 的
  `payback_months` / `rent_ratio_*`。19/19 一致（面馆 11.5 不再被 int 截成 11）。
  咖啡从茶饮回本规则拆出（17 而非 12）；无 space 覆盖但有专属回本目标的业态放 `payback_overrides`，不抢路由。
- **P0-3 路由错配**：新增 `aliases` 别名预检先于普通 pattern。西餐厅→西式简餐（原中餐）、
  酒楼→大型酒楼、食堂→食堂、火锅店/烧烤/咖啡店/粤菜馆等 11 类全部命中专属规则；
  兜底 rps 由 1460（全库最高）改为 null，通用餐饮词只给物理锚、不给坪效基准。
  报告新增 `match_kind`，兜底/未建模会明确提示。
- **P0-4 非餐饮静默 900**：删 `or 900`，`has_rps` 语义改「rps 非 None」；便利店无基准时
  与 TS 一致返回 `missing_benchmark`。假溯源「按业态坪效基准估算」消除。
- **P0-5 缺客单价**：Python `avg_ticket` 缺失由 0 改 -1（与 TS 统一），
  `ticket_matches_format` 三态 true/false/null；报告不再输出「0 元｜匹配」，改「未校验（缺客单价）」。
- **P0-6 跨引擎分叉**：CASE-C 不再排除 `util_rate` / `indoor_area_sqm` 等 5 字段；
  per_sqm 的 `util_rate` 统一 4 位/1.0，`revenue_per_sqm_benchmark` 哨兵统一。

### 新增

- **`dine_in_share_source: 'preset'|'input'`**：报告「营收拆分」行按来源显示小字——
  经验预设提示可覆盖，实测值标注来源。Python + TS + schema + 契约同步。
- **`tools/test-integration.mjs`**（第 10 组，14 条）：用真引擎输出驱动 report.mjs，
  端到端验证估算不判红、缺客单不谎报、非餐饮只出坪效、别名路由正确。
- **包完整性**：01 技能包加最小 `package.json` 明确「不含源码测试」；03 源码包补 `tools/preflight-release.py`。
- **别名门禁**：`check-space-params.py` 增加 16 条别名路由断言与 `payback_months` 单源断言。

### 一致性

- **计数口径**：`总计 = 通过 + 跳过`，跳过不计通过。613 通过 + 2 跳过 = 615（此前 596 把跳过算进通过）。
  README / TEST-REGRESSION / SKILL / 看板顶部块全部对齐；看板历史发布记录不动。
- 文档残留修正：SKILL 旧阈值 `< 0.5 次/日` → `turn × 0.6`；`formats.json` 的 `kitchen_ratio`
  注释「占建筑面积」→「占套内」；术语表删硬编码「1.998 次」；基准标注 `scaled_estimate`。
- 发布文案落地：非餐饮无基准数据集只给坪效门槛；`dine_in_share` 经验预设可被实测覆盖。

### 未采纳

- 外部审查附带的「横向对账」方案（废 turn 改派生、rps 留唯一锚、锁参考店）：
  rps 由同一行 revenue/area 反算，代入自身必然闭合，是同义反复；
  v2.10.67 已记录用基准 rps 反推翻台会让茶饮得 10.3 次/日（物理不可能）。
  正确做法是承认四维度不同源、禁止互证，而非强行同源。

## 2.10.68

> **本版引入堂食/外带营收拆分，正餐行为零变化。** 外带业态（茶饮/咖啡/烘焙）的翻台不再用全部营收算——
> 这是「模型错」的修正，不是经营数据修正。正餐 `dine_in_share=1.0`，输出与 2.10.67 逐位一致。

### 修正

- **翻台只用堂食营收**：`dine_in_share`（堂食营收占比）进入参数源，翻台 / 容量利用率 / 保本翻台 /
  达标翻台 / 产能校验 / 桌口径翻台全部改用堂食口径；坪效（保本坪效 / 达标坪效）仍按全店口径
  （由成本反推，是全店面积的产出门槛）。
  茶饮在 1.2 万日营业额、120㎡ 下，翻台从 **14.65 次/日（超上限 5.0，假告警）** → **4.396 次/日（green）**。
- **桌口径翻台与座口径同源**：此前桌口径用全口径客流、座口径用堂食客流，茶饮会出现
  座 4.4 / 桌 15.9 的自相矛盾；现已统一。
- **TS 侧保本客单量漏乘占比**：`breakeven_customers_daily` 是全口径 140 单、Python 是堂食 42 单——
  契约 CASE-D 抓到，两侧统一。
- **非餐饮坪效对标接口收口**：`revenue_per_sqm_benchmark` 保留字段与读取路径，
  报告仍不渲染（没有非餐饮基准数据，不编数）；`missing_benchmark` 的三种补法不变。

### 新增

- **`dine_in_share` 字段**：19 条规则全部标注（正餐 1.0 / 茶饮 0.3 / 咖啡 0.6 / 烘焙 0.55 /
  串串 0.95 / 中式快餐 0.85 / 面馆 0.9 / per_sqm 0），由 `build-space-presets-v2.py` 生成保证可追溯；
  调用方 `space.dine_in_share` 可覆盖；门禁校验 `[0,1]` 且座位模型必填。
- **`space_model` 新增 4 字段**：`dine_in_share` / `dine_in_revenue_daily` /
  `takeaway_revenue_daily` / `dine_in_customers`，Python + TS + 契约同步。
- **报告「营收拆分」行**：仅当占比 <1 时渲染，摆出堂食/外带两个金额，并写明「翻台只用堂食那一份」，
  读者可自行复算；术语表「翻台率」补堂食口径说明。
- **契约 CASE-D（茶饮堂食拆分）**：此前 CASE-A/B 都是正餐（占比 1.0），
  新字段虽进白名单但拆分为 0/全，不足以验证拆分链。CASE-D 走全字段比对；
  反向注入「漏乘占比」被 7 项精确捕获。

### 变更

- **断言计数**：selftest 75 → **82**、渲染冒烟 28 → **32**、契约 246 → **375**，合计 456 → **596**。
- **DECISIONS** 新增决策 10（两套口径的分工）与踩坑 16（契约用例只有正餐的盲区）。

## 2.10.67

> **本版是口径与参数架构变更，不是经营数据修正。**
> 坪效基准数值不变（`rps` 本就是建筑面积口径），但**座位数、翻台率、产能上限会重新计算**——
> 同一建筑面积下座位普遍下降约 30%~45%，这是修正而非退化。
> 新旧报告不可直接横向对比，换算关系见 `docs/area-basis-trace.md`。

### 修正

- **空间模型的口径链拆开（最大的一处修正）**：此前「厨房占比」乘在**建筑面积**上，
  而行业口径（JGJ 64 餐厨比、实操参数表）都是**占套内**；座位又按**建筑口径的前厅**算，
  同一套数里混了两个口径。现改为四步分开：
  `套内 = 建筑面积 × util_rate` → `后厨 = 套内 × kitchen` → `前厅 = 套内 − 后厨` → `座位 = 前厅 ÷ seat`。
  实测：1,500㎡ 大型酒楼 348 座 → **240 座**（虚高 45% 已消除）。
- **`util_rate` 显式化**：默认 0.641（广州 48 条谈铺记录中 12 条含两个面积，中位）。
  街铺实测通常 0.80~0.90——照搬默认值会**少算约 25% 座位**。报告「实用率口径」行固定提示这一点，
  `space.util_rate` 可由调用方显式传入。
- **`input_consistency` 两侧判据与枚举名分裂**：Python 用「营收 > 常规产能 1.3 倍」判
  `capacity_too_small`，TS 用「翻台 > 业态上限」判 `turnover_impossible`——不只是改名，是两套判据。
  已统一到「翻台 > 业态上限」这一个物理判据（`turnover_impossible`）。
- **`formats.json` 的空间覆盖键名对不上，被静默丢弃**：外部写 `kitchen_ratio/seat_area_sqm/
  normal_turnover/turnover_cap`，参数源内部用 `kitchen/seat/turn/cap` → 本帮菜等业态的
  4 项空间参数全部落回兜底值。现把业态专属覆盖**折进 `space-presets.json`**（唯一真相源，
  优先级最高的规则），门禁加交叉检查防漏折。
- **契约容差掩盖了精度差异**：`util_rate` 一侧取 2 位（0.64）一侧取 4 位（0.641），
  差 0.001 小于通用容差 0.02 → 契约全绿，报告里实用率却印成 64.0%。比例类字段已改紧容差（1e-4）。
- **派生阈值直接印进报告**：五档由 `turn × 0.85` 派生，浮点尾巴原样印出
  （`1.4449999999999998`）。报告渲染统一截位。

### 新增

- **翻台风险五档**（`turnover_risk` / `turnover_band`）：由业态的「常规／上限」**派生**，
  不另存阈值表——原先 TS 引擎里硬编码的 15 档阈值与业态参数表的 `turn` 互相矛盾
  （一张说常规 2.1~2.7、一张说 1.7），且 Python 引擎完全没有，导致同一份报告
  Python 版整段缺「翻台风险判定」、客单价区间校验也不同源。现两侧同源同判据。
- **面积口径溯源脚本** `tools/trace-area-basis.py` 与结论文档 `docs/area-basis-trace.md`：
  用三条独立证据（租金单价交叉验证 / 单方造价量级 / 物理翻台区间反证）判定基准库
  `area_sqm` 的口径，结论为**建筑面积口径**。因此 `rps` 无需任何数值改动。
- **空间参数门禁转强制**：`tools/check-space-params.py` 由 `--warn-only` 改为默认 `--enforce`，
  校验项从 3 条扩到 8 类——座位密度、后厨占比、翻台自洽、座位规模、风险档位单调、
  客单区间、产能模式纯净、路由无遮蔽，另加 `formats.json` 折叠完整性交叉检查。
  当前 **19 条规则 0 越界**，基线写入 `docs/space-param-baseline.md`。
- **业态参数重标定**：规则从 9 条扩到 19 条细分业态（火锅 / 串串 / 烤肉 / 面馆 / 快餐 /
  茶饮 / 咖啡 / 烘焙 / 日料 / 西式 / 食堂 / 茶楼 / 酒楼 / 传统中餐 / 卤味 / 外卖 / 便利店…），
  每条参数标注来源（实操物理锚 / 基准库反推）；路由改为「先匹配先赢」并由门禁保证不遮蔽。

### 变更

- **`space_model` 字段扩充**：新增 `util_rate` / `indoor_area_sqm` / `capacity_customers_per_day` /
  `utilization_pct` / `utilization_basis` / `daily_customers_raw` / `catchment_multiplier` /
  `breakeven_customers_daily` / `target_daily_revenue_cash` / `target_turnover_cash_per_day` /
  `target_within_capacity` / `turnover_risk` / `turnover_risk_note` / `turnover_band` /
  `ticket_note` / `tables` / `table_size` / `turnover_tables_per_day`，
  Python 与 TS 两侧同步产出（此前 Python 侧整块缺失）。
- **报告空间段重写**：「建筑 / 厨房 / 营业」一行改为**面积口径链**（建筑面积 → 套内 → 后厨 → 前厅），
  补「实用率口径」提示行；「业态常规翻台」不再与保本/达标并列（主表只留本次测算值），
  它下沉为「面积产能校验」公式里的一个组成部分。
- **跨引擎契约** 184 → **246**（`space_model` 白名单扩到 40 项：20 数值 + 7 枚举 + 6 档位 + 告警条数）。
- **断言计数**：selftest 63 → **75**、渲染冒烟 19 → **28**、契约 184 → **246**，合计 371 → **456**。

## 2.10.66

### 修正

- **达标线漏算固定成本与摊销（方向性错误）**：`target_daily_revenue` 原来只算「投资 ÷ 回本月」，
  漏掉月固定成本与月摊销，导致「24 个月回本所需翻台」低于「保本翻台」——同一份报告里并排写着
  「保本 1.29 次/日 ｜ 24 个月回本需 0.38 次/日」，回本比保本还容易。现按
  `(月固定 + 月摊销 + 投资 ÷ 回本月) ÷ (毛利率 − 税率) ÷ 30` 重算，与 TS 引擎同一条式子。
- **截流系数被乘两次（TS 侧）**：`values.daily_revenue` 在 `finance()` 里已乘过截流系数，
  空间模型又把「日营业额 ÷ 客单价」乘了一次，翻台率与容量利用率整体虚高 10%，与 Python 分叉。
  现在把「原始客流」由截流后客流除回去，只作展示对照。
- **契约补 `space_model`**：此前 `test-parity` 只比 `recommendation / per_scenario / sensitivity`，
  `space_model` 整块没参与比对——上面两个错误因此一路漏到发版。现按白名单逐字段比对
  （14 个数值 + 4 个枚举，哨兵 `null ≡ -1` 归一），契约 145 → 184。

### 新增

- **保本坪效 / 达标坪效**（两类业态统一）：报告只给「门槛」，不给「预测」。
  `保本坪效 = 保本月营业额 ÷ 建筑面积`、`达标坪效 = 按目标回本期反推的月营业额 ÷ 建筑面积`，
  都由租金、人力、摊销反推，**不含客流假设**，因此与「纯实体 / 实体+线上」无关。
  报告不再展示「实际坪效 = 营业额 ÷ 面积」——那只是单位换算，容易被当成测算结果。
- **餐饮可行性判定**：「保本 / 达标 / 业态上限」并列，并给出「门槛是否在上限内」的结论；
  非餐饮明写「能不能做到，本工具判不了」。
- **`tools/check-space-params.py`（`--warn-only`）**：参数自洽门禁，三条规则——
  前厅每座面积 `0.8~3.0 ㎡/座`（物理密度锁）、派生翻台 `≤ turn_cap`、`≥ turn_cap×0.3`。
  当前基线 8 条规则中 5 条越界（早茶/酒楼/正餐/大型/茶饮），已写入 `docs/space-param-baseline.md`，
  **只告警不阻断**；2.10.67 参数重标定后转 `--enforce`。
- `space_model` 新增 `breakeven_revenue_per_sqm_month` / `target_revenue_per_sqm_month` /
  `target_payback_months`，Python 与 TS 同步，JSON schema 同步。

### 文档

- `docs/DECISIONS.md` 新增 6、7（座位×翻台只对堂食建模；报告只给门槛坪效）与踩坑 10、11。
- `SKILL.md` / `references/02-formulas.md` 补「坪效只有一个方向：反推门槛」及 5.0 小节公式。
- `README.md` 补坪效口径说明（保本/达标、分母为建筑面积、不预测营业额）。
- **断言计数**：selftest 58 → **63**、渲染冒烟 18 → **19**、契约 145 → **184**，合计 326 → **371**；
  同步 CI 步骤名、references/06、docs/TEST-REGRESSION、项目模块清单、目录地图、INSTALL/CONTRIBUTING。
  注：`test-finance.mjs`（108 条）历来不在该统计口径内，下个版本并入，避免本次数字跳变。

### 测试

- `selftest` +5：达标日营业额 4,169.17（手算对照）、目标翻台 > 保本翻台、保本/达标坪效、
  非餐饮同样产出坪效门槛。
- `test-finance.mjs` +4：小店参数（保本翻台 1.29，不是大店的 0.17）下的方向性与手算值。
- `test-parity.mjs` +39：`space_model` 14 个数值 + 4 个枚举逐字段比对；CASE-C 增 3 项。
- `test-tools-smoke.mjs` +1：非餐饮报告必须出「保本/达标坪效」并写明不预测营业额。

## 2.10.65

### 修正

- **报告层补齐产能分流**（2.10.64 只改了内核，渲染层没跟上）：
  - HTML / Markdown 报告在非餐饮（`capacity_mode = per_sqm`）时不再输出「空间容量：未计算」，
    改为「坪效与投入对账」小节：建筑面积、坪效（基准值或按本次营业额反算）、单方造价、保本业绩、为什么不出座位翻台。
  - 报告术语表按形态裁剪：非餐饮不再解释「翻台率 / 容量利用率 / 保本客单量」三条正文里不存在的小节。
  - 《哪些数是估算》的基准值行按形态改写：非餐饮只写「坪效、租售比」，不再列翻台与每座面积。
  - 渲染层对缺字段（`defaults_used` / `tables` / `utilization_pct`）改为 `—` 兜底，旧 probe 重渲染不再出现 `undefined`。
- **`financial_calc` 文本输出同步**：非餐饮给坪效 / 单方造价 / 保本，并注明座位与翻台不产出；工具描述与参数说明同步分流口径。
- **缺面积时的提示按业态说**：非餐饮写「无法计算坪效与单方造价」，餐饮仍写「空间容量未计算」，输出带 `capacity_mode`（两引擎同文案）。
- **TS 补 `input_consistency: not_applicable`**（此前只有 Python 有，TS 落 `ok` 属假绿），枚举与 JSON schema 同步。

### 文档

- `SKILL.md`、`references/01·02·03·04·06·08`、`docs/FEATURES·CUSTOMIZE·项目模块清单·TEST-REGRESSION·项目目录地图`、`README`：
  把「座位 × 翻台」明确标为**餐饮专属**，非餐饮补「只做坪效与投入对账」的口径，并写明禁止拿餐饮阈值去套。
- **断言计数纠偏**：selftest 53 → **58**、渲染冒烟 14 → **18**、契约 136 → **145**，合计 303 → **326**。
  303 是 selftest 48 时代的和，连续几版没跟着涨；本次按实测重算并同步 CI 步骤名。

### 测试

- `site_core.py selftest` +2：非餐饮缺面积仍标 `per_sqm`、餐饮缺面积仍标 `seat_turnover`。
- `test-finance.mjs` +9：便利店 `per_sqm` 不产出座位/翻台、坪效 5500、单方造价 31666.67、无空间侧敏感度、缺基准报 `missing_benchmark`。
- `test-parity.mjs` 新增 CASE-C（便利店 `per_sqm`）8 项：两条引擎的产能分流、坪效、单方造价、保本额一致。
- `test-tools-smoke.mjs` +4：非餐饮报告必须出「坪效与投入对账」、必须带坪效数值、不得出现座位/翻台行，HTML 同验。

## 2.10.64

### 变更

- **空间模型按业态拆成两条公式**。此前非餐饮（服装店 / 健身房 / 培训 / 便利店）会落到餐饮兜底，
  产出「后厨 30%、35 个座位、每座 2.4㎡」这种无意义结构，且缺营业额时静默套用 900 元/㎡/月。
  - 餐饮堂食 → `seat_turnover`：座位 =（营业面积 − 后厨）÷ 每座面积；翻台 = 日客流 ÷ 座位；
    保留产能上限校验与翻台告警。输出新增 `capacity_mode: "seat_turnover"`。
  - 非餐饮 → `per_sqm`：只做坪效与投入对账，**不产出座位 / 翻台 / 产能校验**，
    `input_consistency` 为 `not_applicable`。输出 `capacity_mode: "per_sqm"`。
  - 便利店（`convenience`）归入 `per_sqm`——它是零售，不是堂食。
- **非餐饮不再套餐饮兜底坪效**：既无内置基准、又未提供营业额时，`finance` 返回
  `error: "missing_benchmark"` 并给出三种补法（`space.revenue_per_sqm_benchmark` /
  `params.daily_revenue` / 换用餐饮业态码），CLI 退出码 2。
- **TS 引擎同口径**：缺营业额时按「该业态坪效基准 × 面积 ÷ 30」估算，不再落 `GENERIC_DEFAULTS`
  的样例 mock 8000 元/日；非餐饮无基准时同样报错。

### 说明

- 实测：`--format apparel_store --area 120` 不给营业额 → `missing_benchmark`；
  给出 1200 元/㎡/月 → 日营业额 4,800、`capacity_mode: per_sqm`、座位与翻台均为 `null`。
- `--format mid_dining --area 120` 仍走座位模型：38 座、后厨 30%、`seat_turnover`。
- `selftest` 53 → **56**（+3 条：非餐饮报错 / 非餐饮只做坪效对账 / 餐饮仍走座位模型）。
- 契约 136/136 不变；计算内核的财务公式未改，只改「空间产能」这一段的分流与缺省策略。

## 2.10.63

### 变更

- **纳入广州脱敏校准样本**：新增 `data/calibration/guangzhou-2024q4.json`，收录 48 条商场铺
  谈铺记录的统计分布——实用率中位 **64.1%**（n=12，四分位 60.0%–65.7%）、实用口径租金单价
  中位 **462 元/㎡/月**（n=14）、管理费中位 **35 元/㎡/月**（n=9），另含租约条款分布。
- **脱敏范围**：移除项目名称、具体商圈名、逐铺租金总额、原始文本与具体日期，仅保留面积区间、
  比率、四舍五入到 10 元的单价与条款分布；任何单条记录无法反推到具体铺位。
- README「行业基准说明」新增「实测校准（已脱敏）」条目，写明样本量与四分位。

### 说明

- `usable_ratio_default: 0.64` 只是建议值，**引擎尚未接线**。接线会改变座位数与翻台率口径
  （100㎡ 建面、厨房 30%、每座 2.4㎡：现算 29 座，按 64.1% 实用率应为 18 座），属口径变更，
  需单独一版。
- 同一批记录里「实用口径」与「未标口径」的单价中位数相差近一倍（462 vs 230），
  混用会把租金算高一倍；文件内 `conventions` 字段已写明该坑。
- 计算内核、基准库、报告结构、CLI 口径、仓库 topics 均不变；两包条目数 36 / 102。

## 2.10.62

### 变更

- **删除 README 首屏演示片**：移除 `user-attachments` 附件播放器与其说明行。该演示片内容与
  首屏定位不匹配，撤下后首屏恢复为「标题 → 徽章 → 导航 → 技术特性」。
- 预发布 `promo-v15` 中的 1080p 原片（22.6 MB）保留，仅 README 不再引用；附件本身仍存在于
  GitHub 附件服务，不影响任何构建。

### 说明

- 计算内核、基准数据、报告结构、CLI 口径、仓库 topics 均不变。
- 包内 README 与线上 README 同步更新，两包条目数仍为 36 / 101。

## 2.10.61

### 变更

- **演示片改为 README 内直接播放**：改用 GitHub 网页端上传生成的 `user-attachments` 附件地址，
  由 GitHub 渲染成原生 `<video controls>` 播放器，不再跳出 README。v2.10.60 的自托管播放页
  需要点击跳转，已撤除。
- **移除网页替代方案**：删除 `assets/promo-v15-720p.mp4`（2.71 MB）、`assets/promo-cover.png`
  （175 KB）、`docs/promo.html`；源码包由 4.44 MB 回落到约 1.77 MB，条目 104 → 101。
- 1080p 原片（22.6 MB）仍保留在预发布 `promo-v15` 供下载；README 内播放的附件为 3.85 MB / 1080p。

### 说明

- 计算内核、基准数据、报告结构、CLI 口径、仓库 topics 均不变。
- 附件播放器由 GitHub 渲染，默认 `muted`，点击控件可开声（浏览器自动播放策略所致）。

## 2.10.60

### 变更

- **演示片改为页面内直接播放**：GitHub 的 markdown 渲染会完全丢弃 `<video>` 标签
  （实测 `POST /markdown` 返回空 `<p></p>`），`<img>` 指向 mp4 也只会变成链接。
  故改为自托管播放页：`docs/promo.html`（GitHub Pages，发布源为 main 根目录，
  以 `video/mp4` 提供），README 封面点击后进入该页自动静音播放，一键开声。
- **新增 720p 网页版**：`assets/promo-v15-720p.mp4`（2.71 MB / CRF24 / 无 B 帧调优），
  比 22.6 MB 原片更适合网页加载；1080p 原片仍保留在预发布 `promo-v15` 供下载。
- **说明**：视频与播放页随 03 源码包分发（`verify-release` 要求源树 ↔ 包内零差异，
  无法「进仓库但排除出包」），03 包体积由 1.77 MB 增至约 4.5 MB。

### 说明

- 计算内核、基准数据、报告结构、CLI 口径、仓库 topics 均不变。

## 2.10.59

### 变更

- **删除重复的引言块**：标题已写明"实体门店选址分析框架（双源 POI · 可审计计算 · Python）"，
  其下两段引言（版本行 + "把连锁选址经验拆成可复现的计算模块…"）与标题及后文「技术特性」重复，
  占掉首屏约 3 行，故移除。
- **原位加入演示片入口**：42 秒推广片（1920×1080）以封面图 + 链接形式置于引言原位置。
  视频托管在独立预发布 `promo-v15`（不进正式 Release、不计入附件数校验），点击封面即在浏览器播放。

### 说明

- 技术上 GitHub README 无法播放仓库内 mp4（`<video>` 被 sanitize，官方仅支持网页端上传的
  user-attachments 附件），故采用封面图 + 链接；日后拿到附件 URL 可原位替换为内嵌播放器。
- 计算内核、基准数据、报告结构、CLI 口径、仓库 topics 均不变。

## 2.10.58

### 变更

- **README 徽章块改为居中**：两个徽章 `<p>` 加 `align="center"`。此前徽章居左、其下的导航条居中，
  首屏出现两种对齐方式，视觉割裂。仅对齐属性变化，徽章内容与数量不变（10 枚两行）。

### 说明

- 计算内核、基准数据、报告结构、CLI 口径、仓库 topics 均不变。

## 2.10.57

### 变更

- **README 徽章整块重写**：11 枚语义混排（8 种颜色、CI 圆角与其余不一致、两处表达重复）→ 10 枚两行分层。
  第一行「事实与边界」4 枚（CI / license / deps 0 runtime / 支持 全国城市·全业态）；
  第二行「能力链」6 枚（GIS 采集 → 城市网格扫描 → POI 空间聚合 → 竞品格局分析 → 动线阻断分析 → ROI 分析）。
  颜色收敛为 3 族（蓝=采集处理 / 紫=分析 / 绿=覆盖与事实，橙=法务）；CI 改用 shields.io 工作流状态徽章，
  统一为 flat-square。删除与 Agent Skill 重复的 `AI Agent · LLM ready`。
- **徽章门禁支持两行布局**：原实现只校验第一个徽章物理行、且把第二行判为「被拆行」，
  两行设计会误报。改为允许 1~2 个连续徽章块并合并计数（3 行及以上仍判碎片化），链接校验遍历所有徽章行。

### 说明

- 仅影响 README 门面与文档守卫，计算内核、基准数据、报告结构、API 口径均不变。

## 2.10.56

### 修正

- **业态空间参数硬编码彻底移除**：`SPACE_BY_FORMAT` / `SPACE_DEFAULTS_BY_FORMAT` 第二套硬编码表从 Python 与 TS 引擎中删除，`data/space-presets.json` 成为唯一真相源；参数源缺失时明确报错，不再静默回退到旧值。
- **缺营业额路径修复**：`estimate_daily_revenue` 的 `fmt` 变量未定义导致 `NameError`，改为按业态坪效基准估算并在台账标注「估算」；补 selftest 断言覆盖该路径。
- **`.dsh` 安装副本失同步**：`check-lockstep` 新增第 4 项强制检查安装副本 ↔ 01 打包源；此前发包后本地仍跑旧引擎（落后 15 文件、缺 space-presets.json），现已整棵对齐。
- **`scratch-plugin/src` 门禁盲区**：主链 `run-site.mjs` 优先加载的开发工作区引擎长期不在门禁内，曾落后到 19 城旧基准；新增第 5 项检查并同步三引擎文件。
- **`simulate_lease` 测试盲区**：租期现金流 50+ 行分支从不被 selftest/CI 覆盖（fixture 全传显式参数）；补 4 条断言，selftest 48 → 53。
- **文档口径同步**：`selftest` 条数从 48 更新的 53 在 README / SKILL / CONTRIBUTING / INSTALL-CLAUDE / references / docs / issue 模板等 21 个文件同步；README「业态基准值」改为单一真相源表述。

### 门禁

- selftest 53/53（新增 5 条：1 缺营业额 + 4 租期现金流）；TS ↔ Python 契约 136/136；`check:release` 全绿；`preflight` 5/5。
- 跨包锁步新增两项（`.dsh` ↔ 01、scratch/src ↔ 工作副本），反向测试确认篡改即报红。

### 说明

- 计算内核口径（财务公式、报告结构、基准数据）不变；本版修复工程一致性与测试盲区。

## 2.10.55

### 新增

- **README 同步校验**：`_patches/check-readme-sync.py` 把「线上 README = 包内 README + 打赏节」变成可执行断言——去掉打赏节后逐字节比对，`--strict` 有差异即失败，`--online` 支持离线比对。此前多轮「仅线上」修正靠人工清单维系，已经出现过线上修正被包内定稿覆盖。
- **发版前置总检查**：`_patches/preflight-release.py` 五道关（README 同步 / 版本口径 / 跨包锁步 / 发布验收 / 看板哈希自洽），任一失败即阻止发版。
- **门禁命令分级**：`package.json` 新增 `dev-check`（typecheck + 4 个测试）与 `check:release`（追加调研表解析、财务、网格、WorldPop、示例数据守卫、跨包锁步）；`check` 保留为 `dev-check` 别名，向后兼容。
- **示例调研表守卫**：`tools/check-survey-data.mjs` 把「哪几份 CSV 是示例数据」变成可执行登记，新增或删除示例标记而不同步登记即失败；`--strict` 已纳入 `check:release`。
- **备份集中归档**：项目根 `_archive/` 收拢 `data` / `dsh` 的 12 个 `.bak`、4 个 pre-patch 快照、3 份 SKILL 备份、2 份调研表备份，并写明每类来历与回滚方式。

### 修正

- **包内 README 与线上恢复一致**：v2.10.54 之后的三批线上改动——展示图换为报告全页（1100×10523，并去掉「白话版」术语表）、删除冗余表述与地图 API 额度数字——此前只落在线上，本版全部合入包内定稿，工作树 / 01 / 03 / PC DSH 四处同哈希。

### 说明

- 计算内核、报告口径、断言基线（303）与 CI 步数（20）均不变；本版为工程结构与文档一致性改进。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.54

### 修正

- **首屏 downloads 徽章**：`img.shields.io/github/downloads/...` 曾返回 408 并被 GitHub 缓存成破图，自 11 月起持续显示破图。移除该徽章，首屏徽章数 **12 → 11**；`tools/check-text.mjs` 的 `EXPECTED_BADGES` 同步为 11（不同步会直接红）。
- **README 四处等时圈旧口径**：v2.10.53 已把等时圈做成三级降级（本地 Valhalla → 本地 OSRM → 云端腾讯 matrix / 高德 direction）＋直线估算兜底，但 README 只有新加的配额表写了第 3 级，另外 4 处仍写「未接本地引擎就降级为直线估算」，会误判「不装 Docker 就没有真实路网」。现能力总表、双源架构可选环节段、已知局限、依赖表 Docker 行统一为三级口径；可选环节段同时澄清「本地路径不联网、不占额度，云端那一级才要联网占配额」。

### 新增

- **本地引擎坐标契约**：README 能力总表「多坐标系转换」写明本地路网引擎进出自动转换（请求前 GCJ→WGS、出环后 WGS→GCJ，对外统一 GCJ-02）；读者部署 Valhalla 不必自行换算坐标。
- **可比性边界**：「已知局限」补一条——路网圈层形状与 v2.10.53 之前的报告不可比，历史点位需重跑才能横向对比。

### 说明

- 本版**只改文档**，计算内核、报告口径、断言基线（303）与 CI 步数（20）均不变。
- v2.10.53 发布后曾在线上单独提交三批 README 修正（徽章 / 4 处口径 / 坐标契约）；本版把它们合入包内定稿并重打 01 / 03 两包，线上与包内恢复一致。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.53

### 新增

- **等时圈三级降级**：本地 Valhalla → 本地 OSRM → 云端腾讯 matrix / 高德 direction → 直线估算。云端只在前两级不可达、已配 Key、未超日限时启用；`ISO_CLOUD=off` 可显式关闭。24 方向 × 4 环采样（96 对/圈），腾讯按 5 对/批、1.2 s 间隔调用。
- **云端配额账本**：`.cache/iso-cloud-quota-<provider>-<YYYY-MM-DD>.json` 记录当日 OD 对数；单圈上限 `ISO_CLOUD_MAX_PAIRS`（默认 400）、日累计 `ISO_CLOUD_DAILY_MAX`（默认 4000）。报告《数据质量》段标注本次消耗与当日累计，不做静默扣费。
- `tools/test-isochrone.mjs`：16 条离线断言，覆盖 GCJ-02 ↔ WGS84 往返、境外不转换、径向插值三种边界、环闭合、点在多边形内。
- **白话术语表可点击跳转**：文末 24 条术语的左列改成锚点链接，点一下跳回正文讲它的那一节，跳转后左下角浮出「↑ 回到术语表」；正文开头那句「文末《附：白话版》」同样可点（方向标为 ↓）。该节本单未渲染时（例如竞品 0 家、没有「截流定级与势力归属」）自动退到「2. 竞品分布」，不会点空。术语表数据收敛为 `GLOSSARY` 单一来源，Markdown 与 HTML 两版由同一份数据渲染，术语条数也改由 `GLOSSARY.length` 生成，避免措辞与数字分叉；打印时去掉箭头与虚线下划线。

### 修正

- **手机端整页横向溢出**：屏幕上表头是 `white-space:nowrap`，5～6 列表格按 min-content 撑到 630px，把 `scrollWidth` 顶到视口 1.3 倍——手机打开后右侧正文被裁掉一截，要左右拖动才能读完整句。现窄屏（≤900px）下表头与 `.kv` 首列允许换行，表格回到 100% 宽；地图 SVG（固定 `width=1000`）同步改为跟随容器缩放。实测 414 视口：`scrollWidth` 由 651 → 与视口等宽，越界元素 0 个。
- **Markdown 与 HTML 的章节归属分叉**：同一段「步行圈 + 势力份额榜」在 HTML 里属于「地图与竞品排名」，在 Markdown 里却挂在「2. 竞品分布」下。现两版都归到「地图与竞品排名」，Markdown 版补一句「无地图，只保留榜单与圈层说明」；`2. 竞品分布` 在两版里都只剩竞争分段 / 竞争集中度 / 竞品三级分层。
- **需求侧标题两套名字**：有数据时叫「4. 需求侧代理指标」，缺数据时退化成「4. 需求侧指标」，同一章在同一份报告体系里出现两种叫法。现统一为「需求侧代理指标」，空态由告警块说明。

- **报告泄漏技术键**：竞争分段表有一列「档案键」直接打印 `dim_sum_teahouse`，三级分层的「划分依据」也嵌了同一串键，「待核实字段」显示 `exhaust` / `power_kw` / `frontage_m`。现值一律换中文（排烟 / 电力容量 / 门宽），技术代号放进 `title`，排查时悬停可见。
- **Markdown 表格被空行截断**：「采集可信度」一行原先落在空行之后，成了孤立的一行表；现回到数据质量表内。
- **打印首屏半页空白**：地图块带 `will-change` 与 `overflow:hidden`，被浏览器当成不可分割图层，整块推到第 2 页，第 1 页空出半页。现打印时 `will-change:auto` + `overflow:visible`，地图与榜单改上下排列并允许在两者之间断页；同一份报告 PDF 由 15 页降到 13 页。

- **「全扫描范围」写错半径**：报告原用圈层半径当采集范围——茶楼档案实际采集 3000m，却写成「约 0.6km」；采集半径收到 1000m 后又写成「约 0.5km」。现改用 `scan_radius`，按真实采集边界报数。
- **本地引擎坐标系**：此前把 GCJ-02 中心直接传给 WGS84 路网引擎。圈心数值看似对齐，但环的形状取自 500–600 m 外的真实位置——客村 5 分钟步行圈实测：旧路径环与正确位置 **IoU = 0.000**、面积偏差 0.55，等于用另一个路段的形状冒充本点位。现进出本地引擎自动转换（GCJ→WGS 请求、WGS→GCJ 出环），对外统一 GCJ-02。
- **Valhalla 启动竞态**：容器刚启动时 `/status` 可能空回复，被误判为不可达而错误降级到云端。可用性探测保留 `/status` 首判，失败原因写入告警，不再静默换级。
- `docs/TEST-REPORT.md` 的 `test-tools-smoke.mjs` 结果由 13/13 修正为实测的 14/14。

### 变更

- **文档章节清单与代码对齐**：`SKILL.md` 的报告章节树、`references/04-output-templates.md` 的九段骨架映射、`docs/TEST-REGRESSION.md` 的「报告完整性」清单，此前仍写着 `2.1 截流`、`4.1 人口核对`、`0. 结论`、`建议租金` 等已废弃编号与旧名，且没把「7. 哪些数是估算」列进去。现全部按实际输出重写，并写明「只有 h2 编号、h3 一律不编号」的规则。
- 全项目审查（Docker 未启用）：CI 的 20 个 `run` 步骤本地逐条跑通 18 条、2 条装依赖步骤按 CI 处理；另用最小数据集（无财务 / 无场地核查 / 无需求侧）与旧版 `probe.json`（3 圈含车行圈）各渲染一遍，确认缺数据分支不抛错、无占位泄漏、旧数据可读。

- **章节编号统一为「h2 编号、h3 不编号」**：「竞争分段」原是无编号 h2，夹在「1. 数据质量」与「2. 竞品分布」之间；「截流定级」是 h2 却用 `2.2` 这种二级编号；`2.1` / `4.1` / `4.2` 又只有部分 h3 有号。现 h2 固定 1–7（`哪些数是估算` 升为第 7 节，原先它把第 6 节从中间截断），h3 一律不编号；Markdown 与 HTML 同步，竞争分段在两版里都归到第 2 节。
- **表格统一基座 + 三种变体**：单元格内边距 8/10 → 7/12，表头不再折行，表格上下间距统一 14/10；两列项值表固定 28% 标签列，各表的值起排在同一条竖线上；财务三档表固定首列 34% + 三列等宽右对齐；逐年现金流表年份列 12%、数值右对齐并补表题。打印时表格字号降到 12px、表头允许换行，避免 A4 溢出。
- **tooltip 增补 2 处**：「本节口径」（竞品分布——名单在上方地图段，此处只给集中度与距离带）、客群推断的「本段的性质、依据与边界」（把原先露在正文的「推断而非实测画像」整段并入浮层）。标签行统一 `.ttline` 间距（贴住被注释内容、与下一个标题拉开），字号回到 12/13 两档。
- 强调色收敛为 CSS 变量：新增 `--danger`、`--ink-strong`，`#c62828` / `#5f6368` / `#9aa0a6` / `#2f3944` 的内联硬编码改为 `var(--…)`；打印时隐藏工具栏与地图缩放按钮。
- 冒烟断言「md 含结论段」的正则随编号调整（`## 0.` → `## `），断言条数不变。

- **元信息统一收进 tooltip（13 处）**：报告里所有「依据 / 边界 / 口径 / 规则来源 / 算法说明 / 数据性质」类审计文字，改为一行虚线下划线标签 + ⓘ，悬停或键盘聚焦展开浮层，正文只留结论与数据。覆盖：参考判断依据与边界、数据源与口径、人口栅格口径、客群推断依据与边界、规则来源、三档保本额算法、低置信参数（标签显示项数）、财务边界、取值方式、空间模型缺省系数、行业库数据性质、基准口径、附录用法。贴近视口底部时浮层自动向上展开。打印或存 PDF 时全部还原为灰色脚注块（`@media print`），审计信息不会因交互形式丢失。
- **HTML 报告视觉规范统一**：原先把警示红同时用在章节标题、结论块、提示文字上，红色失去含义。现固定四级语义色——红=否决/硬伤/亏损，橙=估算/待核实，灰=依据/说明，蓝=补充信息；章节标题改深灰（`h2` 左侧中性蓝灰条），红色只留给真正的坏消息。字号从 13 种归并为 6 级（22 / 18 / 16 / 15 / 14 / 13 / 12），灰阶从 8 种收到 3 级。15 处内联背景样式改为 `.tip-*` class；「主客群类型」等说明内容不再套用结论块样式。
- **财务表可读性**：千元以上数字加千分位（`1035000` → `1,035,000`）；三档表与极限租金表数值列右对齐、`tabular-nums` 等宽；亏损、负现金流、负 ROI 标深红（回本期 −1 哨兵值不标）。
- **所有业态统一 10 分钟步行圈**：早餐、茶饮、快餐、中型正餐、大型正餐、便利店六类建档模板与全部对外档案统一为 `walk 10` 单圈，不再按业态改时长（原 3/5/8/12 分钟圈全部作废）。采集半径与商圈锁同步统一为 1000 米——10 分钟步行圈约 592 米，1000 米既覆盖圈层又不触发腾讯 1000 米上限的覆盖差异。统一口径后同一份报告的竞品数、份额、截流定级可跨点位横向对比。
- **车行圈整体移除（全项目）**：所有业态档案删掉 `car` 圈，只保留步行圈——24 小时茶楼、馄饨、热干面、小笼包、大型粤菜全部单圈化；内置默认档案与建档模板同步。步行 10 分钟≈一个商圈的极限，再远已是另一批客人；车行圈既不改结论，又占云端配额（每圈 96 对）。报告、地图、文档、校验白名单（`rings[].mode` 只接受 `walk`/`bike`）同步收紧，`distance_bands` 章节与「外圈 / 车行圈」字样一并消失。
- 断言基线 **287 → 303**（9 组；新增等时圈 16 条），CI **19 → 20** 个 `run` 步骤；`npm test` 增加等时圈单测。
- README 配额表新增「云端等时圈」一行：96 对/圈，腾讯额度下约 20–40 个点位/日。
- `docs/VALHALLA.md` 重写为三级引擎 + 坐标系口径 + 云端开关表。

### 说明

- 报告口径变化：路网圈层形状与 v2.10.52 及更早版本**不可比**，历史点位需重跑才能横向对比；直线估算路径不受影响。
- 01 技能包只带 Python 侧，不含 `tools/`，本次 `isochrone.mjs` 仅进 03 源码包。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.52

### 新增

- README 首屏加一行居中快捷导航：安装 / 凭证配置 / 跑通第一条 / 核心能力 / 数据源 / 命令行参考 / 常见问题 / 讨论区 / 提交问题。纯文本链接，不新增图片；锚点用 `github-slugger`（GitHub 官方锚点算法）复算，9 个全部命中标题。

### 变更

- 移除首屏的 release 徽章（「最新版」），徽章数 13 → 12；`tools/check-text.mjs` 的 `EXPECTED_BADGES` 同步改为 12。
- `docs/TEST-REPORT.md` 三处徽章计数由 14 统一为 12（原值在本次改动前就已与常量 13 不一致）。
- 修正 v2.10.51 遗留：线上 README 仍标 `v2.10.50`、四处下载链接仍指 `v2.10.50` 包名。本次线上 README 由包内定稿重新生成，版本与包名统一到 `2.10.52`。

### 说明

- 仅文档与门禁常量；引擎、数据、断言基线（287 条）无变更；两包条目数不变（35 / 93）。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.51

### 修正

- `README.md` 的 `CONTRIBUTING.md` 链接改为**绝对地址**：该文件只随仓库根与 03 源码包分发，01 技能包内没有，相对链接在技能包里会 404。其余三个相对链接（`LICENSE`、`INSTALL-CLAUDE.md`、`references/08-business-guide.md`）在 01 包内均存在，保持不变。
- 核对方法：取 README 全部相对链接，逐个比对 01 包条目表 —— 现 4 个相对链接全部可达；此前 `CONTRIBUTING.md` 是唯一 MISS。

### 说明

- 仅文档；引擎、数据、断言基线无变更；两包条目数不变（35 / 93）。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.50

### 协作入口

- 新增 `.github/ISSUE_TEMPLATE/` 三份表单：`bug_report.yml`（宿主 / 版本 / 环境 / 复现命令 / 期望 vs 实际 / selftest 输出 / 脱敏数据 / 三条确认）、`feature_request.yml`（需求类型 / 场景 / 现有能力卡点 / 可计算性）、`config.yml`（关闭空白 issue，外链 README 部署章、INSTALL-CLAUDE.md、Discussions）。
- 新增根目录 `CONTRIBUTING.md`：提 issue 前四项自检、可定位报告六要素、四类不受理问题、PR 的五条约定（双引擎同步 / 加断言 / 只改根 README / 不加图片 / 不改历史）、许可与贡献授权。
- `README.md` 附录「作者 / 联系方式」补四条入口：可复现 bug 走 Issues 表单、用法提问走 Discussions、参与方式见 CONTRIBUTING、商业授权走邮件。

### 说明

- 引擎、数据、断言基线（287 条）无变更；仅文档与仓库元数据。
- 03 源码包条目 89 → 93（新增 3 份 issue 表单 + CONTRIBUTING.md）；01 技能包条目仍 35。
- 未新增图片、未改徽章；报告截图仍为唯一内容图。
- 仓库侧同时创建 4 个标签：`data-source` `formula` `host-compat` `needs-repro`（不进包）。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.49

### 文档

- `README.md` 补全多宿主接入说明：原「双平台（WorkBuddy / DSH）」扩为四类宿主，补 Claude Code / claude.ai 与通用 CLI 接入。
  - 首屏技术特性「多宿主接入」改为三种装法 + CLI 兜底，并链接 `INSTALL-CLAUDE.md`。
  - 部署章 H2「Python 环境与双平台接入」→「Python 环境与多宿主接入」；新增「宿主接入矩阵」表（WorkBuddy / DeepSeek Harness / Claude Code / claude.ai / 其他 Agent 五行，列接入方式、依赖、报告载体），并保留「判据（Agent 自查）」。
  - 新增「Claude Code 与 claude.ai：三处必须知道的差异」（命令基准 / frontmatter 字段 / 凭据来源）与「通用 CLI 接入（Cursor / Trae / Qoder / 扣子 / Dify / 自建 Agent）」两节。
  - 「先选对包」改为按需求选（技能包 vs 源码包），不再按宿主二选一；「WorkBuddy 上传」扩为「打包上传：WorkBuddy / claude.ai」，注明 claude.ai 需 6 字段 frontmatter。
  - 方式 B 手动安装补 Claude Code / macOS / Linux 的 `~/.claude/skills/` 命令；「支持的平台」表补 Claude 路径；附录目录树补 `INSTALL-CLAUDE.md`。
- `SKILL.md`「交付物：按宿主分流」补 Claude Code / claude.ai 与其他 Agent 两类；「技能包只交付文字报告」的主体说明补 Claude 与其他技能目录类宿主。

### 说明

- 引擎、数据、断言基线（287 条）无变更；包内仅文档变化。
- 未改 `manifest.json` 的 `targets` 结构（目前仅 `workbuddy` 一个平台声明）：该字段由 WorkBuddy 导入校验读取，新增未知宿主键存在被拒风险；Claude 侧以 `INSTALL-CLAUDE.md` 与 README 宿主矩阵为准。
- 未新增图片、未改徽章；报告截图仍为唯一内容图。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.48

### 文档

- `README.md` 技术向重写：面向 AI Agent 开发者 / GIS 分析师 / 连锁拓展技术团队，按「技术定位 → 核心能力 → 方法论与口径 → 数据源架构 → 部署配置 → 命令行参考 → 质量保障 → 附录」重排，功能与口径 100% 保留。
  - 结构：H2 由 12 个精简为 10 个（8 个技术章节 + 免责声明 + 作者 + 许可证），H3 由 19 个扩为 32 个，命令行按 6 类场景分组。
  - 首屏：标题带「双源 POI · 可审计计算 · Python」，正文顺序为技术特性 5 条（双源校验 / 全链路可审计 / 纯 Python 内核 / 多宿主 / 287 条断言）→ 适用人群 4 类 → 零 Key 自检命令；平台对照表、Key 配置、接口额度、常见报错全部后置到部署章。
  - 合并：能力三表（基础 / GIS / 数据接入）并为 5 大类总表（商圈与点位、竞品与客流、空间分析、财务测算、数据与校验）；数据源分工、节流重试、配额实测、缓存落地、能力边界同章呈现。
  - 去重：`每个数字可追溯` `缺参数不出财务段` `不判断能不能开` 三条原则只在「设计原则」出现一次，其余章节改为事实描述（如「报告附公式与代入值」）。
  - 保留：报告截图 1 张原样保留（`<img width="840" …>` 与上一版逐字节相同），未新增任何图片或占位。
- 无损核对（对上一版逐项比对）：行内代码 119 → 124（唯一「缺失」是两处 zip 文件名随版本号变化）、URL 28 → 28、数字 token 143 → 143、表格首列 128 → 128（缺 4 行为已合并的「三个核心优势」业务表，内容在核心能力 / 方法论 / 数据源三章展开）；13 个徽章行逐字节相同；内部锚点全部可解析。
- 仓库元数据同步（不进包）：About 改为技术向 74 字符版（双源 POI 交叉校验 / Python 内核零第三方依赖 / 可审计 / AI Agent 模块）；Topics 全量重设为 20 个技术词——新增 `retail-analytics` `unit-economics` `python` `gis` `geospatial` `agent-tools`，移除 `break-even-analysis` `payback-period` `restaurant` `restaurant-location` `retail` `trade-area`，其余 14 个保留。

### 说明

- 引擎、数据、断言基线（287 条）无变更；两份包内 `README.md` 逐字节一致。
- 本版同时修正 2.10.47 CHANGELOG 中 Topics 数量的口径矛盾：Topics 全量重设为 20 个技术词，不再沿用上一版的增删计数。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.47

### 文档

- `README.md` 重写：站内检索导向 + 结构重组 + 冗余精简，功能与口径 100% 保留。
  - 结构：H2 由 22 个归并为 12 个，固定六段——首屏 / 快速上手 / 核心能力 / 使用指南 / 安装配置 / 技术附录。
  - 首屏改为「一句话定位 → 三个核心优势（双源校验 / 四道筛 / 三档情景与极限租金）→ 适用人群 → 你会拿到什么」；平台对比、Key 配置、接口额度、命令参数全部后置。
  - 能力三表（能干什么 / GIS 空间分析 / 数据源对接）合并为 5 大类 21 项总表；安装 10 个小节归并为「安装 / 配置 / 常见问题」三层。
  - 首 900 字符命中 5 个核心中文词（餐饮选址、门店选址、选址评估、选址报告、商圈分析）；页尾另设中英文关键词块，供站内检索与大模型抓取。
- 无损核对：行内代码 118、URL 28、数字 token 119、表格首列 142 项全部保留；13 个徽章行逐字节相同；报告截图与示例对话保留。

### 说明

- 引擎、数据、断言基线（287 条）无变更；两份包内 `README.md` 逐字节一致。
- 仓库元数据同步（不进包）：About 改为关键词前置版（111 字符）；Topics 更新为 20 个（GitHub 上限 20；新增 `restaurant-location` `location-intelligence` `tencent-map` `restaurant` `break-even-analysis` `payback-period` `llm`，移除 `dhs` `nodejs` `structured-output`）。
- 02 专家包不随本版分发，仍为 v2.10.44。

## 2.10.46

### 修复

- `SKILL.md`「一份合格报告必须有的 24 个章节」补归属说明：该清单是 **03 源码包**（含 `tools/report.mjs`）的 HTML 输出标准；其中「空间侧敏感度」章节仅 03 源码包提供，01 技能包不出此项属包形态差异，不是缺功能。
- 核实依据：01 包不含 `tools/report.mjs`，`site_core.py` 子命令仅 `finance / crs / veto / dedupe / geo / benchmark / formats / rent / selftest`，无 sensitivity。此说明同时避免 01 用户误以为其余 23 项都可直接输出。

### 说明

- 引擎、数据、断言基线（287 条）无变更；02 专家包无此小节，不随本次改动。

## 2.10.45

### 新增

- `INSTALL-CLAUDE.md`：Claude Code 安装与适配说明。本包结构符合 Claude 的 Agent Skills 目录规范（`~/.claude/skills/site-report/SKILL.md`），零第三方依赖可直接使用。文档记录实测结论、`${CLAUDE_SKILL_DIR}` 路径写法、凭据环境变量，以及上传 claude.ai 时 frontmatter 只能保留 6 个字段的限制（现有 8 个扩展字段会触发硬报错，附可直接替换的 YAML）。三个树同步。

### 修复

- `SKILL.md`：「先自检」代码块补路径基准说明。原文只写 `python scripts/site_core.py`，隐含 cwd = 技能目录；在 Claude 等宿主下 cwd 是用户项目目录，照抄会报 `can't open file`。现补 `cd <本 SKILL.md 所在目录>` 与宿主差异指引，指向 `INSTALL-CLAUDE.md`。
- `SKILL.md`：命令注释「引擎自检，20 条」与实际不符（`selftest` 实为 48 条），改正。

### 说明

- 引擎、数据、文档口径均无变更；断言基线仍为 287 条（8 组）。

> **范围声明**：本文件是版本历史账本，记录各版本当时的真实状态。其中提到的「02 专家包 / 配置专家 / 专家团队」均为历史记录，该包已于 2026-11-08 完全剔除，**不再分发、不作为现行依据**。现行只有 01 技能包与 03 源码包。

## 2.10.44

### 文档：README 与线上对齐（两包同步）

- 以线上 `README.md` 为准回灌三份副本（工作副本、`_src/03-source`、`_src/01-skill/site-report`）：46,463 字节 / 695 行 / 13 个徽章（发布前补两行 ㎡ 报价说明，最终 46,667 / 696）。修正 13 处与实际不符的表述；删掉全部城市/业态数量，改为「支持国内所有城市、所有业态」；撤掉首屏 mermaid 流程图（规则是筛次 × 数据源 × 参数完整性三维，流程图只能压一维，压进去必然画错因果）；徽章行删掉「Offline 零 Key 可跑」，「支持 全国城市·全业态」改指正文覆盖小节。
- 包内副本不含「## 支持本项目」一节：`assets/sponsor-wechat.jpg` 不在任何发布包内（README 自身也写明 `assets/` 不进技能包），照搬会留坏图；收款码也不宜随包分发。
- 「看到 `48 passed`」改为「看到 `48/48 通过`」：脚本实际输出的是中文，按原文比对会误判成没通过。

### 修复：帮助文案与实际命令脱节

- `scripts/site_core.py`：顶部 docstring 与无参数 banner 补上 `rent`——该子命令一直存在，只是两处帮助入口漏写，外部审查据此误判成「命令不存在」；banner 抬头「前 6 个不需要任何 API Key」改为「全部不需要」（9 个命令均不联网）；`benchmark` 描述去掉「19 城 × 48 业态」。
- `benchmark` 帮助行与 README 口径统一为「内置基准，可按城市/业态替换」。

### 维护：文档里的基准库口径统一

- `SKILL.md`、`references/01-env-and-vars.md`、`references/06-regression-and-failure-modes.md`、`references/08-business-guide.md`、`docs/CUSTOMIZE.md`、`docs/FEATURES.md`、`docs/SKILL-FULL.md`、`docs/TEST-REGRESSION.md`、`docs/_02README.md`、`docs/项目目录地图.md`、`scripts/import-benchmarks.py`：删掉「19 城 × 48 业态 / 912 行 / 12 品类」等过时计数（实测为 20 城 × 51 业态 / 1020 条），统一改为「内置行业基准，可按城市/业态替换」。`docs/CUSTOMIZE.md` 的城市清单补上漏掉的**北京**。
- `tools/check-text.mjs` 的 `EXPECTED_BADGES` 由 14 改为 13，与删掉一个徽章后的 README 对齐。
- 版本由 `2.10.43` 升至 `2.10.44`：包内 README、SKILL 文档与命令行帮助文案均有实质变更，同名同版本重传会被平台拒绝。

### 维护：测试断言口径统一为 287，凭据文案去路径化

- 断言口径三处不一致（README 275 / `references/06` 250 / `SKILL.md` 246）→ 以实测统一为 **287**（8 组：48 + 17 + 30 + 12 + 12 + 18 + 14 + 136，缺 GDAL 的 2 条不计）。`references/06` 与 `docs/TEST-REGRESSION.md` 的旧 10 组表（test-veto / test-geo 等文件早已不存在）整节重写为现行 8 组；`docs/TEST-REPORT.md`、`docs/项目模块清单.md`、`docs/项目目录地图.md` 同步。
- `.github/workflows/ci.yml` 新增「网格注册表自检（12 条）」，`run` 步骤 18 → 19；README 与 `references/06` 的「全部断言每次 push 自动执行」由此成立。
- `scripts/grid-scan.py` / `scripts/demand-fetch.py`：缺凭据报错不再打印宿主密钥文件路径，改为指向 `manifest.json` 的 `dependencies.envOptional`（沿用 2.10.37 平台合规口径）；`demand-fetch.py` 补文件存在性判断，缺文件不再抛栈。
- `references/01-env-and-vars.md`：删除机器绝对路径与 `setx` 配置步骤，改为「凭据声明表 + 未配置时的一句话」，与 2.10.37 合规改写对齐。
- `README.md` / `SKILL.md`：补明按 `元/㎡/天`、`元/㎡/月` 报价不识别，需先换算成月租总额并写入假设台账。

## 2.10.43

### 文档：首屏换主语，两类读者各一扇门

- `README.md`（两包同步）：徽章行之后新增定位句与分流表——开店人 →「业务侧：3 分钟用起来」，开发者 →「质量保障（数字为什么不飘）」「命令行快速开始（开发者）」；新增 mermaid 链路图（三句话 → 6 个可复算工具 → 24 章节报告；缺参数拒绝出财务段）。正文与徽章数（L3 共 14 个）未动。
- 仓库 About 描述改为「把专家判断拆成可复算工具 + 固定章节报告」，`topics` 新增 `agent-skill`、`structured-output` 并开启 Discussions。此项仅线上仓库生效，包内无对应文件。

### 修复：`PROMPT.md` 财务最低参数漏毛利率

- 第 3 筛「只认五个数」漏了毛利率：引擎据此算不出净利，却仍会输出财务段。改为四个数：面积、月租金、毛利率、初始投入；人力、客单价、物业费降为「可缺，缺则用业态基准代入并写入《待确认的假设》」。
- 第 1.5 筛补两条：竞品数只能用去重后的 `effective`；《数据质量》须写明单源还是双源。
- 输出模板补宿主分流：有 Node 渲染链出 HTML；没有就出 Markdown 并在开头写明，不许自写简化 HTML 充数。
- 删除正文俄文残留（`вместо этого` → 「而是」）。

### 维护：打包用工作副本与 03 源码树对齐

- 工作副本此前停在 `2.10.40`：缺 2.10.41 的 4.2 客群结构推断（`tools/report.mjs` 少 82 行）、缺 `local/` 目录迁移，`package.json` / `manifest.json` 版本滞后。本次以 03 源为准逐字节同步，`check-lockstep` §3 恢复全绿，避免下次打包把差异带进发布物。
- 版本由 `2.10.42` 升至 `2.10.43`：包内 `README.md` / `PROMPT.md` 有实质变更，WorkBuddy 开放平台要求包版本递增。

## 2.10.42

### 修复：01 技能包目录层级超限（WorkBuddy 上传失败）

- 将本地数据位目录 `data/local/` 上移至技能根下的 `local/`：原结构为「根/二级目录/三级目录/文件」，超出 WorkBuddy 开放平台「根目录/二级目录/文件」两级限制，导致 `01-skill-导入技能.zip` 开包解析失败（报错「目录层级超限」）。
- 同步更新全部引用：`README.md`（两包）、`CHANGELOG.md`（两包）、`tools/local-data.mjs`（`LOCAL_DIR` 解析路径与注释）、`tools/report.mjs`（报告内 A 级来源标注）。
- 运行时行为不变：`local-data.mjs` 仍按城市读取用户维护的公开数据；`local/` 内 `_template.json` 为模板，示例记录不参与计算。
- README「目录结构」树补 `local/` 条目，与真实结构一致。

### 修复：SKILL.md 版本号长期未同步（WorkBuddy 平台拒收）

- 两包 `SKILL.md` 的 frontmatter `version` 自 `2.10.39` 起历次升版均未同步（WorkBuddy / Skill 平台以该字段判定包版本，报错「包内版本号 2.10.39 必须大于当前最新版本 2.10.39」）。本次统一同步至 `2.10.42`。
- `tools/verify-release.mjs` 的 [4] 段新增两包 `SKILL.md` frontmatter version 校验，与 `manifest.json` / `package.json` 同批比对，防止再次漏升。
- 本次为**本地修复**：仅重打本地 01/03 包，未推送 GitHub、未新建 Release。

## 2.10.41

### 报告新增「客群结构推断（估算 · 仅供参考）」

- 在报告第 4 节「需求侧代理指标」之后新增 **4.2 客群结构推断（估算 · 仅供参考）**：仅把第 4 节的代理指标（职住比、咖啡/高端餐饮/银行密度、WorldPop 常住人口、配套数量）翻译成「这附近大概率是什么人」的口语化描述，帮助判断品类与营业时段是否对路。
- 全程标注「估算 · 仅供参考」，显式声明本段是数字翻译、非现场观察，不构成客群画像，也不替用户决定是否开店；不输出「人口档位 / 潮汐 T 值 / 客群画像」这类本包不提供、也未经授权的判据。
- 未跑需求侧采集时，自动降级为「本段依赖第 4 节…未计算」提示，不产生空值。
- 渲染层（Markdown + HTML）措辞打磨：统一补齐命令路径为 `scripts/demand-fetch.py`、消除消费档次行与依据括号的重复、弱化「配套带动」的推断语气。
- 同步更新 `references/04-output-templates.md` 需求侧骨架行与两包 `SKILL.md` 标准输出枚举（加 4.2）。

> 区域初筛 `--mode=area`（阶段 C）与双引擎估算对齐（阶段 D1/D2）仍在后续版本交付。

## 2.10.40

### 参考判断标注化 + 本地数据位

- 报告结论、回本判读、租金测算改为「参考判断」三段式：判断句 + 依据与来源等级 + 边界声明；判断与建议保留，但一律标注「估算 · 仅供参考，不构成是否开店的决定」。去掉「不是机会」「基本没有投资价值」「门对门抢客」「超红线」等绝对否定词。
- `SKILL.md` 阶段一改为「不落单点坐标、不做 geocode」，输出物定义为候选片区 + 品类对比 + 缺口清单；红线增加「参考判断必须标注」。
- 新增 `local/` 本地数据位：用户可按城市长期维护官方公开数据，字段含 `source / published_at / collected_at / confidence`；取值优先级 A 本地实测 > B 内置行业基准 > C 模型估算 > D 占位；按城市隔离，不回写 `cities.json` 的缩放基数。
- 新增 `tools/local-data.mjs`（读取、结构校验、`--check`），CI 增加「本地数据位结构校验」步；报告「哪些数是估算」表增加 A 级行。
- 渲染冒烟 14/14（新增「结论标注为参考判断」断言）。

> 区域初筛 `--mode=area`（阶段 C）与双引擎估算对齐（阶段 D1/D2）在后续版本交付。

## 2.10.39

### 报告输出命名改为「坐标名-品类」

原来目录与文件都是 `{英文 slug}-{坐标}/report.html`，例如 `out/xiaolongbao-北京国贸大酒店/report.html` ——
同一批报告混在 out/ 里，靠英文 slug 区分品类，看目录名不知道是什么。

改成 `out/<坐标名>-<品类>/<坐标名>-<品类>.html`：

```
out/北京国贸大酒店-小笼包/北京国贸大酒店-小笼包.html
out/北京国贸大酒店-武汉热干面/北京国贸大酒店-武汉热干面.html
out/北京国贸大酒店-馄饨/北京国贸大酒店-馄饨.html
```

实现：

- `run-site.mjs` 里 `_shortLabel` 取 `profile.name` 去掉括号里的面积说明（`小笼包（20-25㎡ 档口/社区小店）` → `小笼包`），
  `briefName = ${addrSlug}-${_shortLabel}` 同时决定目录名与文件名
- `runOne()` 的 return 补 `briefName`，控制台「报告：」与 `open.cmd` 都指向新文件
- 同时写 `<briefName>.md/.html` **和** `report.md/report.html` 两份，后者作兼容副本（旧脚本、收藏夹不会断），实测两份哈希一致
- `report.mjs` 支持 `--out-name`（单独跑渲染器时可自定义文件名，不给就回退 probe 同名）

## 2.10.38

### 内圈 0 家时不再渲染空份额表

上一版把「势力份额 Top20」改成动态「共 N 家」后，内圈 0 家会渲染成
「势力份额（共 0 家）」+「无份额数据」——三行字都在说「没有」，读者得不到任何信息。

改成一句结论 + 对照数：

```
内圈·步行5分 · 无同段竞品
这个圈层内扫不到「热干面/湖北小吃」对手。
全扫描范围（约 3.0km）内同段有 6 家，最近的一家在圈外。
圈内没对手≠没需求，但也意味着没有同行在附近验证过这条需求。
```

HTML 与 Markdown 两处同步改。

## 2.10.37

### 北京基准入库 + 真路网等时圈 + 报告口径澄清

**数据**

- `benchmarks.json` 912 条 / 19 城 / 48 业态 → **1020 条 / 20 城 / 51 业态**，新增北京与三个业态（武汉热干面、小笼包 24 小时、馄饨店）。
  北京锚点全部取自公开报告：购物中心首层 732.5 元/㎡/月（Savills 2026Q3）、常住人口 2180.0 万（北京市统计局 2025 公报）、
  社零 2026Q1 3438.9 亿同比 −0.6%、餐饮服务单位突破 13 万家。街铺租金取一线横向可比 13.5（上海 15.0 / 广州 12.0）。
- 三个新业态的单店参数来自加盟口径与红餐网实测（见 `params/*.json` 的 `_本店基准` 注释）。

**引擎修复**

| # | 问题 | 后果 | 修法 |
|---|---|---|---|
| 1 | 定位用 `geocode/geo` | 「XX地铁站」被匹配成站点、「XX路口」匹配到道路中心；实测望京SOHO 偏 920 米 | 改 `place/text` POI 搜索 + 类型黑名单，搜不到才回退并告警 |
| 2 | Valhalla 缺城市路网时返回假等时圈 | 北京任意点位步行 5/15 分、车行 10 分圈全是 186×142m 且不随时长变化，圈内竞品被误判为 0 家 | 加可信度校验：等效半径 < 速度×时长×0.35 则退回直线圆并打印告警 |
| 3 | Voronoi 候选池用了全部 POI | 圈外店抢走圈边网格，「内圈 1 家」却在 Top 榜里出现圈外店 | 候选池改为圈内店（`insidePois` / `poisInRadius`） |
| 4 | `totalArea` 在 `best === undefined` 之后累加 | 圈内 0 家时面积算成 0.00 km² | 移到 continue 之前 |

**报告**

- 「哪些数是估算」从「1. 数据质量」之后移到「6. 财务测算」之后（挨着建议租金与租期现金流）。
- 「势力份额 Top20」硬编码 → 动态「势力份额（共 N 家）」；「Top20 之外」→「榜单之外」；并补一句「列表可能含紧邻圈外、但抢走了圈边网格的店」。
- 外圈距离带封顶 1km（原报 0–300 到 2–3km 共七段）。
- `benchmark-data.ts` 同步 `CITY_BASELINES`（此前正则去重时整块被吞）与三个新业态的 `BENCH_FORMAT_MAP` 映射。

**验证**

三个点位跑通并人工核对：望京SOHO（步行 5 分 594×428m / 15 分 1810×1831m）、常营华联（696×834 / 1892×2288）、
广州花城汇（677×677 / 1910×2071），15m/5m 跨度比均 > 2.7，确认路网真实生效。

## 2.10.36

### P1 财务敏感度锚点口径统一

报告里「敏感度：各参数 ±20% 对谈判锚点的影响」这张表**同一张表用了两把尺子**：
基准列取 base 档锚点（365000），两端扰动却取 pessimistic 档（65238.1）。
结果是主表写「谈判锚点 365000（base）」、敏感度表四行写「锚点基准 65238.1（保守档）」，
同一份报告出现两个基准。

**根因**

| 引擎 | 位置 | 问题 |
|---|---|---|
| TS | `dsh/site-tools.ts` L2329 `anchorOf` | 整表（含基准列）走 `pessimistic`，自洽但与主表不一致 |
| Python | `scripts/site_core.py` L482–483 | 两端扰动走 `pessimistic`、基准列/差值/翻转判定走 `base`，**自己就混档** |
| 测试 | `tools/test-parity.mjs` | `sensitivity` 出现 0 次，78 项比对完全没覆盖这张表 |

**修复**

- TS：`computeScenario(v, 'pessimistic', target)` → `computeScenario(v, 'base', target)`（1 行，L2330/2342/2343/2348/2350/2352 自动跟随）
- Python：L482 / L483 的 `"pessimistic"` → `"base"`（2 行，L484–487 本就是 base，未重写）
- `test-parity.mjs` 新增 `SENS_NUM_FIELDS` 与逐行比对：4 行 × 7 字段（`param` / `delta_pct` / `anchor_low` / `anchor_base` / `anchor_high` / `gap_base` / `conclusion_flips`）。
  缺任一侧 `sensitivity` → 明确失败；行数不等 → 失败；布尔严格相等。断言总数 **78 → 136**（+58）
- CI 财务回归新增一条：`finance.sensitivity[*].anchor_base == recommendation.target_rent`（四行全等）

**样例报告对照**（同一组参数，`target=36`）

| 参数 | 改前（保守档） | 改后（base 档） | 会翻转 |
|---|---|---|---|
| 日营业额 | −194619.05 / 65238.10 / 325095.24 | **44000 / 365000 / 686000** | True → True |
| 毛利率 | −216476.19 / 65238.10 / 346952.38 | **17000 / 365000 / 713000** | True → True |
| 人力成本 | 221238.10 / 65238.10 / −90761.90 | **521000 / 365000 / 209000** | False → **True** |
| 初始投入 | 89047.62 / 65238.10 / 41428.57 | **390000 / 365000 / 340000** | False → False |

**结论变化说明**：「人力成本」由「不变」改为「会翻转」——改后 +20% 时锚点 209000 跌破当前租金 290000。
这是修正后的真实结论：旧口径用保守档算绝对值，反而看不出这个参数能把结论打翻。
主表「压力下限 65238.1（不作为谈判出价）」保留单列，未塞回敏感度表基准列。

**未动**：`SCENARIO_FACTORS` 三档乘数、极限租金公式、租期现金流、保本额、`FORMULA_VERSION = fin-v2`、
`tools/report.mjs`（文案只渲染 `sensitivity` 字段，口径改后措辞仍成立，哈希未变）。

### 验证

```
三档复算        base -20%=44000.00  基准=365000.00  +20%=686000.00
敏感度四行      anchor_base 全等于 recommendation.target_rent
test-parity     136/136 PASS
反证            把 TS 改回 pessimistic → parity FAIL 且 exit 1，已改回
npm test        check-text 0 命中 → smoke 13/13 → parity 136/136
selftest        48/48
py_compile      0 错误
```

### 发布物修订（2026-11-07，不升版本号）

- **README 徽章区清理**：删除与橙色 `license` 徽章完全重复的灰色 `License Custom NonCommercial` 徽章
  （整块浅灰，视觉上像失效徽章，且与橙色那个指向同一个 `LICENSE`）。
  徽章内所有相对链接（`LICENSE` / `data/benchmarks.json` / `references/03-data-and-governance.md` / `#安装`）
  改为 `https://github.com/ShaoRoy/site-selection-skill/blob/main/...` 绝对地址，避免 raw HTML 相对链接
  在 GitHub 与其他渲染环境下解析不一致。
- **两个失真徽章改口径**（能复核就改，不能复核就删——本次可复核，故改）：
  - `tests-234 passing`：`234` 是 v2.10.29 时代的旧数字且未标口径；改为 `tests-136 parity`，
    并链接到 `tools/test-parity.mjs`（136 为 `test-parity.mjs` 实跑项数，可逐位复核）。
  - `Benchmark 19城 × 48业态`：改为 `基准库 19城×48业态·估算`，与 `data/benchmarks.json` 的
    `data_basis_note`「本库不是 19 城实测样本，实质是 1 列行业基数 × 城市系数缩放得到的估算值」保持一致。
- **GitHub homepage 死链清理（本次真正执行）**：v2.10.29 段曾记录
  「清空 homepage：`https://site-selection-skill.vercel.app` 实测 HTTP 404，Vercel 项目已删」，
  但仓库 About 字段至今仍填着该地址。本次通过 `PATCH /repos/ShaoRoy/site-selection-skill`
  传 `{"homepage": ""}` 清空，API 回读 `homepage == ""`。
- 徽章总数 15 → 14；三包因 README 变更重新打包，**tag 与版本号保持 v2.10.36 不变**。

### 发布物修订（2026-11-07，不升版本号）

本轮为**内容一致性修订**，四个文件在 01 / 02 / 03 三包同步，版本号保持 `2.10.36` 不变。

**R1 · 口径冲突（`SKILL.md` 阶段一执行行 + 阶段二预警行）**

- 阶段一「执行」原写「若 MCP 可用，顺带取该区域 1000m 实时人口做粗筛」，
  与 `references/07-preferences.md` 第一条已定口径（人口只用 POI 代理 + WorldPop 栅格，
  且须标「常住人口，非客流」）冲突。改为「需要人口时用 POI 代理 + WorldPop 栅格，
  标注『常住人口，非客流』；不取实时人口 / 客流热力」。
- 阶段二「预警判定」原含「人口『低』→【需求不足预警】/ T ≥ 3 →【业态时段错配风险】/
  画像不匹配 →【客群结构错配】」，这三类判据本包并不提供（无人口档位、无潮汐 T 值、
  无客群画像管道），且与「只提醒不裁决」的定位冲突。改为只保留竞品截流预警，
  其余条件统一输出「待核实 N 项」。

**R2 · 闭环清单可执行性（`references/06-regression-and-failure-modes.md`）**

- 基线表 `test-tools-smoke` 行补「仅源码包（03）可执行，技能包不含 `tools/`」归属标注。
- 「改完必须做的三件事」第 1 条把 `test-tools-smoke` 归入「（源码包）」括号段，
  与同文件 L13–L20 的标注口径一致。
- 未向技能包补 `tools/`：01 包 `tools/` 条目为 0，补入会破坏「零依赖离线可跑」的设计；
  该脚本实际存在于 03 源码包。

**R3 · 快速开始里的跑不通命令（`SKILL.md`）**

- 原「快速开始」包含 `node tools/run-site.mjs …`，但技能包不含 `tools/`，照抄必然失败。
  该段移出，收进新小节「# 源码包扩展能力（03-github，可选）」并注明
  「技能包只带 Python 侧，以下命令需在 03 源码包内执行」。
- 「快速开始」只保留 `python scripts/site_core.py selftest` 与本地纯计算子命令。

**R4 · 署名与标识符**

- `SKILL.md` L9 `author: "RoyShao"` → `"ShaoRoy"`；`manifest.json` 的 `author` 同步为 `"ShaoRoy"`
  （`LICENSE` 与 02 `plugin.json` 早已是 `ShaoRoy`）。`README.md` 的「作者」行一并统一。
- 名称四处并存，**一律不改 name 字段**，只在 `manifest.json` 增加 `nameMap` 段，写清四个名字
  各指什么（`skill.name` = `site-report` / `manifest.name` = `restaurant-location-analysis` /
  `plugin.name` = `site-selection-analyst` / `package.name` = `site-selection-skill`，
  02 内嵌路径 `skills/site-selection`）。改名会牵动 01 README 写死的安装路径
  `~/.dsh/skills/restaurant-location-analysis` 与平台识别，属未实机验证的高风险动作。

**README 格式守卫（`tools/check-text.mjs`，仅 03 源码包）**

在既有控制字符检查之外新增四类断言，`npm test` 仍保持 `check-text → smoke → parity` 顺序：

1. 徽章区必须是单个物理行的 `<p>…</p>`、`<img` 计数 = 14、徽章之间无换行、`href` 全为 `https://` 开头；
2. `Markdown 表格`同一表格块内 `|` 数一致、无物理断行；标题层级不跳级（覆盖 `docs/`、`references/`）；
3. 发布目录纳入扫描：`dist` 不再整目录跳过，改为精确跳过 `release/` / `_backup-*` / `_archive-*` / `node_modules/`；
4. 换行归一后才做内容比对（包内 CRLF / 线上 LF 不算分叉）。

## 2.10.35

### P0-1 发布文档控制字符污染修复

v2.10.34 的 `CHANGELOG.md`（三包 + 线上）与主 `README.md`（三包 + 项目根 + 线上）里混入了不可见控制字符，
来源是生成时 `x 被当成转义序列：`` `f `` → U+000C、`` `t `` → TAB、`` `a `` → U+0007、`` `r `` → 孤立 CR。
后果是行内代码被吃掉首字符——`fin-v2` 显示成 `in-v2`、`total` 显示成 `otal`、`adname` 显示成 `dname`。

**修复范围**

| 文件 | 命中 | 处理 |
|---|---|---|
| `CHANGELOG.md` × 4 份 | 12 处（FF 1 / 孤立 CR 5 / TAB 6，含历史段 1 处） | 逐处还原为「反引号 + 字母」，2.10.34 段按原意重建行内代码标记与 ``` 围栏 |
| 主 `README.md` × 5 份 | 2 处（BEL 1 / TAB 1） | `adname`、`tea_house.json` 恢复代码标记 |
| `docs/TEST-REGRESSION.md` × 2 份 | 2 处（BEL 1 / TAB 1） | `arg()`、`tiles/` 恢复代码标记 |

> 复核工单只列了 CHANGELOG 与主 README；实测 `docs/TEST-REGRESSION.md` 也有同类污染（BEL + TAB），一并修掉。

**新增护栏**：`tools/check-text.mjs`（仅 03 源码包）扫描全部 `.md/.json/.py/.mjs/.ts/.yml`，
命中 `U+0000–0008 / 000B / 000C / 000E–001F / 007F` 或孤立 CR 即打印路径+offset 并 `exit 1`；
TAB 单独列出数量供人工核对。已接入 CI，未设 `continue-on-error`。

### P0-2 网格测试链路自举 + CI 覆盖补齐

**问题**：`06-regression` 与 `TEST-REPORT` 都把 `test-grid.mjs 30/30` 列为基线，
但 CI 从未执行过它；且干净检出下 `index-dashboard.mjs` 写 `out/index.md` 前不建目录，必报 ENOENT。

**修复**

1. `tools/index-dashboard.mjs`：写文件前 `mkdirSync(OUT, { recursive: true })`（补 import）。
   看板是首屏产物，不能因为 `out/` 没建就崩。
2. 新增测试夹具 `tools/fixtures/make-grid-pool.mjs`（TEST-ONLY，仅 03 源码包）：
   生成 `out/grid/_pool-广州-天河.json` 与 `registry.json`，锚点间距 > 2.5km、POI 撒在 500m 圆周，
   自带「1km 内计数 == 设计值」自校验，不符即 `exit 1`。纯 Node 内建模块，不联网、不需要 Key。
3. CI `test` job 按显式顺序接入三步（新增 `actions/setup-node`）：
   ```
   node tools/fixtures/make-grid-pool.mjs
   python scripts/grid-scan.py --city 广州 --district 天河 --rescore
   node tools/test-grid.mjs
   ```
   任一步非零即整 job 失败，无 `continue-on-error`、无 `|| true`。
4. **不弱化断言**：`test-grid.mjs` 的 5 个 `check(..., false)`（缺数据时必须显式失败）保持原样，
   末尾 `process.exitCode = 1` 保留。缺依赖就该红，这是设计。

**验证**：从 03 包解压到全新空目录，按上述顺序执行 → `30/30 通过`、`exit 0`；
候选分数与改前逐字节一致（岗顶 `rank_score=43.0808`），证明只动测试链、未动评分公式。

### 版本

2.10.34 → **2.10.35**（发布物修复 + CI/脚本变更，按发布硬规则递增）。

> 遗留项：敏感度表按保守档取锚点（与主表 base 档锚点不一致）属财务口径问题，
> 涉及双引擎 + parity，**未在本版处理**，待单独立项。

## 2.10.34

### 协议变更：CC BY-NC 4.0 → 作者自定义非商业许可

MIT → CC BY-NC 4.0 之后，进一步改为**作者自定义的「非商业许可」**（非 OSI 开源许可，
不适用任何 Creative Commons 许可）。改动理由：CC 系列许可对「能否把本作品重新打包成
Skill / 专家包并免费分发」留有解释空间，自定义许可把这一条明确写死。

**授权口径**

| 类别 | 内容 |
|---|---|
| 可以 | 阅读、学习、本地运行、修改与二次开发；分享原仓库链接或原样转发原始发布包；重新打包成 Skill / 插件 / 专家包 / 模板并**免费**分发 |
| 必须 | 完整保留 LICENSE 全文、版权声明与联系方式；署名 `Copyright (c) 2026 ShaoRoy` 并注明来源项目与仓库链接；如作过修改须标注「已修改」 |
| 禁止 | 一切商业性使用：出售、付费产品、付费 Skill / 专家包 / 插件、订阅、商业 SaaS、对外 API、收费咨询 / 外包 / 项目交付、企业内部经营性系统、广告或流量变现 |
| 例外 | 商业授权须事先取得作者书面许可 |

**落位**

- `LICENSE` 换为自定义非商业许可全文（含中文条款与英文摘要），四份副本哈希唯一
- README 两处徽章改为 `license-Custom NonCommercial`，文末 `## License` 段重写
- `manifest.json` / `package.json` / `.codebuddy-plugin/plugin.json` 的 `license`
  统一为 SPDX 自定义标识 `LicenseRef-Custom-NonCommercial`

### 网格候选评分：三项缺陷修复 + 分数可回溯

`FORMULA_VERSION = grid-v1`（财务侧 `fin-v2` 未动）。

**1. 量纲混用 → 双口径**

原式把密度项（个/km²）、绝对计数项 `(cof+ban)`、无量纲比值项（职住比）直接加权相加，
导致「只改半径，实际权重就漂移」：同一组原始计数下 `radius=800` 时配套项占 23.5%，
`radius=2000` 时占 65.1%。

现拆成两套口径：

- **绝对口径** `d_abs` / `p_abs`：四项统一为密度后加权求和，不含任何批次统计量，
  可跨批次、跨城市比较
- **相对口径** `demand_rel` / `pressure_rel` / `rank_score`：本批 min-max 到 0~100，
  仅用于本批排名。CSV 列名已从 `total/demand/pressure` 改为
  `rank_score/demand_rel/pressure_rel`，避免再被当成绝对值引用

职住比（写字楼÷住宅）是无量纲比值，降级为报告参考字段 `job_housing_ratio`，不再参与打分。

**2. `to100` 退化分支符号错误**

全场同值时原返回 `50`，导致「所有候选都没有竞品」时 `pressure=50` → 统一扣 `0.8×50=40` 分，
零竞争反被罚。现返回 `0`。

**3. 权重双份 → 单一来源**

`params/grid.json` 此前「脚本不读」，实际权重是脚本内硬编码。现：

- `grid-scan.py` 新增 `--params`（默认指向 `params/grid.json`）
- 优先级：CLI 显式传值 > 配置文件；输出打印每项参数的实际来源
- 文件缺失、JSON 非法、字段缺失、取值越界、`weights` 之和 ≠ 1 → **`exit 1`**，不静默回退
- `quota` 段（`daily_limit` / `warn_threshold` / `hard_limit` / `min_interval_s`）同步打通
- `grid.json` 升到 `schema_version = 2`，`weights` 四项改为密度口径键名

**4. 分数可回溯**

- CSV 新增 `d_abs` / `p_abs` / 四项密度 / 竞品密度 / `job_housing_ratio` / `score_formula_version`
- 新增 sidecar `candidates-<城市>-<区>.score.json`：参数快照与来源、归一化基准（本批 min/max）、
  逐候选的密度值与加权贡献分解、公式文本
- 文档 `docs/GRID.md` §4 给出真实候选的手算示例，与当次 CSV 逐位一致
- 统一标注 PROXY：POI 密度是代理指标，不是实测人流

**5. 台账与测试收敛**

- 02 专家包 `CHANGELOG.md` 缺失 `2.10.29` / `2.10.30` / `2.10.31` 三段 → 补齐，三份哈希唯一
- `references/06-regression-and-failure-modes.md` 三份版本标注不一致（2.10.28 / 2.10.31）→
  统一为 v2.10.34，新增「网格候选评分」失败模式 6 条
- `tools/test-grid.mjs`：
  - 修 python 脚本路径（原从 `tools/` 找 `grid-registry.py`，实际在 `scripts/`，A/B 段恒失败）
  - E 段断言按新口径改写（不再锁死「存在 100」），新增零竞争与逐行复算断言
  - 新增 F 段 sidecar 断言：density×weight 复算、contrib 求和复算、按基准复算 rank_score
  - 看板断言兼容空态（不再要求本机必须有点位数据）
  - 断言总数 16 → **30**
- `scripts/grid-scan.py` 新增 `--self-test`：17 条纯函数断言（退化分支 / 半径不漂移 /
  跨批次恒定 / 零竞争 / 复算 / 参数来源 / 旧缓存兼容），不联网、不需要 Key
- CI `test job` 增加一条 `python scripts/grid-scan.py --self-test`

### 验证

```
grid-scan --self-test    17/17
test-grid.mjs            30/30
site_core.py selftest    48/48
py_compile               0 错误
三包副本哈希             逐文件唯一值 = 1（CHANGELOG / 06 已收敛）
```

## 2.10.33

### 同步用户手改的 README（两轮）+ 重打三包

用户在 GitHub 上手改 README 两轮，本版把最终态下拉覆盖进三包源码副本，并重打三个发布包。

**README 两轮改动**

| 轮次 | 改动 | 行数变化 |
|---|---|---|
| 第一轮 | 「🧑‍💻 适用人群」从文末上提到首屏（badge 之后），关键词块与版本简介下沉 | 645 行 |
| 第二轮 | 移除「关键词」纯文本 SEO 块，正文收敛 | 645 → 624 行 |

三包 README 统一为 36069 字节（CRLF），哈希唯一 3318CEC68B4B42C2。

**协议与元数据**

- 协议保持 CC BY-NC 4.0 不变（LICENSE 全文、两处徽章、License 段均在位）
- 版本由 2.10.32 升至 **2.10.33**，四处版本号（manifest / package / plugin.json / SKILL.md）一致
- README 下载表的包名与「02 专家包已同步至」说明同步指向 2.10.33

**重打范围**

01 技能包（30 文件）、02 专家包（35 文件，含顶层 LICENSE）、03 源码包（71 文件）。
## 2.10.32

### 开源协议变更：MIT → CC BY-NC 4.0（并同步最新 README）

本项目由宽松的 MIT 协议改为**知识共享 署名-非商业性使用 4.0 国际（CC BY-NC 4.0）**，
明确「可自由复制/分发/改编，但不得用于商业目的」。同时把 GitHub 上的最新 README 下拉同步进三包，
版本号由 2.10.31（02 专家包为 2.10.28）统一收敛至 **2.10.32**。

### 开源协议变更：MIT → CC BY-NC 4.0

本项目由宽松的 MIT 协议改为**知识共享 署名-非商业性使用 4.0 国际（CC BY-NC 4.0）**，
明确「可自由复制/分发/改编，但不得用于商业目的」。

**改动清单**

| 层 | 改动 |
|---|---|
| LICENSE | 全文替换为 CC BY-NC 4.0 官方法律文本（含中文要点摘要与署名/非商业/免责说明） |
| README 徽章 | license-MIT-blue → license-CC%20BY--NC%204.0-ef9421；License-MIT-lightgrey → License-CC%20BY--NC%204.0 |
| README 段落 | 文末 [MIT](LICENSE) → [CC BY-NC 4.0](LICENSE) + 四条可/须/不可/商业授权说明 |
| 元数据 | manifest.json / package.json / .codebuddy-plugin/plugin.json 的 "license" 统一为 "CC-BY-NC-4.0" |
| 同步范围 | 01 技能包（dist/site-selection-skill/）、03 源码包（dist/site-selection/）、02 专家包技能副本（dist/wb-expert/skills/site-selection/）+ 仓库根；**02 专家包 plugin.json 版本仍冻结在 2.10.28** |

**README 同步**

本次同时把 GitHub 上的最新 README（徽章压成单行 <p>、关键词层、v2.10.31 版本标记）下拉覆盖三份源码副本，
三份 README 哈希唯一 = 1（37024 字节）。

> 注意：MIT 的历史条目（2.10.31 及以前）保留原文不改，作为变更留痕。
> 商业使用需另行取得作者书面授权。
## 2.10.31

### 同步用户手动优化的 README（徽章 + 关键词层）

用户在 GitHub 上直接改了 README，加了面向检索的展示层。本版把它同步进包。

**改动内容**（相对 v2.10.30，README 34028 → 35844 字节、643 → 656 行）：

| 层 | 内容 |
|---|---|
| ① 动态徽章 | 原有 5 个（release / downloads / CI / tests / license）保持不变 |
| ② 主题小标签 | **新增 10 个静态徽章**：Agent Skill·WorkBuddy、AI Agent·LLM ready、Python 3.9+、GIS·高德/腾讯、License MIT、Benchmark 19城×48业态、Finance 三档测算、Rent 极限租金反推、Offline 零 Key 可跑、Evidence 可复核 |
| ③ 关键词纯文本 | **新增一行可被搜索引擎与大模型直接抓取的文本**：餐饮选址评估 · 商圈分析 · 竞品截流 · 极限租金反推 · 财务三档测算 · 实体门店 · 高德 / 腾讯双源 GIS · QGIS · AI Agent Skill · WorkBuddy · DeepSeek Harness · 可复核报告 |

关键词口径与 v2.10.30 收敛后的「19 城 × 48 个餐饮业态」一致，没有回到「全品类」的过度承诺。

### 同步范围

README 三份源码副本全部同步（哈希 `2dfa33617cb8`）：`dist/site-selection/`、`dist/site-selection-skill/`、`dist/wb-expert/skills/site-selection/`。

01 技能包与 03 源码包重打；**02 专家包继续冻结在 v2.10.28**（用户手动维护）。

### 验证

```
README 三份哈希唯一 = 1，与 GitHub 一致
10 个新徽章 + 关键词段落全部落位
selftest 48/48｜parity 78/78｜冒烟 13/13
```

---

## 2.10.30

修审计报告（v2.10.29）发现的 3 项 P1 与 4 项 P2。**全是文案与发布一致性，运行架构未动。**

### P1-1 能力边界声明与数据资产错位（最严重）

v2.10.29 把首屏改成「全国适用的**全品类**实体门店」，列举零售、便利店、教培、前置仓。实测：

| 输入 | `benchmark` 结果 |
|---|---|
| `--format 便利店` | **`matched: false`** |
| `--format 素质教育` | **`matched: false`** |
| `--format 奶茶` | **`matched: false`** |
| `--format convenience` | `matched: true` → 但映射到**「早餐包子铺档口(15-30㎡)」** |

而 `data/benchmarks.json` 的 912 行 = 19 城 × 48 业态，**48 个全部是餐饮**（从早餐包子铺到预制菜体验店）；
`data/formats.json` 的 10 条规则也全是餐饮；`manifest.json` 的 name 仍是 `restaurant-location-analysis`。

GEO 引来的非餐饮检索流量，会命中一个数据资产不支持的包。

**修法**：README 首屏与「适用业态」段全部收敛为准确表述：

- 内置基准 = **19 城 × 48 个餐饮业态**（不再说「全品类」）
- 非餐饮（零售/生活服务/教培/仓配）= **可测算但无内置基准**，`benchmark` 会 `matched: false` 并提示补 `formats.json`
- 明写「不会静默套用餐饮基准冒充」

### P1-2 示例对话含不可复算且方向错误的数字

v2.10.29 的示例用便利店演示，给出「保本日营业额 3200 / 回本 28 月 / 极限租金 26500 与 19800」，
并声称「每个数字都能在 probe.json 找到出处」——但该业态不在基准库，包内任何脚本都产不出这些数，
与 `references/03-data-and-governance.md` 的可复核纪律冲突。

另方向写反：「当前租金 20000 / 目标上限 19800 / 还有 200 元余量」——20000 > 19800，应为**已超 200 元**。

**修法**：换成包内支持的 **tea_drink（新式茶饮）**，用 `site_core.py` 实算填入真值，并给出复现命令：

```
月营业额 105,000 元 ｜ 保本日营业额 2,094 元
回本：现金 9.8 月 ｜ 会计 12 月
极限租金：保本上限 43,525 ｜ 目标回本上限 33,108
当前租金 18,000，距目标上限还有 15,108 元/月余量
租售比 17.1% → 偏高（茶饮健康线 15%）
```

### P1-3 专家包下载名指向不存在的发布物

README 写 `site-selection-expert-v2.10.30.zip` 且链接 `releases/latest`，但 v2.10.29 release 只有
skill 与 source 两个 asset，无 expert；本地 02 包全量仍是 2.10.28；CHANGELOG 又写「02 冻结不动」。三处矛盾。

**修法**：下载表专家包改为 [`site-selection-expert-v2.10.28.zip`] 并直连 `releases/tag/v2.10.28`，
行内注明「02 专家包冻结，沿用 2.10.28」。

### P2 附带项

| 项 | 修法 |
|---|---|
| 03 源码包误打进 `README.md.bak-before-geo` | 打包排除 `*.bak*`（v2.10.29 打包时在 `git rm` 之前，故仍留在包内）|
| 下载表写「1.2 MB / 1.1 MB」，实际 0.19 / 0.21 MB | 已改 |
| CHANGELOG 描述用的是 GitHub 仓库版基线，未声明 | 已在 2.10.29 段补「差异基线声明」 |

### 验证

```
四项修复 10/10 断言通过
示例数字由 site_core.py finance 实算，附复现命令
章节结构：19 个二级（含新增 2 个），原有 17 个全部保留
selftest 48/48｜parity 78/78（继承 v2.10.28 实测，相关文件字节未变）
```

---

## 2.10.29

### README 补全品类定位（GEO 优化），并把 01 包同步进这些改动

面向国内大模型检索做了一轮曝光优化。**02 专家包冻结不动**，本次只更新 01 技能包与 03 源码包。

### ① README 从 576 行扩到 626 行

| 位置 | 改动 | 性质 |
|---|---|---|
| L4-6 | 删除三个孤立 `</a>` | 🔧 修复（徽章区 HTML 结构残缺，之前渲染异常）|
| L14-16 | 一句话定义改为「全国适用的全品类实体门店选址评估」 | 🔀 改写原有行 |
| L42 | 新增「示例对话（仅格式演示）」 | ➕ 新增 |
| L64 | 新增「📌 适用业态 & 范围」 | ➕ 新增 |
| L594 | 新增「🧑‍💻 适用人群」 | ➕ 新增 |

**保真验证**：原有 17 个二级章节、25 个三级章节全部保留（缺失 0）；删除行仅 4 条（3 个孤立 `</a>` + 1 行旧定义）；图片块、下载链接、完整口径链接全部保真。

> **差异基线声明**：本节所有「删除 / 保留 / 保真」的比较基准是 **GitHub 仓库版 README**（用户手动补过展示图片的版本），
> 不是 01 包内 v2.10.28 的那份。相对包内旧版，实际变化还包括：2 张 `assets/*.jpg` 示例图被换成 1 张 user-attachments 图。

### ② 清理 6 个改名遗留文件

这些文件在本地早已改名为英文名/新名，但 GitHub 上一直留着旧副本：

| 旧文件 | 已由 | 内容关系 |
|---|---|---|
| `references/01-环境预检与变量字典.md` | `01-env-and-vars.md` | 100% 相同 |
| `references/02-计算口径全书.md` | `02-formulas.md` | 新版更全 |
| `references/03-数据源与治理.md` | `03-data-and-governance.md` | 新版更全 |
| `references/04-输出模板.md` | `04-output-templates.md` | 新版更全（旧的 A/B/C 骨架已废弃）|
| `references/05-运维与排障.md` | `05-ops-and-troubleshooting.md` | 100% 相同 |
| `agents/site-selection.md` | `agents/site-selection-analyst.md` | 新版更全 |

同时修正 README 中引用旧文件名的错误（`agents/site-selection.md` → `agents/site-selection-analyst.md`）。

### ③ plugin.json 版本对齐

三份 `plugin.json` 长期落后（升版脚本只扫 `manifest.json` 与 `dist/wb-expert/.codebuddy-plugin/plugin.json`）：

```
2.10.17 -> 2.10.29  dist/site-selection/.codebuddy-plugin/plugin.json
2.10.17 -> 2.10.29  dist/site-selection-skill/.codebuddy-plugin/plugin.json
2.10.14 -> 2.10.29  dist/wb-expert/skills/site-selection/.codebuddy-plugin/plugin.json
```

这三份都**不在 WorkBuddy 包里**（01 包无此文件；02 包只有根那份），所以修它们零风险。

### ④ GitHub 仓库层优化（不进包）

- About Description 改为全品类表述（127 字符，保留「非通用 GIS 软件（≠QGIS）」防误认）
- Topics 从 20 个精简为 8 个：`site-selection, store-location, trade-area, location-analysis, gis, poi, ai-agent, agent-skill`
  （GitHub Topics 只接受小写字母/数字/连字符，**不支持中文**，已实测 422）
- 清空 homepage：`https://site-selection-skill.vercel.app` 实测 HTTP 404，Vercel 项目已删

### 验证

```
README 626 行｜原有章节缺失 0｜图片块保真
01 包内 README: 32949 字节（新版，含适用业态/适用人群）
三处本地副本与 GitHub 逐文件哈希一致（74 文件，忽略 CRLF）
selftest 48/48｜TS 234 断言｜parity 78/78｜typecheck 0 error｜冒烟 13/13
```

---

## 2.10.28

承接 v2.10.27 工单 §8 的两项追加。**与 2.10.27 分开记，不混入该版验证记录。**

### 🔴 追加项 A：报错给的修复命令不完备

v2.10.27 的依赖缺失提示写「在本目录执行 `pnpm install`」——但这条命令**跑不通**：

| 事实 | 值 |
|---|---|
| `dist/site-selection/package.json` | `dependencies` 空，`devDependencies` 只有 `typescript` |
| TS 引擎 L16 | `import { defineTool } from '@deepseek-ai/dsh-tools'` —— **值导入，运行时必需** |
| `types/dsh-shims.d.ts` | 仅类型桩，明确「由宿主提供、不随发布包分发」 |
| 结论 | `pnpm install` 只装 typescript，装完照样 `ERR_MODULE_NOT_FOUND` |

下一任维护者照提示执行会被当成「修了没用」。

**修法（采 A1）**：只改 `tools/test-parity.mjs` 的报错文案，给出真正可执行的命令，
并保留「或到已有完整依赖的工作区运行」这一路径：

```
修复（二选一）：
  1) 在本目录装运行时依赖：
     npm install -D @deepseek-ai/dsh-tools@^0.1.0-rc.7 @deepseek-ai/cordis@^4.0.1
     （官方 registry 有；npmmirror 镜像滞后，只有 0.0.1-rc.1，装不到 0.1.0-rc.x）
  2) 或：到已有完整依赖的工作区（如 scratch-plugin/）运行 node tools/test-parity.mjs
```

**实测验证该命令真能跑通**（这是本项的核心验收点）：

```
npm install --no-save --registry=https://registry.npmjs.org   @deepseek-ai/dsh-tools@^0.1.0-rc.7 @deepseek-ai/cordis@^4.0.1 typescript@^5.6.0
→ added 18 packages, 0 vulnerabilities
→ node tools/test-parity.mjs  →  parity: 78/78 PASS
→ 装的版本：dsh-tools@0.1.0-rc.8 / cordis@4.1.0
→ package.json 未被改写（--no-save 生效）
```

顺带否掉一个顾虑：`@deepseek-ai/dsh-tools` 在**官方 npmjs 是公开包**（有 0.1.0-rc.8，
repository 指向 `deepseek-ai/deepseek-harness`），不是私有源。所以给发布包补 devDependency
（A2 方案）风险比工单预估的低——本版仍采 A1，保持发布包零运行时依赖清单。

### 🔴 追加项 B：CI 完全不跑 `npm test` / parity

工单 §0 承诺「任何口径漂移在 CI 阶段自动暴露」，但三份 `.github/workflows/ci.yml`
哈希全同（`e67cdd8b7665…`），步骤只有 Python 侧：**无 Node setup、无 `npm test`、无 parity**。
契约测试实际只在本地手动跑时存在。

**并且 CI 内嵌断言已过时**：v2.10.27 代码上原样实跑，**7 PASS / 1 FAIL**：

```
PASS  营收 990000
PASS  现金净流 259250
PASS  会计净利 205916.67
PASS  现金回本 12.3 月
PASS  会计回本 15.5 月
PASS  极限租金保本 379250
FAIL  锚点 186165.34          ← 实际 target_rent = 290361.11
PASS  座位 278
```

`186165.34` 是 v2.10.26 改回基准档之前的保守档值，现在对应 `target_rent_conservative`。
CI 一旦运行必红。

**修法**：

1. 断言改为 `("锚点（基准档） 290361.11", …)`，并**增补两条**避免旧值被直接删掉后失去回归保护：
   `("保守档压力下限 186165.34", …)`（`target_rent_conservative`）、
   `("保本红线（基准档） 379250", …)`（`ceiling_rent`）
2. 步骤名「核心计算自检（20 条断言）」→「（48 条断言）」
3. **新增 `cross-chain-parity` job**：`setup-node@v4`（Node 24）+ 显式装运行时依赖 +
   `node tools/test-parity.mjs`。单独成 job 的理由写在注释里——Python 侧不需要 Node，
   分开跑能让失败原因一眼可辨（口径分裂 vs 依赖装不上）
4. 三份 ci.yml 同步，哈希一致（`e869b0f6580b`）

**抽 yml 里的断言块实跑**（不是另写一份）：10/10 PASS，退出码 0。

### 验证

```
CI 断言（从 yml 抽取执行）        10/10 PASS，exit 0
dist 内 parity                   78/78 PASS（装完依赖后，不再只能靠 scratch-plugin）
scratch-plugin parity            78/78 PASS
selftest 48/48 ｜ TS 236 断言 ｜ typecheck 0 error ｜ 冒烟 13/13
test-parity.mjs 哈希            4 份唯一哈希 = 1（7e26377b7bcb）
ci.yml 哈希                     3 份唯一哈希 = 1（e869b0f6580b）
```

### 边界

未动 `anchor_key="base"`、`SCENARIO_FACTORS`、三档公式、报告已修文案（§6 边界继续有效）。
§7 的 `spec.json` 单源重构仍属独立重构，不在本单范围。

---

## 2.10.27

### 统一 TS / Python 双引擎口径，并新增跨链路契约测试

前 5 轮反复出问题的共同结构：**同一口径在 N 份副本 + 2 套引擎 + 十几处自然语言里各写一遍，靠人工同步**。
逐处改文本无法收敛——每轮审查换一个观察角度就照见新的一层。本版用一条自动化契约测试把它钉住。

### P0-1 `ceiling_rent` 同名不同义，风险结论符号相反

同一组参数（扬韬广场 CASE-A）：

| 字段 | Python（旧） | TS | 后果 |
|---|---|---|---|
| `ceiling_rent` | **184,285.71**（`min(三档)`） | **490,000**（base 档） | 差 2.66 倍 |
| `gap_to_ceiling` | **+105,714.29**（租金已超红线） | **−200,000**（尚有 20 万空间） | **符号相反** |
| `rent_ratio_verdict` | `ok` | `healthy` | 枚举串不同 |
| `ceiling_rent_conservative` | 不存在 | 184,285.71 | 结构不同 |
| `target_rent_conservative` | 不存在 | 65,238.1 | 结构不同 |

**修法（方案 A，主红线与主锚点同口径取基准档）**：

v2.10.8 把谈判锚点从保守档改为基准档，理由是「旧口径报需降 77%，与同报告租售比健康、回本优秀自相矛盾」。
同理，若主保本红线取全档最保守 184,286，则当前租金 290,000 已超红线，报告却判「健康、无需降」——**同一类自相矛盾**。
因此主 `ceiling_rent` 与主锚点一致取 **base 档**，保守情景值以 `ceiling_rent_conservative` 单列作风险提示。

`scripts/site_core.py` 改动：

```python
ceiling = per["base"]["max_rent_breakeven"]
ceiling_conservative = min(per[k]["max_rent_breakeven"] for k in SCENARIOS)
```

`recommendation` 新增 `target_rent_conservative` / `ceiling_rent_conservative` / `conservative_scenario`，
租售比枚举 `ok` → `healthy`（与 TS 对齐）。

修后 CASE-A 两边完全一致：

```
target_rent=365000  based_on_scenario="base"
ceiling_rent=490000  ceiling_rent_conservative=184285.71
gap_to_ceiling=-200000  gap_to_target=-75000
rent_ratio_verdict="healthy"  current_rent_ratio=0.0967
```

### P0-2 修 TS 注释（计算一行未动）

`site-tools.ts:2969` 原写「`ceiling_rent` 是不可越过的保本红线（取全档最保守）」，
但 2215 行取的是 base 档——注释与实现矛盾。已改为「取基准档，与谈判锚点同口径；
`ceiling_rent_conservative` 取全档最保守，仅作压力提示」。`site-tools.ts:611` 接口注释同步。

### P0-3 新增跨链路契约测试 `tools/test-parity.mjs`（本版最关键）

两组用例：CASE-A（扬韬真实参数）、CASE-B（selftest 内置参数）。
两边各真跑一遍，逐字段比对 **78 项**：

- `recommendation` 12 个字段（数值 + 枚举）
- `per_scenario.{base,pessimistic,optimistic}` × 9 个字段

设计要点：

- 纯展示字段（`rent_ratio_hint`、`formula_trace`、`assumption_ledger` 等）**允许单边存在**，不误报
- 数值容差 `0.02`
- **不拿 `probe.json` 当基准**——那是渲染链序列化后的舍入值，会误报
- TS 入口探测 `src/` 与 `dsh/` 两种布局；Python 入口探测 `scripts/` 与回退到 peer dist
- TS 依赖缺失时**明确报错并给出修复命令**，不静默跳过

已接入 `package.json` 的 `test`（4 份），`npm test` 现输出：
冒烟 `13/13` + `parity: 78/78 PASS`。

> **前提**：TS 侧的 `@deepseek-ai/dsh-tools` 是**运行时**依赖（值导入，不是类型档），
> 本包 `package.json` 未声明它。所以在 `dist/` 下跑需先装运行时依赖，
> 或在已有完整依赖的工作区（`scratch-plugin/`）下运行。详见 [2.10.28]。

### P1-4 顺带修掉的两处

**① CLI 的 `--params` 只认文件路径**：原实现 `j = lambda p: json.load(open(p)) if os.path.exists(p) else {}`
——传内联 JSON 会静默返回 `{}`，参数全部回退默认值，**不报错**。
契约测试第一次跑就撞上（Python 侧 revenue 240,000 vs TS 3,000,000）。已改为同时支持文件与内联 JSON。

**② 帮助文本滞后**：`site_core.py` CLI 帮助「selftest 引擎自检，20 条断言」→ 48。

**③ 更正 v2.10.26 的错误结论**：该版写「`ceiling_rent` 不动——红线本就该取全档最保守，这部分原本是对的」，
当时仅核对 Python 链路、未与 TS 交叉验证。已更正。

### 验证

```
parity: 78/78 PASS（TS ↔ Python 口径一致）
selftest 48/48 ｜ TS 236 断言 ｜ typecheck 0 error ｜ 冒烟 13/13
哈希校验：site_core.py ×3 / site-tools.ts ×4 / report.mjs ×3 / test-parity.mjs ×3 / package.json ×3 全部一致
```

### 为什么这样能终结循环

契约测试把「两套引擎同名数值字段必须相等」变成机器可判定的不变量。
今后任何一处口径漂移会在第一次 `npm test` 就红，不再依赖人工逐轮发现。

---

## 2.10.26

### 🔴 Python 链路锚点未修：两条链路结论差 1.56 倍

v2.10.25 声称「改 5 个文件，口径统一」，其中 `scripts/site_core.py:422` **只改了注释，没改实现**：

```python
# 建议锚点：取基准档（保守档并列作压力下限，不参与取值）   ← 注释已改
anchor_key = min(tgt_rents, key=tgt_rents.get)              ← 实现仍取保守档
```

实测同一组参数：

| 档 | max_rent_target |
|---|---|
| base | **290,361.11** ← 应为锚点 |
| pessimistic | 186,165.34 ← Python 实际取的 |
| optimistic | 393,245.99 |

**TS 链路给 290,361.11，Python 链路给 186,165.34，差 1.56 倍。**
而 `manifest.targets.workbuddy.core = scripts/site_core.py`、`finance` 在 `offlineCapable` 里
——WorkBuddy 导入技能走的就是这条错的链路。

### 更糟的是断言把错误行为固化了

`site_core.py:811` 写着 `chk("锚点取保守档 186165.34", ...)`，
所以 **selftest 48/48 全绿反而掩盖了分裂**——测试在保护 bug。

### 已改

| 位置 | 改动 |
|---|---|
| `site_core.py:424` | `anchor_key = min(...)` → `anchor_key = "base"`，并注释说明为何不取 min |
| `site_core.py:465` | 台账 formula 改「基准档的极限租金·目标回本（保守档另列作压力下限，不参与取值）」，substituted 只列 base 与保守档用途 |
| `site_core.py:811` | 断言改 `chk("锚点取基准档 290361.11", ...)` |
| `ceiling_rent` | 当时仅核对 Python 链路，未与 TS 交叉验证；**v2.10.27 统一为基准档** |

修后实测：

```
Python target_rent = 290,361.11 = base 档  ✅ 与 TS 一致
Python ceiling_rent = 270,821.43 = min(三档 breakeven)  ✅ 红线仍最保守
台账：base 档 = 290361.11；保守档 186165.34 仅作压力下限 → 290361.11  ✅ 数学成立
selftest 48/48（断言已改基准档）
```

### 顺带清掉的四类残留

**① 解释语 5 处**：「高于这个价，压力测试下回本就不成立」是旧保守档锚点的解释，
基准档口径下不成立（压力下限是 65,238，当前租金 290,000 高于它却判「健康、无需降」）。
已全部改为「高于它，按常规经营预期就回不了本（压力下限另列，不是出价依据）」。
涉及 `references/02-formulas.md`、`tools/report.mjs` ×4（md/html 白话表与建议租金说明）、
`docs/SKILL-FULL.md` ×2。

**② 数字滞后**：`06-regression` 的 234→236（4 处）；`SKILL.md` 的「20 条断言」→ 48。

**③ `scratch-plugin/src/site-tools.ts:2585`** 未在上一轮同步范围内，仍写「取自 … 档，跨档最保守」。
已修，现四处 `site-tools.ts`（src / 两个 dist / 02 内嵌）SHA256 完全一致。

**④ 项目根 `docs/` 7 份文档**仍是旧口径（DECISIONS / DEV / FEATURES / REPORT-REVIEW /
TEST-REPORT-v2.6.1 / TEST-REPORT-模拟数据实测 / 项目模块清单），已逐一更正。

### 验证

```
两条链路对齐：Python target_rent = base 档 ✅
台账数学成立 ✅
全仓扫描「跨档取最保守」：除 CHANGELOG 历史与明确标注「当时取保守档」的历史实测报告外，残留 0 处
回归：TS 236 全绿｜typecheck 0 error｜selftest 48/48｜冒烟 13/13
四处 site-tools.ts SHA256 一致
```

---

## 2.10.25

审核发现 v2.10.23 的锚点口径「只修了文档，没修代码与报告」。核实后更严重：
**公式台账在数学上不成立。**

### 🔴 核心：formula_trace 的代入选值与结果对不上

```
formula    : min(各档极限租金·目标回本)，跨档取最保守
substituted: base=365000，pessimistic=65238.1，optimistic=658969.07
result     : 365000
```

`min(365000, 65238.1, 658969.07) = 65238.1`，但结果写 365000。
**读者按台账复算必然对不上**——这恰好落在本项目最核心的「可复核」上。

根因：v2.10.8 把锚点从「保守档」改成「基准档」（理由见该版 CHANGELOG：
旧口径报「需降 77%」，与同报告租售比健康、回本优秀自相矛盾），
但公式台账的 `formula` 字符串没跟着改，仍写着 `min(...)跨档最保守`。

### 已改（5 个文件，口径统一为「锚点取基准档，保守档作压力下限」）

| 位置 | 改动 |
|---|---|
| `dsh/site-tools.ts:2456` | formula 改「基准档的极限租金·目标回本（保守档另列作压力下限，不参与取值）」；substituted 改「base 档 = 365000；保守档 65238.1 仅作压力下限，不参与取值」→ **数学成立** |
| `dsh/site-tools.ts:611 / 636 / 2171` | 接口与实现注释去掉「跨档取最保守」 |
| `dsh/site-tools.ts:2585` | 日志「取自 base 档，跨档最保守」→「取自 base 档；保守档另列作压力下限」（原句自相矛盾） |
| `tools/report.mjs` md + html | 「取值方式」「建议租金（跨档取最保守，供谈判使用）」「跨档取最保守＝三档取最难过」三处措辞全改 |
| `scripts/site_core.py:422` | 注释同步 |

### 顺带修掉两个工程问题

**① 镜像副本长期不同步**：`dist/site-selection/tools/report.mjs` 与
`dist/wb-expert/skills/site-selection/` 都没跟上源包，导致「源包改了、镜像还是旧的」。
本次做了一次全量双向同步（各 65 个文件）。

**② `docs/DECISIONS.md` 记录的是被推翻的旧决策**：
原文「峰值取跨档最保守作锚点｜用基准档会被乐观假设绑架」——
与 v2.10.8 起的事实相反。已改为新决策并写明变更理由与代价。

### 验证

```
公式台账：base 档 = 365000 → result 365000  ✅ 数学成立
md / html 一致性：取值方式、为何锚点用基准档、锚点取基准档、保守档不参与取锚点  四项均 Y/Y
全仓扫描「跨档取最保守」：除 CHANGELOG 历史条目外，残留 0 处
回归：TS 236 全绿｜typecheck 0 error｜selftest 48/48｜冒烟 13/13
```

---

## 2.10.24

### 术语白话表移到报告最下方

之前把 24 条术语速查挂在「结论」段内（`### 看不懂的话先看这里`），
读者一打开报告先撞上一大张术语表，正文反而被推下去了。

已改为**独立附录**，排在「计算口径附录」之后、落款之前：

```
## 0. 结论
## 1. 数据质量
## 2. 竞品分布
## 3. 交通可达
## 4. 需求侧代理指标
## 5. 场地核查
## 6. 财务测算
## 附录：计算口径（每个数字怎么来的）
## 附：看不懂的话先看这里（白话版）   ← 移到这里
---
> 数据来源：…
```

结论段从 2000+ 字符回落到 **165 字符**，正文不再被术语表挤走。

### 结构断言同步更新

原来钉着「段落数 = 8（7 段 + 附录）」「末段是计算口径附录」，
移动后排在最下方就是新末段，会破断言。已改为：

```
段落数 = 9（7 段 + 附录 + 白话附录）
第 8 段是计算口径附录
末段是白话附录（排在最下方）
白话表在附录之后，不在开头     ← 新增，防止以后又挪回开头
```

最后一条是防回归用的位置断言。

### 验证

```
md 结构：9 个 ## 段落，白话表在 L361（附录 L325 之后）
html 顺序：附录(537054) → 白话(540781) → 落款(543047)
结论段：165 字符，「看不懂」已不在其中
回归：TS 236 全绿（新增 2 条断言）｜typecheck 0 error｜selftest 48/48｜冒烟 13/13
```

---

## 2.10.23

审核结论（v2.10.21）六项，**全部核实为真**，逐项修完。

### 🔴 ① 包元信息与精简后布局全面脱节

`manifest.json` 的 `references` 列 5 个**中文文件名**（`01-环境预检与变量字典.md` 等），
实际文件早已改成英文名（`01-env-and-vars.md` 等）——**5 个全部定位失败**。
另声明 `docs/`（5 个文件）、`prompt: PROMPT.md`、`targets.dsh`，本包内均不存在，共 15 处 MISS。

已修：

| 项 | 改法 |
|---|---|
| `references` | 改为实际英文名 7 个，逐个校验存在性 |
| `docs` / `prompt` / `targets.dsh` | **删除声明**（01 包定位是「导入技能」，不含这些） |
| `package.json` / `tsconfig.json` / `types/` | **从 01/02 包移除**——包里没有 JS/TS，`npm test` 必然失败 |
| README 徽章 `tests-200` | → `tests-234` |
| README 断链（`docs/SKILL-FULL.md`、`assets/*.jpg`、`install.ps1`、`PROMPT.md`） | 相对链接改 **GitHub 绝对 URL**；`install.ps1` 标注「仅源码包」；目录结构树注明「源码仓库视角」 |

改后 01 包从 32 文件 → **30 文件**，失效声明 **0 处**。

### 🔴 ② `references/02-formulas.md` 极限租金公式与实现不一致

文档写「极限租金·保本 = 月毛利 − 人力 − 其他固定」，**漏了税费**。
引擎实际是「(月毛利 − 税费) ÷ 成本因子 − 人力 − 其他固定」。

按文档手算 625,000，实际 490,000，**差 135,000（27.6%）**。
更糟的是同一文档第 207–208 行的三档表又给出正确值——内部自相矛盾。

而这份文档自称「公式全书是真源」「任何人对着公式手算出同样的数」。

已修（两条公式都补税费与成本因子），并加了口径解释段：

```
极限租金·保本 = (月毛利 − 月税费) ÷ 成本因子 − 人力成本 − 其他固定支出
极限租金·目标回本 = (月毛利 − 月税费 − 初始投入 ÷ 目标月数) ÷ 成本因子 − 人力 − 其他固定
```

顺带修正锚点口径：原文说「三档取最低」，实际引擎用**基准档**（压力档并列展示，但不作为出价）。

**验算**：文档新公式手算 490,000 / 365,000，与引擎输出**完全一致**。

### 🟠 ③ `params/` 是死配置

`scripts/` 全目录**零命中** `params/`——只有 `tools/run-site.mjs` 读它（7 处），
而 01 包不含 `tools/`。所以技能包里 `params/` 确实是摆设，
`grid.json` 注释「改这里不用改代码」不成立。

已处理（不假装修好了）：

- `grid.json` 的 `_说明` 改成分明：**仅供 DSH 链路 `tools/run-site.mjs` 读取，纯 Python 脚本不读**
- `_quota` 解释 `daily_limit`（账户日总配额 5000）与 `hard_limit`（单次扫描上限 1500）
  **不是同一层**，矛盾消除；并注明脚本里是硬编码，改 json 不生效
- 新增 `params/README.md`，逐文件说明「谁读、改了什么会生效」，
  并明确列出「已知未打通」：要彻底解决需给 `grid-scan.py` 加 `--params` 参数，**尚未实现**

### 🟠 ④ `06-regression` 文档基线滞后

自述 v2.10.17 / selftest 20/20 / 246 断言，与当前 48/48、234 不符。已全部更新。
另修一条过时失败模式：「无参数退出码 2」在 v2.10.14 已改为退出 0（查帮助不是错误）。

### 🟠 ⑤ 升版脚本漏扫实证

`release/*-v2.10.18.zip` 三个包内部 manifest 仍是 2.10.17。

已发出的旧包不动（历史事实），但**打包脚本加了自动校验**：
每个包生成后立即验证 ① 所有 `manifest.json` 的 version == 目标版本
② `references` 声明逐个存在 ③ 所有 `SKILL.md` frontmatter 版本一致
④ `package.json` 的 scripts 指向的文件真实存在。

校验不通过会打印问题清单。本次三包校验结果：**0 处问题**。

### 🟡 ⑥ `formula_trace` 座位数展示不成立

座位数由调研表输入时（`seat_area_sqm = -1`），附录打印「营业面积 ÷ 每座面积 = 780 ÷ -1 = 278」。

已修：`seat_area_sqm <= 0` 时改显示「由调研表直接输入 / 调研表 seats 字段」。

### 验证

```
01 包：30 文件｜selftest 48/48｜rent 正常｜失效声明 0 处
02 包：34 文件｜内嵌技能同步
03 包：69 文件｜完整
三包版本校验：0 问题
formula_trace：{"formula": "由调研表直接输入", "substituted": "调研表 seats 字段", "result": "278"}
文档公式 vs 引擎：490,000 / 365,000 完全一致
回归：TS 234 全绿｜typecheck 0 error｜selftest 48/48｜冒烟 13/13
```

---

## 2.10.22

### README 补全这十几轮的新能力（此前一处没写）

README 停在 v2.10.17，最近十几轮的功能**一条都没反映**。逐项核对后补齐：

| 新增内容 | 此前状态 |
|---|---|
| 第 2 筛触发条件（带租金） | ❌ 完全没有 |
| `site_core.py rent` 租金识别 | ❌ 完全没有 |
| 数据源分工（按筛次） | ❌ 完全没有 |
| 腾讯配额实测（200/日 / 6000/日 / 1×5） | ❌ 完全没有 |
| 拿不到的能力（室内动线等商业授权） | ❌ 完全没有 |
| 报告白话注解 + 术语速查 | ❌ 完全没有 |
| 三档情景参数披露 | ❌ 完全没有 |

### 具体改动

**① 「当前已接入的数据源」表**：补腾讯两个接口，并注明各自用于第几筛

**② 新增「数据源分工：按筛次，不按偏好」**

核心论点：腾讯四个 POI 接口各 200/日合计 800/日，只够少数点位深度校验；
高德没这个限制，所以全量采集必须走高德。配了分工表和「为什么步行用腾讯」的说明。

**③ 新增「配额实测」**：6000/日 与 200/日 两档、1×5 对/批的真相、
三处 duration 单位各不相同、一次第 2 筛只多花 3 次请求。

**④ 新增「拿不到的能力（需商业授权）」**：室内步行、多边形搜索、路网吸附——
尤其室内动线拿不到意味着**商场铺位必须现场实测室内段**。

**⑤ 快速开始重写**：加 `rent` 命令、`--provider tencent/amap` 按筛次分用、
`--method matrix` 批量模式、`run-site.mjs` 的筛次判定输出示例。

**⑥ 新增「报告里有什么」**：九段结构表 + 三档情景参数 + 白话注解说明。

**⑦ 设计原则补三条**：报告必须写明单源/双源；租金判定交给工具不靠眼看；
人口用 POI 代理 + WorldPop 交叉校验（原文还写着「尚未接入」，已过时）。

**⑧ 「7 段式报告」→ 九段式**，并补上九段具体名称与「每段可缺席但必须说明」的规则。

**⑨ 版本号**：正文与下载链接从 2.10.17 → 2.10.22。

### 专家包 README 也一并更新

`02-expert` 顶层的 `README.md`（专家级，约 3.4 KB）同样停在旧版，有三处实测错误：

| 项 | 写的 | 实际 |
|---|---|---|
| references 份数 | 5 份 | **7 份** |
| selftest 断言 | 20 条 | **48 条** |
| 数据源说明 | 只提「高德 Key」 | 未提双源分工 |

已补：数据源分配表（第 1/1.5 筛高德、第 2 筛双源、第 3 筛不采集）、
租金触发第 2 筛的判定与 `rent` 命令、两条新边界（室内动线算不了、
报告必须写明单源/双源）。

### 验证

三包 README 归一：
- `01-skill`：`site-report/README.md` 17 KB —— 六项新能力全命中
- `02-expert`：专家级 3.4 KB + 内嵌技能 17 KB，两层都更新
- `03-github`：根目录 README 17 KB —— 同 01

### 验证

README 从 22.1 KB / 466 行 → 29.2 KB / 563 行；
六个新功能关键词全部可检索到；版本号无残留旧值。

---

## 2.10.21

四项渲染层修复，不触及计算引擎。

### 🔴 ① md→HTML 渲染断层（上一轮只修了一半）

三档情景参数表（×0.85 / ×1.05 / ×1.15 / ×0.97）与「压力下限（保守档）」行**只出现在 report.md**，
report.html 全文检索均无命中。HTML 是主要交付物，意味着三档可复算性披露对 HTML 读者完全缺失。

根因：`financeSection(md)` 里加了章节，HTML 渲染器（同一函数的另一分支）没同步。

已补：

```
三档情景参数（报告据此可复算每一档）
| 情景 | 营收乘数 | 成本乘数 | 说明 |
| 基准 | ×1 | ×1 | 用户给定值直接测算 |
| 保守 | ×0.85 | ×1.05 | 营收下调、成本上调（压力测算） |
| 乐观 | ×1.15 | ×0.97 | 营收上调、成本下调（乐观假设） |
```

以及建议租金表里的压力下限行。

**过程中撞了个 `ReferenceError: f is not defined`**——HTML 分支里财务对象是 `data.finance` 不是 `f`，写错一次，已修。

### 🟠 ② E3 把区间下限当成了代表值

md 与 html 都写「高端中餐酒楼约 **90.7** 个月」，但 `probe.json` 里
`payback_median: 108.7 / payback_min: 90.7 / payback_max: 131.1` —— **90.7 是区间下限**。

更糟的是同一份报告自相矛盾：附录上方的对标表写「该业态回本中位 **108.7** 月（区间 90.7~131.1）」。

按中位算是 **3.0 倍**差距，写 90.7 只有 2.5 倍——**低估了论证强度**。

已改：基准值改为从 `probe.json` 的 `benchmark` 节点读取，禁止硬编码；
文案改成「中位 108.7 个月（区间 90.7~131.1）」、倍数改「3.0 倍」。

### 🟡 ③ 「同类业态中位 51.7 个月」不可溯源

该值硬编码在 `report.mjs`，`probe.json` 里查不到——单凭交付物无法复核。

已**删除**这句，只保留可从 `probe.json` 复核的 108.7（中位）与区间。
报告现在每一个基准数字都能被读者自己验证。

### 🟡 ④ 两个老遗留

**HTML 里 2 处未转义的 `**`**：`**该段全部无高德人均数据**`、`**协同或弱竞争**`
——HTML 分支直接拼了 markdown 语法，已改成 `<b>`。

**最近竞品距离双值 40m / 41m**：`dedupe.nearest=40` 但 `rings.nearest[0]=41`，报告取 41。
v2.10.9 加过的对齐逻辑在后来的文件覆盖中丢了，已补回——以 `dedupe.nearest` 为准。

### 验证

```
① 三档情景参数 / 压力下限   md=Y html=Y（6 项全部）
② E3 基准值               md/html 均为「中位 108.7 个月（区间 90.7~131.1）」
③ 51.7                     md=N html=N（已移除）
④a HTML 未转义 **           残留 0 处
④b 最近竞品               dedupe=40m / rings=40m 一致
```

回归：TS 234 全绿｜typecheck 0 error｜selftest 48/48｜冒烟 13/13

---

## 2.10.20

### 报告补白话注解：照顾非行业读者

报告里大量使用行业口径（截流、势力份额、翻台、坪效、极限租金…），
本行业的人一眼懂，行外人读起来像天书。这版按「**原说明 —— 大白话**」的格式逐处补注解。

### 新增 24 条术语速查（挂在「结论」段内的三级标题）

`### 看不懂的话先看这里（白话版）`，覆盖：截流/截流定级、截流两轴、势力份额/Voronoi、
Top3 集中度、同段/异段、直接/替代/间接竞品、翻台率、坪效、保本日营业额、极限租金、
谈判锚点、租售比、现金/会计口径、摊销、容量利用率、职住比、等时圈、单方造价、
保本客单量、敏感度「会翻转」、截流系数、硬伤/待核实、规模档推定、ROI。

**为什么用三级标题而不是新建 `## 0.5` 段**：人格层规定报告是九段结构，
加一级段落会破结构——`test-report.mjs` 的「段落数 = 8（7 段 + 附录）」当场就挂了。
改成挂在结论段内的子节，结构不动，位置仍在开头附近。

### 就地注解（21 处）

| 位置 | 例子 |
|---|---|
| 截流两轴表 | `第二轴·竞争截流压力 \| **重度截流**（heavy）—— 抢客的店太多，客人还没走到你门口就被别人截走了` |
| 第一轴 | `未判定 —— 要去现场看铺位在动线的什么位置…再按 L1–L5 打级（L1 最好：临主街、一眼看见、一楼；L5 最差：藏在深处、背街、高层）` |
| Voronoi 归属 | `本点位落在「XXX」的势力范围内 —— 就是说这块地"归"它，你开门等于直接跟它抢同一批人` |
| Top1/Top3 势力份额 | `6% —— 这块地盘它占了 6%（按"谁离得近"算，不是营业额）` |
| 结论圈层分级 | `贴脸红海 —— 密度极高，客人随手一拉就是一家` |
| 财务三档表头 | `回本·会计口径 —— 把折旧摊进去算，账面多久回本（更保守）` |
| 空间容量 | `翻台率 1.998 次/日（一个座位一天被坐几轮）`、`容量利用率 66.6%（高＝座位用得透，低＝空着也要付租）` |
| 需求侧 | `职住比 1.04 —— 上班的人多→工作日午市好做；住家的多→晚市和周末好做` |
| 敏感度 | `会翻转 —— 这个数只要估错 20%，结论就从「能做」变「不能做」，必须实测` |
| 建议租金 | `基准/保守/乐观三档各算一遍，取其中最保守的那个` |
| 附录 | `成本因子＝保守/乐观档对成本的缩放倍数`、`跨档取最保守＝三档各算一遍取最难过那个` |
| 数据来源 | `—— 竞品是从地图公司商家库抓的，距离和走路时间是本地导航引擎按真实道路算的，财务参数是你自己填的` |

### 回归

第一次改完测试挂了三条（段落数、第 4 段、第 5 段），因为用了一级标题。
改成三级标题后：

```
TS 断言   234 全绿
typecheck 0 error
selftest  48/48
冒烟      13/13
```

---

## 2.10.19

### 修：报告没写「单源 / 双源」

v2.10.16 立了规矩「报告必须写明本次是单源还是双源」，但 `report.mjs` 根本没渲染这个字段——
规则写了没落地。测试跑出来报告《数据质量》段只有覆盖率，看不出用的是几个源。

md 与 html 两处都补上：

| 模式 | 报告里显示 |
|---|---|
| `dual` | **双源交叉**（高德 + 腾讯）：第 2 筛，已检出真实租金 |
| `single` | **单源**（仅高德）：未检出真实租金，腾讯交叉校验未启用。本报告**不含**双源交叉验证，竞品数只有高德一个来源 |
| 未标注 | 未标注（旧版 probe 输出），按单源看待 |

取值优先 `coverage.source_mode`，回退 `data_quality.source_mode`，都没有则按单源看待
——**宁可保守，不许把单源说成双源**。

### 验证（端到端两种模式都跑）

```
A 双源（月租 290000）：
  筛次判定：第 2 筛 → 源模式：双源
  报告：| 数据源模式 | **双源交叉**（高德 + 腾讯）：第 2 筛，已检出真实租金 |
  POI 62｜same_type 15 = dedupe 15 ✓

B 单源（无租金表）：
  筛次判定：第 1.5 筛 → 源模式：单源，腾讯本轮跳过
  报告：| 数据源模式 | **单源**（仅高德）…本报告**不含**双源交叉验证 |
  POI 47｜same_type 2 = dedupe 2 ✓
```

回归：TS 246 全绿｜typecheck 0 error｜Python selftest 48/48｜冒烟 13/13

---

## 2.10.17

### 更正 v2.10.15 写错的一处估算

v2.10.15 的 CHANGELOG 与 `references/03` 里写了这么一句：

> 真瓶颈是 POI 检索 200/日……腾讯 POI 只能做**抽样交叉校验**（每点位 30~50 个关键词 → 一天 4~6 个点位）

**这句是错的。** 它把高德的 `--sweep` 多关键词逻辑套到了腾讯头上。

腾讯侧实际是**单关键词翻页**：`TENCENT_PAGE_SIZE = 20`，扬韬广场实测 `count = 44`
→ 每页 20 条 → 20 + 20 + 4，共 **3 次请求/点位**，不是 30~50 次。

修正后的账：

| 接口 | 日额度 | 每点位消耗 | 可支撑 |
|---|---|---|---|
| POI（四接口合计） | **800/日** | 约 3 次 | **约 60~260 个点位/日** |
| 步行矩阵 | 6000/日 | 50 次（250 目标，1×5） | 约 120 个点位/日 |
| **步行路线 direction** | 6000/日 | 250 次（1 对/次） | **约 24 个点位/日** |

**真瓶颈是 `direction/walking` 的 6000/日，不是 POI。**

### `references/03` 该节重写

标题从「步行距离：双服务商与配额」改为「**步行距离与数据源分工**」，内容改为：

- 先按筛次声明分工（第 1/1.5 筛高德、第 2 筛腾讯双源）
- 补齐 `place/v1/detail` 与 `explore` 两个 200/日 接口（原来只列了 search 和 here）
- 明确「**室内动线拿不到**」：`/ws/indoor/direction/walking` 属商业权限，
  当前未分配额度，商场铺位的室内步行段**必须现场实测**
- 把错误的「POI 是瓶颈」换成「direction 是瓶颈」

### 历史记录保留

v2.10.15 的 CHANGELOG 条目**不改**（变更日志应如实记录当时写了什么），
以本条为准。

### 验证

全仓扫描三处错误表述（`每点位 30~50 个关键词`、`一天 4~6 个点位`、`真瓶颈是 POI 检索 200/日`）
在 `references/` 与 `SKILL.md` 中已清零；仅 CHANGELOG 的历史条目保留。

---

## 2.10.16

### 数据源按筛次分工：省腾讯额度，同时把步行精度提上去

腾讯四个 POI 接口（`place/search`、`place/detail`、`place/here`、`place/explore`）
**各 200/日，合计 800/日**——只够少数点位深度校验。所以不能无差别开双源。

新规则：**第 2 筛的闸门是「有没有真实租金」，不是筛次。**

| 筛次 | POI 采集 | 步行距离 |
|---|---|---|
| 第 1 筛 商圈初选 | 高德 | 不算 |
| 第 1.5 筛 单点评估 | 高德（单源） | 高德——初判参考值 |
| **第 2 筛（带租金）** | **腾讯 + 高德双源** | **腾讯——带 `steps.type`，决策值** |
| 第 3 筛 财务锁盘 | 不采集 | 不采集 |

租金是现场谈出来的，有它才说明这单在推进，值得花腾讯配额。

### 新增 `site_core.py rent` 子命令：从对话里识别租金

```bash
python scripts/site_core.py rent --text "租金2万一个月"
# {"hit": true, "monthly_rent": 20000, "advice": "enter_stage2", ...}
```

三档判定：

| 输入 | 结果 |
|---|---|
| `20000元/月` `租金20000月` `2w/月租` `月租两万` | 触发 |
| `租金三万五` `租金三千五` | 触发（口语省略单位） |
| `一年租金24万` `年租30万` | 触发（年租自动折月） |
| `租金` `这个租金贵不贵` | **不触发，建议追问** |
| `租金两百五` `租金 800` | 不触发（低于下限 1000） |
| `面积1200㎡` `商铺 800 平方米` `建面 1500 平` | 不触发（面积防误触） |
| `一天卖2万` `我投了200万` `转让费30万` | 不触发（反例词） |

**下限 1000 的理由**：三位数与面积数量级重叠（300㎡ / 800㎡），不敢认。

**面积防误触**：后缀紧邻（`㎡`/`m2`/`平方米`/`平方`/`平`/`坪`）或前缀紧邻
（`面积`/`建面`/`建筑面`/`使用面积`/`含公摊`）即排除该金额。窗口必须窄到 3–4 字符，
否则「一间 350平的店，租金 2 万」会把租金一起滤掉。

**候选优先级改成「邻近租金词 > 数值更大」**，否则「面积2000㎡，租金1500」会取到 2000。

新增 **28 条断言**（selftest 从 20 → 48），覆盖上述全部写法与反例。

### `run-site.mjs`：调研表必须在采集之前读

原顺序有问题：

```
L190  run('② 采集与分析', 'guangzhou-probe.mjs', probeArgs)   ← 采集
L337  const survey = readSurvey(surveyPath)                    ← 调研表
```

采集先跑，`hasRent` 无从判断。已把 `readSurvey` 提到 `runOne()` 开头，
并在采集前打印筛次判定：

```
筛次判定：第 2 筛（检出月租金 290000 元）→ 腾讯+高德双源校验
步行距离建议：--provider tencent（腾讯带 steps.type，可数天桥/地道/人行横道，这是决策值）
```

### `guangzhou-probe.mjs`：`--dual-source` 开关，默认关

不带开关时腾讯整段跳过，并明确打印「腾讯：本轮跳过（单源模式，未检出真实租金）」。

单源模式下 `data_quality` 的判定也改了——不再把「腾讯返回 0」当异常：

```json
{
  "source_mode": "single",
  "tencent": null,
  "verdict": "ok",
  "note": "本次为单源（仅高德）。腾讯交叉校验只在检出真实租金后启用（第 2 筛）；报告不得声称「双源交叉验证」。"
}
```

`coverage.source_mode` 与 `dumpFile.source_mode` 同步写入，供报告读取。

### SKILL.md 与偏好台账

- SKILL.md 新增两节：**第 2 筛触发条件**、**数据源分工（按筛次，不按偏好）**
- `references/07-preferences.md` 新增「一之二、筛次与数据源」定型口径

### 02 专家包不动

人格层同样的改动**没有**同步进 `02-expert`，已单独写成
`docs/待合并-02专家人格改动-v2.10.16.md`，由你决定是否手动合并。

### 验证

```
Python selftest         48/48（原 20 + 新增 28）
TS 断言                 246 全绿｜typecheck 0 error
冒烟                    13/13
单源实跑                腾讯：本轮跳过，source_mode=single，verdict=ok
双源实跑                腾讯 count=44，coverage=100
带租金→第2筛            检出 290000 → 双源 ✓
无租金→第1.5筛          单源高德 ✓
```

---

## 2.10.15

### 步行距离改用腾讯（`walk-matrix.py`），并把配额事实写进代码

**为什么换**：腾讯 `/ws/direction/v1/walking/` 的 `steps[]` 带结构化设施枚举——

```
steps[].type   0 普通道路 / 1 过街天桥 / 2 地下通道 / 3 人行横道
```

高德只能靠 `instruction` 文本匹配「过街/天桥/地道」来猜。腾讯直接读枚举，
`crossings_est` 与新增的 `facility_mix` 从「文本推断」升级为「结构化读取」。

实测同一组坐标，腾讯能给出 `人行横道×1`、`过街天桥×1`、`人行横道×2` 这种明细，高德给不了。

### 三种接口的 duration 单位全不一样

| 接口 | 单位 | 实测 |
|---|---|---|
| 腾讯 direction/walking | **分钟** | 1160m → 18 |
| 腾讯 matrix | **秒** | 1132m → 1029 |
| 高德 direction/walking | **秒** | 712m → 570 |

混用就是 60 倍误差。脚本内置 `plausible_walk()`（步行速度 2~7 km/h 自检），
单位错了当场报警——**这个断言在开发中真抓到一个我自己引入的 bug**（重写时丢了 `/60`，712m 被算成 570 分钟）。

### 配额实测（控制台核对 + 接口阶梯测试）

| 接口 | 日额度 | 并发 | 实测有效规模 |
|---|---|---|---|
| 距离矩阵 | 6000/日 | 5 对/秒 | **1×5**（1×6 就 120） |
| 步行路线 | 6000/日 | 5 次/秒 | 1 对/请求 |
| 地点搜索 | **200/日** | 5 次/秒 | 1 关键词/请求 |
| 周边推荐 | **200/日** | 5 次/秒 | 1 关键词/请求 |

三条结论：

1. **限额单位是 OD 对数，不是请求次数**。1×6 只是一次请求也超限；连发 6 个 1×1 同样全挂。
   官方文档「1×200」是企业认证额度，当前离线 Key 只有 5 对/批。
2. **真瓶颈是 POI 检索 200/日**，不是步行距离（6000 宽裕）。腾讯 POI 只能抽样校验，全量靠高德。
3. 矩阵 1×5 仍比逐条快 5 倍（250 个目标：1 分钟 vs 5 分钟），所以 ≥10 目标仍自动切 matrix。

### 新增两个模式与自适应分批

```
--provider {tencent,amap}   默认 tencent
--method {auto,direction,matrix}   默认 auto（腾讯且目标≥10 走 matrix）
--matrix-batch N            默认 5（实测安全值）；企业认证后可调到 200
```

矩阵撞 120 自动减半重试，并把探测到的上限打出来。

### A/B 对照（同一组固定坐标，6 目标）

| 目标 | 直线 | 腾讯 dir | 腾讯 mx | 高德 | 腾vs高 |
|---|---|---|---|---|---|
| 正北 800m | 801 | 1160 | 1132 | 1038 | +11.8% |
| 正东 900m | 880 | 1067 | 1066 | 1051 | +1.5% |
| 正南 600m | 600 | 723 | 722 | 712 | +1.5% |
| 西北 1.2km | 1416 | 1960 | 1960 | 1894 | +3.5% |
| 西南 1.5km | 1651 | 2277 | 2277 | 2013 | **+13.1%** |
| 跨江 2.8km | 2993 | 3839 | 3836 | 4116 | -6.7% |

腾讯自家两个接口自洽性 0.00%~2.41%；腾讯 vs 高德差 -6.7%~+13.1%，是真实路网差异。

**差异会改变结论**：西南 1.5km 那条，腾讯判 `psych`(1.38×)、高德判「无」(1.22×)——判定相反。
所以报告里标注数据来源是必要的。

### 坐标顺序陷阱已隔离

腾讯要 `纬度,经度`，高德要 `经度,纬度`。写反会算到几千公里外**且不报错**。
用 `tencent_coord()` / `amap_coord()` 两个函数隔离，不做隐式转换，并加单元断言。

### 不改 02 专家包

本轮只更新 `01-skill` 与 `03-github` 两个包。`02-expert-配置专家.zip` 由用户手动迭代，不再自动同步。

---

## 2.10.14

### 修正：核心脚本裸跑退出码 2，会被评测方当「运行失败」

`manifest.json` 声明 `targets.workbuddy.core = scripts/site_core.py`。
平台沙箱若按这个声明直接跑一次验证可用性，拿到的是：

```
$ python scripts/site_core.py
site_core.py: error: the following arguments are required: cmd
退出码 2
```

argparse 的「缺参数」语义正确，但在**自动评测场景里就是一条失败信号**。

改为：无参数时打印用法横幅并按 0 退出（这是「查帮助」，不是用法错误）。
错误语义没有放松——**错的子命令仍然退出 2**。

### 澄清两个包的归属

| 包 | 类型 | 平台展示名 | 状态 |
|---|---|---|---|
| `01-skill-导入技能.zip` | **技能 skill** | 实体门店选址评估专家 | **被判「低质量」的是这个** |
| `02-expert-配置专家.zip` | **专家 expert/agent** | 选址评估师 / Site Scout | 未提交过 |

技能被判低质量的原因与修复：

| 原因 | 修在哪 |
|---|---|
| SKILL.md 65.8 KB / 1093 行，指令优先级被淹没 | 2.10.10 拆成 references，压到 17.3 KB / 222 行 |
| zip 根目录平铺，非 `{skill-name}/` | 2.10.10 改为 `site-report/` 包裹 |
| frontmatter 缺 `author`（必填） | 2.10.10 补齐 8 个必填字段 |
| examples 各 4 条超上限 3 条 | 2.10.11 删到 3 条 |
| **core 裸跑退出 2** | **本版修正** |

### 验证

```
python scripts/site_core.py              → 用法横幅，退出码 0
python scripts/site_core.py selftest     → 20/20，退出码 0
python scripts/site_core.py nosuchcmd    → 报错，退出码 2（语义保留）
```

---

## 2.10.13

P1 评估闭环进包。评审指出的「卡在 L2」三条里，这一版补上最后一条：
**评估反馈闭环留在源码包、专家包内没有**。

### 新增 `references/07-preferences.md` —— 偏好台账

把「用户反复纠正过、已经定型」的偏好从散落的提示词里抽出来，独立成册：

| 小节 | 内容 |
|---|---|
| 三条已定口径 | 人口用 POI 代理 + WorldPop / 场地只提醒不裁决 / 楼层去重仅限商超 |
| 数据纪律 | 不用可刷数据验模型、缺数据显式披露、每数可取、说人话、不反向调参 |
| 口径细节 | 竞品数用 effective、座位翻台≠桌翻台、坪效用建筑面积、锚点用基准档、最近竞品以 dedupe 为准… |
| 交付与表达 | 先要齐数据再动手、三类话不问、结论先行、不加空话免责 |
| 工程约定 | 版本 +0.0.1、改代码只改 scratch-plugin、改完跑基线、坑写进台账 |

**维护规则写进文件本身**：只记已定型、每条写「结论 + 为什么 + 怎么判」、
冲突时以台账为准并回头修 SKILL.md、不删只归档。

意义：以后加口径**不用改人格提示词**，往台账加一行即可。这是「专家越用越懂你」的落点。

### 新增 `references/06-regression-and-failure-modes.md` —— 回归基线与失败模式台账

- **自动化基线**：246 条断言分组明细 + 三档跑法（包内 / 源码包）
- **失败模式台账**（按症状索引，四类）：
  - 判定与展示不同源（36 月判成可接受、翻台 1.499 贴线）
  - 参数与路径（`arg()` 默认 null、瓦片兄弟目录、zoom 漂移、CSV 编码、业态码来源）
  - 沙箱与运行环境（`execFileSync` pipe EPERM、无参数退出码 2 是预期）
  - 打包发布（`{skill-name}/` 包裹、examples ≤3、版本 +0.0.1、skills 未登记、版本四处不一致）
- **最近版本变更摘要**（2.10.5 → 2.10.13 逐版一句话）
- **改完必做三件事**：跑基线 / 核对断言数变了能否解释 / 新坑补进台账

### 修正断言总数

`docs/TEST-REGRESSION.md` 一直写 212/213，实测为 **246**
（234 组内 + 12 registry 自检）。这次以实测为准，新台账写的是 246。

### SKILL.md 参考索引

从 5 份增到 7 份，并加阅读顺序提示：

> 首次上手顺序：先读 `07-preferences.md`（定型口径），再按任务读其余。

`04` 的描述同步改为「九段骨架的填充细则」——上一版重写了内容但索引还写着旧的三阶段骨架。

### 验证

```
python scripts/site_core.py selftest   → 20/20
node tools/test-tools-smoke.mjs        → 13/13
pnpm test && pnpm typecheck            → 246 通过 + 0 error
```

---

## 2.10.12

按 WorkBuddy **专家包规范**做 P0 一致性修复。不改能力，只消除自相矛盾。

### ① 专家包资产从未被加载（最关键）

`plugin.json` 缺 `skills` 字段。包内其实自带 `skills/site-selection/`（5 references + 9 scripts + data + params），
但没登记 → 平台不加载 → 专家只能靠 `agents` 那 204 行人格裸跑，脚本和知识库全部失效。

```json
"skills": ["./skills/site-selection"]
```

专家规范里 `skills` 是**可选字段**，所以不是「必填缺失」，而是「有资产没注册」。

### ② agents 里写着「依赖外部技能，需单独安装」

原 L61–62：

> 本专家依赖**本地已安装的 restaurant-location-analysis 技能**，需通过「导入技能」单独安装。
> 路径以技能目录为准（如 `~/.workbuddy/skills/restaurant-location-analysis/`）

包里自带技能，却让人再去装一个不存在的技能。改为包内路径 `skills/site-selection/`，
并加一条前置自检：`selftest` 不过就停下报「技能资产缺失」，不凭经验硬算。
frontmatter 同时加 `skills: [site-selection]` 预加载。

### ③ 输出规范两套骨架互斥 → 统一到人格层九段

人格层是「九段证据链」，`references/04` 却是另一套「A/B/C 三阶段投决报告」，
还含「【直接放弃】/【强烈建议签约】/【最终否决】」——与人格铁律 2「不判断能不能开」直接冲突。

`04-output-templates.md` 重写：改为**九段骨架的填充细则**，按第 1 筛 / 第 1.5+2 筛 / 第 3 筛三个场景说明每段填什么，
末尾明确「三个不许出现的东西」：裁决措辞、旧人口热力口径、第二套骨架。

### ④ 旧口径词清理

| 文件 | 改动 |
|---|---|
| `03` | `severity: hard 硬性否决` → `hard 硬伤`；`人口档位与竞品密度方向相反` → `人口密度…` |
| `03` | `hard_vetoed` ×2 **保留**——一处是工具输出字段名，一处是「禁止输出 hard_vetoed 式结论」的禁用说明 |
| `04` | 全部旧口径随重写清除；顶部加澄清：文件内「❌ 不写」列的反例词是必删写法，不是本文件口径 |

### ⑤ references 改 ASCII 文件名

```
01-环境预检与变量字典.md      → 01-env-and-vars.md
02-计算口径全书.md            → 02-formulas.md
03-数据源与治理.md            → 03-data-and-governance.md
04-输出模板.md                → 04-output-templates.md
05-运维与排障.md              → 05-ops-and-troubleshooting.md
```

SKILL.md 里 5 处引用同步更新，全部可落地。

### ⑥ 版本收敛

`plugin.json` 停在 **2.10.3** 是长期遗漏——升版脚本只扫 `skills/` 子目录，从没覆盖
`wb-expert/.codebuddy-plugin/plugin.json`。本次统一到 2.10.12，9 个 JSON 清单全部核对。

### ⑦ SKILL.md 的包外引用加标注

`tools/`、`dsh/`、`docs/COMPLIANCE-CHECKLIST.md`、`package.json` 不在技能包内，
逐处标注「需源码包 03-github」，避免读者找不到文件。

### ⑧ 冒烟测试不再依赖 pipe 捕获

`test-tools-smoke.mjs` 的瓦片默认路径断言用 `execFileSync` 默认 `pipe` 捕获 stdout。
受限沙箱下 spawn 的 pipe 会 **EPERM**，即使渲染器正常也拿不到输出 → 假失败
（实测 danger-full-access 下 13/13，workspace-write 下 12/13）。

改为把 stdout 重定向到文件再读，两种沙箱模式下都 13/13。

### 验证

```
python scripts/site_core.py selftest            → 20/20，退出码 0
node tools/test-tools-smoke.mjs                 → 13/13（受限沙箱下同样通过）
tsc -p tsconfig.json                            → 退出码 0
plugin.json 16 个必填字段 + 数量约束            → 全过
references 旧口径词                             → 仅剩 03 的 2 处技术字段（有意保留）
```

---

## 2.10.11

### 修正：examples 超过平台上限（解析失败的直接原因）

平台反馈：

```
examples_zh 最多 3 个示例，当前 4 个
examples_en 最多 3 个示例，当前 4 个
```

各删到 3 条，保留覆盖三个阶段的代表用例（完整评估 / 财务问题 / 商圈初选），
删掉「现场复核」那条——它属于细节追问，代表性不如前三条。

### 同时：frontmatter 只保留规范字段

`title` / `summary` / `read_when` 不在官方字段表里。既然平台校验是严格模式
（examples 超限就报错），未知字段同样有被拒风险。三者已移入正文开头的
「何时使用这个技能」一节，frontmatter 现在只含规范认可的 10 个键：

```
name · display_name · display_name_en · description · description_zh
description_en · version · author · examples_zh · examples_en
```

### 验证

解压 01 包后实跑：`python scripts/site_core.py selftest` → 20/20 通过，退出码 0。

规范逐项：顶层包裹 `site-report/` ✅ · 必填 8 字段 ✅ · examples 各 3 条 ✅ ·
无非规范字段 ✅ · SKILL.md 16.6 KB / 216 行

---

## 2.10.10

### 修正：按 WorkBuddy 开放平台技能规范重构（解决「解析失败」与「低质量」）

**问题一：zip 结构不合规 → 解析失败**

官方要求 `{skill-name}/SKILL.md` 顶层包裹，而 01 包此前是**平铺**的：
`SKILL.md` 直接在 zip 根，还混着 `.github/` `install.ps1` `package.json` `dsh/` 等 19 个顶层项。

改为：

```
site-report/
├── SKILL.md          ← 顶层包裹
├── references/       ← 5 个
├── scripts/          ← 9 个
├── data/ params/     ← 脚本运行时依赖
└── templates/
```

**问题二：frontmatter 缺 `author`（规范必填）**

补齐 8 个必填字段：`name` / `display_name` / `display_name_en` / `description` /
`description_zh` / `description_en` / `version` / `author`。
另加 `examples_zh` / `examples_en` 各 4 条——会展示在详情页「试试这样用」。

**问题三：SKILL.md 65.8 KB / 1093 行 → 16.8 KB / 213 行（压缩 84%）**

平台评测时读的是 SKILL.md。原本把整本口径手册塞进技能定义，
评测模型的指令优先级被规则轰炸淹没，产出质量下降 → 判「低质量」。

按 progressive disclosure 拆成：

| 文件 | 内容 | 行数 |
|---|---|---|
| `SKILL.md` | 角色 / 快速开始 / 三条口径 / 三阶段 SOP / 红线 / 参考索引 / 已知边界 | 213 |
| `references/01-环境预检与变量字典.md` | Key 自检、变量字典、参数覆盖、比值校验、配额、现场反馈、网格扫描、截流两轴 | 256 |
| `references/02-计算口径全书.md` | 三档因子、财务公式、极限租金、租期现金流、空间容量、敏感度 | 170 |
| `references/03-数据源与治理.md` | 双源 GIS、L3 治理、坐标系、空间分析、否决规则包、工具链、翻译层、业态档案 | 409 |
| `references/04-输出模板.md` | 三种报告骨架 | 26 |
| `references/05-运维与排障.md` | Docker/Valhalla、WorldPop、降级策略 | 118 |

**内容零丢失**：按节整体搬移，只换位置。

**问题四：依赖声明把可选写成必需**

原 `dependencies.python: ["openpyxl"]`、`env: ["AMAP_API_KEY"]` —— 会被当成硬依赖。
实际只有 `import-benchmarks.py` 用 openpyxl；缺 Key 时 6 个核心命令仍可离线跑。

改为 `pythonOptional` / `envOptional` 并逐条写明「缺了会怎样」，
同时给 workbuddy target 加 `offlineCapable` 声明。

**顺带**：SKILL.md 快速开始补了 5 条可直接复制的离线命令（含正确业态名），
避免评测时用 `--format 粤菜大店` 这种不存在的名字拿到 `matched:false`。

### 验证（解压后模拟沙箱）

```
python scripts/site_core.py selftest                        → 20/20 通过，退出码 0
python scripts/site_core.py finance                         → 正常输出 JSON，退出码 0
python scripts/site_core.py benchmark --format large_yuecai → matched=True
node tools/test-tools-smoke.mjs                             → 13/13
tsc -p tsconfig.json                                        → 退出码 0
```

---

## 2.10.9

### 修正：README 让跑 `npx tsc --noEmit`，但包里没有 tsconfig，实际跑不了

三个发布包此前都没有 `package.json` / `tsconfig.json`，README 里的类型检查指令是空头承诺。

**补齐三个文件**：

| 文件 | 作用 |
|---|---|
| `package.json` | `npm run typecheck` / `npm test` / `npm run check` |
| `tsconfig.json` | 与开发工作区同口径（strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes） |
| `types/dsh-shims.d.ts` | 给宿主模块 `@deepseek-ai/cordis` / `dsh-tools` 做最小声明 |

**为什么需要 shim**：引擎 `import { defineTool } from '@deepseek-ai/dsh-tools'`，这两个包由宿主提供、不随发布包分发，没有声明连模块都解析不了。

shim 的边界（已在文件头写明）：引擎自身的类型完整受检；只有「宿主是否会拒绝这份 schema」这一层无法在包内验证。

**代价**：第一版 shim 用恒等泛型 `defineTool<T>(d: T): T`，回调参数失去上下文类型，冒出 43 个 implicit any 假错。改成给 `render` / `execute` 宽松签名后，只剩 2 个真错——都是 `args: any` 的套娃，已在源码里补 `RuleSpec` / `ProfileSegment` 标注解决。

**验证**：包内 `tsc -p tsconfig.json` 退出码 0；开发工作区（真实宿主类型，更严）同样 0 error。

### 修正两处显示不一致

**① 最近竞品距离两个值（40m vs 41m）**

`dedupe.nearest` = 40m、`rings.nearest[0]` = 41m，报告取 41m 未说明。
两者是同一家店，必须同一个数——以 `dedupe.nearest` 为准（去重后的唯一真相）。
现在两处都是 **40m**。

**② 地图实画 62 点，图例写「内圈 55 家」**

图例改成：

```
内圈·步行8分（圈内 55 家）
图中共 62 点（圈外 7 点灰显）
```

「圈内」与「图中全部」分开说，读者不会再把两个数当成矛盾。

---

## 2.10.8

### 修正：谈判锚点与保本红线取「最保守档」，导致健康生意也报「需降 76%」

**问题**：锚点原取全档最低的 `max_rent_target`，即保守档（营收 ×0.85 且 成本 ×1.05 双杀）。

合理基准数据实测：
```
基准档极限租金 365,000 ｜ 保守档 65,238
旧锚点 = 65,238  →  报「当前租金 290,000 需降 224,762（77%）」
但同一份报告里租售比 9.67% 判 healthy、回本 36 月判优秀
```

同一份报告自相矛盾：财务面说健康，租金面说砍到脚踝。

**判定**：
- 红线取最保守 → **正确**（越过即亏损，必须用最坏情况）
- 锚点取最保守 → **错误**。锚点是「可接受的价格上限」，应按常规经营预期（基准档）；压力测试结果是风险提示，不是出价依据。

**改法**（口径分两层，全部并列披露）：

| 字段 | 改为 | 用途 |
|---|---|---|
| `target_rent` | **基准档**极限租金 | 谈判锚点 |
| `target_rent_conservative` | 保守档（新增） | 压力下限，仅提示 |
| `ceiling_rent` | **基准档**保本上限 | 保本红线 |
| `ceiling_rent_conservative` | 保守档（新增） | 压力红线，仅提示 |
| `gap_to_target` / `gap_to_ceiling` | 随主口径改基准档 | 距锚点/距红线 |

报告「建议租金」表新增一行：

> 压力下限（保守档）｜ 锚点 65,238 ｜ 保本 184,286 — 「营收降 15% 且成本涨 5%」时的最坏情况，**不作为谈判出价**

修复后同一份数据：**「无需降，尚有余量 75,000 元/月」**。

### 连带：4 条断言按新口径重写 + 新增 2 条

`test-finance.mjs` 里原本断言「锚点取自保守档」，改为基准档口径，并新增两条压力档断言。断言总数 244 → **248**。

### 新增：`docs/项目目录地图.md`

记录「什么东西在哪」：三包派生关系、`.dsh` 为何没有引擎、`release/` 与 01/02/03 是否重复、密钥位置、常见混淆点。

---

## 2.10.7

### 修正：回本正好 36 个月被判成「可接受上限」而非「优秀」

`accountingPayback = 4,500,000 ÷ 125,000 = 36.000000000000004`（浮点误差）
→ 展示 `roundTo(...,1)` = **36**
→ 判定 `gradePayback(36.000000000000004)` → 大于 36 → **acceptable（≤48 档）**

读者看到「36 个月 → 可接受上限」，与标尺「≤36 = 优秀」直接矛盾。与 v2.8.0 修的翻台精度问题同类：
**判定用未舍入值、展示用舍入值，边界处打架**。

区别在于：翻台是连续判定（用原值更严谨），回本是「贴标尺」——展示值即结论，判定必须与展示同源。
改为 `gradePayback(roundTo(x, 1))`。

验证：同一数据会计 36 月、现金 22.5 月，**双档均判「优秀」**。

### 新增：合理基准测试数据

`survey/扬韬广场-合理基准.csv` —— 按业态区间反推的一套自洽参数，用于验证「正常数据能否通过」：

| 指标 | 值 | 落点 |
|---|---|---|
| 月营业额 | 300 万 | 翻台 2.0 × 278 座 × 客单 180 |
| 毛利率 | 58% | 区间 55–65% ✅ |
| 人力占营收 | 26% | 区间 22–30% ✅ |
| 租售比 | 9.7% | 健康线 10% 以内 ✅ |
| 单方造价 | 3,750 元/㎡ | 区间 3,500–5,000 ✅ |
| 翻台 | 1.998 | 绿区 1.8–2.2 ✅ |
| 客单价 | 180 元 | 区间 150–400 ✅ |

测算结果：净利率 4.2% · 现金回本 22.5 月 · 会计回本 36.0 月 · 年 ROI 33.3% ·
租售比 healthy · 内部比值 4 项全 ok。

**结论：正常数据能过，且四项内部比值校验全绿。**

---

## 2.10.6

按第二部分审计再修两条**必崩 / 护栏失效**，并把参数合理性问题显性化。

### 🔴 H1：`site_core.py` dedupe 模糊匹配必崩

原代码 `_dice(name_of(p), name_of(q["name"]))` —— `q["name"]` 是字符串，
而 `name_of()` 内部调 `p.get()`，对字符串调 `.get()` 直接 AttributeError。

触发条件：任意两个**不同名、距离 ≤30m、dice ≥0.6** 的 POI。selftest 用例恰好不触发，故测试全绿但 bug 隐藏。

已改为 `name_of(q)`，并用三个 POI（含两个不同名近距）实测：修复前崩、修复后正常合并。

**只影响 Python 链路（WorkBuddy target）；TS/dsh 插件不受影响。**

### 🔴 H2：`grid-scan.py` 额度预估漏算竞品采集

实际执行里「竞品」是按格子全量翻页的第二轮采集（`cells × comp_kws × MAX_PAGES`），
预估公式完全没算，还多了一个无对应调用的幽灵项 `min(top, merged) * 2`。

荔湾实测：旧估 128 次 → 新估 134 次（含竞品 54 次、去掉幽灵 48 次）。护栏不再被低估绕过。

### 🟠 E4：基准库其实是「1 列基数 × 城市系数缩放」

实测确认：同业态跨 19 城的净利率、面积**各只有 1 个值**。

- `benchmarks.json` 新增 `data_basis: "scaled_estimate"` + 说明
- 报告「行业基准对标」顶部加数据性质警示：**只能看偏离方向，不能当作该城市实测水位**

### 🟠 E3：目标回本与基准库脱节 1.4~2.5 倍

`params` 大型粤菜目标回本 **36 月**；基准库同类中位 **51.7 月**、高端中餐酒楼 **90.7 月**。

报告「回本周期判读」并列披露两套标尺，明写「36 个月不是行业常态，是偏紧的要求」。

### 🟡 E2：基准库租售比半数越线（未修，需数据决策）

912 条样本租售比中位 **14.8%**，**49% 超过 15% 警戒线**。系统一边说健康线 ≤10%，
一边拿半数越线的库做对标。这是数据源问题，需真实样本才能解决；本次仅在报告侧加了相对参考限定。

### 验证

端到端重跑扬韬广场：`pois.same_type = 15` 与 `dedupe.same_type_count = 15` **完全一致**，
9 个分段的 pois 计数与 dedupe 计数逐段相等。

回归：TS 244 条断言全绿 · typecheck 0 error · Python selftest 20/20。

---

## 2.10.5

按外部审计报告逐条修复。**审计的每条指控都先自己复验过**，全部属实。

### 🔴 严重：同一份 probe.json 里「同段直接竞品」既是 15 家又是 26 家

**根因**：`guangzhou-probe.mjs` 里 `keptSegmented`（按人均重判后的正确分段）
只用于文字统计，而输出 `pois` 与 review CSV 仍用 `dedupe.kept`（重判前，按店名猜测）。
于是地图把 26 个点染成「同段直接竞品」，正文写 15 家。

26 个红点里混进了人均 16 元的维彬手撕鸡、22 元的创膳烧鹅、23 元的桥头干蒸。

**修法**：新增 `poisFinal`——分段以人均重判后为准，`same_type` 同步重算。
验证：`pois.same_type` 15 = `dedupe.same_type_count` 15，逐段分布完全一致。

### 🔴 连带：15 家同段竞品全部无人均数据，报告却断言「人均>120」

这 15 家 `cost` 全是 `-1`（高德未提供），「高端」是从店名/品类推定的。
**修法**：段标签在有价率 < 30% 时降级为「规模档推定，无人均实证」，
并在「直接对手」一句里明写「该段全部无高德人均数据，分段依据是店名与品类而非人均实证」。

### 🟠 财务保守/乐观两档无法按披露口径复算

**根因**：三档除营收 ×0.85/×1.15 外，成本还联动 ×1.05/×0.97，但报告只给了 base 档公式。

**修法**：输出新增 `scenario_factors`（营收乘数/成本乘数/标签），报告新增披露表：

| 情景 | 营收乘数 | 成本乘数 |
|---|---|---|
| 基准 | ×1 | ×1 |
| 保守 | ×0.85 | ×1.05 |
| 乐观 | ×1.15 | ×0.97 |

验证：`47,165.11 × 1.05 = 49,523.37 ≈ 报出的 49,523.36` ✅；`× 0.97 = 45,750.16` ✅ 逐位吻合。

### 🟠 需求侧「内圈面积」一名三义

密度分母实际是 **1000m 圆（3.14 km²）**，而报告别处的「内圈·步行8分」是 474m 等时圈（0.69 km²）、
人口表 500m 圈（0.79 km²）。按字面读，咖啡密度会差 4.6 倍。

**修法**：表注改为 `${inner_radius_m}m 圆（≈3.14 km²）`，实际半径直接写出来。

### 🟡 其余标注

- 建议翻台率标注「会计口径」（原来 1.41 与 1.7 混列未说明）
- 坪效标注「按建筑面积，非营业面积」
- 「其余 45 家瓜分」→「Top20 之外 45 家瓜分」

### 修复：review CSV 打开乱码

`广州市荔湾区扬韬广场-review.csv` 无 BOM，Excel 中文 Windows 按 GBK 读 = 全乱码。
**修法**：写盘时加 UTF-8 BOM，双击即可正常显示。

### 未处理（已在审计中标注为非阻塞）

- 最近竞品 40m（dedupe）与 41m（rings）两个来源，报告取 41m
- 地图 62 点 vs 图例「内圈 55 家」
- 截流定级 heavy 但财务乘数 1.0（定级未传导到测算）
- 「潮汕·高端 2 家」归入间接竞品与分类规则表述冲突

---

## 2.10.4

### 文档：模块清单按当前代码校正

`docs/项目模块清单.md` 有两条停留在旧结论，已改正：

| 模块 | 原表 | 实际 |
|---|---|---|
| #6 否决检查 | ⚠️ 70%「定位没改」 | ✅ **95%** — v2.9.3 已统一为「只提醒，不裁决」，输出含 `positioning` / `blocks_pipeline` |
| #12 参数覆盖 | ⚠️ 85%「单店级只在文档」 | ✅ **95%** — 单店级代码早已实现，v2.9.4 修的是路径不可移植 |

规模数字同步更新：`site-tools.ts` 5,074 行、断言 244 条、15 业态五档基准、包内 tools 15 个文件。
整体完成度由 82% 校正为 **90%**（主链 94%）。

无代码变更。

---

## 2.10.3

### 修正：包内缺失 `tools/isochrone.mjs`，采集链路断链

`tools/guangzhou-probe.mjs` 直接 `import('./isochrone.mjs')`，`tools/run-site.mjs`
也会 spawn 它，但**三个发布包都没有这个文件**。用户一旦跑采集就会
`ERR_MODULE_NOT_FOUND`。

这不是 2.10.2 引入的，是更早的打包遗漏（打包脚本只挑了渲染链的几个文件）。

**本次补齐 4 个可移植文件**：

| 文件 | 作用 | 依赖 |
|---|---|---|
| `tools/isochrone.mjs` | 路网等时圈（Valhalla/OSRM，降级直线） | node 内建 |
| `tools/review-segments.mjs` | 竞争分段人工复核 | node 内建 |
| `tools/test-grid.mjs` | 网格编号 / registry / 看板测试 | node 内建 + Python |
| `tools/sample-survey.csv` | 调研表样例 | — |

### 校验方法升级

新增「依赖图谱检查」：对包内每个 `.mjs` 解析 `import` 与子进程 spawn 目标，
逐个确认目标文件在包内存在。比人工列清单可靠——文件自己会说话。

结果：`00 处引用断裂`。

### 文档：说明哪些测试包内能跑

`tools/README.md` 新增对照表：只有 `test-tools-smoke.mjs`（13 条）能在包内直接跑；
其余 7 个测试依赖 `../src/site-tools.ts` 与 `node_modules`，需完整开发工作区。
此前 README 只列了 6 个文件，容易让人以为包是残缺的。

---

## 2.10.2

### 版本重编号 + 三包全量对齐（2026-11-04）

- 全部文件版本号统一为 `2.10.2`：`manifest.json`、`.codebuddy-plugin/plugin.json`、
  `SKILL.md`、`README.md`、`params/*`、`docs/*` 逐一核对，无遗留旧版本号。
- 三个发布包（01 技能 / 02 专家 / 03 源码）用同一份 `dist/site-selection-skill/` 重建，
  逐字节校验一致。
- 功能、参数、数据文件与 2.10.1 完全相同，无破坏性变更。

---

## 2.10.1

### 修复：内置文件缺失与版本递增（2026-11-04）

- 补齐 `tools/index-dashboard.mjs`：`docs/GRID.md` 引用该脚本，`tools/run-site.mjs` 第 583 行
  会在评估完成后自动调用它刷新进度看板；此前三个发布包均未包含，平台审核判定「内置文件缺失」。
- `tools/README.md` 文件清单同步补录该脚本。
- 版本号由 `2.10.0` 递增为 `2.10.1`，满足平台「包内版本须大于当前最新版本」的校验要求。
- 除上述两项外，功能、参数、数据文件与 2.10.0 一致，无破坏性变更。

---

## 2.10.0

### 新增：座位翻台五档基准表（15 个细分业态）

原来只有 3 个业态有翻台阈值（粤菜/茶楼），其余全部 `unknown` 不判。现在按用户提供的
行业基准表实装 **15 个细分业态 × 五档**：

| 子类型 | 告警线 | 黄色 | 绿色 | 物理上限 | 客单价 |
|---|---|---|---|---|---|
| 粤式大酒楼 >1000㎡ | 1.5 | 1.5–1.8 | 1.8–2.2 | 2.6 | 150–400 |
| 粤式全天茶楼（非 24h） | 1.4 | 1.4–1.7 | 1.7–2.2 | 2.7 | 60–130 |
| 24h 纯茶市茶楼 | 1.3 | 1.3–1.6 | 1.6–2.1 | 2.6 | 60–120 |
| 茶餐厅 | 2.5 | 2.5–3.0 | 3.0–4.0 | 5.0 | 40–75 |
| 大众连锁火锅 | 2.0 | 2.0–2.4 | 2.4–3.0 | 3.8 | 100–160 |
| 精品小火锅 | 2.4 | 2.4–2.8 | 2.8–3.5 | 4.2 | 70–110 |
| 大众烧烤 | 1.8 | 1.8–2.2 | 2.2–2.8 | 3.4 | 90–140 |
| 川湘家常菜大店 | 1.8 | 1.8–2.1 | 2.1–2.7 | 3.2 | 90–160 |
| 特色单品正餐 | 2.0 | 2.0–2.4 | 2.4–3.1 | 3.8 | 85–130 |
| 高端私房菜 | 1.0 | 1.0–1.3 | 1.3–1.8 | 2.0 | 260–600 |
| 中式快餐 | 3.5 | 3.5–4.2 | 4.2–6.0 | 7.5 | 28–45 |
| 粉面门店 | 4.0 | 4.0–5.0 | 5.0–7.0 | 8.5 | 22–38 |
| 居酒屋 | 1.4 | 1.4–1.7 | 1.7–2.3 | 2.8 | 120–200 |
| 高端日料 / 法餐 | 0.9 | 0.9–1.1 | 1.1–1.5 | 1.8 | 400–1000 |
| 精品咖啡馆 | 2.2 | 2.2–2.8 | 2.8–4.0 | 5.5 | 40–65 |

### 新增：第五档 `impossible`（超物理上限）

原来只有 red/yellow/green/high 四档，高于上限只会判 `high`。现在翻台超过
`max_real` 单列一档，提示「这个数字现实中做不出来，大概率是营收或座位数录错了」。

### 客单价与翻台同源

客单价区间不再由面积预设单独维护，改为**跟着翻台基准表走**，成对校验——
解决「业态标签贴错、客单和翻台互相矛盾」的历史问题。

### 报告新增两行

- `翻台基准（座位翻台）`：显示该业态的告警线 / 黄色 / 绿色 / 物理上限
- `口径提醒`：明确「座位翻台 ≠ 桌翻台」，两套口径不可混用

### 包内文件全部对齐

- 3 个 mjs（report / render-map / tile-cache）+ 5 个 py（demand-fetch / grid-registry /
  grid-scan / import-benchmarks / walk-matrix）+ 2 个源码文件，全部与源码逐字节一致。

---

## 2.9.6

### 修正：默认瓦片路径失效，报告底图全丢（严重回归）

v2.9.0 给 `render-static-map.mjs` 加 `--tiles` 时引入的 bug：

`js
const arg = (k, d = null) => ...        // 默认值是 null，不是 undefined
const tileDir = arg('tiles') !== undefined   // null !== undefined 永远成立
  ? resolve(String(arg('tiles')))            // → resolve(null) → <cwd>/null
  : /* 默认路径永远走不到 */
`

结果：不传 `--tiles` 时，瓦片目录变成 `<cwd>/null`，**一张都找不到**，
报告顶部出现「本报告不含地图底图」，且**不报错、不中断**。

改为显式判 `null / undefined / 空串` 三者。

### 新增：默认瓦片路径回归测试

`test-tools-smoke.mjs` 增至 13 条，新增：在临时目录铺 z16/17/18 三层瓦片，
跑不传 `--tiles` 的 render-static-map，断言「N 张命中」> 0。

写这条测试时踩了两个坑，一并记录进 `docs/TEST-REGRESSION.md` 第八节：

- `tiles/` 是 **probe 所在目录的兄弟**，不是 probe 的兄弟
- 渲染器按圈层跨度自动选 zoom，缓存里没那一层等于没图

---

## 2.9.5

### 文档：回归测试清单落盘

新增 `docs/TEST-REGRESSION.md`——改模板后照这份跑一遍即可，不必重新设计用例。

七节内容：

1. **自动化测试**：10 组 212 条，附各组覆盖范围
2. **A/B 业态对照**：同一数据只换 format_code，10 项财务指标必须逐字一致，4 项业务判读必须切换
3. **边界用例 9 例**：0 / 负 / 缺失 / 非法值全不崩、不出 NaN
4. **CSV 解析边界**：空值不再变 0、千分位不再被切碎
5. **WorldPop 冒烟**：能出数 / 偏移 620m 在 / 不报错
6. **报告完整性 22 板块**：md 与 html 都不许出现「本段跳过」
7. **本次审计回归确认**：10 项修复的验证结论

同时把 `未处理事项.md`、`项目模块清单.md` 一并进包。

---

## 2.9.4

### 修正：单店参数路径不可移植（B1）

`run-site.mjs` 原先写死 `../../.dsh/skills/site-report/params/<id>.json`，只在
`scratch-plugin/tools/` 这个位置成立。改为多候选依次尝试：

1. `../params/<id>.json`（包内布局 `<pkg>/tools/` → `<pkg>/params/`）
2. `../../.dsh/skills/site-report/params/<id>.json`（dev 布局）
3. `../.dsh/skills/site-report/params/<id>.json`

两种场景都实测通过；找不到时打印「按业态默认值测算，这不是错误」，不再静默。

### 修正：包内跑采集给出人话报错

采集链依赖 `src/site-tools.ts` 与 `tools/isochrone.mjs`，技能包里没有。
原先直接抛 `MODULE_NOT_FOUND` 堆栈；现在 `run-site.mjs` 入口先自检，
缺依赖时明确告知：

`
❌ 当前目录只能渲染报告，不能跑采集。缺少：
   · src/site-tools.ts（采集计算层）
   · tools/isochrone.mjs（等时圈）
   技能包内请这样用（只渲染）：
     node tools/report.mjs --in=<路径>/probe.json
`

### 新增：tools 渲染链冒烟测试（12 条）

此前 `report.mjs` / `render-map.mjs` 完全没有自动化测试。新增
`tools/test-tools-smoke.mjs`，覆盖：

- Windows 下 `report.mjs` 独立运行（`invokedDirectly` 路径比较回归）
- 缺 `_staticMapSvg` 时自动补图
- `render-map.mjs` 相对路径解析（L5 回归）
- HTML 自包含性（无外链、无未渲染占位）
- 缺 POI 时**报错退出而非静默**

已挂进 `pnpm test`。

### 文档：调研表编码要求（A2）

`tools/README.md`、`SKILL.md`、`params/_template.json` 三处补充：
CSV **必须存为 UTF-8**；GBK/UTF-16 会整表解析为空**且不报错**，报告照出但财务段全回落默认值。
另注明千分位数字需加引号。

不引入 iconv 依赖。

---

## 2.9.3

### 修正：否决检查的「定位」自相矛盾（模块清单里的「隐患二」）

三处语义打架：

| 位置 | 原写法 |
|---|---|
| 工具描述 | 「执行**一票否决**检查…返回**硬性否决项**」 |
| 报告第 5 段 | 「场地核查（**提醒，非否决**）…系统不判能不能开」 |
| 实际流程 | `hard_vetoed` 只打印一行日志，**从不中断** |

按产品原则（不判能不能开）统一为「提醒」定位：

- 工具描述改为「硬性条件核查…**只提醒，不裁决**，也不中断分析流程」
- 输出新增 `positioning: 'advisory'` 与 `blocks_pipeline: false`，调用方一眼看得出语义
- `hard_vetoed` 字段名保留（兼容旧调用方），描述改为「是否命中硬伤规则，**不代表不能开**」
- `run-site` 日志由「硬性否决：是/否」改为「硬伤 X 项（提醒，不中断）」

---

## 2.9.2

### 仓库卫生

- **.gitignore 同步进三个包**：原包内的忽略规则只有 13 行，缺 
ode_modules/、
  dist/、secrets/；与项目根的同名文件不一致。现统一为一份 27 行的规则，
  实测验证：survey/、secrets/、dist/upload/ 被忽略，`tools/`、scripts/、SKILL.md 正常入库。

---

## 2.9.1

按只读代码审计报告（`docs/AUDIT-REPORT-2026-11-04.md`）逐项修复，**除 M8（报告截图处置）外全部处理**。

### 高

- **H1 发布物落后源码**：`dist/` 三包内的 `dsh/site-tools.ts` 与 `benchmark-data.ts` 已同步到当前
  源码（此前缺 8 处修复，含门槛翻台率财务口径 bug）；`data/formats.json` 三包统一为 10 条
  （02 专家包原只有 4 条）。

### 中

- **M1 租期回本口径矛盾**：翻新支出原先在 12 个月循环结束后才扣，判定回本月时尚未扣除，
  导致「第 51 个月已回本」与「期末累计 −26 万、收不回投资」同时出现。改为年末先扣再判，
  并新增 `paybackOvertaken` 区分「中途过零但期末转负」。
- **M2 CSV 空 value 静默变 0**：`Number('') === 0` 让留空的 `daily_revenue` 变成营业额 0，
  整份报告变全亏。空单元格现在跳过，走业态默认值。
- **M3 随包 tea_house 参数**：4 份 `params/tea_house.json` 客单区间 50~110 同步为代码值 60~130。
- **M4 锚点负值渲染**：「需降 −64755 元/月」改为按符号分支——正数写「需降 X」，
  非正数写「无需降，尚有余量 |X|」；锚点不可达时写「不可达」。
- **M5 密钥路径硬编码**：`demand-fetch.py` / `grid-scan.py` / `walk-matrix.py` 的
  `C:\Users\Administrator\...` 改为 `os.path.expanduser("~")`，跨机器可用。
- **M6 demand 模板脱节**：`survey/demand/_template.json` 原为已废弃的人工普查 schema，
  与实际自动产物零重叠；改为按实际产物结构生成，并标注「不要手填」。
- **M7 .gitignore 未覆盖发布物**：新增 `dist/upload/` 与 `dist/**/*.zip`，实测 `git check-ignore` 命中。

### 低

- **L1 翻台两处精度**：`turnover_per_day` 统一 3 位小数，报告与告警同源，不再出现两个值。
- **L2 千分位被切碎**：`150,000` 会被 CSV 解析成 `value=150 / source=000`；
  现在识别「数字,三位」为千分位而非分隔符。
- **L3 `--profile` 未校验**：加 `^[\w\u4e00-\u9fa5-]+$` 白名单，挡住 `../` 输入。
- **L4 地址 slug 未清洗**：注释与调用处明确该值用于文件名，需过滤路径分隔符。
- **L5 render-map 相对路径**：`new URL('file:///...')` 改为 `pathToFileURL(resolve(...))`，
  相对路径按 cwd 正确解析。
- **L6 index-dashboard 链接未转义**：`encodeURI` + 括号转义，避免路径含 `)` 截断 markdown。
- **L7 tile-cache 无超时**：加 `AbortSignal.timeout(15000)` 与 512KB 大小上限。
- **L8 grid-scan 文件名**：`--city`/`--district` 先清洗再拼缓存路径。
- **L9 barriers 模板列头**：与自动产物列名对齐（原模板列头漂移，人工填报无据可依）。
- **L10 基准库空数组 min/max**：`Math.min(...[])` = Infinity 会写进 JSON；先判空返回 -1。

### 提示

- **P1「未舍入值」标注**：原只在红档分支出现，现四档统一。
- **P2 初始投入=0 的 payback**：由 `0` 改为 `-1`（哨兵），避免读成「当月回本」。
- **P3 profiles 缺 archetype**：5 份档案补齐 `archetype` 字段，调研表漏写 `format_code`
  时不再退化到 `'store'` 兜底。
- **P5 负营业额**：`turnover` 对非正客流返回哨兵 -1，不再把负数留在 JSON。
- **P6 city_level 丢失**：由硬编码 `null` 改为按城市名回查 `CITY_BASELINES`。
- **P7 重复常量**：`DEFAULT_TARGET_PAYBACK_MONTHS_FALLBACK` 改为引用主常量，不再各维护一个 24。
- **P9 import-benchmarks 直接覆盖源码**：新增 `--check` dry-run，只统计不写入。

### 未处理

- **M8 报告截图处置**：属商业决策（白鹅潭点位是否在保密期），由用户拍板。
- **P4 CSV 编码探测**、**P8 density.json 底稿缺失**：前者需引入依赖，后者受底稿限制。

---

## 2.9.0

### 新增：报告渲染器打进球包（`tools/`）

此前 `report.mjs` 那套渲染器只在 DSH 插件侧，WorkBuddy 用户拿不到，报告只能是
Markdown。现在把 6 个脚本打进包里，**零外部依赖（纯 Node 内建，不需要 npm install）**。

| 文件 | 作用 |
|---|---|
| `tools/report.mjs` | probe.json → report.md / report.html |
| `tools/render-static-map.mjs` | 静态 SVG 地图（瓦片 base64 内嵌） |
| `tools/render-map.mjs` | 交互版 map.html |
| `tools/tile-cache.mjs` | 高德瓦片缓存 |
| `tools/import-survey.mjs` | 调研表 CSV → JSON |
| `tools/profile-build.mjs` | 业态档案建档 / 校验 / 脚手架 |

一条命令：

```bash
node tools/report.mjs --in=probe.json
```

产出单文件 `report.html`：地图内嵌、Top20 两栏榜、点门店高亮、一键存 PDF。
没有 Node 的环境仍按 `SKILL.md` 的报告结构直接输出 Markdown。

### 修正：三个只在独立运行时才暴露的 bug

- **Windows 下直接运行静默失效**：`invokedDirectly` 用 `URL.pathname`（正斜杠）与
  `process.argv[1]`（反斜杠）做字符串比较，永远不等，退出码却是 0。改为 `resolve()` 后比较。
- **缺地图时不自动补**：`report.mjs` 只读 `probe.json` 里已内嵌的 `_staticMapSvg`（由
  run-site 预注入）。独立运行会得到「未生成静态地图」占位。现在缺图时自动调
  `render-static-map.mjs` 生成并注入。
- **瓦片目录写死**：`tile-cache.mjs` 固定写 `cwd/out/tiles`；改为支持 `--out`。
  `render-static-map.mjs` 新增 `--tiles` 显式指定。

### 文档

- 新增 `tools/README.md`：输入结构、命令、边界
- `SKILL.md` 增「渲染器（可选，需要 Node 18+）」一节，说明什么场景跑渲染器、
  什么场景手写 Markdown

---

## 2.8.0

### 修正：目标翻台口径错误（最重要）

36 个月回本反推的翻台率，旧公式只除毛利率、漏了税，且不含摊销——
导致「目标翻台」比「保本翻台」口径更宽松，两列根本不可比（0.57 vs 0.70）。

- 贡献率改为 `毛利率 − 税率`，与保本公式同一条线
- 主结论改用**会计口径**（含摊销），另附现金流口径
- 实测：同一数据由 1.52 修正为 **1.70**

### 新增：业态翻台风险告警引擎

| 业态 | 红色（禁止作基准） | 黄色 | 绿色 | 偏高 |
|---|---|---|---|---|
| 粤菜正餐 | <1.5 | 1.5–2.0 | 2.0–2.5 | >2.5 |
| 24h 茶市茶楼 | <1.4 | 1.4–2.0 | 2.0–2.8 | >2.8 |

触发红色时，报告强制声明「本组合现实可行性低，财务结果只用于压力测算」。

### 新增：回本周期判读（餐饮重资产大店实操标尺）

- 24–36 个月＝优秀　·　≤48 个月＝可接受上限　·　49–60＝风险偏高
- 61–84 个月＝风险极高　·　>84 个月＝基本没有投资价值
- 另加「<18 个月＝快得不真实」档：拦截营收估高 / 投入漏项

### 新增：POI 前置清洗

- 停业状态（暂停营业/歇业/装修中/招租）一律剔除
- 农贸肉档 / 生鲜 / 食品零售只在**餐饮业态**剔除（`dining_only` 开关，避免误杀便利店业态）

### 修正：显示与口径

- **翻台判定与显示精度不一致**：显示 1.5、判定 1.4989 → 出现「1.5 < 1.5」；改为统一 3 位并标注「贴线」
- **保本概念混用**：「低于保本线 326340」实际是现金净流；改为「当前 X，上限 Y，距上限还有 Z」
- **租金余量百分比**：「低于承受上限 92%」应为 48%；新增 `rent_headroom` / `rent_headroom_pct`
- **跨表营业额打架**：台账 108 万 vs 财务档 118.8 万；台账改取基准档营收
- **客流无说明**：拆为 `daily_customers_raw` / `catchment_multiplier` / `daily_customers`
- **年净利列名**：改为「年度现金净流」
- **敏感度「不变」**：改为「不翻转结论」，避免被误读为「不敏感」
- **锚点不可达**：不再同时显示「需降 197304 元」
- **三档表**：过滤对象字段，不再出现 `payback_verdict —`
- **密度分母**：输出 `density_basis`，标明每个指标的统计半径
- **场地核查全 0**：加提示「全 0 不等于核查通过，只是规则没触发」
- **茶楼客单区间**：由 50–110 修正为 **60–130**（点都德约 90、陶陶居约 130）

### 新增：A/B 业态对照能力

- `run-site` 支持从调研表锁定 `seats` 与 `target_payback_months`，用于「只换业态」的对照测试
- 验证结论：切换业态后，11 项财务指标**完全不变**，4 项业务判读按业态切换

---

## 2.7.1

### 修正：业态档案校验与文档自相矛盾

SKILL-FULL.md 0.6.2 写着「不确定类目长什么样时，先把 category_pattern 留空跑一次，
从 kept / dropped 里读出平台真实类目串」——但校验器把「留空」判为致命错误直接中止，
**文档教的做法代码堵死了**。

- **category_pattern 缺失降级为警告**：不再中止，正常跑完并提示「本次不做类目过滤，
  effective 会虚高；跑完后从 kept/dropped 读出真实类目再定正则」
- 必填项收敛为两条：
ame、
ings。其余缺失一律警告 + 报告标注

### 新增：--scaffold 从现成档案复制

手写 JSON 最容易漏 category_pattern / 
ings / segments。

`powershell
node tools/profile-build.mjs --scaffold=large-yuecai   # 生成 新建-large-yuecai.json
node tools/profile-build.mjs --scaffold                # 列出可复制的档案
`

生成后只改 4 项：
ame / category_pattern / 
ings / scan_radius，其余字段原样继承。

### 改进：报错自带修法

校验失败时，除逐条说明缺什么，末尾追加三条修法（scaffold / 命令行建档 / 照文档填），
错误信息里附具体格式示例与参考档案路径。

---

## 2.7.0

### 新增：报告内嵌地图（打印 / PDF 可保留）

- **`tools/render-static-map.mjs`**：把地图瓦片以 base64 内联进 SVG，嵌进 `report.html`。
  打印、存 PDF、发给别人都能看到地图，不依赖网络。
  视口与缩放按主圈层自动适配（`--zoom=auto`），不用手调。
- **报告首屏改为「地图 + 竞品排名」并排**：左侧步行圈地图，右侧份额 Top8。
  点排名任一行 → 地图对应红点放大 + 弹出门店名牌，**再点取消**；
  悬停为临时预览。固定后的标识会随打印进入 PDF。
- **工具栏三个按钮**：存为 PDF / 下载这份报告（导出单文件 HTML）/ 使用说明。

### 新增：瓦片缓存支持整城预下载

- **`tools/tile-cache.mjs` 重写**：
  - 支持 `--city=广州` 内置 8 城（广州/深圳/上海/北京/杭州/成都/济南/青岛）
  - 并发下载（`--concurrency`，默认 12）：19,373 张从 7.5 小时降到 **59 秒**
  - 断点续传：已存在跳过，可反复跑
- 实测全广州 z13–15：20,397 张 / 159 MB / 326 张每秒

### 修正

- **`showOuter` 默认关闭导致外圈不显示**：`run-site.mjs` 现在显式传 `--show-outer`
- **报告地图固定 zoom 15 只覆盖 1.1 km**：改为按主圈层自动缩放
- **`savehint` 内嵌脚本语法错误**：`\n` 在模板字符串里被展开成真实换行，导致整段 `<script>` 失效
  （保存按钮与点击联动同时失灵）。已修 3 处转义，并加 Node 执行验证。
- **`map.html` 图例虚标**：删掉从未实现的「点名单/点位双向高亮」说明

### 变更说明

上述地图与报告能力实现在 `scratch-plugin/tools/`（DSH 侧渲染器），**不在本 Skill 包内**。
WorkBuddy / 任意 Agent 模式下，报告由模型依据 `SKILL.md` 的「报告结构」自行组织。

---

## 2.6.1

### 修正：依赖缺失时不再静默

- **等时圈引擎未启动**：Valhalla 容器常用于省内存时关掉，容易忘开。
  现在终端会打印四条提醒（含 `docker start valhalla` 与首次启动命令），
  报告 md/html 头部同步显示黄色提示块，写明「本次为直线估算，圈内竞品数偏多」。
- **人口栅格未裁切 / 未装 QGIS / 采样报错**：四种降级情况都在终端与报告里留痕，
  报告提示「本次按单源看待」，不再静默跳过。
- **probe 地理编码不再写死「广州」**：改为从地址推断城市，外地地址不再报 30001。

### 新增

- `SKILL.md` 新增「本地服务与开关」章节：三类依赖分别要开什么、忘了会怎样、怎么判断在跑

---
# 更新记录

## 2.6.0

### 新增：人口栅格交叉验证

- **`scripts/worldpop-clip.py`**：从 WorldPop 全国 4.7 GB 栅格裁出单个城市（1~8 MB，约 1 秒），
  内置 21 个城市，其他城市用 `--bbox` 自裁
- **`scripts/worldpop-sample.py`**：点位周边常住人口采样，自动 GCJ-02 → WGS84（偏移约 621m），
  输出 500m / 1000m / 3000m 三圈人口与密度
- **交叉判定**：WorldPop 人口档位 × POI 代理强度档位 → 9 种商圈性质结论
  （机会点 / 泡沫风险 / 居住型 / 商务型 / 成熟商圈…）
- **报告第 4 段新增「4.1 人口核对」**：独立数据源列在 POI 代理之后，两者分开解读
- **降级留痕**：缺城市映射 / 缺栅格 / 缺 QGIS / 采样报错，四种情况都在终端与报告里写明原因和补齐命令，
  并提示「本次按单源看待」

### 新增：业态规则可外部替换

- **`data/formats.json`**：自定义业态规则（回本目标、租售比区间、比值区间、空间参数），
  优先级高于内置表；出厂自带鲁菜、本帮菜、烧烤火锅、面食 4 条
- **`benchmark_format` 别名**：让「鲁菜」这类自定义业态名能对上基准库里的正式业态名
- **`site_core.py formats` 子命令**：预览当前生效规则
- **`--formats` / `--benchmarks` 参数**：指定自定义规则文件与基准库

### 修正

- **查不到城市不再静默套用**：返回 `city_in_benchmark: false` 并列出可用城市
- **`--city` 默认值移除**：此前 demand-fetch / walk-matrix 默认「广州」，外地地址会报 30001；
  现在不传则按地址全国匹配
- **兼容 UTF-8 BOM**：Windows 记事本 / PowerShell 存的 JSON 不再报错
- **`install.ps1` 改 UTF-8 with BOM**：Windows PowerShell 5.1 下不再语法报错
- README 补齐依赖清单、地区适配章节、`docs/CUSTOMIZE.md`

---

## 2.5.1

### 移除

- **人口热力功能整体移除**。原腾讯位置服务的人口热力 / 潮汐 / 画像模块依赖企业资质，个人开发者无法采购，
  且与「不用可刷数据验证模型」的纪律冲突。相关代码、配置项、报告段落全部删除，改由 POI 代理指标承担需求侧分析。
  - `SKILL.md` 删除「0.5.3 腾讯人口热力应用方法」整节
  - `population.mjs` 删除
  - 报告第 4 段不再有「人口热力」回退分支

### 修正

- **README 与实现对齐**：删除「人口热力」「可直接替换底层数据接入层」「美团/点评爬虫」等与现状不符的表述
- **人口栅格标注为「规划中」**：WorldPop / GHSL / 中科院公里网格尚未接入代码
- `manifest.json` 作者字段统一为 `RoyShao`，补 `homepage`
- 「scripts/ 5 个脚本」更正为 6 个

### 新增

- `docs/SKILL-FULL.md`：完整计算口径（十节口径规范 + 22 条公式），
  与精简版 `SKILL.md` 并存，供 DSH 插件与需要精确口径的使用者参考

---

## 2.5.0

### 新增

- **截流两轴模型**：点位截流力 `L1–L5`（现场判定，客流乘数 1.30 / 1.10 / 1.00 / 0.65 / 0.15）
  × 竞争截流压力 `none / light / heavy`（POI 推算）。两轴不可互相替代。
- **财务双口径**：现金口径算回本（多久收回投资），会计口径算净利率（与行业可比）
- **税费与折旧摊销进模型**（`fin-v3` → `fin-v4`）：只扣租金人力会系统性高估净利，
  实测修正后回本周期从 23.9 月变为 57.4 月（行业基准 51.9 月）
- **内部比值校验**：毛利率 / 人力占营收 / 租售比 / 单方造价 vs 业态区间，越界给反推值
- **假设台账**：逐条列出「不是你亲口给的数」
- **双维敏感度**：财务侧 × 空间侧各参数 ±20%，看结论是否翻转
- **计算口径附录**：每个数字的公式 + 本次代入值 + 结果
- **行业基准对标**：19 城 × 48 业态 912 行，逐项偏离超 ±30% 报警
- **城市网格扫描**：地铁站 + 商场锚点，切片采集本地聚合（省 90% 调用），A/B/C 排序
- **网格台账与覆盖地图**：经纬度编号、状态机、覆盖率统计
- **需求侧代理指标**：住宅密度 / 职住比 / 咖啡银行密度 / 配套 → 综合需求强度
- **动线阻断实测**：批量步行距离、绕行倍数、阻断定级

### 修正

- 输出目录改为「业态-点位」，避免换地址覆盖上一份报告
- 「距锚点」为负时显示「无需降，尚有余量 X」，不再显示负数
- html 报告补齐「建议租金」整块（此前 md 有、html 缺）

---

## 2.4.0 及更早

- 双源 POI 采集（高德 + 腾讯）与三重去重
- 竞品三级分层：直接（同品类同价位）/ 替代（同品类不同价位）/ 间接（不同品类）
- 等时圈：Valhalla / OSRM 本地路网，未部署时降级直线估算并标注【估算】
- 极限租金反推 + 跨档最保守锚点
- 租期现金流：年递增、翻新周期、租期内回本月份
- 空间容量对账：座位 / 翻台 / 坪效 / 单方造价
- 参数覆盖三层：本次传参 > 单店文件 > 业态文件 > 内置默认
