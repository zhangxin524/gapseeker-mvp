# 测试报告

> 由 Test 角色独立填写；Dev 不得修改本文件。仅在代码开发阶段使用。

- 对应版本：
- 测试时间：
- 执行人：Test（独立 Agent）

## 用例与结果

| 用例 | 命令 | 实际输出摘要 | 结果 |
| -- | -- | ------ | -- |

## 结论

- [ ] 全部通过 → 提交 Accept 验收
- [ ] 存在失败 → 退回 Dev 修复并升版本号  

---

# 第 1 轮 MVP 测试记录（2026-11-29）

> 测试对象：GapSeeker MVP v0.1（`E:\Claude\Code\PRE\mvp\`，Dev 于 2026-11-29 15:42 交付）。
> 测试角色：Test（独立上下文 Agent）。本轮**未修改** `mvp/` 下任何实现代码，未修改 PRD 验收标准，未替 Dev 解释失败。
> 记录方式：按任务要求在文末追加；本文件原有内容保留，未删除、未覆盖。

## 1. 环境基线

| 项 | 实测值 |
| --- | --- |
| 测试日期时间 | 2026-11-29 15:43:24 — 15:51:00（服务启动至停止） |
| 操作系统 | Windows 11 Home China 10.0.26300 |
| Node.js | v22.23.4 |
| Python | 3.12.0（`F:\Python3.12`） |
| PDF 库 | PyMuPDF 2.0 / MuPDF 1.28.5（`import pymupdf`） |
| 服务入口 | `node E:\Claude\Code\PRE\mvp\server.js` |
| 监听 | `127.0.0.1:8230`（测试期间占用 PID 36684，重启后 PID 36704） |
| 分析模式 | **离线模式**（`mode=offline`，`model=offline-heuristic`；未找到 DeepSeek 密钥，未使用外部网络） |
| 数据文件 | `E:\Claude\Code\PRE\mvp\data\projects.json`（测试后 204,994 bytes） |
| 外部网络 | 未使用；全部请求走 `http://localhost:8230` |
| 测试后保留项目 | T1-示例30篇（30 篇，12 缺口/4 选题）、T2-重启持久化（30 篇，12/4）、T3-无信号中性摘要（3 篇，0/0）、T4-导入容错（11 篇，未分析） |

测试数据构成：

- **T1 / T2**：`POST /api/demo/fill` 内置示例集 30 篇（20 英文 + 10 中文；含 1 篇扫描版、1 篇解析失败；可参与分析 28 篇）。
- **T3**：自拟 3 篇「无缺口信号」中性摘要（纯方法/数据流程描述，不含「然而/缺乏/尚未/future work/remains open」等信号词）。
- **T4**：坏文件与编码样例——损坏 PDF、空白 1 页 PDF、加密 PDF、501 页 PDF、含坏行的 RIS、UTF-8 BOM RIS、GBK RIS、正常文字 PDF、题录/DOI、重复标题/重复 DOI。

## 2. 用例 ↔ 验收条目映射

| 用例号 | 验收条目 | 测试内容 | 本轮结论 |
| --- | --- | --- | --- |
| C01 | PRD §5#1 | 30 篇示例集 → 离线分析 → 缺口数量/证据/核验/主题重复 | PASS |
| C02 | PRD §5#2 | 选题数量、gapId、8 维值域、evi、refs | PASS |
| C03 | PRD §5#4 | `export.md` 与 report 的 Top3 缺口/选题/参考文献/证据/评估比对 | PASS（含 D-01 存疑观察） |
| C04 | PRD §5#5 | 创建→分析完成→停止并重启服务→项目与报告一致性 | PASS（续跑部分见 D-03） |
| C05 | PRD §5#6 | 抽样证据摘录精确子串、paperId 存在性（含中英混合） | PASS |
| C06 | PRD §5#7① | 3 篇无缺口信号中性摘要 → gaps=0 且返回原因（E10） | PASS |
| C07 | PRD §5#7② | 无证据缺口检查、存疑标记、导出 GB/T 7714 + 证据附录 | PASS |
| C08 | PRD §5#8 | 损坏/空白/加密/超页 PDF、坏行 RIS、BOM/GBK、四入口、去重提示 | PASS |
| C09 | PRD §5#14 | 30 篇离线分析 analyze→done wall 时间 | PASS |
| C10 | PRD §5#15 | 界面文案中文静态抽查、英文文献输出中文、中英混用 | PASS |
| C11 | PRD §5#16 | 隐私告知文案 + checkbox + 导入前禁用逻辑（代码级） | PASS（静态） |
| C12 | PRD §5#17 | 项目创建/列表/删除、删除二次确认、去重提示（代码级/API） | PASS（U 缺项见 D-02） |

## 3. 用例执行记录

### C01 缺口产出（PRD §5#1）— PASS

- **步骤**：用 `POST /api/demo/fill` 建 T1 项目并填充 30 篇 → `POST /api/projects/T1-示例30篇/analyze`（`model=offline`）→ 轮询 `GET .../status` 至 `done` → `GET .../report` 统计。
- **关键命令**：
  - `POST /api/demo/fill` body `{"name":"T1-示例30篇"}`
  - `POST /api/projects/T1-示例30篇/analyze` body `{"clarify":{"q1":"","q2":"","q3":""},"model":"offline"}`
  - `GET /api/projects/T1-示例30篇/status`
  - `GET /api/projects/T1-示例30篇/report`
- **实际输出摘要**：
  - fill：HTTP 201；`total=30`；`added=30`；`ok=28`；`scanned=1`；`failed=1`；`duplicate=0`。
  - analyze：HTTP 202，`taskId=task_e92d718d0dbe`；状态 `done`，`stage=完成`，`progress=100`，detail=`完成：12 条缺口 / 4 个选题`。
  - report：`gaps=12`（≥10）；`topics=4`；`papers=30`；`analyzedPapers=28`；`skippedPapers=2`；`signalsTotal=58`；`evidenceTotal=28`；`invalidEvidence=0`；`droppedGaps=0`。
  - 每条缺口 evidence 数：min=2，max=3；**无任何缺口 evidence 为空**。
  - 28/28 evidence 的 `verified=true`；28/28 的 `paperId` 均存在于项目文献列表；28/28 摘录均精确出现在对应 `paper.fullText`。
  - 12 条缺口标题互不相同：`distinctTitles=12`，完全重复 0 组，重复率 **0%**（≤20%）；两两标题最大相似度 0.1778（远低于 0.9）。
- **结论**：PASS。缺口数量、逐条证据、100% 出处、全部核验、主题重复率均达标。
- **未覆盖**：PRD #1 的「金标集人工评级 ≥3/5」本轮无法执行——未提供金标集；且本轮为离线启发式分析，非 LLM 质量验证。

### C02 选题产出（PRD §5#2）— PASS

- **步骤**：读取 C01 report 的 `topics`，逐项核对 `gapId`、`dims`、`evi`、`refs` 与均分。
- **关键命令**：`GET /api/projects/T1-示例30篇/report`；本地解析 `topics`。
- **实际输出摘要**：
  - 选题数 **4**（≥3）。
  - t1：`gapId=g1`（存在）；`dims=4,5,5,4,3,4,3,3`；均分 3.9；evi 8 条；refs 3 篇。
  - t2：`gapId=g2`；`dims=4,5,5,4,3,4,3,3`；均分 3.9；evi 8；refs 3。
  - t3：`gapId=g3`；`dims=3,5,5,3,4,2,2,3`；均分 3.4；evi 8；refs 3。
  - t4：`gapId=g4`；`dims=4,3,4,4,5,4,3,3`；均分 3.8；evi 8；refs 3。
  - 全部 4 个选题：dims 长度=8、每个值为 1–5 整数、gapId 均能在 gaps 中找到、evi 8 条均非空、refs 均非空且均为项目内真实 paperId、total 与 dims 算术平均一致。
- **结论**：PASS（字段级）。质量观察见 D-04：evi 为模板化依据，部分维度未给出逐维原文证据锚。

### C03 导出一致（PRD §5#4）— PASS（含 1 项存疑观察）

- **步骤**：`GET /api/projects/T1-示例30篇/export.md` → 与 C01 report 逐字段比对（Top3 缺口、选题、参考文献、证据摘录、8 维评估表、五段式、中文可读性）。
- **关键命令**：`GET /api/projects/T1-示例30篇/export.md`。
- **实际输出摘要**：
  - HTTP 200；`Content-Type: text/markdown; charset=utf-8`；长度 21,043 字符。
  - 首行 `# GapSeeker 分析报告：T1-示例30篇`，与 report 项目名一致。
  - 五段式齐全：`## 一、选题概述`、`## 二、研究缺口与依据`、`## 三、可行性/创新性分析`、`## 四、支撑文献述评`、`## 五、参考文献表与证据附录`；含 `### 5.1 参考文献（GB/T 7714 简化格式）`、`### 5.2 证据附录（结论 ↔ 原文精确子串）`。
  - Top3 缺口标题：3/3 出现；**12/12** 条缺口标题全部出现。
  - Top3 选题标题：3/3 出现；**report 共有 4 个选题，第 4 个 t4 未出现在导出中**（见 D-01）。
  - 证据摘录：**28/28** 与 report 中 evidence.excerpt 一致（按导出 `mdInline` 规则归一化后逐条 `Contains` 校验）。
  - 参考文献：导出 5.1 共 **28** 条 `[n]` 条目；report 中缺口证据 + 选题 refs 去重后共 **28** 篇；28/28 文献标题均出现在参考文献区，GB/T 7714 简化格式样式正确（例：`[1] P. Silva. Online updating of load forecasting models under concept drift[J]. Applied Energy, 2022.`）。
  - 评估表：导出 Top3 选题的 8 维名称与分值行均匹配，3/3 选题均 `8/8` 行命中。
  - 中文内容显示正常，无乱码；离线模式成本 `$0.0000` 与 report 一致。
- **结论**：PASS（按本轮指定的 Top3 缺口/选题、参考文献、证据摘录抽查口径）。**存疑 D-01**：网页 report 展示 4 个选题，导出按实现设计仅含 Top3 候选（导出首段明确写「以下导出 Top 3 候选选题」）；若 Accept 按「网页全部选题一致」严格解释 #4，则存在第 4 个选题缺失的不一致风险。
- **未覆盖**：MVP 仅实现 Markdown 下载与剪贴板复制（均走同一 `export.md`）；Word/PDF 四方式导出属 MVP 范围外，未测。剪贴板路径为静态代码核对（app.js `copyMarkdown` 拉取同一 export.md），未做浏览器剪贴板实测。

### C04 项目历史与重启（PRD §5#5）— PASS（续跑部分见 D-03）

- **步骤**：`POST /api/demo/fill` 建 T2 → 离线分析至 done → 保存 report → 停止 node 进程 → 重新启动 `node mvp/server.js` → 检查项目列表与 T2 report，前后逐字节比对。
- **关键命令**：
  - `POST /api/demo/fill {"name":"T2-重启持久化"}`
  - `POST /api/projects/T2-重启持久化/analyze {"model":"offline"}`
  - `Stop-Process -Id 36684`；重新 `Start-Process node E:\Claude\Code\PRE\mvp\server.js`
  - `GET /api/projects`；`GET /api/projects/T2-重启持久化/report`
- **实际输出摘要**：
  - T2 填充 30 篇（ok 28 / scanned 1 / failed 1），分析完成 `12 条缺口 / 4 个选题`。
  - 重启后项目列表：T1、T2 均在；T2 `papers=30`、`status=done`、`gaps=12`、`topics=4`。
  - T2 report 重启前 48,865 bytes、重启后 48,865 bytes；SHA-256 前后均为 `C066FD134A2DFA436E19C96A2ADA53C0C84D339479A8919D34F8F8817FEFD292`，**逐字节一致**；gaps/topics/conclusion 文本均一致；`updatedAt` 保持 `2026-11-29T07:45:17.978Z`。
- **结论**：PASS（持久化、重启可读、结果一致）。
- **存疑 D-03**：PRD #5 还包含「分析中断→续跑→最终结果一致」。本轮未实测中断续跑；代码显示重启时 `storage.recoverInterrupted()` 会把 `running` 分析标记为 `failed`（storage.js:137-149、server.js:1239），**不支持自动续跑**。06 开发计划未把续跑列入 MVP 子范围，请 Accept 结合范围判定。

### C05 可追溯性（PRD §5#6）— PASS

- **步骤**：从 C01 report 取全部 28 条 evidence；对每条用 `paperId` 查 `mvp/data/projects.json` 中的 `paper.fullText`，做精确子串 `Contains`；另抽样 10 条（7 英文 + 3 中文）打印明细。
- **关键命令**：读取 `GET /api/projects/T1-示例30篇/report` 与 `mvp/data/projects.json`；PowerShell 精确字符串比对。
- **实际输出摘要**：
  - 全量：`checkedEvidence=28`，`missingPaperIds=0`，`excerptNotInFullText=0`，`contextNotContainingExcerpt=0`。
  - 抽样英文（部分）：`p_85fcdb741dfc` 摘录 128 字、`p_b0d604ccc998` 130 字、`p_3d92e1db2b1d` 139 字，均 `excerptInFullText=True`，page=1、chunk=2。
  - 抽样中文：`p_f7c01f084eb1`《数据驱动的新能源功率预测模型在线更新研究》、`p_008914d46b02`《基于迁移学习的小样本电力设备缺陷检测》、`p_7a5afc2d931d`《小样本条件下新能源功率预测的可靠性评估》，均 `excerptInFullText=True`，page=1、chunk=1。
  - 28/28 `verified=true`；evidence 的 paperId 全部存在于项目文献列表。
- **结论**：PASS。中英混合场景下摘录均可精确回查，出处 100% 在文献集内。
- **说明**：证据视图「查看原文分块」按钮及 context 高亮为代码级核对（app.js `showEvidence`）；未做浏览器点击实测。

### C06 证据门禁 — 空结果（PRD §5#7①）— PASS

- **步骤**：API 创建 T3 → 粘贴 3 段自拟中性摘要（纯方法/数据描述，无缺口信号词）→ 离线分析 → 检查 gaps/topics/signals/emptyReason。
- **关键命令**：
  - `POST /api/projects {"name":"T3-无信号中性摘要"}`
  - `POST /api/projects/T3-无信号中性摘要/papers {"type":"abstract","text":"<3 段中性摘要>"}`
  - `POST .../analyze {"model":"offline"}`；`GET .../report`
- **实际输出摘要**：
  - 摘要导入：3 篇全部 `added`，`sourceType=abstract`，标题分别为「本文介绍一种配电网状态估计流程」「本文讨论电力负荷数据的清洗步骤」「本文描述一种变压器温度监测装置」。
  - 分析完成：`gaps=0`、`topics=0`、`signalsTotal=0`、`analyzedPapers=3`、`empty=true`。
  - `emptyReason`：`这批文献（可参与分析 3 篇，共 3 篇）中未找到 ≥2 篇独立文献共同指向的候选缺口，可能是主题过于分散或文献量不足。下一步：补充 20–30 篇同方向文献，或放宽澄清问题中的排除范围后重跑。`
  - 结论文本：`【Top 3 研究缺口】（无达到证据门槛的缺口）`、`【Top 3 选题】（无选题）`，并保留分析模式说明。
- **结论**：PASS。0 缺口场景不输出结论，返回原因 + 下一步建议（E10 空结果行为；文案未显式写「E10」编号，但行为符合）。

### C07 证据门禁 — 无证据不输出/存疑/附录（PRD §5#7②）— PASS

- **步骤**：检查 C01 report 全部缺口 evidence；核对「存疑」判定规则；检查导出是否含 GB/T 7714 参考文献表与证据附录。
- **关键命令**：解析 `GET .../report` 与 `GET .../export.md`。
- **实际输出摘要**：
  - `gapsWithEmptyEvidence=0`；28/28 evidence `verified=true`。
  - 存疑规则（support<3 或全部为「弱」→ `doubt=true`）与实际标记：**0 处不一致**；g5–g12 共 **8** 条 `doubt=true`（support=2），g1–g4 support=3 且非全弱，`doubt=false`。
  - 导出含 `GB/T 7714` 字样与「证据附录」章节；无「无缺口证据」占位。
  - E9 失效证据：本轮 `invalidEvidence=0`，未构造「子串找不到」的失效场景（代码路径存在，见 gap.js verifyEvidence）。
- **结论**：PASS（本轮数据下无空证据缺口、存疑标记正确、导出附录齐全）。
- **未覆盖**：未构造 E9 失效证据场景；未构造对话写回无锚点拒绝场景（对话属二期 F-06，MVP 范围外）。

### C08 导入容错（PRD §5#8）— PASS

- **步骤**：在 T4 项目逐项导入坏文件/编码样例/正常样例，核对 `parseStatus`、错误码、文案「下一步」、坏行报告与好行导入。
- **关键命令**：`POST /api/projects/T4-导入容错/papers`，body 分别使用 `type=pdf` + base64、`type=bib` + `contentBase64`、`type=meta`、`type=abstract`。
- **实际输出摘要（逐子用例）**：

| 子用例 | 输入 | 实际输出 | 结果 |
| --- | --- | --- | --- |
| C08-1 损坏 PDF | 3,500 字节非 PDF 内容的 base64，文件名 `corrupt.pdf` | `parseStatus=failed`；`error.code=E3`；文案 `PDF 解析失败（文件可能损坏或编码异常）。下一步：跳过该篇，改用摘要/题录导入。`；含「下一步」 | PASS |
| C08-2 空白 PDF（扫描版） | PyMuPDF 生成 1 页空白 PDF（518 bytes） | `parseStatus=scanned`；`error.code=E1`；`pageCount=1`；文案 `未检测到可提取的文字（可能是扫描版/图片型 PDF）。下一步：改用「摘要段落粘贴」导入，或换一份带文字层的 PDF。` | PASS |
| C08-3 加密 PDF | PyMuPDF AES-256 加密，user_pw=user | `parseStatus=failed`；`error.code=E2`；文案 `PDF 已加密，无法读取内容。下一步：解锁后重新上传，或跳过该篇改用摘要/题录导入。` | PASS |
| C08-4 超页 PDF | PyMuPDF 生成 501 页 PDF | `parseStatus=big`；`error.code=E4`；`pageCount=501`；文案 `PDF 共 501 页，超过 500 页上限，已停止解析。下一步：改用摘要/题录导入，或拆分后再试。` | PASS |
| C08-5 正常文字 PDF | PyMuPDF 写入英文文本的 1 页 PDF | `parseStatus=ok`；`hasText=true`；`textLength=105`；`pageCount=1`；message=`PDF 解析成功，已导入` | PASS |
| C08-6 含坏行 RIS | 2 条完整 RIS 记录 + 1 行无标签坏行 | `format=ris`、`encoding=utf-8`、`records=2`、`badLines=1`；summary `added=2,bad=1`；坏行结果 `第 8 行`，原因 `无法识别的行（缺少 TI  -  等字段标签）`，附原文片段；2 条好行均入库 | PASS |
| C08-7 UTF-8 BOM RIS | BOM(EF BB BF)+1 条 RIS | `parser.bom=true`、`encoding=utf-8`、`records=1`、`added=1` | PASS |
| C08-8 GBK RIS | GBK(CP936) 编码 1 条 RIS | `encoding=gbk`、`records=1`、`added=1`（任务允许跳过，实际构造成功并验证） | PASS |
| C08-9 四入口 | PDF（上述）、摘要（C06 3 篇）、引文文件（RIS）、题录/DOI | 题录：`added=2`（1 条普通题录 + 1 条 DOI，DOI 注明 `未联网解析 DOI（CrossRef 属二期）`）；四类入口均有成功样例 | PASS |
| C08-10 去重提示 | 重复标题摘要；不同标题但相同 DOI 的题录 | 重复标题：`duplicate=1`，`reason=标题相似度 1.00`，提示匹配已有文献；重复 DOI：`duplicate=1`，`reason=DOI 相同` | PASS |

- **T4 最终状态**：11 篇（`pdf=5`：failed 2 / scanned 1 / big 1 / ok 1；`bib=4`；`meta=2`），失败/扫描/超大文献均保留在清单且未阻断其余导入。
- **结论**：PASS。E1/E2/E3/E4 文案均含「下一步」；E5 坏行结果为 `坏行已跳过：无法识别的行（缺少 TI  -  等字段标签）。原文片段：…`，**未含「下一步」字样**（PRD #8 仅要求坏行跳过并报告；#9 报错人话化属二期，故本轮不计 FAIL，作为低严重度观察）；坏行跳过后好行仍导入，BOM/GBK 探测正确。
- **未覆盖**：>50MB 字节上限的 E4 未构造（仅验证 500 页数上限）；BibTeX/CSV/EndNote 其他引文格式未逐一实测（本轮以 RIS 验证入口）；「字段映射预览」未见独立预览界面，仅返回 format/encoding/bom/recordCount/badLines 与逐条导入结果。

### C09 性能（PRD §5#14）— PASS

- **步骤**：对 T1 30 篇示例集发起离线分析，记录 analyze 请求前至 status `done` 的 wall 时间；另记录服务端 `stats.durationMs` 与 T2 复跑时间。
- **关键命令**：`POST .../analyze {"model":"offline"}`；每 400–500ms 轮询 `GET .../status`。
- **实际输出摘要**：
  - T1：客户端 wall **2,631 ms**（轮询间隔 500ms，含 PowerShell HTTP 开销）；服务端 `stats.durationMs=23 ms`；结果 12 缺口/4 选题。
  - T2（同一示例集另一次离线分析，重启前执行）：客户端 wall **446 ms**（轮询间隔 400ms）；结果 12/4。
  - 门限：30 篇 ≤30 分钟（PRD §5#14），实测远低于门限。
- **结论**：PASS（离线模式）。**未覆盖**：100 篇 ≤90 分钟、LLM 模式（单篇 120s 超时/重试）未测；本轮无真实密钥与外部网络。

### C10 中文界面与中文输出（PRD §5#15）— PASS

- **步骤**：静态检查 `mvp/public/index.html` 与 `app.js` 的用户可见文案；检查中英混合项目分析输出语言。
- **关键命令**：读取/检索 `E:\Claude\Code\PRE\mvp\public\index.html`、`app.js`。
- **抽查的 10 处界面文案（文件:行）**：

| # | 位置 | 文案 |
| --- | --- | --- |
| 1 | index.html:6 | `GapSeeker · 文献缺口与选题` |
| 2 | index.html:12 | `从文献里找到能写的研究选题` |
| 3 | index.html:26 | `导入 30–100 篇中英文献 → 证据抽取 → 研究缺口 → 带证据的选题建议 → 导出 Markdown。` |
| 4 | index.html:29 | `新建项目` |
| 5 | index.html:49 | `确认隐私告知 → 查看逐篇解析状态，失败可跳过。` |
| 6 | index.html:62 | `隐私告知：分析时文献全文将发送给大模型处理（LLM 模式）；离线模式仅在本机处理。请确认后再导入。` |
| 7 | index.html:117 | `填充示例文献集（30 篇，含 1 扫描版 / 1 失败）` |
| 8 | index.html:129 | `1. 研究方向` / placeholder `如：电力系统韧性评估、AI 在配电网中的应用` |
| 9 | index.html:193 | `本次分析没有产出可发布的结论` |
| 10 | app.js:70 | `无法连接本机服务（localhost:8230）。下一步：确认已运行 node mvp/server.js，然后刷新页面。` |
| 11 | app.js:197 | `二次确认：此操作不可恢复。请点击下方「确认删除」。` |
| 12 | app.js:385 | `新增 ${added} 篇；重复跳过 ${duplicate} 篇；坏行/跳过 ${bad} 行。` |

  - 静态扫描 `index.html` 的英文文本节点仅 1 处：品牌名 `GapSeeker`；其余为 PDF/Markdown/BibTeX/RIS/EndNote/CSV/DOI/LLM/DeepSeek/AI 等技术缩写，均嵌于中文句子。
  - app.js 的纯英文字符串均为代码标识/CSS 类/协议值（如 `GET`、`application/json`），非用户可见文案。
  - 混合项目：T1 共 20 英文 + 10 中文文献，分析后 12 条缺口标题、4 个选题标题、缺口分类、8 维名称全部为中文；英文文献的证据摘录保留英文原文（可追溯性要求，非界面文案）。
- **结论**：PASS（静态抽查范围内界面文案全中文；英文文献分析输出中文；中英混用正常）。
- **未覆盖**：浏览器逐页视觉走查、双语术语样例正确性（无样例）未测。

### C11 隐私告知（PRD §5#16）— PASS（代码级静态证据）

- **步骤**：静态检查导入页隐私文案、checkbox 与导入前禁用/拦截逻辑。
- **关键证据**：
  - `index.html:62` 含隐私告知：`分析时文献全文将发送给大模型处理（LLM 模式）；离线模式仅在本机处理。请确认后再导入。`（含 PRD 要求短语「文献全文将发送给大模型处理」）。
  - `index.html:65-66`：`<input type="checkbox" id="privacyCk">` + `我已阅读并同意将文献内容发送给大模型处理`。
  - `app.js:287-296` `applyPrivacy()`：未勾选时禁用 `pdfFiles/btnUploadPdf/metaText/btnAddMeta/absText/absTitle/btnAddAbs/bibFile/btnUploadBib/btnDemoFill/btnToSetup` 共 11 个控件（含「下一步：分析设置」）。
  - `app.js:300-301`：每次进入导入页 `privacyCk.checked=false` 并重新应用禁用。
  - `app.js:418-419`（PDF 上传）、`453`（题录）、`478`（摘要）、`504`（引文文件）、`530-531`（示例集）均在未勾选时拒绝并提示 `请先勾选隐私告知确认`。
- **结论**：PASS（静态代码证据齐全：文案 + checkbox + 导入控件禁用 + 各入口二次拦截）。
- **未覆盖**：未做浏览器实际点击拦截测试；API 层无隐私门禁（直接调用 API 可导入），但 PRD 要求的是导入页用户确认，属 UI 层约束。

### C12 项目管理（PRD §5#17）— PASS（U 缺项见 D-02）

- **步骤**：API 创建/重复创建/列表/删除/删除后再取；静态检查删除二次确认；补充验证标题相似度与 DOI 去重。
- **关键命令**：
  - `POST /api/projects {"name":"T5-CRUD临时"}` → `POST` 同名 → `GET /api/projects` → `DELETE /api/projects/T5-CRUD临时` → `GET .../papers`
  - `PUT /api/projects/T4-导入容错 {"name":"T4-重命名"}`（用于确认 Update 是否存在）
- **实际输出摘要**：
  - 创建：HTTP 201，项目名正确。
  - 同名重复创建：HTTP **409**（PowerShell 抛出 Conflict；响应体未单独捕获，服务端同名文案见 storage.js:69：`同名项目已存在。下一步：换一个项目名称，或从项目列表打开已有项目。`）。
  - 列表：创建后包含 T5，项目数 5；删除后不再包含，项目数 4。
  - 删除：HTTP 200，`{"ok":true,"message":"已删除项目「T5-CRUD临时」及其文献与分析结果。"}`。
  - 删除后访问：HTTP **404**，`项目不存在或已被删除。下一步：返回项目列表重新打开或新建项目。`
  - 删除二次确认（代码级）：`app.js:186-190` 删除按钮调用 `confirmDeleteProject`；`app.js:194-217` 弹窗含「二次确认：此操作不可恢复」+「确认删除（不可恢复）」/「取消」两个按钮，只有确认按钮回调才发 `DELETE`。
  - 去重：标题相似度 1.00 → duplicate；DOI 相同 → duplicate（见 C08-10）。
  - Update：`PUT` 返回 HTTP **404** `{"error":"接口不存在。下一步：刷新页面后重试。"}`，项目名未变——**无项目重命名/更新 API**（D-02）。
- **结论**：PASS（按本轮指定口径：创建/列表/删除可用 + 删除二次确认代码存在 + 去重提示可用）。
- **未覆盖/存疑**：PRD #17 字面「项目 CRUD」含 Update，MVP 无该 API/UI，见 D-02；「合并预览」未实现，MVP 范围仅要求「去重提示」（06 计划 F-01），本轮验证到提示层。

## 4. 缺陷与观察列表

| 编号 | 严重度 | 描述 | 证据 | 影响/处置建议 |
| --- | --- | --- | --- | --- |
| D-01 | 低（存疑） | Markdown 导出仅含 Top3 选题；report 有 4 个选题，第 4 个 t4 未出现在导出中 | C03：report `topics=4`，export 中 t4 标题缺失；导出首段写「以下导出 Top 3 候选选题」；export.js:65 `topicsAll.slice(0, 3)` | 按本轮指定 Top3 抽查 #4 判 PASS；若 Accept 按「网页全部选题一致」严格判定，存在不一致风险。建议明确导出是否应含全部候选。 |
| D-02 | 低（存疑） | 项目 CRUD 的 Update（重命名/修改）无 API；PUT 返回 404 | C12：`PUT /api/projects/T4-导入容错` → 404「接口不存在」；server.js 仅对 `/api/projects/:name` 实现 GET/DELETE | 本轮任务 #17 只要求创建/列表/删除，故 PASS；若按 PRD「CRUD」字面验收，U 缺项。 |
| D-03 | 低（存疑） | 分析中断后续跑未实现；服务重启时把 `running` 分析标为 `failed` | storage.js:137-149 `recoverInterrupted()`；server.js:1239 启动时调用；T2 重启仅验证已完成报告 | #5 持久化部分 PASS；PRD #5「中断→续跑→结果一致」未覆盖。06 开发计划未将续跑列入 MVP 子范围，请 Accept 判定。 |
| D-04 | 低（质量观察） | 选题 8 维评分依据 `evi` 为模板化文字，部分维度只引用缺口分类/文献数量，不是逐维原文证据锚 | topic.js:112-121 模板；t1 例：`应用价值 4/5：缺口分类为「方法」…`、风险/工作量按主题固定规则生成 | 字段检查（evi 非空、8 条）PASS；质量层面存疑，建议后续将每维依据绑定到具体 evidence/refs。 |
| D-05 | 低（观察） | E5 坏行文案未含「下一步」；PRD #8 只要求坏行跳过并报告，不含下一步，#9 报错人话化属二期 | C08-6：坏行 message 为 `坏行已跳过：无法识别的行（缺少 TI  -  等字段标签）。原文片段：…`，无「下一步」；服务端 addBib 坏行结果见 server.js:491-497 | 不影响本轮 #8 判定；若按二期 #9 标准验收，需补「下一步」建议。 |

## 5. 结果汇总

| 验收条目 | 用例 | 结果 | 备注 |
| --- | --- | --- | --- |
| #1 缺口产出 | C01 | **PASS** | 12 缺口；28 证据全核验；重复率 0%；金标集评级未测 |
| #2 选题产出 | C02 | **PASS** | 4 选题；8 维/evi/refs 全部合规；evi 质量见 D-04 |
| #4 导出一致 | C03 | **PASS（存疑）** | Top3/缺口/证据/参考文献均一致；第 4 个选题未导出见 D-01 |
| #5 项目历史与续跑 | C04 | **PASS（续跑未测）** | 重启后 report 逐字节一致；续跑见 D-03 |
| #6 可追溯性 | C05 | **PASS** | 28/28 精确子串与 paperId 均通过 |
| #7 证据门禁 | C06+C07 | **PASS** | 0 证据场景 0 输出+原因；无空证据缺口；存疑标记正确；导出附录齐全 |
| #8 导入容错 | C08 | **PASS** | E1/E2/E3/E4 含下一步、E5 坏行报告、BOM/GBK、四入口、去重提示均通过；E5 无下一步见 D-05；部分格式/50MB 未测 |
| #14 性能 | C09 | **PASS** | 30 篇离线 wall 2.631s（服务端 23ms）；100 篇/LLM 未测 |
| #15 中文界面 | C10 | **PASS** | 抽查 12 处文案中文；英文文献输出中文；中英混用正常 |
| #16 隐私告知 | C11 | **PASS（静态）** | 文案+checkbox+11 控件禁用+各入口拦截；未做浏览器点击 |
| #17 项目管理 | C12 | **PASS（存疑）** | 创建/列表/删除/二次确认/去重提示通过；U 与合并预览见 D-02 |

**统计**：按本轮指定用例，**11/11 验收条目 PASS，0 FAIL**；缺陷/观察 5 项（均低严重度，其中 D-01/D-02/D-03 标「存疑」）；未测项见下节。

## 6. 未测项与限制（如实记录）

1. **LLM 模式未测**：环境无 DeepSeek 密钥/外部网络，全部分析为离线启发式；LLM 路径的缺口/选题质量、E7/E8、120s 超时、成本计费均未验证。
2. **金标集人工评级未执行**：PRD #1 要求的「金标集人工评级 ≥3/5」无金标集可用，本轮未做。
3. **100 篇性能未测**：PRD #14 的 100 篇 ≤90 分钟档未执行。
4. **浏览器交互未实测**：隐私勾选拦截、删除二次确认点击、证据视图「查看原文分块」、剪贴板复制均为代码级/API 级核对，未用浏览器逐项点击。
5. **导出方式不完整**：MVP 仅 Markdown 下载 + 剪贴板；Word/PDF 四方式导出不在 MVP 范围，未测。
6. **引文格式覆盖有限**：实测 RIS（含坏行/BOM/GBK）；BibTeX/CSV/EndNote 未逐一实测；「字段映射预览」未见独立界面。
7. **E4 仅测页数上限**：501 页触发 E4；>50MB 字节上限未构造。
8. **E9 失效证据未构造**：本轮 `invalidEvidence=0`；代码路径存在但未触发验证。
9. **中断续跑未测/未实现**：见 D-03。
10. **合并预览未测/未实现**：MVP 范围只要求去重提示，实测到提示层。

## 7. 本轮结论

- 按任务指定用例与口径：**11 项适用验收条目全部 PASS，0 FAIL**，建议提交 Accept 做逐条终判。
- Accept 需重点注意：D-01（导出仅 Top3 选题 vs 网页 4 个选题）、D-02（无项目 Update）、D-03（无中断续跑）三项「存疑」，以及第 6 节未测项；本轮 PASS 不等于对所有 PRD 子条款的完整覆盖。
- 本轮测试未修改任何实现代码；测试项目 T1–T4 保留在 `mvp/data/projects.json` 供复核，测试服务已于 2026-11-29 15:51:00 停止。

---

# 第 2 轮复测（#17 项目管理）

> 测试对象：GapSeeker MVP **v0.2**（Dev 于 2026-11-29 16:04 修复交付；改动 `mvp/server.js`、`mvp/lib/storage.js`、`mvp/public/app.js`）。
> 复测原因：第 1 轮 D-02「项目 CRUD 缺 Update（PUT 返回 404）」被 Accept 退回；本轮**仅复测验收条目 #17**，其余条目未返工、未重测。
> 测试角色：Test（独立上下文 Agent）。本轮**未修改** `mvp/` 下任何实现代码，未修改 PRD 验收标准，未改动本文件第 1 轮内容（仅在文末追加）。

## 1. 环境基线（第 2 轮）

| 项 | 实测值 |
| --- | --- |
| 测试日期时间 | 2026-11-29 16:05:45 — 16:06:30（服务启动至停止） |
| 操作系统 | Windows 11 Home China 10.0.26300 |
| Node.js | v22.23.4 |
| 服务入口 | `node E:\Claude\Code\PRE\mvp\server.js` |
| 监听 | `127.0.0.1:8230`（测试期间 PID 23336；16:06:30 已停止，进程退出、端口连接失败） |
| 分析模式 | **离线模式**：`mode=offline`、`model=offline-heuristic`；原因=`未找到 DeepSeek 密钥（已检查环境变量、mvp/config.json、Claude settings.json 的 env 块）` |
| 数据文件（测试前） | `mvp/data/projects.json` 301,702 bytes，LastWrite 2026-11-29 16:02:54（服务启动前采集） |
| 数据文件（测试后） | 398,296 bytes，LastWrite 16:06:15，SHA-256 `EF223B779AB11FF258A723FC2C968EED62246B49BCB8E51D14CA341EBF2CCD21`；JSON 可正常解析，顶层项目 6 个 |
| 服务日志 | stdout 正常启动 3 行；stderr 为空（无异常堆栈） |
| 外部网络 | 未使用；全部请求走 `http://127.0.0.1:8230` |
| 测试前既有项目 | 改名测试2（30 篇，done，12 缺口/4 选题）、T4-导入容错（11 篇，none）、T3-无信号中性摘要（3 篇，done，0/0）、T2-重启持久化（30 篇，done，12/4）、T1-示例30篇（30 篇，done，12/4） |
| 本轮测试项目 | T6-重命名验证 → T6-新中文名（0 篇；测试后已删除）；T6-数据保留 → T6-改名后数据完好 → **T6-最终中文名**（30 篇，done，12/4；保留供复核） |

请求方式：`curl.exe`（PowerShell 5.1）加 UTF-8 JSON 请求体文件；状态码取 `-w '%{http_code}'`；响应体以 UTF-8 读取解析；路径中的中文用 `[uri]::EscapeDataString` 编码。

## 2. 用例 ↔ 验收条目映射

| 用例号 | 验收条目 | 测试内容 | 本轮结论 |
| --- | --- | --- | --- |
| C21-01 | PRD §5#17（CRUD 的 C/U/Read） | 创建 → PUT 中文重命名 → 200；GET 列表新名在、旧名不在 | PASS |
| C21-02 | PRD §5#17（Update 校验） | PUT 空名 → 400；PUT 同名 → 400；PUT 与已有项目重名 → 409；三者文案均含原因+下一步 | PASS |
| C21-03 | PRD §5#17（Update 数据保留） | 30 篇 demo/fill → 重命名 → GET papers 仍 30 篇 → 离线分析 → report 正常；分析完成后再改名仍保留结果 | PASS |
| C21-04 | PRD §5#17（CRUD 的 D） | DELETE → 200；列表移除；已删项目 404；重复删除 404 | PASS |
| C21-05 | PRD §5#17（前端 Update 入口） | `mvp/public/app.js` 重命名入口静态证据（行号+关键代码） | PASS（静态） |
| C21-06 | PRD §5#17（删除二次确认、去重提示） | 复述第 1 轮 C12 / C08-10 结论，不重测 | 维持第 1 轮 PASS |

## 3. 用例执行记录

### C21-01 创建 + PUT 重命名（中文）— PASS

- **步骤**：创建新项目 → PUT 重命名（中文新名）→ 读取响应 → GET 项目列表做**精确名称成员判断**（不用子串，避免「新名包含旧名」造成误判）→ GET 新名项目。
- **关键命令**：
  - `POST http://127.0.0.1:8230/api/projects` body `{"name":"T6-重命名验证"}`
  - `PUT http://127.0.0.1:8230/api/projects/T6-重命名验证` body `{"newName":"T6-新中文名"}`
  - `GET http://127.0.0.1:8230/api/projects`
  - `GET http://127.0.0.1:8230/api/projects/T6-新中文名`
- **实际输出摘要**：
  - 创建：HTTP **201**，`project.name=T6-重命名验证`。
  - 重命名：HTTP **200**；响应 `{"ok":true,"oldName":"T6-重命名验证","newName":"T6-新中文名",...,"message":"项目已从「T6-重命名验证」重命名为「T6-新中文名」，文献与分析结果均已保留。"}`。
  - 列表：`contains new exact=True`；`contains old exact=False`。
  - GET 新名项目：HTTP **200**。
- **结论**：PASS。Update API 存在且中文项目名可正常重命名，列表以新名呈现、旧名消失。

### C21-02 Update 校验（空名 / 同名 / 重名）— PASS

- **步骤**：对已存在项目依次 PUT 空名（`"   "`）、当前同名、与既有项目 `T1-示例30篇` 重名；记录状态码与文案；随后核对冲突未破坏任何项目。
- **关键命令**：
  - `PUT /api/projects/T6-新中文名` body `{"newName":"   "}`
  - `PUT /api/projects/T6-新中文名` body `{"newName":"T6-新中文名"}`
  - `PUT /api/projects/T6-新中文名` body `{"newName":"T1-示例30篇"}`
  - `GET /api/projects/T1-示例30篇/papers`；`GET /api/projects/T1-示例30篇/report`
- **实际输出摘要**：
  - 空名：HTTP **400**，`{"error":"项目名称不能为空。下一步：输入一个 1–60 字的项目名称。","code":null}`——含原因+下一步。
  - 同名：HTTP **400**，`{"error":"新名称与当前名称相同。下一步：换一个新名称后重试。","code":"ESAME"}`——含原因+下一步。
  - 重名（与 T1 冲突）：HTTP **409**，`{"error":"同名项目已存在。下一步：换一个项目名称，或从项目列表打开已有项目。","code":"EEXIST"}`——含原因+下一步。
  - 冲突后核对：T1 仍为 200、30 篇文献、report 12 缺口/4 选题；被编辑项目仍叫 `T6-新中文名`；旧名 `T6-重命名验证` 不在列表；项目总数 6（新增 T6 后）。
- **结论**：PASS。空名/同名/重名三类拒绝语义与状态码符合要求，文案均含原因+下一步，且失败操作无副作用。

### C21-03 重命名后数据保留（30 篇 → 分析 → report；分析后再改名）— PASS

- **步骤**：`POST /api/demo/fill` 建 30 篇项目 → GET papers 记数 → PUT 重命名 → GET 新名 papers → 旧名 GET 404 → 离线 analyze → 轮询 status 至 done → GET report 核对 gaps/topics → 再次重命名（分析完成后）→ GET report 复核结果仍在。
- **关键命令**：
  - `POST /api/demo/fill` body `{"name":"T6-数据保留"}`
  - `PUT /api/projects/T6-数据保留` body `{"newName":"T6-改名后数据完好"}`
  - `GET /api/projects/T6-改名后数据完好/papers`
  - `POST /api/projects/T6-改名后数据完好/analyze` body `{"model":"offline","clarify":{"q1":"","q2":"","q3":""}}`
  - 每 200ms `GET .../status` 直至 `done`
  - `GET /api/projects/T6-改名后数据完好/report`
  - `PUT /api/projects/T6-改名后数据完好` body `{"newName":"T6-最终中文名"}`；`GET /api/projects/T6-最终中文名/report`
- **实际输出摘要**：
  - fill：HTTP **201**；`total=30`、`added=30`、`ok=28`、`scanned=1`、`failed=1`、`duplicate=0`。
  - 重命名前 papers：HTTP 200，`count=30`。
  - 重命名：HTTP **200**，message=`项目已从「T6-数据保留」重命名为「T6-改名后数据完好」，文献与分析结果均已保留。`
  - 重命名后 papers：HTTP **200**，`count=30`、`project.paperCount=30`、`project.name=T6-改名后数据完好`。
  - 旧名访问：`GET /api/projects/T6-数据保留/papers` → HTTP **404**，`项目不存在或已被删除。下一步：返回项目列表重新打开或新建项目。`
  - analyze：HTTP **202**，`taskId=task_f8ffef530ffe`；status 最终 `status=done`、`stage=完成`、`progress=100`、`detail=完成：12 条缺口 / 4 个选题`、`model=offline-heuristic`、`error=空`。
  - report：HTTP **200**；`project=T6-改名后数据完好`、`papers=30`、`gaps=12`、`topics=4`、`analyzedPapers=28`、`empty=false`；首条缺口 `新能源功率预测模型的在线更新与漂移适应研究不足`（evidence=3），首个选题 `新能源功率预测模型的在线更新与漂移自适应方法`（gapId=g1，dims=8）。
  - 分析完成后再改名：HTTP **200**；`GET /api/projects/T6-最终中文名/report` → HTTP **200**，`gaps=12`、`topics=4`、`papers=30`；旧名 `T6-改名后数据完好` 的 report → HTTP **404**。
- **结论**：PASS。重命名保留文献（30 篇）与分析结果（12/4），新名下 papers/analyze/report 全链路可用，旧名即失效；分析完成后二次改名结果仍保留。

### C21-04 删除（DELETE）— PASS

- **步骤**：DELETE 已重命名的空项目 `T6-新中文名` → GET 列表 → GET 已删项目 → 再次 DELETE 同一名称。
- **关键命令**：
  - `DELETE /api/projects/T6-新中文名`
  - `GET /api/projects`
  - `GET /api/projects/T6-新中文名`
- **实际输出摘要**：
  - 删除：HTTP **200**，`{"ok":true,"message":"已删除项目「T6-新中文名」及其文献与分析结果。"}`。
  - 列表：已删名不在，项目数 6，剩余 `T6-最终中文名 | 改名测试2 | T4-导入容错 | T3-无信号中性摘要 | T2-重启持久化 | T1-示例30篇`。
  - 删除后访问：HTTP **404**，`项目不存在或已被删除。下一步：返回项目列表重新打开或新建项目。`
  - 再次删除：HTTP **404**（同上文案）。
  - 其余项目核对：T1（30 篇，12/4）、T2（30 篇，12/4）、T3（3 篇，0/0）、T4（11 篇，none）、改名测试2（30 篇，12/4）均未变化。
- **结论**：PASS。删除仍可用，删除后名称返回 404，重复删除返回 404，未误删其他项目。

### C21-05 前端重命名入口（静态证据）— PASS（静态）

- **证据文件**：`E:\Claude\Code\PRE\mvp\public\app.js`。
- **项目列表行入口**：`app.js:175-179`（渲染每行「打开 / 重命名 / 删除」按钮），关键行 `app.js:177`：`<button data-rename="${idx}">重命名</button>`。
- **点击绑定**：`app.js:187-192`，`box.querySelectorAll('[data-rename]')...` → `confirmRenameProject(p.name)`。
- **重命名弹窗与提交**：`app.js:201-248`：
  - `app.js:202-208` 弹窗标题「重命名项目」、当前名称提示「文献与分析结果会全部保留」、输入框 `maxlength="60"`、按钮「保存新名称 / 取消」。
  - `app.js:212-220` 前端前置校验：空名 → toast「新名称不能为空」；同名 → toast「新名称与当前名称相同」。
  - `app.js:223-226` 实际调用：`await api('/api/projects/' + enc(name), { method: 'PUT', body: JSON.stringify({ newName }) })`。
  - `app.js:227-233` 成功后关闭弹窗、toast「项目已重命名为「...」」、若当前打开项目同步改名并 `await loadProjects()`。
  - `app.js:234-237` 失败时 `showError(e)` 展示服务端原因+下一步。
- **结论**：PASS（静态）。前端存在可见、可达的重命名入口，走 PUT `{newName}`，与后端接口契约一致。

### C21-06 删除二次确认与去重提示（复述第 1 轮，不重测）

- **删除二次确认**：第 1 轮 C12 结论（PASS，代码级）：删除按钮先调用 `confirmDeleteProject`，弹窗含「二次确认：此操作不可恢复」+「确认删除（不可恢复）」/「取消」，仅确认按钮回调发 `DELETE`。第 1 轮引用行号为 `app.js:186-190` 与 `app.js:194-217`；v0.2 因新增重命名函数，代码位置后移至 `app.js:193-198`（点击绑定）与 `app.js:250-257`（弹窗文案与按钮），仅为定位更新，**本轮未重测**，结论维持 PASS。
- **去重提示**：第 1 轮 C08-10 结论（PASS）：重复标题（相似度 1.00）→ `duplicate=1`、`reason=标题相似度 1.00`，提示匹配已有文献标题；不同标题但同 DOI → `duplicate=1`、`reason=DOI 相同`。本轮**未重测**，结论维持 PASS；PRD #17 的「合并预览」仍按 MVP 范围仅验证到提示层（与第 1 轮一致）。

## 4. #17 复测结论

- **结论：#17 PASS**（按本轮指定口径：项目 C/R/U/D 全部可用 + 删除二次确认代码存在 + 去重提示可用）。
- 第 1 轮 D-02（无项目 Update）**关闭**：`PUT/PATCH /api/projects/:name` 已实现，200/400/409 语义正确，文案均含原因+下一步；重命名保留 30 篇文献与分析结果（12 缺口/4 选题），旧名立即 404。
- 本轮 6 条用例：C21-01～C21-05 **PASS**，C21-06 复述维持第 1 轮 **PASS**；**0 FAIL，无新增缺陷**。
- **未覆盖/限制（如实记录）**：
  1. 浏览器实际点击重命名弹窗未实测；本轮为 API 行为 + 前端静态代码两层证据。
  2. 「分析运行中重命名返回 409」的拒绝路径未构造（本轮任务未要求）。
  3. 前端弹窗的空名/同名前置拦截为静态核对；其对应的 HTTP 校验已在 C21-02 实测。
  4. 第 1 轮其余验收条目及 D-01、D-03～D-05 不属本轮范围，未重测，结论不变。
- **测试副作用**：新增并保留 `T6-最终中文名`（30 篇，done，12/4）供复核；`T6-新中文名` 已按用例删除、无残留；`mvp/data/projects.json` 由 301,702 bytes 增至 398,296 bytes（SHA-256 见基线表）；既有项目数据未变。
- **服务状态**：测试服务于 2026-11-29 16:06:30 停止（PID 23336 退出、`127.0.0.1:8230` 连接失败）；本轮未修改任何实现代码。

---

# 第 3 轮复测（MVP v0.3，2026-12-06）

> 测试对象：GapSeeker MVP **v0.3**（`E:\Claude\Code\PRE\mvp\`；同步 `04-PRD.md` v0.5 对 MVP 适用验收条目的修订）。
> 复测范围：用户指定的核心条目 **#2 / #4 / #5 / #8**，以及回归抽查 **#6 / #7 / #1 / #15 / #17**。Word/PDF 导出属 MVP 范围外，仅记录。
> 测试角色：Test（独立上下文 Agent）。本轮**未修改** `mvp/` 下任何实现文件，**未修改** PRD/05/06/07/CHANGELOG/dialog；仅在本文件文末追加。前两轮内容原样保留。
> 测试方式：自行启动 `node server.js`（端口 8230），自建 T31–T36 测试项目；独立设计用例与命令，使用 Node 22 `fetch` 脚本调用 API 并做逐字段断言；中断测试为**真实杀进程 + 重启**，非伪造 checkpoint。
> 临时测试脚本与结果位于 `C:\Users\20749\AppData\Local\Temp\GapSeeker-R3`（报告完成后已清理；关键输出摘录见正文）。测试项目保留在 `mvp/data/projects.json` 供 Accept 复核。

## 1. 环境基线

| 项 | 实测值 |
| --- | --- |
| 测试窗口 | 2026-12-06 17:36–17:44:51（本地时间；首个用例结果 17:36:05，最终停止 17:44:51） |
| 操作系统 | Windows 11 Home China 10.0.26300 |
| Node.js | v22.23.4 |
| Python / PDF 库 | Python 3.12.0 / PyMuPDF 2.0（仅用于生成正常/空白 PDF 测试数据） |
| 服务入口 | `node E:\Claude\Code\PRE\mvp\server.js`，工作目录 `E:\Claude\Code\PRE\mvp` |
| 监听 | `127.0.0.1:8230`；最终服务 PID 52532，17:44:51 停止，端口已释放 |
| 分析模式 | **离线模式**：`mode=offline`、`model=offline-heuristic`；原因=`未找到 DeepSeek 密钥（已检查环境变量、mvp/config.json、Claude settings.json 的 env 块）` |
| 数据文件（测试前） | 508,524 bytes，LastWrite 2026-12-06 17:29:03 |
| 数据文件（测试后） | **7,689,208 bytes**，LastWrite 2026-12-06 17:43:14，SHA-256 `C1F737C4EF413C42F27285FBD8E37AE73A3F61EF263ED72AFA3F2588A24EBAF6`；JSON 可正常解析，无残留 `.tmp` |
| 服务日志 | 最终 `server-err.log` 0 bytes；启动日志正常。尝试 1 曾因测试侧并发读诱发一次 EPERM（见 §5 D-06 与 §6） |
| 外部网络 | 未使用；全部请求走 `http://127.0.0.1:8230` |
| 测试前既有项目（8 个） | T1-示例30篇、T2-重启持久化、T3-无信号中性摘要、T4-导入容错、改名测试2、T6-最终中文名、T7-v03-check、T8-bad-bib（均未被修改或删除） |
| 本轮新建项目 | T31-导出锚点-1206（30 篇 done 12/4，t4=confirmed）、T32-空结果-1206（3 篇 done 0/0）、T33-导入容错-1206（13 篇 none）、T34-中断续跑-1206（80 篇 done 12/4）、T35-放弃重跑-1206（40 篇 done 6/4）；T36-CRUD临时-1206 已按用例删除、无残留 |

测试数据构成：

- **T31**：`POST /api/demo/fill` 内置示例集 30 篇（20 英文 + 10 中文；含 1 扫描版、1 解析失败，可参与分析 28 篇），用于 #1/#2/#4/#6/#7 回归。
- **T32**：3 段自拟中性摘要（仅方法/数据流程描述，无缺口信号词），用于 #7 无证据不输出与 E10 空结果回归。
- **T33**：坏行 RIS / BibTeX（缺 title、花括号未闭合）/ CSV（缺标题）、UTF-8 BOM RIS、GBK RIS、正常/空白/损坏 PDF、摘要、题录/DOI、重复标题与重复 DOI，共 13 篇入库，用于 #8 回归。
- **T34**：80 篇确定性重负载摘要（每篇 360 句，覆盖 12 类缺口主题），用于 #5 真实中断-重启-续跑与一次跑完基线逐字段比对。
- **T35**：40 篇同类重负载摘要，用于 #5 `abandon:true` 放弃后重跑。

请求方式：Node 22 全局 `fetch`（`Content-Type: application/json`）；PDF 测试数据由 PyMuPDF 生成后 base64 提交；中断由独立 watcher 轮询 `/status` 后在目标阶段执行 `taskkill /PID <pid> /F`。

## 2. 用例 ↔ 验收条目映射

| 用例组 | 验收条目 | 测试内容 | 本轮结论 |
| --- | --- | --- | --- |
| C31-00～C31-04 | #1、#2、#6、#7 | 30 篇示例集离线分析；缺口/证据/选题 8 维锚点/精确子串/存疑规则 | PASS |
| C31-05～C31-11 | #4（D-01） | 默认/full、scope=all、默认 Top3、最终选题恒在、evi=brief、非法参数 400、字段级/参考文献比对 | PASS |
| C32-01～C32-09 | #7 | 3 篇无信号摘要：0 缺口/0 选题、空结果原因+下一步、空结果导出结构 | PASS |
| C33-00～C33-10 | #8（E5） | RIS/BibTeX/CSV 坏行「原因+下一步」；BOM/GBK；四入口；逐篇状态；去重回归 | PASS |
| C34-B01～B11 | #5（D-03） | 80 篇一次跑完基线；无中断任务时 resume/abandon 400 | PASS |
| C34-R01～R17 | #5（D-03）、#17 | 真实中断→重启 interrupted→resume；与基线逐字段/导出逐字一致；运行中重命名 409 | PASS |
| C35-01～C35-10 | #5（D-03） | 第二次真实中断→restart→abandon:true→failed→完整重跑 | PASS |
| C36-01～C36-10 | #17 | 项目 C/R/U/D、重名/空名校验、删除后 404 | PASS |
| C37-01～C37-12 | #15、#2、#4、#5、#6 | 新增前端文案中文、导出弹窗、未完成任务弹窗、每维锚点、`.dim .anchor`、模板句扫描 | PASS |
| C31-SUP | #2、#4 | 选题 refs、GB/T 7714 格式、无参导出=default/full、支撑文献行 | PASS |

## 3. 用例执行记录

### 3.1 #2 选题 8 维证据锚（T31，D-04）— PASS

- **步骤**：`POST /api/demo/fill` 建 T31 → `POST .../analyze {"model":"offline"}` → 轮询至 done → 读取 report 与磁盘原文，逐选题、逐维核验 `eviAnchors`。
- **关键命令**：`node ...\t31_export.js`、`node ...\t31_supplement.js`；核心 API：`GET /api/projects/T31-导出锚点-1206/report`、`GET .../export.md`。
- **实际输出摘要**：
  - 选题 **4** 个（≥3）；每个 `dims` 长度 8、取值 1–5 整数、`total` 为算术均分、`gapId` 均存在；每选题 `refs` 3 篇，均为项目内真实 `paperId`（C31-02a/02g）。
  - 每选题 `eviAnchors` **8/8 覆盖** dimIndex 0–7；每条含 `paperId+page+chunk+excerpt`；4×8=**32/32** 摘录在对应文献 `fullText` 中精确子串存在（C31-02c/02d）。
  - 32/32 锚点均能回指同缺口、同文献、同页码/分块的证据记录（数据链可跳转；C31-02e）；8 条 `evi` 文本均含「证据锚」及对应文献/页码/分块（C31-02h）。
  - 禁止模板句扫描：`所需数据与技能在常规研究生条件下可及`、`常规研究生条件` 等在 report 与全部实现文件中 **0 命中**（C31-02f、C37-10）。
  - 样例：t1「新能源功率预测模型的在线更新与漂移自适应方法」，dims=`[4,5,5,4,3,4,3,4]`，anchor0=`p_1edd7516d87e / page 1 / chunk 2 / 「However, online model updating under concept drift remains i…」`，refs=3。
- **结论**：PASS。每维均有真实、精确、可回指的原文证据锚；未发现被点名的泛化模板句。
- **判定口径说明**：`evi` 文本仍是「维度名+分值为前缀、后接真实证据锚」的统一句式；其变量部分为真实锚点，非模板化依据。若 Accept 将「禁止模板化文字」严格解释为「连句式模板也不允许」，需另行判定；按 D-04 意图（禁止无证据的模板依据）本轮判 PASS。同一缺口证据数少于 8 时，不同维度会复用同一证据（循环取样）；每维仍有真实锚点，PRD 未要求每维唯一。

### 3.2 #4 导出一致（T31，D-01）— PASS

- **步骤**：不确认选题先导出默认；再确认 t4（第 4 个候选）为最终选题后导出；另测 `scope=all`、`evi=brief`、非法参数、否决缺口 g1 后的排除；与网页 report 逐字段比对。
- **关键命令**：`GET .../export.md`、`GET .../export.md?scope=default&evi=full`、`GET .../export.md?scope=all`、`GET .../export.md?scope=default&evi=brief`、`GET .../export.md?scope=top`、`GET .../export.md?evi=short`；`POST .../topic/t4/vote {"vote":"confirmed"}`；`POST .../gap/g1/vote {"vote":"denied"}`。
- **实际输出摘要**：
  - 无参数：HTTP 200、`text/markdown; charset=utf-8`、`Content-Disposition: attachment`；**与显式 `scope=default&evi=full` 内容逐字一致**（剥离生成时间行后，均为 24,213 bytes；C31-11a）。
  - 默认（未确认）：选题段=候选 Top3（t1/t2/t3）；缺口段=网页报告 Top3（标题+分类+支持/反向/状态/描述/存疑一致）；评估表每个选题 8 行，分值与逐维锚点一致；参考文献 12 条，顺序/标题与「导出缺口证据+选题支撑文献去重」一致；证据附录 3 条缺口的摘录/页码/分块一致（C31-05d～05j）。
  - 确认 t4 后默认：选题段=t4（已确认）+ t1/t2/t3（候选 Top3），共 4 个；t4 标「已确认」，候选标「候选（尚未确认）」；缺口段仍 Top3；评估段 4 个选题（C31-06c/06d/06e）。
  - `scope=all`：缺口段=全量非否决 **12** 条、选题段=全量非否决 **4** 个；证据附录 12 块、评估段 4 个；参考文献=全量缺口证据+全量选题支撑去重（C31-07a～07d、C31-11d）。
  - `evi=brief`：页头标注「精简」；第二段 9 行证据全部为「[n] 《标题》」，**无「第 X 页 · 分块 Y」和摘录**；`### 5.1 参考文献` 与 `### 5.2 证据附录` 结构仍在，参考文献条数不变，附录仍含逐条精确子串（C31-08a～08e）。
  - 非法参数：`scope=top` 与 `evi=short` 均 HTTP **400**，文案含「下一步：使用 scope=default|all、evi=full|brief 后重试。」（C31-09a/09b）。
  - 否决 g1 后：其选题 t1 从默认/全量导出排除，最终选题 t4 仍在；默认缺口=剩余 Top3；`scope=all` 缺口 11 / 选题 3；测试后 g1 恢复 candidate（C31-10a～10e）。
  - 参考文献 **12/12** 行符合 `[n] 作者. 题名[J/Z]. 期刊, 年.`（GB/T 7714 简化）；每个导出选题「支撑文献」行包含全部 refs 标题（C31-11b/11c）。
  - 字段级「标题/缺口/选题/评估/参考文献」五项均与网页 report 一致；项目标题行 `# GapSeeker 分析报告：T31-导出锚点-1206`。
- **结论**：PASS。默认/全量/精简范围、最终选题恒在、Top3 候选、非法参数、字段级一致均符合本轮口径。
- **范围外**：MVP 仅实现 Markdown 下载与剪贴板（两者共用 `export.md`）；Word/PDF 未实现、未测，按用户指示记录，不计 FAIL。

### 3.3 #7 证据门禁与空结果（T32 + T31 回归）— PASS

- **步骤**：T32 导入 3 篇无信号中性摘要 → 离线分析 → 检查 gaps/topics/emptyReason/conclusion/export；另在 T31 检查每条缺口证据非空与存疑规则。
- **关键命令**：`POST /api/projects`、`POST .../papers {"type":"abstract","text":...}`、`POST .../analyze {"model":"offline"}`、`GET .../report`、`GET .../export.md`。
- **实际输出摘要**：
  - T32：`gaps=0`、`topics=0`、`empty=true`；`emptyReason` 含「未找到 ≥2 篇独立文献共同指向的候选缺口」+「下一步：补充 20–30 篇同方向文献…」；结论文本为「（无达到证据门槛的缺口）」「（无选题）」，未编造（C32-05～07）。
  - T32 导出：HTTP 200；第二段写「本次分析未产出达到证据门槛的缺口」；5.1 为「（无引用文献）」、5.2 为「（无缺口证据）」；五段式结构完整（C32-08/09）。
  - T31：`gapsWithEmptyEvidence=0`；每条证据 `verified=true`；存疑标记与规则 `support<3 或全弱` **0 处不一致**（8 条 doubt）；强度均为 强/中/弱（C31-04a/04b）。
- **结论**：PASS。无证据不输出、低证据存疑、空结果原因+下一步、导出附录结构均未受 v0.3 改动影响。

### 3.4 #8 导入容错（T33，E5 回归）— PASS

- **步骤**：在同一项目逐项提交坏行 RIS/BibTeX/CSV、BOM/GBK、正常/空白/损坏 PDF、摘要、题录/DOI、重复标题/DOI；检查逐条 `results`、`parser` 元数据与最终 13 篇逐篇状态。
- **关键命令**：`POST .../papers`，body 分别为 `{"type":"bib","filename":...,"contentBase64":...}`、`{"type":"pdf","filename":...,"pdf":...}`、`{"type":"abstract",...}`、`{"type":"meta",...}`；GBK 字节由 PowerShell `Encoding.GetEncoding(936)` 生成。
- **实际输出摘要**：

| 子用例 | 实际输出摘要 | 结果 |
| --- | --- | --- |
| RIS 坏行 | 1 条好记录入库；2 条坏行：`坏行已跳过：无法识别的行（缺少 TI  -  等字段标签）。下一步：修正该行字段标签后重新导入…原文片段：this line has no RIS tag and is garbage`；`坏行已跳过：RIS 记录缺少标题（TI/%T）。下一步：…` | PASS |
| BibTeX 缺 title | 1 条好记录；1 条坏条目 `坏行已跳过：BibTeX 条目缺少标题（title）字段。下一步：补充 title 字段后重新导入…原文片段：…` | PASS |
| BibTeX 花括号未闭合 | 0 条记录；1 条坏行 `坏行已跳过：BibTeX 条目缺少闭合花括号。下一步：检查该条目的花括号是否成对，修正后重新导入。…` | PASS |
| CSV 缺标题行 | 1 条好记录；1 条坏行 `坏行已跳过：该行缺少标题。下一步：补全该行标题后重新导入…原文片段：, Eta,2019` | PASS |
| UTF-8 BOM RIS | `parser={"format":"ris","encoding":"utf-8","bom":true,"recordCount":1}`，导入 1 篇 | PASS |
| GBK RIS | `parser={"format":"ris","encoding":"gbk","bom":false,"recordCount":1}`，标题 `GBK编码测试文献` 正常 | PASS |
| 正常 PDF | `parseStatus=ok`、`hasText=true`、`sourceType=pdf` | PASS |
| 空白 PDF | `parseStatus=scanned`、`error.code=E1`，文案含「下一步：改用摘要段落粘贴…」 | PASS |
| 损坏 PDF | `parseStatus=failed`、`error.code=E3`，文案 `PDF 解析失败（文件可能损坏或编码异常）。下一步：跳过该篇，改用摘要/题录导入。` | PASS |
| 摘要入口 | 2 段均入库，`sourceType=abstract`、`abstractOnly=true`、`parseStatus=ok` | PASS |
| 题录/DOI 入口 | 2 条入库，`sourceType=meta`；DOI 条目 note=`未联网解析 DOI（CrossRef 属二期）。下一步：可补充摘要后重新导入，或手工补录题目/作者。`；普通题录 note 亦含下一步 | PASS |
| 去重回归 | 重复 CSV 标题→`duplicate=1`、`reason=标题相似度 1.00`；重复 DOI→`reason=DOI 相同`；坏行仍单独报告 | PASS |
| 逐篇统计 | 共 13 篇：pdf3 / bib5 / abstract2 / meta3；ok11 / scanned1 / failed1；坏行未生成文献 | PASS |

  - 所有坏行 message 均为「坏行已跳过：<原因>。下一步：<动作>。原文片段：…」，满足「原因+下一步」（E5 回归修复点）。
- **结论**：PASS。
- **未覆盖**：>50MB 字节上限 E4 未构造；EndNote 未单独构造坏行；「字段映射预览」仍只有 `parser` 元数据与逐条结果，无独立预览界面（与第 1 轮观察一致，本轮不计新增缺陷）。

### 3.5 #5 项目历史与续跑（T34/T35，D-03）— PASS

#### 3.5.1 一次跑完基线（T34）

- **步骤**：自建 80 篇确定性重负载摘要 → 离线分析至 done → 保存 report/export 基线 → 验证无中断时 resume/abandon 均被拒。
- **关键命令**：`node ...\t34_baseline.js`；`POST .../analyze {"model":"offline"}`；`GET .../status`、`GET .../report`、`GET .../export.md`。
- **实际输出摘要**：80 篇全部入库（duplicate=0）；分析 done，`gaps=12`、`topics=4`、`evidenceTotal=36`、`signalsTotal=28720`、`analyzedPapers=80`、`invalidEvidence=0`，`stats.durationMs=3712`；报告内容哈希 `3280D2C5…A4CC51`；基线 Markdown 导出 18,107 bytes。
  - 无中断任务时 `resume:true` → 400「当前没有可恢复的中断任务。下一步：…」；`abandon:true` → 400「当前没有可放弃的中断任务。下一步：…」（C34-B09/B10）。

#### 3.5.2 真实中断（第二次分析）

- **步骤**：启动独立 watcher（轮询 `/status`，不读数据文件）→ `POST .../analyze` → 在 running 状态 PUT 重命名（预期 409）→ watcher 观察到目标阶段后 `taskkill /F` → 检查落盘 checkpoint。
- **关键命令**：`Start-Process node ...\watcher.js <dataDir> T34-中断续跑-1206 <pid> 80 60000`；`node ...\t34_start_interrupt.js`；`node ...\t34_inspect_after_kill.js`。
- **实际输出摘要**：
  - analyze：HTTP **202**；重命名：HTTP **409**「该项目正在分析中，暂不能重命名。下一步：等待分析完成后再重命名。」（运行中重命名回归通过）。
  - watcher：`{"killed":true,"why":"target-stage","state":{"status":"running","stage":"缺口识别","progress":58,...},"elapsedMs":3593}`；服务进程退出、8230 端口释放。
  - 落盘 checkpoint：`analysisStatus=running`、`stage=缺口识别`、`progress=58`、`donePapers=80`、`extractions=80`、`gaps` 已为数组、`topics` 为空、`mode=offline`、`usage={prompt_tokens:0,completion_tokens:0}`。即：准备/解析/提取/缺口识别均已完成并落盘。

#### 3.5.3 重启 → interrupted → resume

- **步骤**：重启服务（启动日志「检测到 1 个重启前中断的分析任务，已标记为 interrupted」）→ `GET /status` → `POST .../analyze {"resume":true}` → 高频记录早期状态 → done → 与基线逐字段比对。
- **关键命令**：重启 `node server.js`；`GET .../status`；`POST .../analyze {"resume":true}`；`node ...\t34_resume.js`。
- **实际输出摘要**：
  - 状态：`status=interrupted`、`canResume=true`、`stage=缺口识别`、`progress=58`；`detail=中断于「缺口识别」（58%）`；`error=分析在服务重启时中断。下一步：选择『恢复续跑』或『放弃并重跑』。`（C34-R01～R03）。
  - resume：HTTP **202**，`{"resumed":true,"stage":"缺口识别","progress":58}`（来自检查点，非 0/2 从头开始）。
  - 早期状态采样：`选题生成@74 → 证据核验@88 → done@100`；**未出现**准备/解析与分块/结构化提取/缺口识别的低进度重跑（C34-R09）。
  - 完成：`gaps=12`、`topics=4`、`evidenceTotal=36`；报告内容哈希 `3280D2C5…A4CC51`，与基线**完全一致**；gaps、topics（含 8 维/eviAnchors）、conclusion、dimNames 逐字段深比对一致；除 `durationMs`（续跑 1,786 ms vs 基线 3,712 ms）外统计全一致；cost 均为离线 0；导出（剥离生成时间与续跑模式说明行）逐字一致（C34-R10～R17）。
  - 数据不丢：重启前后 T31 report 哈希 `E272D436…AAD30` 不变；T33 仍 13 篇；T34 仍 80 篇（C34-R04～R06）。
  - 不重复计费：离线模式 usage/cost 与基线一致（均 0）；LLM 模式的 token/费用增量未测（见 §7）。
- **结论**：PASS。真实中断后状态、文案、检查点、续跑跳过已完成阶段、最终结果/导出与一次跑完一致，重启数据不丢。

#### 3.5.4 放弃并重跑（T35）

- **步骤**：第二次真实中断（40 篇，杀进程时 `stage=解析与分块`、`progress=18`、落盘 `status=running` 且有 checkpoint）→ 重启 → `abandon:true` → failed → 重新完整分析。
- **关键命令**：`node ...\t35_setup_kill.js <pid>`；重启；`node ...\t35_abandon.js`；`POST .../analyze {"abandon":true}`、再次 `POST .../analyze {"model":"offline"}`。
- **实际输出摘要**：
  - 重启后 `status=interrupted`、`canResume=true`，error 含下一步（C35-01/02）。
  - `abandon:true` → HTTP 200 `{"ok":true,"status":"failed"}`；status=`failed` 且文案含下一步；report→409 + 下一步（C35-03～05）。
  - 重新完整分析 → done，`gaps=6`、`topics=4`、`analyzed=40`；文献仍 40 篇（C35-06/07/09）。
  - 已完成任务再次 `abandon:true` → 400（C35-08）。
- **结论**：PASS。放弃路径可用，失败后重跑正常。

### 3.6 #17 项目管理与运行中重命名 409（T36 + T34）— PASS

- **步骤**：T36 创建 → 同名创建 → 列表 → PUT 中文重命名 → 旧名/新名读取 → 空名/重名冲突 → 删除 → 已删/重复删除；运行中重命名在 T34 中断阶段实测。
- **关键命令**：`POST/PUT/GET/DELETE /api/projects[/:name]`；`node ...\t36_crud.js`。
- **实际输出摘要**：
  - 创建 201；同名 409 + 下一步；列表含新项目；PUT 200，旧名 404、新名 200，列表精确切换；空名 400 + 下一步；与 T31 重名 409 + 下一步且失败无副作用；删除 200，已删项目及重复删除均 404；列表移除（C36-01～10）。
  - 运行中 PUT 重命名：HTTP **409**「该项目正在分析中，暂不能重命名。下一步：等待分析完成后再重命名。」（T34 中断阶段实测，见 §3.5.2）。
- **结论**：PASS。

### 3.7 #15 中文文案与新增前端（T37）— PASS

- **步骤**：静态检查 `public/index.html`、`public/app.js`、`public/style.css` 及实现文件，核对 v0.3 新增文案、导出弹窗、未完成任务弹窗、每维锚点、样式与禁止模板句。
- **关键命令**：`node ...\t37_static.js`（读取文件 + 子串/行号断言）。
- **实际输出摘要**：
  - 成本上限参考（`index.html:139`）：`成本上限参考`、`30 篇 $0.1 / 100 篇 $0.2（PRD §9-2 默认值）`。
  - 导出弹窗（`app.js:1166-1175`）：`导出 Markdown`、`导出范围`、`默认：最终选题 + Top 3 候选`、`全量非否决缺口/选题清单`、`证据附录`、`详细：缺口部分含证据摘录`、`精简：缺口部分仅列依据文献`、`精简附录时参考文献表与证据附录结构保持不变`；默认单选 `default/full`；`exportQuery(scope,evi)` 拼入 `/export.md`。
  - 未完成任务弹窗（`app.js:714-755`）：`检测到未完成任务`、`恢复续跑`、`放弃并重跑`、`稍后处理`、`恢复续跑会跳过已完成阶段，不重复计费`；列表状态 `有未完成任务`；调用链含 `{ resume: true }` 与 `{ abandon: true }`。
  - 选题卡片每维锚点（`app.js:974/1016/1128`）：`证据锚：`、`查看原文`、`评分证据锚（第 X 维）`、`data-topic-evi`+`data-dim-idx`；`showTopicEvidence` 按 dimIndex 找到锚点并回指缺口证据 context；`openEvidenceModal` 用 `<mark>` 高亮精确子串。
  - CSS `.dim .anchor` 规则存在（`style.css:67`，含 `word-break:break-word`）。
  - 全部新增用户可见文案均含中文；禁止模板句 0 命中；页面 `lang="zh-CN"`；报告页按钮 `下载 Markdown` / `复制 Markdown`。
- **结论**：PASS。
- **范围外**：导出格式选择仅有 Markdown（Word/PDF 属 MVP 范围外）；浏览器实际点击未测（见 §7）。

### 3.8 #1 缺口产出与 #6 可追溯性回归（T31）— PASS

- **步骤**：在 T31 report 上统计缺口、证据、出处、核验、标题重复；对全部证据与全部选题锚点做精确子串/上下文/paperId 回查。
- **实际输出摘要**：
  - `gaps=12`（≥10）、`topics=4`；每条缺口 evidence 2–3 条，无空证据；`evidenceTotal=28`，`invalidEvidence=0`。
  - 28/28 证据 `paperId` 在项目文献集内，28/28 摘录在原文精确存在，28/28 `verified=true`；出处覆盖率 **100%**。
  - 12 条缺口标题互不相同（distinct=12/12，标题级重复率 0%）。
  - #6：28/28 证据 `context` 均包含精确摘录；32/32 选题锚点摘录在原文精确存在且能回指缺口证据；前端高亮/跳转代码存在（C31-03a/03b）。
  - 存疑：8 条 support=2 的缺口标 `doubt=true`，规则一致。
- **结论**：PASS。
- **未覆盖**：PRD #1 的「金标集人工评级 ≥3/5」无金标集，未执行；主题重复率仅按标题去重统计，未做语义聚类。

## 4. 结果汇总

| 验收条目 | 用例 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| #2 选题产出（D-04） | C31-02、C31-SUP、C37-06/07/08 | **PASS** | 4 选题；32/32 锚点含 paperId+page+chunk+excerpt 且原文精确存在；每维 8/8；refs 3/3/3/3；禁止模板句 0 命中 |
| #4 导出一致（D-01） | C31-05～C31-11、C37-02/03 | **PASS** | 无参=default/full 逐字一致；默认 Top3；最终选题恒在+t4；all=12/4；brief 第二段无摘录且 5.1/5.2 完整；非法参数 400；字段级与 GB/T 7714 12/12 一致 |
| #5 历史与续跑（D-03） | C34-B/R、C35、C37-04/05 | **PASS** | 真实杀进程于 缺口识别@58%；checkpoint 80/80 篇+36 证据；重启 interrupted+下一步；resume 后与基线报告哈希一致；abandon→failed→重跑成功；重启数据不丢 |
| #8 导入容错（E5） | C33-00～C33-10 | **PASS** | RIS/BibTeX/CSV 坏行均「原因+下一步+原文片段」；BOM/GBK 探测正确；四入口 13 篇 ok11/scanned1/failed1；去重回归正常 |
| #6 可追溯性 | C31-01c/01d、C31-03、C31-SUP | **PASS** | 28/28 证据精确子串+上下文；32/32 锚点精确；前端 `<mark>` 跳转代码存在 |
| #7 证据门禁 | C31-04、C32-05～09 | **PASS** | 无信号 3 篇→0 缺口/0 选题+原因+下一步；无空证据缺口；存疑规则一致；空结果导出结构完整 |
| #1 缺口产出 | C31-01 | **PASS** | 12 缺口（≥10）；28 证据 100% 出处/核验；标题重复率 0% |
| #15 中文界面 | C37-01～C37-12 | **PASS** | 新增文案全中文（含成本上限/导出弹窗/未完成任务弹窗/每维锚点）；`.dim .anchor` 存在 |
| #17 项目管理 | C36-01～10、T34 运行中 PUT | **PASS** | C/R/U/D 全通；空名 400、重名 409；运行中重命名 409 + 下一步 |

**统计**：最终执行的 9 个结果套件共 **145 项断言，全部 PASS，0 FAIL**（T31 51 + T31-SUP 6 + T32 9 + T33 18 + T34 基线 11 + T34 续跑 17 + T35 10 + T36 10 + T37 13）。另有 3 处测试脚本自身断言错误与 1 次测试侧并发读诱发的 EPERM，均在 §6 如实记录，修正/改变测试方式后重新执行通过；不计为产品 FAIL。

## 5. 缺陷与观察（D-06 起编号）

| 编号 | 严重度 | 描述 | 证据 | 影响/处置建议 |
| --- | --- | --- | --- | --- |
| D-06 | 低（环境边界观察，非验收失败） | `storage.saveAll` 的 `rename(tmp→projects.json)` 在 Windows 上偶发 `EPERM` 时：`POST analyze` 返回**裸 500**（无「下一步」文案），`TASKS` 内存任务停留在 `running/准备`，磁盘无可恢复检查点；重启服务可清除。触发条件：测试侧另一进程高频读取 5.3MB 的 `projects.json` 时（本报告尝试 1）。移除外部并发读、改为 `/status` 轮询后，两轮完整中断-续跑均通过。 | `server-err-attempt1.log` 栈：`saveAll (storage.js:42)` → `handleAnalyze (server.js:1073)`；`t34-interrupt-start.json` `analyzeStatus=500`、body=`EPERM ... rename projects.json.tmp -> projects.json`；`watcher-result-attempt1.json` `{"killed":false,"why":"timeout","elapsedMs":180003}`，期间 `/status` 一直 `running/准备`。 | 不影响本轮 #5 判定（干净复测通过）。若真实环境有杀软/同步/备份工具锁文件，用户可能遇到 500 且任务卡住。建议：`saveAll` 对 EPERM/EBUSY 做有限重试或降级保存，错误文案补「下一步：重试/重启服务」；异常路径清理 `TASKS` 并落盘 failed/interrupted。 |
| D-07 | 低（文案一致性观察） | 续跑完成后 `analysis.modeReason` 仍为「已按请求使用离线模式。」，未标注「恢复续跑」；实际执行已从检查点续跑（阶段/进度/结果证据齐全）。 | T34 续跑 report `modeReason="已按请求使用离线模式。"`；resume 202 返回 `stage=缺口识别/progress=58`；早期状态 `选题生成@74→证据核验@88→done`。 | 不影响 #5 的字段一致与阶段不重复判定；若希望用户在报告页看到「本次为续跑」，可在续跑时覆盖 modeReason 为「恢复续跑：沿用上次分析模式」，属展示优化。 |

**无阻断性/中高严重度缺陷。** 本轮所有用户指定的核心复测条目均 PASS；D-06 为测试侧并发读诱发的环境边界，D-07 为展示文案优化点，均不改变本轮判定。

## 6. 执行过程中的测试侧问题（非产品缺陷，如实记录）

1. **T33 C33-07 断言错误**：初版断言用 `message || note` 取到固定成功文案，未读到 `paper.note` 中的「下一步」。产品实际 note 正确；修正断言后整组 T33 重跑 18/18 PASS。
2. **T37 C37-06 断言错误**：把 HTML 属性名 `data-topic-evi`/`data-dim-idx` 也要求含中文；属性名属代码标识。拆分后文案中文与属性存在分别校验，T37 13/13 PASS。
3. **C31-11b/C31-11c 断言错误**：GB/T 7714 正则漏写转义（`[JZ]` 应为 `\\[JZ\\]`）；支撑文献校验误以为标题带《》，且按索引猜导出顺序。修正后 6/6 PASS；导出数据本身正确。
4. **T34 尝试 1 的 EPERM**：外部 watcher 在分析期间高频读取 `projects.json`，与分析保存的 rename 竞争，导致 `POST analyze` 500、任务停在 running、watcher 等待 180s 超时。改为只轮询 `/status`（不读数据文件）后，重启服务重做真实中断；之后又完整重做一轮（两次均干净通过），最终证据取第二次。该现象记为 D-06 观察。

## 7. 未测项与局限（如实记录）

1. **LLM 模式未测**：无 DeepSeek 密钥/外部网络，全部为离线启发式；真实 token 计费、usage 增量不重复、E7/E8（鉴权/额度/限流/预算/非法 JSON）、断点续跑在 LLM 每篇落检查点的路径均未验证。本轮「不重复计费」证据仅限离线 0 费用。
2. **中断阶段覆盖**：T34 的中断发生在 缺口识别（准备/解析/提取/缺口已完成）；T35 的中断发生在 解析与分块但走的是 abandon，未 resume。**未测试「提取只完成一部分后 resume」的 donePapers 增量续跑**。
3. **浏览器交互未实测**：导出弹窗单选项、剪贴板复制、未完成任务弹窗按钮点击、每维「查看原文」弹窗高亮均为静态代码 + API/数据级证据，未用浏览器逐项点击。
4. **Word/PDF 导出**：属 MVP 范围外，未实现、未测；导出弹窗无格式选择，仅有 Markdown/剪贴板。
5. **金标集人工评级未执行**：PRD #1 的「金标集人工评级 ≥3/5」无金标集；主题重复率按标题去重，未做语义重复检测。
6. **#14 性能未测**：本轮未复测 30/100 篇性能档；T34 的 80 篇重负载基线 3.7s 仅作参考，不是 #14 验收数据。
7. **E4 未构造**：本轮 PDF 回归只测正常/扫描/损坏；>50MB 与 501 页上限未复测。
8. **引文格式覆盖**：坏行实测 RIS/BibTeX/CSV；EndNote 未单独构造；无独立「字段映射预览」界面（仅 parser 元数据+逐条结果）。
9. **对话写回无锚拒绝**：对话/写回属二期（F-06），MVP 无此入口，未测。
10. **evi=brief 仅测默认范围**：未逐一测试 `scope=all&evi=brief` 的全量组合。
11. **语义化模板判定**：见 §3.1 判定口径说明；若 Accept 对「禁止模板化文字」采取更严格解释，需单独判定。

## 8. 第 3 轮结论

- **核心复测条目 #2、#4、#5、#8 全部 PASS**；回归抽查 #6、#7、#1、#15、#17 全部 PASS。最终 145 项断言 0 FAIL。
- **重点确认**：
  - 选题每维证据锚已从模板文字升级为「paperId+page+chunk+excerpt」的真实锚点，32/32 可精确回查原文，禁用的泛化模板句 0 命中。
  - 导出默认=最终选题+Top3 候选、全量/精简/非法参数/字段级一致性均符合 v0.5 修订口径；无参导出与显式 `default/full` 逐字一致。
  - 真实中断-重启-续跑已跑通：中断于 缺口识别 58% 时 80 篇提取结果与缺口已落盘；重启标记 interrupted；resume 从 58% 继续，跳过已完成阶段；最终缺口/选题/锚点/证据/结论/导出与一次跑完基线一致；abandon 后可重跑。
  - 坏行 RIS/BibTeX/CSV 文案均含原因+下一步；编码探测与四入口回归正常。
- **缺陷**：无阻断性缺陷；D-06（EPERM 保存失败无重试/裸 500，测试侧并发读诱发）、D-07（续跑 modeReason 文案未体现续跑）均为低严重度观察，不影响上述 PASS 判定。
- **测试副作用与清理**：新增并保留 T31–T35 测试项目供 Accept 复核（T36 已删除）；`mvp/data/projects.json` 由 508,524 bytes 增至 7,689,208 bytes（SHA-256 见 §1）；临时脚本/结果目录已清理；未修改 `mvp/` 任何实现文件、未修改 PRD/05/06/07/CHANGELOG/dialog。
- **服务状态**：最终测试服务于 **2026-12-06 17:44:51** 停止（PID 52532 退出，`127.0.0.1:8230` 端口已释放）；本轮未修改任何实现代码。
