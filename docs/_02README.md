# 选址评估师（Site Scout）

> 📌 这是「连锁餐饮选址分析师」**四人专家团队**（`expertType: team`）。它与 `site-report` 技能是
> **两个独立组件、需分别安装**；只装技能不会自动获得团队协作。完整安装与双组件说明见仓库 README。

面向连锁餐饮 / 实体门店选址的专家。

## 这是什么

一个把「选址算账」做成可复核流程的专家：四道筛选、双源 GIS、财务双口径、极限租金反推、
租期现金流、空间容量对账、行业对标、人口交叉验证。

它不替你拍板。它负责把账算清、把缺口列清，判断留给你。

## 能力从哪来

技能包在 `skills/site-selection/`，导入本专家时自动加载，**不需要另外安装任何技能**。

```
skills/site-selection/
├── SKILL.md          # 技能主文档（工作流 SOP + 三条已定口径 + 红线）
├── references/       # 按需读取的口径手册（7 份）
├── scripts/          # 9 个 Python 脚本，纯标准库，可离线跑
├── data/             # 行业基准矩阵（估算值、非实测，可按城市/业态替换）
└── params/           # 4 套业态参数档
```

> **基准库口径**：`data/benchmarks.json` **不是各城市实测样本**，其 `data_basis = scaled_estimate`，
> 实质是「1 列行业基数 × 城市系数缩放」得到的估算值。对标结论只能作相对参考（看偏离方向），
> 不能当作该城市的实测水位；与 README 里「内置基准只是缺省代入、不冒充实测」同一口径。

## 先跑一遍自检

```bash
python skills/site-selection/scripts/site_core.py selftest
```

自检 82 项全过，说明引擎可用（断言总数以运行输出为准）。不过就停下——不要凭经验硬算。

**不需要任何 API Key**：`selftest` / `finance` / `crs` / `veto` / `dedupe` / `geo` / `benchmark` / `rent`
全部是本地纯计算。只有采集类脚本（`grid-scan` / `demand-fetch` / `walk-matrix`）才需要 Key。

## 数据源怎么分配

**按筛次，不按偏好。**腾讯四个 POI 接口各 200/日（合计 800/日），只够少数点位深度校验；高德没这个限制。

| 筛次 | POI 采集 | 步行距离 |
|---|---|---|
| 第 1 / 1.5 筛 | 高德（单源） | 高德——初判参考值 |
| **第 2 筛（带租金）** | **腾讯 + 高德双源** | **腾讯——带 `steps.type`，能数天桥/地道/人行横道** |
| 第 3 筛 | 不采集 | 不采集 |

**第 2 筛的闸门是「有没有真实租金」，不是筛次。**用户话里带上能换算成元/月且 ≥ 1000 的租金，才升级到双源。

```bash
python skills/site-selection/scripts/site_core.py rent --text "租金2万一个月"
# → {"hit": true, "monthly_rent": 20000, "advice": "enter_stage2"}
```

只说「租金」两字没给数→先追问「租金多少一个月」；面积/营业额/转让费不会被当成租金。

## 怎么用

直接说你要什么：

- 「评估这个商铺：广州白鹅潭万象城 1 楼 1200㎡，做粤菜正餐」
- 「这个租金贵不贵？帮我算极限租金和回本周期」
- 「广州天河区哪里适合开粤菜大店？帮我筛候选点位」

专家会先问齐参数再动手。缺数据时它会明说「这段未执行」并给出补齐命令，
不会拿行业平均值凑一个看起来完整的报告。

## 边界

- 不判断「能不能开」——证照与合规由承租方办理
- 不用可刷数据（点评评分、门店月售）验证模型
- 座位翻台 ≠ 桌翻台，两套口径不混用
- 人口只来自 WorldPop 栅格，不用第三方客流热力
- **商场/综合体铺位的室内动线算不了**（室内步行接口需商业授权）——室内段必须现场实测，
  报告只会写「室外段路网计算 + 室内段现场实测」，缺室内段就标「本段未执行」
- **报告会写明本次是单源还是双源**；单源时不会声称「双源交叉验证」

## 职责边界与协作约定

**专家层只调技能，不自带 tools。** 计算引擎全在 `skills/site-selection/scripts/`（9 个 Python，纯标准库）。
`references/06` 提到的 `test-tools-smoke` 是**源码包 03** 的必做项，本专家包（及技能包）内没有 `tools/` 目录，
在包内跑它会失败——属预期，不要据此判断包损坏。

**与 01 / 03 的关系（解耦）：**
- 01（技能包 `site-report`）：本专家的 30 个技能副本与 01 逐字节一致，是「照搬 01」的锁定关系；01 改才跟着改。
- 03（源码包 `site-selection-skill`）：是上游来源与测试结论引用对象，本专家**不读 03 源码、不跟 03 重发**。
- 本专家迭代只动 5 个专属文件 + `memory/`，不动技能副本、不动 01/03。

**知识记忆：** 本专家通过 `memory/` 沉淀跨会话经验（失败模式、参数坑、跨系统规律），每次会话结束按需追加，
不重复踩已记录的坑。

### 专家团成员与分工（v2.10.36 起 `expertType: team`）

本专家已从「单 Agent」升级为**四人专家团**，星型拓扑：所有跨成员信息经 lead 中转，成员之间不直连。

| 角色 | id | 职责 | 何时介入 |
|---|---|---|---|
| **选址评估师**（lead） | `site-selection-analyst` | 编排四道筛、派工、汇总；对最终输出负责 | 全程 |
| **数据校验官** | `ss-data-validator` | 审数据来源/新鲜度/单源双源/缺省值披露，出缺口清单 | 采集完成后、数字进报告前 |
| **财务复核官** | `ss-finance-reviewer` | 独立复算三档与极限租金，核对公式版本、敏感度档位、租商比档位 | 财务段算完、结论定稿前 |
| **排雷风控官** | `ss-veto-officer` | 硬伤筛查、动线阻断、租约条款，出现场必查清单 | 拿到具体铺位后 |

**分工原则**：按筛派工，不按需派。第 1.5 筛结束必派数据校验官，第 3 筛结束必派财务复核官。
成员结论**各自独立呈现**，不融合成「综合来看」——分歧恰恰是最该给用户看的东西。
成员的「未能检查项」原样进报告，一条不删。

**为什么不合并**：三个角色各自守一条不同的红线（数据可追溯 / 数字可复算 / 风险不遗漏），
合并成一个「我全都会」的提示词，结果是三条都松。拆开后每人只对自己那一条负责，漏了能定位到人。

---

完整口径见 `skills/site-selection/SKILL.md` 与 `skills/site-selection/references/`。

---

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

---

> **修订标注（已修改）**：2026-11-07 在本专家包专属层做了两次修订——① 协议摘要、作者署名、专家自检纪律
> 与行业基准库口径标注；② **五方向迭代**：新增 `memory/` 知识记忆目录、README 增补职责边界与协作约定、
> 专家自检末条加「经验沉淀」指令，方向一维持 L4、二/三/四/五由 L3-/L2 升至 L3。
> 上述改动均在 5 个专属文件 + `memory/` 内，`skills/site-selection/` 下 30 个技能副本未作任何改动。
> 版本号仍为 `2.10.36`，与同一 tag 下的 01 / 03 包保持一致；协议全文以 [LICENSE](LICENSE) 为准。