# 开发规范（Agent 与开发者必读）

> ⚠️ **改任何文件之前，先读 [`docs/DEV-CONVENTIONS.md`](docs/DEV-CONVENTIONS.md)。**

## 三条硬规矩

### 1. 改文件只用三种方式

| 场景 | 方式 |
|---|---|
| 改几行 | **`edit` 工具**（old_string 唯一匹配，不经过 shell） |
| 新建 / 整文件重写 | **`write` 工具**（覆盖前先 read） |
| 批量改几十处 | **`_patches/xxx.py` 脚本文件** |

### 2. 绝对禁止 `python -c` 内联改文件

PowerShell 会破坏双引号里的 `$`、`\`、反引号、全角括号。历史上因此出现过：

- 模板字符串被吞：`` console.log(`座位 ${n}`) `` → `console.log(座位 \)`
- 多行字符串未闭合：`SyntaxError: unterminated triple-quoted string`
- 正则 `\d` 变成 `d`，匹配失效
- 中文全角括号 `（依据：${v}）` → `（依据：\）`

**这类错误不会立刻报错，而是改出一个坏文件**，往往要跑测试才发现。
甚至出现过「代码插错函数内部，逻辑永远不执行」的情况——语法合法，但功能是死的。

### 3. 一份数据有多个副本，改一个不够

| 数据 | 副本 |
|---|---|
| `space-presets` | `data/*.json`（源）→ `dsh/*.ts`（需重新生成）→ `scratch-plugin/src/*.ts` |
| `benchmarks` | 同上 |
| `market-data` | 同上 |
| `cities` | `data/cities.json` → `dsh/benchmark-data.ts` 的 `CITY_BASELINES` |

```powershell
python _patches/sync-scratch-from-work.py --force   # 同步 scratch-plugin
node tools/check-lockstep.py                        # 验证一致性
```

## 改完必跑

```powershell
node tools/preflight-ci.mjs      # 26 步全跑，必须全绿
```

单文件语法速查：
```powershell
node --check <改过的.mjs>
python -m py_compile <改过的.py>
```

## 出问题怎么恢复

```powershell
git diff tools/run-site.mjs              # 看改了什么
git checkout -- tools/run-site.mjs       # 恢复到上次提交
```

**改大东西前先提交。**

---

完整说明见 [`docs/DEV-CONVENTIONS.md`](docs/DEV-CONVENTIONS.md)，含：
- 各操作方式的具体写法与反例
- 多副本文件完整清单
- JS/TS 里模板字符串与正则的安全改法
- 测试脚本为什么也要放文件
