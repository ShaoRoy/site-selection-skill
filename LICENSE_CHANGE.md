# License Change Notice

变更日期：2026-11-30

变更前：自定义许可（允许使用、分享，禁止商用，要求署名）

变更后：Apache License 2.0

## 生效范围

本次 commit（即 `v2.10.70` 标签指向的提交，2026-11-30 发布；commit 号见该 Release 页）及之后的版本适用 Apache License 2.0。

早于该 commit 的历史提交、历史发行包，继续沿用旧的自定义许可，本变更**不溯及既往**。
需要旧许可原文的，可在本仓库历史提交或对应历史 Release 附件中查阅，其条款对当时的版本持续有效。

## 许可说明

Apache 2.0 许可下，使用者可自由使用、修改、分发、商用，包括封装为闭源付费 SaaS。

协议义务：分发代码副本时，必须保留版权声明、LICENSE、NOTICE 文件。

仅线上部署为 SaaS、不分发源码副本时，协议不强制在页面、输出报告上标注来源。

HTML 评估报告增加的 “Powered by site-selection-skill | © ShaoRoy” 标注，属于社区友好展示，并非许可协议强制要求，使用者可自行删除或替换。

## 法律边界（本次变更的核心口径）

Apache License 2.0 的法律约束范围只针对**代码副本的分发行为**（§4 Redistribution），
不约束本工具**运行后产出的选址报告、页面展示、终端输出**。

因此：

- 用本工具做选址分析、把报告发给客户或内部使用 → 不受 Apache 2.0 的分发义务约束；
- 把本仓库代码打包、镜像、二次分发（含修改后分发）→ 须保留版权声明、LICENSE、NOTICE；
- 报告页脚的署名是自愿的友好标注，不构成协议义务，也不是使用条件。

## 第三方数据不在本次授权范围内

OpenStreetMap（ODbL）、WorldPop（CC BY 4.0）、高德 / 腾讯地图 API 数据及其衍生数据，
各自适用原始许可，不随本项目的 Apache 2.0 授权一并转授。详见 NOTICE。

## 本次变更涉及的文件

| 文件 | 变更 |
|---|---|
| `LICENSE` | 全文替换为 Apache License 2.0 官方原文 |
| `NOTICE` | 新增：版权归属、第三方数据边界、输出物说明 |
| `LICENSE_CHANGE.md` | 新增：本变更说明 |
| `README.md` | 许可板块改写为 Apache 2.0（允许商用 / 闭源 / 付费 SaaS） |
| `CONTRIBUTING.md` | 贡献许可条款同步为 Apache 2.0 |
| `package.json` / `manifest.json` | `license` 字段改为 `Apache-2.0` |
| `tools/report.mjs` | HTML 报告主标题下增加友好署名（自愿，非协议义务） |
| `tools/verify-release.mjs` | 发布门禁的许可断言改为 `Apache-2.0` |
