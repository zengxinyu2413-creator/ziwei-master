---
name: ziwei-master
description: 紫微斗数智能研究工具（个人专用）。排盘、全盘分析、单宫深析、大限流年、v6.0 数据对照、原典依据检索。当用户询问紫微斗数、命盘、大限流年、宫位分析、或提到 ziwei-master 时使用。
---

# ziwei-master

个人紫微斗数研究工具。**唯一排盘主干 + 标准化命盘事实层 + 双轨推演 + 口径隔离。**

## 项目位置

```
~/projects/ziwei-master
```

> 本 Skill 随仓库分发于 `hermes/skills/ziwei-master/`。
> 安装到 Hermes：`bash scripts/install_skill.sh`
> 项目根目录可用环境变量 `ZIWEI_ROOT` 覆盖（默认 `~/projects/ziwei-master`）。

## 铁律（违反即错）

1. **绝不自行计算星曜位置、宫位关系、四化。** 全部调用 CLI 产出。
2. **双轨严格隔离**：必须先完成 A 轨（中州派原典）初稿并落盘，才允许读 B 轨（v6.0）内容。
3. **B 轨永不是结论依据**。它只用于：提示遗漏、发现未考虑条件、提出规则候选。
4. **CONFLICT / UNKNOWN 段落一律不得进入正式结论。** MATCH 也不代表已过原典核验。
5. **没有充分依据时输出「暂不能判断」**，禁止编造书籍、原文、页码。
6. 借曜是**解释性借用**，绝不改变本宫真实星曜分布。

## 命令（在 ~/projects/ziwei-master 下执行）

### 排盘（任何分析的第一步）

```bash
npx tsx src/cli.mjs chart --date 2000-06-15 --hour 6 --gender male --longitude 120
```

- `--hour` 是**钟表小时 0-23**（自动映射到十二时辰，23 点归晚子时）
- `--longitude` 默认 120（东八区标准经线）；有出生地务必传入
- 输出标准命盘事实 JSON（schema `ziwei-master/facts@1.0`）

### 生成证据链报告

```bash
npx tsx src/report.mjs 2000-01-01 0 male
```

输出到 `reports/report-<date>-<hour>h-<gender>.md`。
Stage A = 程序生成的命盘事实；Stage B = v6 对照（后置）。

### 双轨结构校验 + 口径门控

```bash
npx tsx src/cli.mjs compare --date 2000-01-01 --hour 0 --gender male
```

### 查询 v6.0 单盘解读

```bash
python3 scripts/query_v6.py --date 2000-06-15 --hour 6 --gender male --list-sections
python3 scripts/query_v6.py --date 2000-06-15 --hour 6 --gender male --section natal.overview
```

`--hour` 这里是**时辰支索引 0-11**（子=0），与 CLI 的钟表小时不同，注意区分。

### 数据状态

```bash
npx tsx src/cli.mjs status
```

### 分片入库（断点续传，幂等）

```bash
python3 scripts/ingest_v6.py --shard jiazi-06-庚午.jsonl.zst --level 6
```

## 标准分析流程

### Step 1 — 排盘

```bash
npx tsx src/cli.mjs chart --date <Y-M-D> --hour <0-23> --gender <male|female> --longitude <经度>
```

把 JSON 落盘到 `logs/` 备查。**不得跳过此步直接凭记忆断盘。**

### Step 2 — A 轨推演（中州派，§7.2 顺序）

严格按九步走，每步基于 Step 1 的事实层：

1. 命盘实际星曜及落宫
2. 基本星系（紫微系六星 / 天府系八星）
3. 三方四正星系干涉（用 `sanfangMatrix` 字段，不要自己推）
4. 辅佐曜、煞曜、四化影响
5. 关键格局成立及**破格条件**（必须同时给出）
6. 原有星系性质的加强/削弱/转化
7. 相关宫垣进一步干涉
8. 本命 → 大限 → 流年动态关系
9. 综合裁定

**每条结论必须填满强制证据结构（§8.2）：**

```
结论：[一句话判断]
命盘事实：[引用事实层具体字段，如"命宫寅空宫，对宫迁移天机(得)太阴(利)"]
星系与宫垣关系：[三方四正实际会照了谁]
适用规则：[规则描述]
成立条件：[必须同时满足什么]
加强条件：[什么情况更严重]
削弱条件：[什么情况减轻]
转化及排除条件：[什么情况不成立]
原典出处：[书名/篇/卷]
原文及定位：[原文引用 + 页码或文字定位]
推演依据：[推理链条]
v6.0对照情况：[暂空，Step 3 填]
口径匹配状态：[MATCH / PARTIAL_MATCH / CONFLICT / UNKNOWN]
证据类型：原典直接判断 | 原典组合推演 | 数据集归纳候选 | 个人研究经验 | 真实命例观察 | 待验证假设
不确定性：[明确说明]
```

### Step 3 — A 轨落盘

把 Step 2 产物写入 `logs/analysis-A-<date>-<hour>-<gender>.md`。**落盘完成才算 A 轨结束。**

### Step 4 — B 轨对照（仅在此之后）

```bash
python3 scripts/query_v6.py --date <Y-M-D> --hour <支索引> --gender <g> --list-sections
```

先跑口径门控：

```bash
python3 src/layer3/caliber_gate.py --year-stem <生年干> --v6 <v6json路径>
```

- `blocked_sections` 里的段落**禁止**引用
- `allowed_sections` 里可引用，但 `PARTIAL_MATCH` 须注明"仅有限参考"

B 轨只能用于：① 提示 A 轨遗漏的宫位关联 ② 发现未考虑的条件 ③ 提出规则候选。

**任何新增结论都必须重新过原典核验，不能因为 v6 说了就直接采纳。**

### Step 5 — 输出报告

```bash
npx tsx src/report.mjs <Y-M-D> <hour> <gender>
```

## 口径陷阱（必看）

| 差异 | A 轨（中州派） | B 轨（v6/天纪） | 处理 |
|---|---|---|---|
| 庚干科星 | 天府科 | 太阴科 | 庚年生人四化断语一律 CONFLICT |
| 星曜亮度 | 中州派 5 档 | 斗数全书 7 档 | 亮度类断语一律 PARTIAL_MATCH |
| 真太阳时 | 经度+均时差+夏令时（已实现） | 未明示 | 有经度→`status=TRUE_SOLAR`；无经度→`CLOCK_ONLY, corrected=false` |
| 闰月 | 月中分界 split | split | MATCH |

完整登记见 `data/caliber_profile.json`。

## 环境与工具陷阱（实测踩过，必看）

**1. npm/npx 必须绕代理**

npx 走代理会卡死。项目内 `.npmrc` 必须写：

```
registry=https://registry.npmjs.org/
noproxy=*
```

临时绕过用 `env -u http_proxy -u https_proxy npx ...`。

**2. macOS 没有 `timeout` 命令**

不要用 `timeout 300 cmd`，会 command not found。长任务用 `background=true` + `process(action='poll')`。

**3. zstd 解压必须放宽 window size**

v6 单条记录压缩后 window 超过默认上限，必须显式指定，否则报 "could not determine content size" 或解压失败：

```python
zstandard.ZstdDecompressor(max_window_size=2**31).decompress(blob)
```

流式解压同理：`stream_reader(f, max_window_size=2**31)`。

**4. 单条记录约 1.36MB / 单盘原始约 3.3MB**

设计缓冲区与批大小时按此量级，不要按 KB 级假设。

**5. python-docx / 自定义模块不能用 execute_code**

`execute_code` 隔离环境无法 import 项目内自定义模块（ModuleNotFoundError）。脚本一律用 `terminal()` 直接跑 `python3`，或在脚本内 `sys.path.insert` 绝对路径。

## 数据格式要点

- v6 顶层字段：`k, jz, jzName, lm, ld, h, g, refSolar, wxj, mingBranch, shenBranch, ms, natal, daxian, liunian, flow12`
- `natal` 13 段文本；`daxian` 10 段；`liunian` 90 段；`flow12` 12 段
- `solar_map` 记录结构：`{"s":"1900-01-01","u":"35-12-01","jz":35,...}`
- `jz` 是甲子序号：0=甲子，6=庚午。**单分片入库后只能查该分片内的年干**——查不到庚年盘不代表代码错，是数据没覆盖。
- `query_v6.py` 输出外层是 `{meta, resolved, chart}`。下游脚本（如 caliber_gate）必须判断并取 `chart`，否则门控结果为空：

```python
if 'chart' in chart and 'natal' not in chart:
    chart = chart['chart']
```

## 测试设计经验

**不要用真实命盘做逻辑验证，除非该盘确实在已入库分片内。**

验证口径门控的 CONFLICT 拦截时，曾试图从 jiazi-00 找庚年盘，结果该分片全是甲子年盘，直接构造测试 JSON 反而更快更干净：

```bash
python3 -c "
import json
v={'chart':{'natal':{'overview':'太阳化忌（庙旺）守官禄'}}}
json.dump(v, open('/tmp/geng.json','w'), ensure_ascii=False)
"
python3 src/layer3/caliber_gate.py --year-stem 庚 --v6 /tmp/geng.json   # 应 CONFLICT
python3 src/layer3/caliber_gate.py --year-stem 甲 --v6 /tmp/geng.json   # 应放行
```

**流年干支自检**：虚岁 age 对应公历年 = 出生公历年 + (age-1)，再 `(gy-4)%10` / `(gy-4)%12`。1984 年生虚岁 35 → 2018 → 戊戌。

## 时辰边界处理

出生时刻接近时辰分界（如 6:55、7:05）时，**必须列出相邻两个候选盘**，说明差异，不得强行认定其中一张正确。

## 数据现状（实时以 `status` 为准）

- 分片 60 个，已接入见 `status`
- 单盘 BLOB：原始 ~3.3MB → zstd L6 ~135KB（25x）
- 端到端查询 ~1.8ms（SQLite 0.29ms + zstd 解压 1.52ms）
- `NOT_INGESTED` 时明确告知用户需要哪个分片，不要假装有数据

## 关键文件

```
src/facts/build_facts.ts        唯一排盘入口（L1→L2）
src/cli.mjs                     命令入口
src/report.mjs                  证据链报告生成
src/layer2/verify_match.py      A/B 结构校验
src/layer3/caliber_gate.py      口径门控
scripts/query_v6.py             v6 查询
scripts/ingest_v6.py            分片入库
data/caliber_profile.json       口径登记表
vendor/renhuai-lib/             renhuai 封装层（含 timeIndex 修正）
```

## 已知缺陷记录

- `vendor/renhuai-lib/ziwei/algorithm.ts` 已修正 timeIndex 映射（原版全盘偏移一位）。**不要回滚此修正。**
  正确映射：`timeIndex = hour + 1`，晚子 = 12。iztro `timeIndex` 是 **13 档语义**：0=早子(00:00-01:00,丙子)、1=丑(01-03,丁丑)…11=亥(21-23,丁亥)、12=晚子(23-24,戊子)。修前交叉验证 2/10 通过，修后 10/10。
- v6 数据集不提供结构化本命四化字段，只能从 natal 文本核对 → 状态 UNKNOWN
- A 轨大限输出 12 段（至 125 岁），B 轨只收 10 段（至 105 岁）→ 属设计差异，非缺陷。
  校验时**只比对 B 轨覆盖的前 N 段**，超出的 A 轨段标记 `A_EXTRA`（ok=null）而非 FAIL：

```python
n = len(dx_pairs_b)
overlap_match = dx_pairs_a[:n] == dx_pairs_b
```

- **无独立标准盘**：iztro 与 renhuai 同源，12 盘 × 12 宫 = 144 项零差异只证明「封装无损」，**不构成独立算法验证**。任何报告此处须写明，不得宣称算法已验证。
- **流派开关不生效（实测）**：`generateChart()` 不接收 `schoolConfig`，`school-config.ts` 的 10 项流派开关对出盘**零影响**。实际口径由 iztro 内核 + 亮度通道决定，不可凭 `algorithm: 'zhongzhou'` 断言符合中州派。
- **亮度双字段**：`brightness` 是 3 档粗化，`brightnessRaw` 才是 6 档真值（对齐《斗数全书》14/14）。引用亮度必须用 `brightnessRaw`。
- **真太阳时校正已实现**（`src/time/calibrate.ts`，全系统唯一入口）：
  钟表时间 → 夏令时提示 → 地方平太阳时（经度） → 真太阳时（均时差） → 时辰支 + 换日偏移。
  无经度时 `status=CLOCK_ONLY`、`corrected=false`，**绝不默认宣称已校正**。
  夏令时只提示、不自动减 1 小时（如实标注）。回归测试 `tests/time_calibration.test.ts` 15/15 通过。

## 原典缺失时的行为（重要）

知识库为空时，A 轨四化/亮度口径必须标记 `PENDING_ORIGINAL_VERIFY`，不得凭记忆固化。

```bash
python3 scripts/origin_import.py --scan      # 先看有什么
python3 scripts/origin_import.py --stats     # 空则明确输出 PENDING
python3 scripts/origin_import.py --query "天府化科" --limit 5
```

检索无结果时脚本会主动提示「不得编造原文」——这是设计意图，不要绕过。

自检导入管线时用临时样例文件，验证完**立即删除样例与 sqlite**，避免污染正式知识库。
