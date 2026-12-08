# GapSeeker · 文献缺口挖掘助手（MVP v0.3）

> 课程作业 `06-MVP` 交付物 ｜ 清华大学工程管理硕士（MEM）
>
> **直接操作（GitHub Pages，点击即用）**：<https://zhangxin524.github.io/gapseeker-mvp/>
> **源码仓库**：<https://github.com/zhangxin524/gapseeker-mvp>
> **测试报告**：[tests/report.md](tests/report.md)

---

## 1. 它解决什么问题

研究者读完几十篇文献，仍要花大量时间回答一个问题：**「这批文献里，还缺什么没人做？」**

GapSeeker 把这个过程做成一条可复现的管线：

```
文献输入 → 证据抽取 → 缺口识别 → 带证据的选题建议
```

核心原则是 **证据先行**：每一条缺口、每一个选题评分维度，都必须挂着原文摘录作为锚点；摘录在原文里做精确子串核验，核验不通过就标记失效并剔除，没有剩余证据的结论**直接不输出**。

## 2. 三种打开方式

| 方式 | 地址 | 能做什么 |
| --- | --- | --- |
| **A. GitHub Pages 直接操作**（推荐，零依赖） | <https://zhangxin524.github.io/gapseeker-mvp/> | 浏览器里点「载入示例集 → 开始分析」，看缺口/选题/证据、确认否决、导出 Markdown。不需要装任何东西，不需要登录 |
| **B. 本地运行完整版**（含 PDF、引文文件、LLM） | 见第 4 节 | 上传真实 PDF、BibTeX/RIS/CSV，可选接 DeepSeek |
| **C. 读代码 / 下载仓库** | <https://github.com/zhangxin524/gapseeker-mvp> | 全部源码与测试报告 |

### A 与 B 的关系（请对照验收）

`docs/` 下的静态演示版**不是重写的 Demo**：它的分析内核 `docs/engine.js` 由仓库内 `lib/extract.js`、`lib/gap.js`、`lib/topic.js` **原样打包**（只移除 `'use strict'` 与模块加载胶水），因此分块抽取、信号聚合、四分类缺口识别、证据精确子串核验、8 维评分与证据锚的算法和 Node 版**逐行一致**。

差异只在「浏览器拿不到的能力」：PDF 二进制解析（PyMuPDF 子进程）、真实引文文件解析、DeepSeek 外部调用、磁盘 JSON 持久化（改为 localStorage）。因此静态版固定为**离线启发式模式 + 摘要级文本**，界面与报告中都明确标注。

## 3. 界面怎么操作

1. 点 **「载入内置示例集（30 篇）」**（首次打开会自动载入）；
2. 可填「澄清问题」（研究方向 / 排除范围 / 偏好方法），影响选题的「个人适配」维度；
3. 点 **「开始分析」** → 依次看到 5 个阶段：逐篇抽取 → 信号聚合 → 缺口识别 → 选题生成 → 证据核验；
4. 报告页：一页结论（Top 3 缺口 + Top 3 选题）、缺口全景（每条缺口附证据摘录、页码、分块号、强度、核验标记）、选题卡片（8 维评分 + 逐维证据锚）、证据视图；
5. 对缺口/选题点「确认 / 否决 / 撤销」，导出或复制 Markdown（五段式 + 参考文献表 + 证据附录）。

也可以把自己的摘要粘进「粘贴自定义文献」（标题一行 + 摘要正文，篇与篇之间空一行）。

## 4. 本地运行完整版

前置条件：

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| Node.js | ≥ 20 | 服务端与前端（**零第三方 npm 依赖**，全部内置模块） |
| Python + PyMuPDF | 3.10+ | 可选，真实 PDF 文本抽取；不装则仅支持摘要/题录/引文导入 |

```bash
git clone https://github.com/zhangxin524/gapseeker-mvp.git
cd gapseeker-mvp
node server.js          # 或 npm start，默认 http://localhost:8230
```

端口与监听地址可用环境变量覆盖：`PORT`、`HOST`。

## 5. 分析模式与密钥安全

### 5.1 两种模式

| 模式 | 触发条件 | 说明 |
| --- | --- | --- |
| **LLM 模式** | 检测到有效密钥且模型可达 | 逐篇结构化抽取，质量更高，产生 API 费用 |
| **离线模式** | 无密钥 / 服务不可达 / 显式强制 | 本机启发式规则（「然而/仍缺乏/尚未/future work/remains open」等句式与矛盾对），秒级、零费用，界面明示 |

### 5.2 密钥读取顺序（仅本地运行时生效）

1. 环境变量 `DEEPSEEK_API_KEY`
2. 仓库根目录 `config.json`（**已在 `.gitignore` 中，永不提交**）
3. `%USERPROFILE%\.claude\settings.json` 的 `env` 块（只读不搬移）

仓库内只保留 `config.json.example`，密钥字段为空。

### 5.3 公开演示如何保证密钥安全

- **GitHub Pages 版**：浏览器端代码全文公开，里面没有任何密钥，也不可能调用模型——`docs/engine.js` 里的 `llm` 是拒绝调用的桩实现；
- **本地/服务器版**：以强制离线开关启动 `GAPSEEKER_OFFLINE=1 node server.js` 时，`lib/llm.js` 的 `resolveKey()` 第一行即返回空值，**不读环境变量、不读 config.json、不读任何本机配置**，进程内不存在密钥；
- 仓库已开启 GitHub **Secret scanning** 与 **Push protection**，当前扫描告警为 0。

## 6. 目录结构

```
.
├── server.js                 # 完整服务端入口（路由 / 任务 / 存储）
├── lib/
│   ├── storage.js            # 项目/文献/结果 JSON 持久化
│   ├── pdftext.js            # 调用 scripts/pdfextract.py 抽取 PDF 文本
│   ├── parser.js             # BibTeX/RIS/CSV，GBK/UTF-8 编码探测
│   ├── llm.js                # DeepSeek 调用 + 密钥解析 + 成本估算
│   ├── extract.js            # 逐篇结构化抽取（LLM / 离线启发式）
│   ├── gap.js                # 缺口识别（四分类、证据聚合、子串核验）
│   ├── topic.js              # 选题生成（8 维评分 + 证据锚）
│   └── export.js             # Markdown 导出
├── public/                   # 服务版前端单页
├── scripts/pdfextract.py     # PyMuPDF 文本抽取子进程
├── docs/                     # GitHub Pages 静态演示（engine.js 由 lib 打包而来）
├── tools/build-pages-engine.js  # 静态演示内核生成脚本
├── tests/report.md           # 测试报告（11 条验收用例）
├── .github/workflows/        # Pages 自动部署
├── config.json.example
└── data/                     # 运行时数据，已 gitignore
```

## 7. 测试情况

完整报告见 [`tests/report.md`](tests/report.md)。对照 PRD v0.5 §5 适用验收条目（#1、#2、#4、#5、#6、#7、#8、#14、#15、#16、#17），**11 条用例全部 PASS**：缺口产出与证据核验、选题字段与值域、导出内容一致性、重启后数据可恢复、证据精确子串命中、无缺口时的中性返回、损坏/扫描版/加密 PDF 与坏行引文文件、性能与中文文案。

静态演示版的回归：同一份 30 篇示例集分析结果为 **12 条缺口 / 4 个选题**，与 Node 服务版 API 返回结果一致。

## 8. 已知限制

- 静态演示版为离线启发式 + 摘要级文本，不含 PDF 解析与 LLM 调用；
- 无登录与多用户隔离，数据存在浏览器 localStorage，仅供演示；
- 八维评分依据的证据锚取自缺口真实证据，但「逐维对应关系」在 MVP 中按下标轮换，语义更严格的匹配属二期。

## 9. 版本

- v0.3 ｜ 2026-12-06 ｜ 与 PRD v0.5 同步，三权分立（Dev → Test → Accept → 用户终裁）验收通过
- v0.3.1 ｜ 2026-12-08 ｜ 发布 GitHub Pages 静态演示版（`docs/`），修复「演示链接打不开」的交付方式问题
