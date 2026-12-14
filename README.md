# ZiWei Master

个人紫微斗数研究工具。**唯一排盘主干 + 标准化命盘事实层 + 双轨推演 + 口径隔离。**

本项目仅供个人研究使用，不面向 C 端，不含用户系统、会员、支付或商业前端。

---

## ⚠️ 授权状态 — 尚未确定

**本项目的自身许可证尚未由作者确定。**

在作者明确指定之前：

- 不得视为 MIT / Apache-2.0 / GPL 或任何其他开源许可；
- 默认保留所有权利（All rights reserved）；
- 第三方组件的许可（MIT、CC BY 4.0）**照常有效**，见 `THIRD_PARTY_NOTICES.md`。

---

## 这个项目解决什么问题

紫微斗数排盘工具很多，但普遍存在三个问题：

1. **口径不透明** — 号称"中州派"，但安星、四化、亮度的实际口径无从核实；
2. **断语无依据** — 输出结论但没有可复核的原文定位与推演过程；
3. **数据串味** — 把不同流派、不同数据集的断语混在一起当结论。

本项目的主张是：

> 排盘口径必须可实测，每条结论必须可追溯，冲突必须标记而不是抹平。

---

## 架构（已冻结）

```
Hermes Skill
    │
L0 时间与历法校正          src/time/calibrate.ts（唯一入口）
    │
L1 排盘主引擎              iztro 2.6.5（唯一内核）
    │
L2 标准化命盘事实层        src/facts/build_facts.ts
    │
    ├── A：中州派正式推演  （原典 + 已审核规则 + 受约束推演）
    └── B：v6.0 数据研究   （精确检索 + 相似盘 + 控制变量差分）
    │
L3 口径过滤与规则竞争      src/layer3/caliber_gate.py
    │
L4 独立审核与反证
    │
L5 最终报告                src/report.mjs
```

详见 `ARCHITECTURE.md`。

---

## 快速开始

```bash
# 1. 安装依赖
npm ci

# 2. 排盘（钟表时间 + 经度 → 标准命盘事实 JSON）
npx tsx src/cli.mjs chart --date 2000-06-15 --hour 6 --gender male --longitude 120

# 3. 运行测试
npx tsx tests/time_calibration.test.ts        # 时间校正 15 项
npx tsx tests/sihua_source_evidence.test.ts   # 四化证据（离线模式）
npx tsx src/verify_palaces.ts                 # 命盘结构 12盘×12宫
```

---

## 关键实测结论（非推测，均经测试验证）

### 1. 流派开关不生效

`generateChart()` **不接收** `schoolConfig`。`vendor/renhuai-lib/ziwei/school-config.ts`
中的 10 项流派开关（含 `algorithm: 'zhongzhou'`）**对出盘结果零影响**。

实际口径由 **iztro 内核 + 亮度通道**决定。

> 结论：不可仅凭 `algorithm: 'zhongzhou'` 断言"符合中州派"。

### 2. 亮度有两个字段

| 字段 | 档数 | 用途 |
|---|---|---|
| `brightness` | 3 档（庙/平/陷） | **粗化**，不可用于精度分析 |
| `brightnessRaw` | 6 档 | **真值**，对齐《斗数全书》14/14 |

引用星曜亮度**必须用 `brightnessRaw`**。

### 3. 真太阳时已实现

`src/time/calibrate.ts` 是全系统唯一时间校正入口：

```
钟表时间 → 夏令时提示 → 地方平太阳时（经度） → 真太阳时（均时差）
        → 时辰支 + 换日偏移
```

- 有经度 → `status = 'TRUE_SOLAR'`，`corrected = true`
- 无经度 → `status = 'CLOCK_ONLY'`，`corrected = false`（**绝不默认宣称已校正**）
- 夏令时**只提示不自动减 1 小时**，如实标注

回归测试 `tests/time_calibration.test.ts` **15/15 通过**。

### 4. 闰月 split 实测生效

农历闰月按**月中分界**切分：闰六月 6 日归戌、7 日归亥（实测 6/6=戌、6/7=亥）。

### 5. 四化口径差异（戊、庚、壬三干）

| 天干 | 中州派（原典） | 引擎（iztro） | 状态 |
|---|---|---|---|
| 戊 | 太阳化科 | 太阳化科 | ✅ 一致 |
| 庚 | 天府化科（另有一派辅弼化科） | 太阴化科 | ⚠️ **两说皆不符** |
| 壬 | 天府化科 | 天府化科 | ✅ 一致 |

**庚干化科是最复杂的一项。** 原典第 290 页明确记载：

> 中州派以天府为庚干化科；另有一派主张天府不化科，代之以左辅、右弼，
> 两说「均有历史渊源」，作者认为「亦不妨两说并传」。

因此：

- 「左辅右弼不化科」**不能**作为绝对规则（本应降级为 UNPROVEN，而非 VERIFIED）；
- 「引擎取太阴」不符合上述任何一种说法；
- 该争议状态为 `PENDING_USER_DECISION`，**不得单方面断言引擎错误**。

> 工程处理：四化冲突**只登记不改引擎**。修复须在 L2 事实层建适配层，不动 iztro 底层。

---

## 测试

```bash
# 全部测试
npx tsx tests/time_calibration.test.ts         # 15 项
npx tsx tests/sihua_source_evidence.test.ts    # 双模式，见下
npx tsx src/verify_palaces.ts                  # 12 盘 × 12 宫 = 144 项
npx tsx src/_verify_matrix.ts                  # 10 盘
npx tsx tests/independent_validation.ts        # 独立标准盘（当前无标准盘）
```

### 四化证据测试的双模式

**PUBLIC_OFFLINE_TEST（默认）** — 新机器可直接跑：

```bash
npx tsx tests/sihua_source_evidence.test.ts
```
不依赖私人原典，校验公开数据结构、页码元数据、正文未误提交。
原典正文核验标记 `SKIPPED / NOT_VERIFIED` —— **绝不假装通过**。

**PRIVATE_ORIGINAL_AUDIT** — 需本人本地原典：

```bash
ZIWEI_ORIGINALS_DIR=/你的/原典目录 npx tsx tests/sihua_source_evidence.test.ts
```
重建页码索引后逐条比对原典正文偏移。原典正文不写入日志。

实测结果：离线 **92 PASS / 4 SKIP**，原典审计 **137 PASS / 0 SKIP**。

---

## 数据

### v6.0 数据集（不入库）

`Renhuai123/ziwei-doushu` release `v6.0-all-humanity`，CC BY 4.0，
516,984 盘 / 678,799,992 段解读 / 60 分片。**需自行下载**至 `data/v6/`（已被 .gitignore 排除）。

查询接口：

```bash
python3 scripts/query_v6.py --date 1924-02-05 --hour 0 --gender male --list-sections
```

### 原典（不入库）

王亭之中州派原典**因著作权不随仓库分发**。需自备，通过环境变量指定：

```bash
export ZIWEI_ORIGINALS_DIR=/你的/原典目录
```

仓库只保留**页码定位、星曜名、证据类型等元数据**（`data/sihua_zhongzhou_candidates.json`），
不含原文正文。

---

## 已知限制

1. **无独立标准盘** — iztro 与 renhuai-lib 同源，144 项零差异只证明"封装无损"，
   **不构成独立算法验证**。不得宣称"算法已验证"。
2. **v6 数据集仅接入 1 个分片**（jiazi-00，8,616 盘），其余 59 片未接入。
3. **M3 全量入库需 108.7 GB**，当前磁盘不足，未启动。
4. **庚干化科口径待人工裁定**。
5. **classics/data 已移除** — 上游打包的三部明代典籍摘录未随本副本分发（本项目代码不引用该目录）。

---

## 目录

```
src/          排盘事实层、CLI、报告生成、口径探针
scripts/      v6 入库、查询、页码重建、四化审计
tests/        时间校正、四化证据、独立验证
vendor/       上游部分复用源码（MIT）
third_party/  iztro 2.6.5 + lunar-javascript 1.7.9 完整快照
hermes/       Hermes Skill
data/         口径配置与结构化规则（不含原典正文、不含数据集）
docs/         架构与口径文档
```

---

## 许可证

本项目自身许可**待定**。第三方许可见 `THIRD_PARTY_NOTICES.md`。
