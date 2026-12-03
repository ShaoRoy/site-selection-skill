# 开发操作规范（必读）

> 本文件记录**实际操作方式**的强制约定。违反这些约定会导致文件被破坏、
> 改动丢失、或者出现「明明改了却没生效」的假象。
>
> 最后更新：2026-12-03（因频繁出现「PowerShell 吞字符」事故而立）

---

## 一、改文件只有三种合法方式

### 方式 1：`edit` 工具（首选，适用于所有文本文件）

**用于**：改代码、改文档、改 JSON 里的某个值

```
edit(file_path, old_string, new_string)
```

**为什么首选**：`old_string` 必须唯一匹配，改错了工具会报错而不是静默破坏。
不会经过 shell，不受引号/转义/编码影响。

---

### 方式 2：`write` 工具（整文件重写）

**用于**：新建文件，或整文件结构大改（如重新生成 JSON）

```
write(file_path, content)
```

**注意**：会完全覆盖。覆盖前必须先 `read` 看一遍现有内容。

---

### 方式 3：Python 脚本文件（批量改动）

**用于**：一次要改几十处、或要跑正则替换

**强制流程**：
1. 脚本写到 `_patches/xxx.py`（**不要**用 `python -c` 内联）
2. 脚本里用 `io.open(..., encoding='utf-8', newline='\n')` 读写
3. 脚本要打印改动了几处，便于核对
4. 改完立刻跑一次语法检查

```python
# 正确写法
import io
p = '<要改的文件路径>'
s = io.open(p, encoding='utf-8').read()
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print(f'改动 {n} 处')
```

---

## 二、禁止的操作

### ❌ 禁止用 `python -c` 内联改文件

```powershell
# 反例：这样写 10 次有 8 次出错
python -c "
import io
s = io.open(p).read()
s = s.replace('...', '模板字符串 \${x} ...')   # ← PowerShell 会把 ${x} 吃掉
"
```

**原因**：PowerShell 会先解析一遍双引号内的 `$`、`\`、`（）`、反引号。
JavaScript 模板字符串 `${...}`、Python f-string、正则里的 `\d`、中文全角括号
都可能被破坏。历史上因此出现过：

| 事故 | 表现 |
|---|---|
| 模板字符串被吞 | `console.log(\`座位 \${n}\`)` → `console.log(座位 \)` |
| 反斜杠丢失 | `\n` 变成真换行，字符串断裂 |
| 全角括号被处理 | `（依据：${v}）` → `（依据：\）` |
| 多行字符串断裂 | `'''...'''` 未闭合，SyntaxError |

### ❌ 禁止在 PowerShell 里做多行字符串替换

```powershell
# 反例
python -c @"
s = s.replace('''很多行
第二行
第三行''', '''新内容''')
"@
```

**原因**：PowerShell here-string（`@"..."@`）会对内容做变量插值，
反引号和引号需要特殊转义，极难一次写对。

### ❌ 禁止只改一个副本就以为改完了

同一个参数有多个副本，见下节。

---

## 三、多副本文件清单（改一个不够）

| 数据 | 副本数 | 落点 |
|---|---|---|
| `space-presets` | 3 | `data/space-presets.json`（源头）→ `dsh/space-presets.ts`（TS 常量，需重新生成）→ `scratch-plugin/src/space-presets.ts` |
| `benchmarks` | 3 | `data/benchmarks.json` → `dsh/benchmark-data.ts` → `scratch-plugin/src/benchmark-data.ts` |
| `market-data` | 3 | `local/*.json` → `dsh/market-data.ts` → `scratch-plugin/src/market-data.ts` |
| `cities` | 3 | `data/cities.json` → `dsh/benchmark-data.ts` 的 `CITY_BASELINES` → 同上 |
| **任何 `dsh/*.ts`** | 2 | 工作副本 `dsh/` + `scratch-plugin/src/`（主链优先加载后者） |

**同步命令**：
```powershell
python _patches/sync-scratch-from-work.py --force
```

**重新生成 TS 常量**（改了 json 之后必须做）：
```powershell
node tools/build-market-data.mjs        # market-data.ts
python _patches/build-space-presets-v2.py  # space-presets.ts
```

**判断副本是否一致性**：
```powershell
node tools/check-lockstep.py
```

---

## 四、改完必跑的顺序

```powershell
# 1. 语法（按改的文件类型）
node --check <改过的.mjs>
python -m py_compile <改过的.py>

# 2. 核心自检
python scripts/site_core.py selftest

# 3. 完整门禁（推荐，一条命令跑完 CI 全部 26 步）
node tools/preflight-ci.mjs

# 4. 多副本一致性
node tools/check-lockstep.py
```

**`preflight-ci.mjs` 必须通过才能提交。** 它会跑：
断言、契约（TS↔Python）、死引用、README 数字、市场事实、渲染链…

---

## 五、JS/TS 文件里的特殊字符处理

改 `.mjs` / `.ts` 时特别容易踩坑，因为含大量模板字符串和正则。

### 模板字符串
```javascript
// 目标代码
console.log(`座位 ${seats} 个`)
```

用 `edit` 工具时，`new_string` 里直接写反引号和 `${}` 即可——**edit 工具不经过 shell**。

用 Python 脚本时，要注意 Python 侧的引号：
```python
new = 'console.log(`座位 ${seats} 个`)'   # 单引号包住，$ 不会被 Python 处理
```

### 正则表达式
```javascript
if (/商场|购物中心/.test(t))    // 目标
```
```python
new = 'if (/商场|购物中心/.test(t))'   # Python 单引号，不需要转义 |
```

### 中文全角符号
`（）：，。` 这些在 PowerShell 里会被当成普通字符，但在 `python -c "..."` 里
可能被当作标识符边界。**一律用文件或 edit 工具，不要内联。**

---

## 六、测试脚本也要放文件

```powershell
# ❌ 反例
node -e "console.log(`结果 ${x}`)"     # PowerShell 吃掉 $ 和反引号

# ✅ 正例
# 1. 写到 _tmp-test.mjs
# 2. node _tmp-test.mjs
# 3. 删掉 _tmp-test.mjs
```

---

## 七、从 Git 恢复误删/误改

```powershell
# 看某个文件被改了什么
git diff tools/run-site.mjs

# 恢复单个文件到上次提交
git checkout -- tools/run-site.mjs

# 看历史版本
git show HEAD:tools/run-site.mjs | Select-Object -First 50
```

**注意**：工作区未提交的改动会被 `git checkout --` 丢弃。改大东西前先提交。

---

## 八、一句话总结

| 场景 | 用什么 |
|---|---|
| 改几行代码 | `edit` 工具 |
| 新建文件 / 整文件重写 | `write` 工具 |
| 批量改几十处 | `_patches/xxx.py` 脚本文件 |
| 跑测试验证 | `_tmp-test.mjs` 文件 |
| **任何时候** | **不要用 `python -c` 内联改文件** |
