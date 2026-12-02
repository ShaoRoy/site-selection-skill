# 批量跑报告前的校准规矩

> 2026-11-08 用户批评后立。原话：「你不要跑这么多份，....没校准好，一直浪费 api」

## 一、我的错在哪

同一天内我跑了 **5 轮 × 6 份 = 30 次 run-site**，其中 3 轮是因为自己发现的 bug 重跑：

| 轮次 | 为什么重跑 | 本该什么时候发现 |
|---|---|---|
| 1 | 首跑，6 份都有坐标错误 | 该先跑 1 份看 |
| 2 | `segments` 技术键名漏到报告 | 该先跑 1 份看 |
| 3 | `cost_bands` 拼出野 key | 该先跑 1 份看 |
| 4 | geocode 定位到路口（偏 920m） | 该在开跑前验证坐标 |
| 5 | Valhalla 缺北京路网，等时圈是假数据 | 该在开跑前验证等时圈 |

**核心错误**：把「批量」当成了第一步，而不是最后一步。

## 二、实际消耗（缓存救了大半）

`guangzhou-probe.mjs` 有 URL 级缓存（`.cache/`，sha1 key）。实测重跑同一份：

```
接口调用 0 次｜缓存命中 14 次
```

所以真正消耗 API 的只有两类：
- `demand-fetch.py` 的扫描（4 次 × 21 = 84 次高德调用）
- **坐标变化后的首次 run-site**（每次约 14 次高德 + 腾讯调用）

**坐标没变的 3 轮重跑全是缓存命中，零消耗。**

真正浪费的是**第 1 轮（旧坐标）和第 4 轮（新坐标）各 6 份 = 12 次真实采集**。

## 三、新规矩（以后照这个走）

### 阶段 0：开跑前先验证地基（零 API 或极低消耗）

```powershell
# ① 验证坐标落在建筑上，不是路口
#    POI 搜索拿坐标，再逆地理编码确认
python scripts/demand-fetch.py "望京SOHO" --city 北京 --radius 500 --out /tmp/probe.json
# 看输出的「匹配：POI:商务写字楼」和「命中载体」——必须是商场/写字楼/店铺，
# 出现「geocode:公交地铁站点」「geocode:道路」就换点位名

# ② 验证等时圈不是假圈
node -e "import('./tools/isochrone.mjs').then(async m=>{
  const e=await m.detectEngine()
  for (const t of [5,15]) {
    const r=await m.isochroneFrom(e, LAT, LNG, 'walk', t)
    console.log(t+'分: '+r.length+' 顶点')
  }
})"
# 5 分与 15 分的顶点数/跨度如果几乎一样 → Valhalla 没该城市路网，
# 这一轮所有圈层都会退回直线圆，得在报告里标清楚
```

### 阶段 1：单点单品类跑 1 份，人工看完再继续

```powershell
node tools/run-site.mjs --profile=wuhan-reganmian --address="望京SOHO" --survey="survey\BJ-WJ-wuhan-reganmian.csv"
```

**逐项确认清单**：
- [ ] 中心点坐标在建筑上，地图红点不在路口
- [ ] 内圈 / 中圈 / 外圈竞品数递增，不是全 0
- [ ] 竞争分段显示中文名，不是 `xiaolongbao` 这种技术键
- [ ] 「行业基准对标」段有内容
- [ ] 报告里没有「能开 / 不能开 / 建议 / 达标」
- [ ] 财务段的回本周期在合理区间（对照 `params/*.json` 的 `_本店基准`）

### 阶段 2：确认无误后才批量

```powershell
# 坐标和档案都没问题时，批量才划算——因为第 2 份起缓存基本命中
```

### 阶段 3：改代码后的重跑要算清影响面

改了**渲染逻辑**（report.mjs）→ 缓存全命中，随便重跑。
改了**采集逻辑**（probe / demand-fetch / 坐标）→ 会重新调 API，**先在 1 份上验证**。

## 四、技术上的改进（待做）

1. **统一记账**：`quota.json` 现在只记 `demand-fetch.py` 的调用，`guangzhou-probe.mjs` 的调用没记。应该在 probe 里也写 quota.json，这样一眼看得到今天花了多少。
2. **采集与渲染分离**：`run-site.mjs` 现在一次跑完采集→财务→渲染。应该支持 `--reuse=<probe.json>` 只重渲染，不碰采集。
3. **坐标预检**：把「坐标是否落在商业载体上」做成 `demand-fetch.py` 的硬性前置检查，不可靠就 exit 1，而不是打个告警继续跑。

## 五、一句话

**改一处、验一处、再放大。** 批量是最后一步，不是第一步。
