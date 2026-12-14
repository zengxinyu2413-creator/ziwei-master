# THIRD PARTY NOTICES — ZiWei Master

本项目自身许可证**尚未确定**（见 README「授权状态」）。以下列出本项目实际使用或
已快照保存的第三方资产及其各自许可。第三方许可独立于本项目授权，不受本项目
许可证状态影响。

---

## 一、排盘核心引擎

### iztro 2.6.5 — 唯一正式排盘主干

| 项目 | 内容 |
|---|---|
| 名称 | iztro |
| 版本 | 2.6.5（`package-lock.json` 锁定） |
| 上游 | https://github.com/SylarLong/iztro |
| 分发 | https://registry.npmjs.org/iztro/-/iztro-2.6.5.tgz |
| 完整性 | `sha512-mObboktSBInBv68+dr6R46cyMUXlYKp9C...`（见 package-lock.json 全文） |
| 许可证 | MIT |
| 快照位置 | `third_party/iztro/`（含原始 LICENSE） |
| 使用方式 | 唯一的安星、四化、运限计算内核 |

本项目对 iztro 的用法：调用其 `astro.bySolar()` / `byLunar()` 生成星盘，
不修改其源码。所有口径差异（如庚干化科）在本项目 L2 事实层标注，不回改引擎。

### lunar-javascript 1.7.9 — 农历转换

| 项目 | 内容 |
|---|---|
| 名称 | lunar-javascript |
| 版本 | 1.7.9（`package.json` 声明 `^1.7.3`，lock 解析至 1.7.9） |
| 上游 | https://github.com/6tail/lunar-javascript |
| 分发 | https://registry.npmjs.org/lunar-javascript/-/lunar-javascript-1.7.9.tgz |
| 完整性 | `sha512-WAD1fC0ksKXcdf69gNQwyLPacYP5XFZMv...`（见 package-lock.json 全文） |
| 许可证 | MIT |
| 快照位置 | `third_party/lunar-javascript/`（含原始 LICENSE） |
| 使用方式 | 公历/农历互转、闰月判定、干支纪年 |

---

## 二、vendor/ 目录（部分复用源码）

### Renhuai123/ziwei-doushu — 时间校正与辅助模块

| 项目 | 内容 |
|---|---|
| 上游 | https://github.com/Renhuai123/ziwei-doushu |
| 固定 commit | 见 `vendor/RENHUAI-COMMIT.txt` |
| 许可证 | MIT（全文见 `vendor/RENHUAI-LICENSE`） |
| 快照位置 | `vendor/renhuai-lib/` |

**实际被本项目使用的模块：**

- `ziwei/true-solar-time.ts` — 真太阳时计算（本项目时间校正链的算法参考）
- `ziwei/clock-adjust.ts` — 钟表时间调整
- `ziwei/dst-cn.ts` — 中国历史夏令时表
- `ziwei/cities.ts` — 城市经纬度表
- `ziwei/lunar-solar.ts` — 农历公历换算
- `ziwei/algorithm.ts`、`constants.ts`、`types.ts` — 类型与常量参考

**未被本项目引用但随上游一同保留的模块：**
`seo/`、`site.ts`、`patterns*.ts`、`heming-knowledge.ts`、`famous.ts`、
`shier-shen.ts`、`yunxian-context.ts`、`db-analysis.ts`、`share.ts`、
`school-config.ts`、`school-data.ts`、`school-tables.generated.ts`。

### 已从公开副本移除：`vendor/renhuai-lib/nihai/`

| 项 | 内容 |
|---|---|
| 上游路径 | `Renhuai123/ziwei-doushu` → `vendor/renhuai-lib/nihai/` |
| 移除文件 | `diji.ts`、`index.ts`、`renji.ts`、`tianji.ts`、`types.ts`（共 5 个） |
| 内容性质 | 倪海厦《天纪》体系笔记，非中州派理论 |
| 移除原因 | 该材料为**非商业授权**内容，不满足公开发布条件 |
| 依赖核查 | 已二次确认：静态 import / 动态加载 / 运行依赖**均为 0**；`vendor/renhuai-lib/` 根索引不导出该目录；排盘主干仅依赖 `ziwei/` 下模块 |
| 影响面 | 排盘引擎、时间校正、四化规则、回归测试**均不受影响** |
| 本地留存 | 原始私人项目 `~/projects/ziwei-master` 中该目录**完整保留**，仅公开副本移除 |

> 本项目不因移除该目录而改变对上游其余模块的许可证义务。

> 说明：`school-config.ts` 中的流派开关经本项目实测**对 `generateChart()`
> 不生效**（详见 `docs/CALIBER.md`），故本项目不依赖该配置层。

### ⚠️ 与本项目公开副本的差异：classics/data

上游 `vendor/renhuai-lib/classics/data/` 打包了三部明代公版典籍的摘录：

| 典籍 | 上游收录字数 | 全本字数 |
|---|---|---|
| 《骨髓赋》 | 约 1,505 汉字 | 约 1,500 字（即全文） |
| 《紫微斗数全集》 | 约 1,626 汉字 | 约 8 万字 |
| 《紫微斗数全书》 | 约 982 汉字 | 约 10 万字 |

**本公开副本已移除该目录**，原因：

1. 本项目排盘与分析代码**完全不引用** `classics/`，移除不影响任何功能（已验证无 import）；
2. 避免在公开仓库承载未经逐字溯源的典籍正文，即使典籍本身属公版。

`classics/index.ts` 已改为空数据占位实现，API 签名保持不变。
如需古籍检索功能，请自行从上游取得 `data/` 目录放回原处。

---

## 三、数据集（不在本仓库，需单独下载）

### Renhuai123 v6.0-all-humanity

| 项目 | 内容 |
|---|---|
| 来源 | https://github.com/Renhuai123/ziwei-doushu/releases/tag/v6.0-all-humanity |
| 规模 | 516,984 张唯一命盘 / 678,799,992 段解读 / 60 个甲子分片 |
| 许可 | CC BY 4.0（全文见 `vendor/RENHUAI-DATASET-LICENSE`） |
| 存放 | **不入库**。本地置于 `data/v6/`（已被 .gitignore 排除） |

CC BY 4.0 属**数据**许可，与上述**程序代码**的 MIT 许可分别管理，不可混用。

若在研究中引用或再分发该数据集的任何部分，须依 CC BY 4.0 署名原作者。

---

## 四、未采用的候选引擎

以下项目经审计后**未采用**，不构成本项目依赖，也不作为运行前提：

- `Moon-Haze/purplestar-astrology` — 未采用（本项目需要单引擎，iztro 已覆盖排盘需求）

如需引用，请自行核对上游许可证。

---

## 五、本项目自身

本项目自身许可证**尚未由作者确定**。在作者明确指定前：

- 不得视为 MIT / Apache-2.0 / GPL 或任何其他开源许可；
- 第三方许可（MIT、CC BY 4.0）照常有效，不受本项目授权状态影响；
- `data/` 下的结构化规则文件为本项目原创，随本项目授权状态处理。
