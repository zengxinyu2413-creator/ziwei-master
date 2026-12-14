# ziwei-master

个人紫微斗数智能研究工具。单一排盘主干 + 标准化事实层 + 双轨推演 + 口径隔离。

## 状态

- **ARCHITECTURE_FROZEN**
- M1（最小可用工具）：✅ 完成
- M2（v6.0 单分片在线对照）：✅ 完成
- M3（全量数据研究）：未开始 — 待 60 分片逐步接入
- M4（规则进化与反证）：未开始

## 快速开始

```bash
cd ~/projects/ziwei-master

# 排盘
npx tsx src/cli.mjs chart --date 2000-06-15 --hour 6 --gender male --longitude 120

# 单宫深析
npx tsx src/cli.mjs palace --date 2000-06-15 --hour 6 --gender male --name 财帛

# 大限流年
npx tsx src/cli.mjs fortune --date 2000-06-15 --hour 6 --gender male --age 35

# A/B 轨结构校验 + 口径门控
npx tsx src/cli.mjs compare --date 2000-06-15 --hour 6 --gender male

# 完整证据链报告
npx tsx src/report.mjs 2000-06-15 6 male

# 数据状态
npx tsx src/cli.mjs status
```

`--hour` 为钟表小时 0-23（23 归晚子时）。注意 `scripts/query_v6.py` 的 `--hour` 是时辰支索引 0-11，两者不同。

## 架构

```
src/cli.mjs              命令入口（薄层，不做命理计算）
  ↓
src/facts/build_facts.ts 唯一排盘入口（L1→L2），全系统唯一调用 generateChart 处
  ↓
标准命盘事实 JSON（schema ziwei-master/facts@1.0）
  ├── A 轨：中州派原典推演（Agent 按 skill §7.2 九步）
  └── B 轨：v6.0 数据对照（scripts/query_v6.py）
  ↓
src/layer2/verify_match.py   A/B 结构校验
src/layer3/caliber_gate.py   口径门控（13 项差异）
  ↓
src/report.mjs               L5 证据链报告（Stage A 事实 / Stage B 对照，严格后置）
```

## 唯一排盘主干

| 项 | 值 |
|---|---|
| 内核 | iztro 2.6.5 |
| 封装层 | renhuai-lib（vendor，已修正 timeIndex 缺陷） |
| 固定 commit | `5f124e8` |
| 口径 ID | `renhuai-mainline-v3.1` |

**关键修正**：`vendor/renhuai-lib/ziwei/algorithm.ts` 原版把 `hour`（0=子）直接透传给 iztro `bySolar`，导致全盘时辰偏移一位。iztro 的 `timeIndex` 是 13 档语义（0=早子 00-01、1=丑、…、11=亥、12=晚子 23-24），正确映射为 `timeIndex = hour + 1`，晚子 = 12。**不要回滚此修正。**

## 数据

| 项 | 值 |
|---|---|
| 数据集 | Renhuai123/ziwei-doushu `v6.0-all-humanity` |
| 分片 | 60 个（按甲子） |
| 已接入 | jiazi-00-jiazi（8,616 盘） |
| 存储 | SQLite + 单盘 zstd BLOB |

实测（jiazi-00，8,616 盘）：

- 原始 28,477 MB → zstd L6 1,135 MB，**25.08x**
- 平均单盘 134.9 KB
- SQLite 主键查询 0.29 ms；zstd 解压 1.52 ms；**端到端 1.81 ms**
- 入库速率约 1,330 盘/分钟（390 s / 8,616 条）

压缩级别对比（1,000 盘样本）：L3 与 L6 体积差异 < 1%，L6 解压更快，故定案 L6。

## 口径隔离

`data/caliber_profile.json` 登记 13 项 A/B 轨差异。核心：

| 项目 | A 轨中州派 | B 轨 v6/天纪 | 影响 |
|---|---|---|---|
| 庚干科 | 天府科 | 太阴科 | 庚年生人四化断语 CONFLICT |
| 壬干 | 天梁禄紫微权天府科武曲忌 | 同 | MATCH |
| 星曜亮度 | 中州派 5 档 | 斗数全书 7 档 | PARTIAL_MATCH |
| 真太阳时 | 经度+均时差+夏令时 | 未明示 | UNKNOWN |

**规则**：CONFLICT / UNKNOWN 段落禁止进入正式结论。MATCH 不代表已通过原典核验。

## 原典知识库

FTS5 全文索引，保留来源/哈希/章节/精确定位。

```bash
python3 scripts/origin_import.py --scan
python3 scripts/origin_import.py --import <file> --title "书名" --author "王亭之"
python3 scripts/origin_import.py --query "天府化科" --limit 5
python3 scripts/origin_import.py --stats
```

> 当前知识库为空。待用户提供王亭之中州派原典（txt/md）后导入。在此之前 A 轨四化/亮度口径标记 `PENDING_ORIGINAL_VERIFY`。

## 已知缺陷与未验证事项

1. **A 轨四化口径未终验** — 待原典导入后逐条核对戊/庚/壬干。
2. **无独立标准盘** — iztro 与 renhuai 同源，12 盘 × 12 宫 144 项零差异只证明「封装无损」，不构成独立算法验证。
3. **v6 无结构化本命四化字段** — 只能从 natal 文本反查，状态恒为 UNKNOWN。
4. **v6 仅 1/60 分片** — `NOT_INGESTED` 时 CLI 明确报缺哪个分片，不假装有数据。
5. **真太阳时未启用** — 经度参数已预留，均时差与夏令时校正未实现。
6. **A 轨大限 12 段 vs B 轨 10 段** — 设计差异，非缺陷（B 轨数据集只收 10 段）。

## 依赖与许可

| 组件 | 版本 | 许可 | 用途 |
|---|---|---|---|
| iztro | 2.6.5 | MIT | 唯一排盘内核 |
| renhuai-lib | `5f124e8` | 见 vendor LICENSE | 封装层参考（vendor） |
| lunar-javascript | — | MIT | 农历转换（iztro 依赖） |

原始数据集 `v6.0-all-humanity` 许可见 `DATASET-LICENSE`。数据集仅作研究参考，**不得作为真实人生事实或预测准确性的证明**。
