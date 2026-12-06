'use strict';

/**
 * GapSeeker MVP HTTP 服务（06-开发计划 §3/§5）。
 * 入口：node mvp/server.js；默认 http://localhost:8230
 * 零外部 npm 依赖；数据持久化到 mvp/data/projects.json。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const storage = require('./lib/storage');
const pdftext = require('./lib/pdftext');
const parser = require('./lib/parser');
const llm = require('./lib/llm');
const extractLib = require('./lib/extract');
const gapmod = require('./lib/gap');
const topicmod = require('./lib/topic');
const exporter = require('./lib/export');

const PORT = Number(process.env.PORT || 8230);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const BODY_LIMIT = 85 * 1024 * 1024;
const TASKS = new Map();

/* ============================== 内置示例集（30 篇） ============================== */
/* 20 篇英文 + 10 篇中文；电气/能源 + AI 交叉；每篇 2–5 句摘要。
 * 其中 EN13 标记 failed（模拟 E3），ZH6 标记 scanned（模拟 E1）。
 * 演示数据保留摘要文本，但状态不是 ok 的文献不参与分析（统计与证据链均排除）。 */
const DEMO_PAPERS = [
  {
    title: 'Deep reinforcement learning for microgrid energy management under scarce data',
    authors: 'Y. Zhang', year: '2023', journal: 'IEEE Trans. Smart Grid', lang: 'en',
    abstract: 'Microgrid energy management must cope with limited historical data and rare operating conditions. We propose a deep reinforcement learning framework that combines transfer learning with scenario augmentation for microgrid dispatch. Case studies report lower operating cost than rule-based controllers on a benchmark microgrid. However, the reliability and generalization of these models under small-sample and distribution-shift conditions remain largely unexamined. Future work should build a systematic reliability evaluation protocol for data-scarce energy management scenarios.'
  },
  {
    title: 'Carbon-aware computing in data centers: a survey',
    authors: 'I. Patel', year: '2023', journal: 'ACM Comput. Surv.', lang: 'en',
    abstract: 'Data centers account for a growing share of electricity demand and are increasingly coupled with low-carbon power systems. This survey organizes carbon-aware scheduling, workload migration, and renewable-energy integration approaches for data centers. The reviewed studies report modest but consistent reductions in operational carbon emissions. However, cross-disciplinary evaluation of carbon accounting assumptions, energy-carbon coupling, and data center demand flexibility remains insufficient. Future research should develop shared carbon-aware evaluation methods that couple computing workloads with power system constraints.'
  },
  {
    title: 'A survey of large language models for power systems',
    authors: 'J. Smith', year: '2024', journal: 'arXiv', lang: 'en',
    abstract: 'Large language models (LLMs) are being explored for power system operation, planning, and knowledge assistance. This survey reviews prompting, retrieval augmentation, and fine-tuning approaches that adapt LLMs to power engineering tasks. Reported applications show promising assistance quality in drafting and diagnosis tasks. However, hallucination and safety guarantees for LLMs in critical infrastructure remain unaddressed, and theoretical guarantees are largely missing. Future work should establish trustworthy LLM evaluation and safety assurance frameworks for power systems.'
  },
  {
    title: 'Digital twin enabled distribution network monitoring',
    authors: 'L. Chen', year: '2023', journal: 'Applied Energy', lang: 'en',
    abstract: 'Distribution networks require accurate real-time monitoring to support flexible loads and distributed generation. We develop a digital twin platform that fuses sensor measurements with a physics-based network model for state estimation. The platform tracks voltage and power flow states more accurately than static estimators in field trials. However, synchronization between the digital twin and the physical network degrades under communication delay, and verification of twin fidelity remains limited. Future work should design adaptive synchronization and validation methods for real-time digital twins.'
  },
  {
    title: 'Green scheduling of cloud data centers with renewable energy',
    authors: 'M. Garcia', year: '2022', journal: 'IEEE Trans. Sustainable Computing', lang: 'en',
    abstract: 'Cloud data centers can shift flexible workloads to follow renewable generation and reduce carbon emissions. We formulate green scheduling as a stochastic optimization problem and solve it with a rolling-horizon heuristic. Simulations show reduced energy cost and carbon footprint under variable renewable supply. However, existing evaluations rarely connect data center energy consumption with power system carbon intensity and sustainability constraints. Future research should develop cross-disciplinary assessment methods for carbon-aware data center operations.'
  },
  {
    title: 'Federated learning for smart meter data privacy',
    authors: 'M. Wang', year: '2024', journal: 'IEEE IoT Journal', lang: 'en',
    abstract: 'Smart meter analytics can reveal sensitive household behavior, motivating privacy-preserving learning. We apply federated learning to train load profiling models without centralizing raw meter data. Recent aggregation methods have successfully solved basic privacy leakage in isolated benchmarks. However, communication overhead and non-IID meter data remain open challenges, and few works address power-system-specific privacy constraints. Future work should design efficient federated learning protocols for real-time grid analytics.'
  },
  {
    title: 'AI-based bidding in electricity markets: fairness and regulation',
    authors: 'R. Fischer', year: '2023', journal: 'Energy Economics', lang: 'en',
    abstract: 'Autonomous bidding agents are entering electricity markets, raising concerns about fairness and regulatory compliance. We model reinforcement-learning bidders in a day-ahead market simulation and compare outcomes across market rules. The simulations reveal substantial price impacts when agents learn strategic bidding. However, fairness of AI trading decisions is rarely quantified, and regulatory compliance methods are largely absent. Future work should develop fairness metrics and audit mechanisms for AI-enabled electricity markets.'
  },
  {
    title: 'Transformer models for wind power forecasting under distribution shift',
    authors: 'K. Li', year: '2023', journal: 'Energy', lang: 'en',
    abstract: 'Wind power forecasting models often degrade when weather regimes and turbine conditions change. We train a transformer forecaster with domain adaptation on multi-site wind data. The model improves short-horizon forecasts relative to recurrent baselines. However, online model updating under concept drift remains insufficiently studied, and retraining schedules are usually heuristic. Future work should develop drift-aware forecast updating methods with uncertainty quantification.'
  },
  {
    title: 'Resilience assessment of distribution networks under extreme weather',
    authors: 'A. Rossi', year: '2022', journal: 'IEEE Trans. Power Delivery', lang: 'en',
    abstract: 'Extreme weather events increasingly threaten distribution network resilience and outage recovery. We combine outage data with scenario simulation to assess resilience under storm and flood hazards. The framework identifies critical feeders and restoration bottlenecks. However, data scarcity under rare extreme weather limits validation, and standardized resilience metrics remain missing. Future work should integrate multi-source data and validated metrics for resilience assessment.'
  },
  {
    title: 'Graph neural networks for fault localization in distribution grids',
    authors: 'R. Kumar', year: '2024', journal: 'arXiv', lang: 'en',
    abstract: 'Graph neural networks (GNNs) exploit network topology for fault localization in distribution grids. We design a GNN model trained on simulated fault scenarios with varying topology and measurement noise. The model localizes faults accurately on the training feeder set. However, generalization to unseen topologies remains limited, and the interpretability of GNN fault decisions is rarely addressed. Future work should develop topology-invariant and explainable GNN fault localization methods.'
  },
  {
    title: 'Privacy-preserving federated energy analytics in multi-energy systems',
    authors: 'S. Park', year: '2023', journal: 'IEEE Access', lang: 'en',
    abstract: 'Multi-energy systems generate heterogeneous data that are difficult to share across operators. We present a federated analytics architecture for privacy-preserving load and flexibility estimation. The architecture reduces raw data exchange while maintaining acceptable estimation error. However, communication overhead and non-IID data across energy carriers remain open challenges, and secure aggregation is rarely evaluated at grid scale. Future work should benchmark federated energy analytics under realistic communication constraints.'
  },
  {
    title: 'Benchmarking AI models for energy system applications: a meta-review',
    authors: 'C. Brown', year: '2024', journal: 'Renewable and Sustainable Energy Reviews', lang: 'en',
    abstract: 'AI models for energy systems are evaluated with heterogeneous datasets and protocols, complicating comparison. This meta-review collects evaluation practices from studies on forecasting, dispatch, and grid monitoring. The review documents wide variation in data splits, metrics, and reporting. However, the field lacks standardized benchmarks and comparable evaluation protocols, making reported gains difficult to verify. Future work should establish open benchmarks and reproducibility standards for AI in energy systems.'
  },
  {
    title: 'Small-sample reliability evaluation of AI models for power equipment',
    authors: 'D. Miller', year: '2021', journal: 'IEEE Trans. Power Syst.', lang: 'en',
    abstract: 'Power equipment AI models are often trained with scarce failure samples, making reliability claims fragile. We propose a small-sample evaluation protocol that combines bootstrap confidence intervals and stress testing. The protocol exposes larger performance variance than standard hold-out evaluation. However, the generalizability of the protocol across equipment types remains unclear, and validation on field data is scarce. Future work should extend the protocol to multi-source equipment datasets.',
    parseStatus: 'failed'
  },
  {
    title: 'Multi-agent reinforcement learning for distribution network reconfiguration',
    authors: 'H. Sato', year: '2024', journal: 'arXiv', lang: 'en',
    abstract: 'Distribution network reconfiguration can reduce losses and restore service after faults. We formulate reconfiguration as a multi-agent reinforcement learning problem with local switch controllers. The agents reduce outage duration in simulated fault scenarios. However, scalability to large networks and safety constraints during exploration remain insufficiently addressed. Future work should develop safe and scalable multi-agent learning for network reconfiguration.'
  },
  {
    title: 'Hallucination and safety of large language models in power dispatch',
    authors: 'L. Zhang', year: '2024', journal: 'IEEE Trans. Smart Grid', lang: 'en',
    abstract: 'Large language models are proposed as assistants for power dispatch decisions, yet their hallucination risk is poorly understood. We evaluate several LLMs on dispatch question answering and constraint reasoning tasks. The models answer common questions fluently but make constraint errors under unusual operating conditions. However, safety guarantees and theoretical foundations for LLM-based dispatch remain missing, and hallucination detection is rarely systematic. Future work should build verifiable LLM assistants with formal safety constraints.'
  },
  {
    title: 'Explainable AI for power system operators: a review',
    authors: 'A. Gupta', year: '2024', journal: 'arXiv', lang: 'en',
    abstract: 'Power system operators need to understand and trust AI recommendations during dispatch and restoration. This review examines explanation methods for forecasting, fault diagnosis, and decision support tools. The reviewed work shows that feature attribution is the most common explanation approach. However, operator-facing explanations and black-box decision support remain little studied, and evaluation with real dispatchers is scarce. Future work should design interpretable interfaces and operator-centered evaluation for explainable AI.'
  },
  {
    title: 'Real-time state estimation with digital twins for active distribution networks',
    authors: 'B. Torres', year: '2023', journal: 'Solar Energy', lang: 'en',
    abstract: 'Active distribution networks with high photovoltaic penetration require fast and reliable state estimation. We build a digital twin that combines smart meter data with a network model for real-time monitoring. The twin improves voltage estimation accuracy under high photovoltaic output. However, model synchronization under communication delay remains limited, and validation of digital twin fidelity is rarely reported. Future work should develop verifiable real-time synchronization methods for distribution digital twins.'
  },
  {
    title: 'Scalable multi-agent control for resilient microgrids',
    authors: 'T. Nguyen', year: '2023', journal: 'IEEE Trans. Power Syst.', lang: 'en',
    abstract: 'Microgrids need coordinated control to remain resilient during islanding and component failures. We propose a multi-agent reinforcement learning controller with decentralized observation sharing. The controller maintains voltage and frequency in simulated islanding events. However, scalability and safety guarantees for multi-agent reinforcement learning remain insufficiently studied. Future work should establish safe multi-agent control methods for large microgrid clusters.'
  },
  {
    title: 'Standardized benchmarks for AI in energy systems: status and gaps',
    authors: 'E. Johnson', year: '2023', journal: 'Int. J. Forecasting', lang: 'en',
    abstract: 'Progress in AI for energy systems depends on benchmarks that support fair comparison. We survey benchmark datasets and evaluation protocols used in forecasting and grid operation studies. The survey finds that most benchmarks are task-specific and not standardized across studies. However, standardized evaluation protocols and reproducible baselines remain missing, and comparability across papers is limited. Future work should build community benchmarks with open data and evaluation standards.'
  },
  {
    title: 'Online updating of load forecasting models under concept drift',
    authors: 'P. Silva', year: '2022', journal: 'Applied Energy', lang: 'en',
    abstract: 'Load forecasting models face concept drift caused by demand response, electric vehicles, and changing weather patterns. We develop an online updating method that retrains a gradient boosting forecaster when drift is detected. The method reduces forecast error after abrupt demand changes. However, online model updating under concept drift is rarely validated across seasons, and retraining policies remain heuristic. Future work should develop drift-aware forecast updates with uncertainty quantification.'
  },
  {
    title: '基于迁移学习的小样本电力设备缺陷检测',
    authors: '王磊', year: '2022', journal: '电力系统自动化', lang: 'zh',
    abstract: '电力设备缺陷样本稀缺，传统深度学习模型在小样本条件下容易过拟合。本文提出一种结合迁移学习与数据增强的缺陷检测方法。实验表明该方法在少量标注样本下取得较高检测精度。然而，模型在小样本与分布漂移场景下的可靠性评估方法仍然缺失，泛化能力缺乏系统验证。未来应构建面向数据稀缺场景的可靠性评估协议。'
  },
  {
    title: '基于图神经网络的配电网故障定位方法',
    authors: '陈晨', year: '2023', journal: '电力系统保护与控制', lang: 'zh',
    abstract: '配电网拓扑结构复杂，故障定位需要同时利用节点连接关系与量测信息。本文构建图神经网络模型，在仿真故障场景中学习拓扑与故障位置之间的映射。算例表明该模型在训练拓扑上具有较高定位准确率。然而，图神经网络对未见拓扑的泛化能力不足，故障定位结果的可解释性也较少被研究。未来应研究跨拓扑可解释的图神经网络故障定位方法。'
  },
  {
    title: '小样本条件下新能源功率预测的可靠性评估',
    authors: '李华', year: '2023', journal: '中国电机工程学报', lang: 'zh',
    abstract: '新能源功率预测常受极端天气与数据缺失影响，可用训练样本有限。本文比较迁移学习与集成学习在小样本功率预测中的表现。结果表明迁移学习能够降低部分场景的预测误差。然而，小样本条件下预测模型的可靠性评估仍缺乏统一方法，分布漂移下的泛化能力研究不足。未来应建立小样本新能源功率预测的可靠性评估框架。'
  },
  {
    title: '大语言模型在电力调度中的应用与可信性挑战',
    authors: '刘洋', year: '2024', journal: '电力系统保护与控制', lang: 'zh',
    abstract: '大语言模型开始进入电力调度问答、规程检索与辅助决策场景。本文梳理大语言模型在电力调度中的提示工程、检索增强与微调方法。已有应用在常见调度问答中表现出较好的语言理解能力。然而，大模型输出的可靠性尚缺乏理论支撑，幻觉检测与安全约束保障研究不足。未来应建立面向电力调度的大模型可信性评估与安全约束机制。'
  },
  {
    title: '考虑极端天气的配电网韧性评估方法',
    authors: '赵敏', year: '2022', journal: '电网技术', lang: 'zh',
    abstract: '极端天气导致配电网故障与停电风险上升，韧性评估成为规划与运维的重要依据。本文结合故障场景模拟与停电数据，构建配电网韧性评估流程。算例识别出关键馈线与恢复薄弱环节。然而，极端天气样本稀缺使评估结果难以验证，统一的韧性指标仍然缺失。未来应融合多源数据并建立可验证的韧性评估指标。'
  },
  {
    title: '数字孪生驱动的配电网实时监测平台',
    authors: '孙丽', year: '2022', journal: '中国电力', lang: 'zh',
    abstract: '配电网实时监测需要融合多源量测与网络模型。本文设计数字孪生平台，实现配电网状态估计与实时监测。平台在某示范区的电压监测中取得较好效果。然而，数字孪生模型同步与保真度验证仍然不足。未来应研究可验证的实时同步方法。',
    parseStatus: 'scanned'
  },
  {
    title: '基于联邦学习的综合能源系统优化调度',
    authors: '吴倩', year: '2024', journal: '中国电机工程学报', lang: 'zh',
    abstract: '综合能源系统数据分散在不同运营主体，集中式训练面临隐私与通信约束。本文提出联邦学习框架，在不共享原始数据的前提下训练综合能源调度模型。已有聚合方法在仿真中成功解决了基础隐私泄露问题。然而，非独立同分布数据与通信开销仍是开放挑战，联邦学习在能源系统中的安全聚合评估较少。未来应研究面向综合能源系统的隐私保护与通信优化方法。'
  },
  {
    title: '电力市场中的 AI 决策：公平性与可解释性',
    authors: '周强', year: '2024', journal: '电力自动化设备', lang: 'zh',
    abstract: '人工智能代理参与电力市场报价与交易，带来公平性与监管合规问题。本文构建强化学习报价代理，并在日前市场仿真中比较不同市场规则。仿真显示智能代理会显著改变市场价格结果。然而，AI 交易决策的公平性缺少量化评估手段，监管合规方法仍不明确。未来应建立面向电力市场的公平性指标与审计机制。'
  },
  {
    title: '面向电网调度员的可解释人工智能研究进展',
    authors: '郑涛', year: '2023', journal: '电力系统自动化', lang: 'zh',
    abstract: '电网调度员需要理解 AI 建议的依据，才能在调度与故障处置中建立信任。本文综述面向调度员的可解释人工智能方法，覆盖特征归因、规则解释与可视化界面。现有研究多采用特征归因，解释效果评价仍以离线指标为主。然而，面向调度员的解释界面研究较少，黑箱决策支持的真实调度员评估稀缺。未来应开展以调度员为中心的可解释界面与评估研究。'
  },
  {
    title: '数据驱动的新能源功率预测模型在线更新研究',
    authors: '郑涛', year: '2023', journal: '太阳能学报', lang: 'zh',
    abstract: '新能源功率预测模型在天气与装机变化下容易出现性能退化。本文提出一种基于漂移检测的在线更新方法，对功率预测模型进行增量重训练。实验表明该方法在突变天气后能够降低预测误差。然而，功率预测模型的在线更新策略仍多为启发式，跨季节的概念漂移适应研究不足。未来应研究漂移感知的功率预测在线更新方法。'
  }
];

/* ============================== 工具 ============================== */

function httpError(status, message, extra) {
  const err = new Error(message);
  err.status = status;
  if (extra) Object.assign(err, extra);
  return err;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function summarizeResults(results) {
  const s = { added: 0, duplicate: 0, bad: 0, ok: 0, scanned: 0, failed: 0, big: 0 };
  for (const r of results || []) {
    if (r.status === 'added') {
      s.added += 1;
      const ps = r.paper && r.paper.parseStatus;
      if (ps && s[ps] != null) s[ps] += 1;
    } else if (r.status === 'duplicate') s.duplicate += 1;
    else if (r.status === 'bad') s.bad += 1;
  }
  return s;
}

function publicPaper(p) {
  return {
    id: p.id,
    title: p.title,
    authors: p.authors || '',
    year: p.year || '',
    journal: p.journal || '',
    doi: p.doi || '',
    lang: p.lang || 'en',
    sourceType: p.sourceType || 'pdf',
    parseStatus: p.parseStatus || 'ok',
    abstractOnly: !!p.abstractOnly,
    hasText: !!(p.fullText && String(p.fullText).trim()),
    textLength: p.fullText ? String(p.fullText).length : 0,
    pageCount: p.pageCount || (Array.isArray(p.pageTexts) ? p.pageTexts.length : 0),
    note: p.note || '',
    error: p.error || null
  };
}

function projectSummary(p) {
  if (!p) return null;
  const byStatus = {};
  (p.papers || []).forEach((x) => {
    byStatus[x.parseStatus || 'ok'] = (byStatus[x.parseStatus || 'ok'] || 0) + 1;
  });
  return {
    name: p.name,
    createdAt: p.createdAt,
    paperCount: (p.papers || []).length,
    papersByStatus: byStatus,
    analysisStatus: p.analysis ? p.analysis.status : 'none',
    gapCount: p.analysis && Array.isArray(p.analysis.gaps) ? p.analysis.gaps.length : 0,
    topicCount: p.analysis && Array.isArray(p.analysis.topics) ? p.analysis.topics.length : 0,
    mode: p.analysis ? p.analysis.mode : null,
    model: p.analysis ? p.analysis.model : null,
    updatedAt: p.analysis ? p.analysis.updatedAt : null
  };
}

function makePaper(fields) {
  const fullText = String(fields.fullText || '');
  const pageTexts = Array.isArray(fields.pageTexts)
    ? fields.pageTexts
    : (fullText ? [{ page: 1, text: fullText }] : []);
  return {
    id: fields.id || storage.newId('p'),
    title: String(fields.title || '').trim() || '（无标题）',
    authors: String(fields.authors || '').trim(),
    year: String(fields.year || '').trim(),
    journal: String(fields.journal || '').trim(),
    doi: String(fields.doi || '').trim(),
    lang: fields.lang || parser.detectLang(fields.title + ' ' + fullText.slice(0, 2000)),
    sourceType: fields.sourceType || 'abstract',
    parseStatus: fields.parseStatus || 'ok',
    fullText,
    pageTexts,
    abstractOnly: !!fields.abstractOnly,
    pageCount: Number(fields.pageCount) || pageTexts.length,
    error: fields.error || null,
    note: fields.note || ''
  };
}

function appendPaper(projectName, paper, results, successMessage) {
  const project = storage.getProject(projectName);
  if (!project) throw httpError(404, '项目不存在或已被删除。下一步：返回项目列表重新打开。');
  const duplicate = parser.findDuplicate(paper, project.papers);
  if (duplicate.duplicate) {
    results.push({
      status: 'duplicate',
      title: paper.title,
      message: `疑似重复文献，已跳过（${duplicate.reason}）。匹配已有文献：《${duplicate.match.title}》。如需保留，请修改标题后重新导入。`,
      matchTitle: duplicate.match.title,
      reason: duplicate.reason
    });
    return { added: false };
  }
  project.papers.push(paper);
  storage.saveProject(project);
  const message = successMessage
    || (paper.error && paper.error.message ? paper.error.message : '已导入');
  results.push({ status: 'added', title: paper.title, paper: publicPaper(paper), message });
  return { added: true };
}

function normalizeClarify(input) {
  const src = input && typeof input === 'object' ? input : {};
  const cut = (v) => String(v == null ? '' : v).trim().slice(0, 300);
  return {
    q1: cut(src.q1 || src.researchDirection || ''),
    q2: cut(src.q2 || src.exclude || ''),
    q3: cut(src.q3 || src.method || '')
  };
}

/* ============================== 导入 ============================== */

async function addPdfs(project, body) {
  const files = [];
  if (Array.isArray(body.files)) {
    body.files.forEach((f) => {
      if (f) files.push({ name: f.name || f.filename || '未命名.pdf', data: f.base64 || f.pdf || f.data });
    });
  } else if (body.pdf || body.base64) {
    files.push({ name: body.filename || body.name || '未命名.pdf', data: body.pdf || body.base64 });
  }
  if (!files.length) {
    throw httpError(400, '没有收到 PDF 文件。下一步：重新选择 PDF 后上传。');
  }
  const results = [];
  for (const f of files) {
    const filename = path.basename(String(f.name || '未命名.pdf'));
    const title = filename.replace(/\.pdf$/i, '').trim() || '未命名 PDF';
    const id = storage.newId('p');
    const extracted = await pdftext.extractPdf(project.name, id, f.data);
    if (extracted.status === 'ok') {
      const paper = makePaper({
        id,
        title,
        lang: parser.detectLang(extracted.text.slice(0, 3000)),
        sourceType: 'pdf',
        parseStatus: 'ok',
        fullText: extracted.text,
        pageTexts: extracted.pageTexts,
        abstractOnly: false,
        pageCount: extracted.pages
      });
      appendPaper(project.name, paper, results, 'PDF 解析成功，已导入');
    } else {
      const paper = makePaper({
        id,
        title,
        lang: parser.detectLang(title),
        sourceType: 'pdf',
        parseStatus: extracted.status,
        fullText: '',
        pageTexts: [],
        abstractOnly: false,
        pageCount: extracted.pages || 0,
        error: extracted.error,
        note: extracted.status === 'scanned'
          ? '可改用「摘要段落粘贴」导入该篇的摘要。'
          : '该篇未进入分析，不影响其余文献。'
      });
      appendPaper(project.name, paper, results, extracted.error.message);
    }
  }
  return { results };
}

function addAbstracts(project, body) {
  const text = String(body.text || '');
  if (!text.trim()) {
    throw httpError(400, '摘要文本为空。下一步：粘贴文献摘要后重试。');
  }
  const blocks = text.split(/\n\s*\n+/).map((s) => s.trim()).filter(Boolean);
  const results = [];
  blocks.forEach((block, idx) => {
    const sentences = extractLib.splitSentences(block);
    let title = idx === 0 && body.title ? String(body.title).trim() : String(sentences[0] || block);
    title = title.replace(/[。.!?！？]+$/g, '').slice(0, 90);
    const paper = makePaper({
      title,
      authors: body.authors || '',
      year: body.year || '',
      journal: body.journal || '',
      doi: body.doi || '',
      lang: body.lang || parser.detectLang(block),
      sourceType: 'abstract',
      fullText: block,
      pageTexts: [{ page: 1, text: block }],
      parseStatus: 'ok',
      abstractOnly: true
    });
    appendPaper(project.name, paper, results, '已作为「仅摘要级」文献导入');
  });
  return { results };
}

function addMeta(project, body) {
  const lines = String(body.text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) {
    throw httpError(400, '题录文本为空。下一步：每行粘贴一条标题或 DOI 后重试。');
  }
  const results = [];
  for (const line of lines) {
    let title = '';
    let authors = '';
    let year = '';
    let journal = '';
    let doi = '';
    if (line.includes('|')) {
      const parts = line.split('|').map((s) => s.trim());
      title = parts[0] || '';
      authors = parts[1] || '';
      year = parts[2] || '';
      journal = parts[3] || '';
      doi = parts[4] || '';
    } else {
      title = line;
    }
    if (!title) {
      results.push({
        status: 'bad',
        title: line,
        message: '该行缺少标题，已跳过。下一步：按「标题|作者|年份|期刊|DOI」格式补全后重试。'
      });
      continue;
    }
    const isDoi = /^10\.\d{4,9}\//i.test(title) || /^https?:\/\/(dx\.)?doi\.org\//i.test(title);
    if (isDoi) {
      doi = title.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
      title = 'DOI: ' + doi;
    }
    const note = isDoi
      ? '未联网解析 DOI（CrossRef 属二期）。下一步：可补充摘要后重新导入，或手工补录题目/作者。'
      : '仅题录，无全文/摘要，不参与证据抽取。下一步：可补充摘要后重新导入。';
    const paper = makePaper({
      title,
      authors,
      year,
      journal,
      doi,
      lang: parser.detectLang(title),
      sourceType: 'meta',
      fullText: '',
      pageTexts: [],
      parseStatus: 'ok',
      abstractOnly: true,
      note
    });
    appendPaper(project.name, paper, results, '已保存题录（不参与证据抽取）');
  }
  return { results };
}

function addBib(project, body) {
  let buf = null;
  if (body.contentBase64) {
    const b64 = String(body.contentBase64).replace(/^data:[^;]*;base64,/, '');
    buf = Buffer.from(b64, 'base64');
  } else if (body.content != null) {
    buf = Buffer.from(String(body.content), 'utf8');
  } else if (body.text != null) {
    buf = Buffer.from(String(body.text), 'utf8');
  }
  if (!buf) {
    throw httpError(400, '没有收到引文文件内容。下一步：重新选择 BibTeX/RIS/EndNote/CSV 文件后重试。');
  }
  const parsed = parser.parseCitationBuffer(buf, body.filename || 'citations');
  const results = [];
  for (const record of parsed.records) {
    const paper = makePaper({
      title: record.title,
      authors: record.authors,
      year: record.year,
      journal: record.journal,
      doi: record.doi,
      lang: record.lang,
      sourceType: 'bib',
      fullText: record.abstract || '',
      pageTexts: record.abstract ? [{ page: 1, text: record.abstract }] : [],
      parseStatus: 'ok',
      abstractOnly: !!record.abstract,
      note: record.abstract ? '' : '仅题录，无摘要，不参与证据抽取。'
    });
    appendPaper(
      project.name,
      paper,
      results,
      record.abstract ? '已导入（摘要级）' : '已导入题录（无摘要，不参与证据抽取）'
    );
  }
  for (const bad of parsed.badLines) {
    const reason = String(bad.reason || '').trim();
    const sep = /[。.!?！？]$/.test(reason) ? '' : '。';
    results.push({
      status: 'bad',
      title: '第 ' + bad.line + ' 行',
      message: '坏行已跳过：' + reason + sep + '原文片段：' + bad.snippet
    });
  }
  if (!parsed.records.length && !parsed.badLines.length) {
    results.push({
      status: 'bad',
      title: parsed.filename || '引文文件',
      message: '未解析出任何引文记录。下一步：检查文件格式是否为 BibTeX/RIS/EndNote/CSV。'
    });
  }
  return {
    results,
    parser: {
      format: parsed.format,
      encoding: parsed.encoding,
      bom: parsed.bom,
      recordCount: parsed.records.length,
      badLines: parsed.badLines
    }
  };
}

async function handleAddPapers(req, res, project) {
  const body = await readJson(req);
  const type = String(body.type || '').toLowerCase();
  let payload;
  if (type === 'pdf' || body.pdf || body.files) {
    payload = await addPdfs(project, body);
  } else if (type === 'bib' || body.contentBase64 != null || body.bib != null) {
    payload = addBib(project, body);
  } else if (type === 'meta') {
    payload = addMeta(project, body);
  } else if (type === 'abstract' || body.text != null) {
    payload = addAbstracts(project, body);
  } else {
    throw httpError(400, '无法识别导入类型。下一步：选择 PDF/题录/摘要/引文文件之一后重试。');
  }
  const latest = storage.getProject(project.name);
  sendJson(res, 200, {
    results: payload.results,
    parser: payload.parser || null,
    summary: summarizeResults(payload.results),
    project: projectSummary(latest)
  });
}

function handleDemoFill(req, res) {
  return readJson(req).then((body) => {
    const name = storage.validateProjectName(body.name || '示例项目（30 篇）');
    let project = storage.getProject(name);
    let created = false;
    if (!project) {
      project = storage.createProject(name);
      created = true;
    }
    const results = [];
    for (const demo of DEMO_PAPERS) {
      const status = demo.parseStatus || 'ok';
      let error = null;
      if (status === 'scanned') {
        error = {
          code: 'E1',
          message: '未检测到可提取的文字（演示数据：模拟扫描版 PDF）。下一步：改用「摘要段落粘贴」导入该篇摘要。'
        };
      } else if (status === 'failed') {
        error = {
          code: 'E3',
          message: 'PDF 解析失败（演示数据：模拟损坏/乱码 PDF）。下一步：跳过该篇，改用摘要/题录导入。'
        };
      }
      const paper = makePaper({
        title: demo.title,
        authors: demo.authors,
        year: demo.year,
        journal: demo.journal,
        lang: demo.lang,
        sourceType: 'pdf',
        parseStatus: status,
        fullText: demo.abstract,
        pageTexts: [{ page: 1, text: demo.abstract }],
        abstractOnly: true,
        error,
        note: status === 'ok'
          ? '演示数据：仅摘要级文本，用于快速体验证据链。'
          : '演示数据：保留摘要文本，但状态不是 ok，不参与分析。'
      });
      appendPaper(name, paper, results, status === 'ok'
        ? '已导入（演示摘要）'
        : error.message);
    }
    sendJson(res, created ? 201 : 200, {
      project: projectSummary(storage.getProject(name)),
      created,
      total: DEMO_PAPERS.length,
      summary: summarizeResults(results),
      results,
      message: `内置示例集共 ${DEMO_PAPERS.length} 篇（20 英文 + 10 中文，含 1 篇扫描版、1 篇解析失败）。`
    });
  });
}

/* ============================== 分析 ============================== */

function estimateEta(task) {
  if (!task || task.done) return 0;
  const elapsed = Date.now() - task.startedAt;
  if (task.progress <= 2) return null;
  const remaining = (elapsed / task.progress) * (100 - task.progress);
  return Math.max(0, Math.round(remaining / 1000));
}

function emptyReason(analyzableCount, totalCount) {
  if (analyzableCount === 0) {
    return '没有可参与分析的文献（全部为解析失败、扫描版或仅题录）。下一步：改用「摘要段落粘贴」导入带摘要的文献，或修复 PDF 后重试。';
  }
  return `这批文献（可参与分析 ${analyzableCount} 篇，共 ${totalCount} 篇）中未找到 ≥2 篇独立文献共同指向的候选缺口，可能是主题过于分散或文献量不足。下一步：补充 20–30 篇同方向文献，或放宽澄清问题中的排除范围后重跑。`;
}

function buildConclusion(gaps, topics, papers, options) {
  const opts = options || {};
  const paperById = new Map((papers || []).map((p) => [p.id, p]));
  const deniedGaps = new Set((gaps || []).filter((g) => g.status === 'denied').map((g) => g.id));
  const topGaps = (gaps || []).filter((g) => g.status !== 'denied').slice(0, 3);
  const topTopics = (topics || [])
    .filter((t) => t.status !== 'denied' && !deniedGaps.has(t.gapId))
    .slice(0, 3);

  const gapBriefs = topGaps.map((g) => ({
    id: g.id,
    title: g.title,
    cat: g.cat,
    support: g.support,
    con: g.con,
    doubt: !!g.doubt,
    evidence: (g.evidence || []).slice(0, 2).map((e) => ({
      paperTitle: e.paperTitle || (paperById.get(e.paperId) || {}).title || e.paperId,
      page: e.page,
      chunk: e.chunk,
      excerpt: e.excerpt,
      strength: e.strength
    }))
  }));
  const topicBriefs = topTopics.map((t) => ({
    id: t.id,
    title: t.title,
    gapId: t.gapId,
    gapTitle: t.gapTitle,
    dims: t.dims,
    total: t.total,
    refs: (t.refs || []).map((id) => {
      const p = paperById.get(id);
      return p ? p.title : id;
    })
  }));

  const lines = [];
  lines.push('【Top 3 研究缺口】');
  if (!gapBriefs.length) {
    lines.push('（无达到证据门槛的缺口）');
  } else {
    gapBriefs.forEach((g, i) => {
      lines.push(`${i + 1}. [${g.cat}] ${g.title}（支持 ${g.support} / 反向 ${g.con}${g.doubt ? ' · 存疑' : ''}）`);
      g.evidence.forEach((e) => {
        lines.push(`   - 《${e.paperTitle}》第 ${e.page} 页 · 分块 ${e.chunk}：「${String(e.excerpt).replace(/\s+/g, ' ')}」`);
      });
    });
  }
  lines.push('');
  lines.push('【Top 3 选题】');
  if (!topicBriefs.length) {
    lines.push('（无选题）');
  } else {
    topicBriefs.forEach((t, i) => {
      lines.push(`${i + 1}. ${t.title}（对应缺口：${t.gapTitle || t.gapId}；8 维均分：${t.total}/5）`);
    });
  }
  lines.push('');
  lines.push(`分析模式：${opts.mode === 'llm' ? 'LLM（' + (opts.model || 'DeepSeek') + '）' : '离线模式'}。创新性评估仅相对本文献集，未做全球新颖性检索。`);

  return {
    topGaps: gapBriefs,
    topTopics: topicBriefs,
    text: lines.join('\n'),
    empty: gapBriefs.length === 0 && topicBriefs.length === 0
  };
}

const ANALYSIS_STAGES = ['准备', '解析与分块', '结构化提取', '缺口识别', '选题生成', '证据核验', '报告生成'];

function analysisStageIndex(stage) {
  return ANALYSIS_STAGES.indexOf(String(stage || ''));
}

function initialAnalysisCheckpoint(clarify) {
  const now = Date.now();
  return {
    stage: '准备',
    progress: 0,
    donePapers: [],
    costSoFar: 0,
    startedAt: now,
    updatedAt: now,
    mode: null,
    model: null,
    modeReason: null,
    clarify,
    usage: { prompt_tokens: 0, completion_tokens: 0 },
    extractions: [],
    gaps: null,
    gapStats: null,
    topics: null
  };
}

async function runAnalysis(name, task, clarify, requestedModel, resume) {
  const started = Date.now();
  const resumeCp = resume && resume.checkpoint ? resume.checkpoint : null;
  const resumeIdx = resumeCp ? analysisStageIndex(resumeCp.stage) : -1;
  const update = (patch) => {
    Object.assign(task, patch, { updatedAt: Date.now() });
  };

  try {
    let project = storage.getProject(name);
    if (!project) throw new Error('项目不存在或已被删除。');
    project.analysis = project.analysis || {};

    const totalPapers = project.papers.length;
    const papers = project.papers.filter((p) => p.parseStatus === 'ok' && String(p.fullText || '').trim());
    const skipped = totalPapers - papers.length;
    const analyzableIds = new Set(papers.map((p) => p.id));
    const totalChars = papers.reduce((sum, p) => sum + String(p.fullText || '').length, 0);

    let modeInfo = null;
    if (resumeIdx >= 1 && resumeCp && resumeCp.mode) {
      modeInfo = {
        mode: resumeCp.mode,
        model: resumeCp.model,
        reason: resumeCp.modeReason || '恢复续跑：沿用上次分析模式。'
      };
    }

    const checkpointStartedAt = resumeCp && resumeCp.startedAt ? resumeCp.startedAt : started;
    const usage = {
      prompt_tokens: resumeCp && resumeCp.usage ? Number(resumeCp.usage.prompt_tokens) || 0 : 0,
      completion_tokens: resumeCp && resumeCp.usage ? Number(resumeCp.usage.completion_tokens) || 0 : 0
    };
    const extractions = Array.isArray(resumeCp && resumeCp.extractions)
      ? resumeCp.extractions.filter((e) => e && analyzableIds.has(e.paperId))
      : [];
    const donePapers = new Set(extractions.map((e) => e.paperId));
    const clarifyState = (resumeCp && resumeCp.clarify) || clarify;
    let gapsState = Array.isArray(resumeCp && resumeCp.gaps) ? resumeCp.gaps : null;
    let gapStatsState = (resumeCp && resumeCp.gapStats) || null;
    let topicsState = Array.isArray(resumeCp && resumeCp.topics) ? resumeCp.topics : null;

    const costNow = () => llm.computeCost({
      usage,
      mode: modeInfo ? modeInfo.mode : (project.analysis.mode || 'offline'),
      textChars: totalChars,
      paperCount: papers.length
    });
    // 检查点写入 project.analysis.task，供服务重启后恢复续跑。
    const writeCheckpoint = () => {
      const latest = storage.getProject(name);
      if (!latest) return;
      latest.analysis = latest.analysis || {};
      latest.analysis.task = {
        stage: task.stage,
        progress: task.progress,
        donePapers: Array.from(donePapers),
        costSoFar: costNow().usd,
        startedAt: checkpointStartedAt,
        updatedAt: Date.now(),
        mode: modeInfo ? modeInfo.mode : (latest.analysis.mode || null),
        model: modeInfo ? modeInfo.model : (latest.analysis.model || null),
        modeReason: modeInfo ? modeInfo.reason : (latest.analysis.modeReason || null),
        clarify: clarifyState,
        usage: { prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens },
        extractions,
        gaps: gapsState,
        gapStats: gapStatsState,
        topics: topicsState
      };
      storage.saveProject(latest);
    };

    /* ① 准备：检测模型与密钥（恢复自后续阶段时沿用检查点模式，不重复执行） */
    if (resumeIdx < 1 || !modeInfo) {
      update({ stage: '准备', progress: 2, detail: resumeCp ? '恢复续跑：重新检测模型与密钥…' : '检测模型与密钥…' });
      writeCheckpoint();
      modeInfo = await llm.resolveMode(requestedModel);
      update({
        mode: modeInfo.mode,
        model: modeInfo.model,
        detail: modeInfo.mode === 'llm' ? '已连接 DeepSeek，开始分析' : '离线模式（本机启发式分析）',
        progress: 6
      });
    } else {
      update({
        mode: modeInfo.mode,
        model: modeInfo.model,
        stage: resumeCp.stage || task.stage,
        progress: Number(resumeCp.progress) || task.progress,
        detail: `恢复续跑：从「${resumeCp.stage}」继续（已完成阶段不重复执行）`
      });
    }
    project = storage.getProject(name);
    if (!project) throw new Error('项目不存在或已被删除。');
    project.analysis = project.analysis || {};
    project.analysis.status = 'running';
    project.analysis.mode = modeInfo.mode;
    project.analysis.model = modeInfo.model;
    project.analysis.modeReason = modeInfo.reason;
    project.analysis.updatedAt = new Date().toISOString();
    storage.saveProject(project);
    writeCheckpoint();

    /* ② 解析与分块（已完成则跳过） */
    if (resumeIdx < 2) {
      update({
        stage: '解析与分块',
        progress: 10,
        detail: `可参与分析 ${papers.length} 篇，跳过 ${skipped} 篇（解析失败/扫描版/仅题录）`
      });
      writeCheckpoint();
      for (let i = 0; i < papers.length; i += 1) {
        extractLib.buildChunks(papers[i]); // 预分块（结果由 extractPaper 内部重建）
        update({ progress: 10 + Math.round(((i + 1) / Math.max(1, papers.length)) * 8) });
        if (i % 10 === 0) await new Promise((r) => setImmediate(r));
      }
      writeCheckpoint();
    }

    /* ③ 结构化提取：恢复时跳过 donePapers；LLM 模式每完成一篇落检查点 */
    if (resumeIdx < 3 || donePapers.size < papers.length) {
      update({
        stage: '结构化提取',
        progress: 20 + Math.round((donePapers.size / Math.max(1, papers.length)) * 36),
        detail: `${donePapers.size}/${papers.length} 篇${donePapers.size ? '（已完成文献跳过）' : ''}`
      });
      writeCheckpoint();
      for (const paper of papers) {
        if (donePapers.has(paper.id)) continue;
        const extraction = await extractLib.extractPaper(paper, { modeInfo, usage });
        extractions.push(extraction);
        donePapers.add(paper.id);
        update({
          progress: 20 + Math.round((donePapers.size / Math.max(1, papers.length)) * 36),
          detail: `${donePapers.size}/${papers.length} 篇 · ${String(paper.title).slice(0, 42)}`
        });
        if (modeInfo.mode === 'llm') writeCheckpoint();
        if (donePapers.size % 5 === 0) await new Promise((r) => setImmediate(r));
      }
      writeCheckpoint();
    }
    const degradedPapers = extractions.filter((e) => e && e.degraded).length;

    /* ④ 缺口识别（恢复时若该阶段已完成则复用检查点结果） */
    let gapResult;
    if (resumeIdx >= 3 && gapsState && gapStatsState) {
      gapResult = { gaps: gapsState, stats: gapStatsState };
    } else {
      update({ stage: '缺口识别', progress: 58, detail: '聚合局限/未来工作/反向信号，执行 ≥2 条独立证据门禁…' });
      writeCheckpoint();
      gapResult = gapmod.identifyGaps(extractions, papers);
      gapsState = gapResult.gaps;
      gapStatsState = gapResult.stats;
      writeCheckpoint();
      await new Promise((r) => setImmediate(r));
    }

    /* ⑤ 选题生成（恢复时若该阶段已完成则复用检查点结果） */
    if (!(resumeIdx >= 4 && topicsState)) {
      update({ stage: '选题生成', progress: 74, detail: `识别 ${gapResult.gaps.length} 条缺口，生成选题与 8 维评分…` });
      writeCheckpoint();
      topicsState = topicmod.generateTopics(gapResult.gaps, papers, clarifyState);
      writeCheckpoint();
      await new Promise((r) => setImmediate(r));
    }

    /* ⑥ 证据核验（本地即时完成；恢复自后续阶段时不再重复进入） */
    if (resumeIdx < 5) {
      update({ stage: '证据核验', progress: 88, detail: `核验 ${gapResult.stats.evidenceTotal} 条证据的精确子串…` });
      writeCheckpoint();
      await new Promise((r) => setImmediate(r));
    }

    /* ⑦ 报告生成 */
    update({ stage: '报告生成', progress: 96, detail: '整理一页结论、缺口全景与选题卡片…' });
    writeCheckpoint();

    const cost = llm.computeCost({
      usage,
      mode: modeInfo.mode,
      textChars: totalChars,
      paperCount: papers.length
    });
    const stats = Object.assign({}, gapResult.stats, {
      paperCount: totalPapers,
      analyzedPapers: papers.length,
      skippedPapers: skipped,
      degradedPapers,
      signals: gapResult.stats.signalsTotal,
      durationMs: Date.now() - started,
      emptyReason: gapResult.gaps.length
        ? null
        : emptyReason(papers.length, totalPapers)
    });

    project = storage.getProject(name);
    if (!project) throw new Error('项目在分析过程中被删除。');
    const conclusion = buildConclusion(gapResult.gaps, topicsState, project.papers, {
      mode: modeInfo.mode,
      model: modeInfo.model
    });
    project.analysis = {
      status: 'done',
      clarify: clarifyState,
      gaps: gapResult.gaps,
      topics: topicsState,
      cost,
      model: modeInfo.model,
      mode: modeInfo.mode,
      modeReason: modeInfo.reason,
      stats,
      conclusion,
      innovationNote: '创新性评估仅相对本文献集，未做全球新颖性检索。',
      version: 'v0.1',
      updatedAt: new Date().toISOString()
    };
    storage.saveProject(project);
    update({
      status: 'done',
      stage: '完成',
      progress: 100,
      eta: 0,
      done: true,
      detail: `完成：${gapResult.gaps.length} 条缺口 / ${topicsState.length} 个选题`,
      endedAt: Date.now()
    });
  } catch (err) {
    const message = err && err.message
      ? err.message
      : '分析失败。下一步：重新点击「开始分析」；若仍失败，请查看服务端日志。';
    try {
      const project = storage.getProject(name);
      if (project) {
        project.analysis = project.analysis || {};
        project.analysis.status = 'failed';
        project.analysis.error = message;
        project.analysis.updatedAt = new Date().toISOString();
        storage.saveProject(project);
      }
    } catch (_) { /* ignore */ }
    update({
      status: 'failed',
      stage: '失败',
      progress: task.progress || 0,
      done: true,
      error: message,
      detail: message
    });
  }
}

async function handleAnalyze(req, res, project) {
  const existingTask = TASKS.get(project.name);
  const body = await readJson(req);
  if (existingTask && existingTask.status === 'running') {
    throw httpError(409, '该项目已有分析任务在运行。下一步：等待当前任务完成，或等其结束后重试。');
  }
  if (project.analysis && project.analysis.status === 'running') {
    throw httpError(409, '该项目已有分析任务在运行。下一步：等待当前任务完成后再重试。');
  }

  // 放弃中断任务：置为 failed，可重新发起一次完整分析。
  if (body.abandon === true) {
    if (!project.analysis || project.analysis.status !== 'interrupted') {
      throw httpError(400, '当前没有可放弃的中断任务。下一步：直接点击「开始分析」重新分析。');
    }
    project.analysis.status = 'failed';
    project.analysis.error = '已放弃中断的分析任务。下一步：可重新点击「开始分析」。';
    project.analysis.updatedAt = new Date().toISOString();
    delete project.analysis.task;
    storage.saveProject(project);
    TASKS.delete(project.name);
    sendJson(res, 200, { ok: true, status: 'failed', message: '已放弃中断任务，可重新开始分析。' });
    return;
  }

  if (!project.papers.length) {
    throw httpError(400, '项目还没有文献。下一步：先导入至少 1 篇带摘要/全文的文献。');
  }

  // 恢复续跑：读取 project.analysis.task 检查点，跳过已完成阶段与 donePapers。
  if (body.resume === true) {
    if (!project.analysis || project.analysis.status !== 'interrupted') {
      throw httpError(400, '当前没有可恢复的中断任务。下一步：直接点击「开始分析」重新分析，或打开存在未完成任务的项目。');
    }
    const checkpoint = project.analysis.task;
    if (!checkpoint || !checkpoint.stage) {
      throw httpError(400, '未找到可恢复的分析检查点。下一步：选择「放弃并重跑」，或直接重新点击「开始分析」。');
    }
    const clarify = normalizeClarify(checkpoint.clarify || body.clarify);
    const requestedModel = String(body.model || 'auto');
    const task = {
      taskId: storage.newId('task'),
      projectName: project.name,
      status: 'running',
      stage: checkpoint.stage || '准备',
      progress: Number(checkpoint.progress) || 0,
      eta: null,
      done: false,
      startedAt: Date.now(),
      updatedAt: Date.now(),
      detail: `恢复续跑：从「${checkpoint.stage || '准备'}」继续…`,
      mode: checkpoint.mode || null,
      model: checkpoint.model || null,
      error: null
    };
    TASKS.set(project.name, task);
    project.analysis.status = 'running';
    project.analysis.error = null;
    project.analysis.updatedAt = new Date().toISOString();
    storage.saveProject(project);
    setImmediate(() => {
      runAnalysis(project.name, task, clarify, requestedModel, { checkpoint }).catch((err) => {
        task.status = 'failed';
        task.done = true;
        task.error = err && err.message ? err.message : '分析失败';
        console.error('[analysis]', task.error);
      });
    });
    sendJson(res, 202, {
      taskId: task.taskId,
      status: 'running',
      resumed: true,
      stage: task.stage,
      progress: task.progress
    });
    return;
  }

  const clarify = normalizeClarify(body.clarify);
  const requestedModel = String(body.model || 'auto');
  const task = {
    taskId: storage.newId('task'),
    projectName: project.name,
    status: 'running',
    stage: '准备',
    progress: 0,
    eta: null,
    done: false,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    detail: '检查分析模式…',
    mode: null,
    model: null,
    error: null
  };
  TASKS.set(project.name, task);
  project.analysis = {
    status: 'running',
    clarify,
    gaps: [],
    topics: [],
    cost: null,
    model: null,
    mode: null,
    modeReason: null,
    updatedAt: new Date().toISOString(),
    stats: null,
    conclusion: null,
    task: initialAnalysisCheckpoint(clarify)
  };
  storage.saveProject(project);
  setImmediate(() => {
    runAnalysis(project.name, task, clarify, requestedModel).catch((err) => {
      task.status = 'failed';
      task.done = true;
      task.error = err && err.message ? err.message : '分析失败';
      console.error('[analysis]', task.error);
    });
  });
  sendJson(res, 202, { taskId: task.taskId, status: 'running' });
}

function handleStatus(project) {
  const task = TASKS.get(project.name);
  if (task) {
    if (task.status === 'running') {
      task.eta = estimateEta(task);
      return {
        taskId: task.taskId,
        stage: task.stage,
        progress: task.progress,
        eta: task.eta,
        done: false,
        status: 'running',
        detail: task.detail,
        mode: task.mode,
        model: task.model,
        error: null
      };
    }
    return {
      taskId: task.taskId,
      stage: task.stage,
      progress: task.progress,
      eta: 0,
      done: true,
      status: task.status,
      detail: task.detail,
      mode: task.mode,
      model: task.model,
      error: task.error || null
    };
  }
  if (project.analysis && project.analysis.status === 'done') {
    return {
      taskId: null,
      stage: '完成',
      progress: 100,
      eta: 0,
      done: true,
      status: 'done',
      detail: `已完成：${(project.analysis.gaps || []).length} 条缺口 / ${(project.analysis.topics || []).length} 个选题`,
      mode: project.analysis.mode,
      model: project.analysis.model,
      error: null
    };
  }
  if (project.analysis && project.analysis.status === 'interrupted') {
    const cp = project.analysis.task || {};
    const progress = Number(cp.progress) || 0;
    return {
      taskId: null,
      stage: cp.stage || '中断',
      progress,
      eta: 0,
      done: true,
      status: 'interrupted',
      detail: `中断于「${cp.stage || '未知阶段'}」（${progress}%）`,
      mode: cp.mode || project.analysis.mode,
      model: cp.model || project.analysis.model,
      error: project.analysis.error || '分析在服务重启时中断。下一步：选择『恢复续跑』或『放弃并重跑』。',
      clarify: project.analysis.clarify || null,
      canResume: !!(cp && cp.stage)
    };
  }
  if (project.analysis && project.analysis.status === 'failed') {
    return {
      taskId: null,
      stage: '失败',
      progress: 0,
      eta: 0,
      done: true,
      status: 'failed',
      detail: project.analysis.error || '分析失败',
      mode: project.analysis.mode,
      model: project.analysis.model,
      error: project.analysis.error || '分析失败。下一步：重新点击「开始分析」。'
    };
  }
  return {
    taskId: null,
    stage: '未开始',
    progress: 0,
    eta: null,
    done: false,
    status: 'idle',
    detail: '尚未开始分析',
    mode: null,
    model: null,
    error: null
  };
}

function handleReport(project) {
  const analysis = project.analysis;
  if (!analysis || analysis.status !== 'done') {
    if (analysis && analysis.status === 'running') {
      throw httpError(409, '分析尚未完成。下一步：等待进度到 100% 后再查看报告。');
    }
    if (analysis && analysis.status === 'failed') {
      throw httpError(409, analysis.error || '分析失败。下一步：重新点击「开始分析」。');
    }
    throw httpError(404, '该项目还没有分析结果。下一步：先导入文献并点击「开始分析」。');
  }
  const conclusion = buildConclusion(analysis.gaps || [], analysis.topics || [], project.papers, {
    mode: analysis.mode,
    model: analysis.model
  });
  return {
    project: projectSummary(project),
    papers: project.papers.map(publicPaper),
    clarify: analysis.clarify || { q1: '', q2: '', q3: '' },
    mode: analysis.mode,
    model: analysis.model,
    modeReason: analysis.modeReason || null,
    cost: analysis.cost,
    stats: analysis.stats || {},
    gaps: analysis.gaps || [],
    topics: analysis.topics || [],
    conclusion,
    dimNames: topicmod.DIM_NAMES,
    innovationNote: analysis.innovationNote || '创新性评估仅相对本文献集，未做全球新颖性检索。',
    analysisStatus: analysis.status,
    updatedAt: analysis.updatedAt,
    // 空结果页只用于「分析本身没有产出缺口」；全部被否决时仍展示卡片，便于取消否决
    empty: !(analysis.gaps || []).length,
    emptyReason: (analysis.stats && analysis.stats.emptyReason) || ''
  };
}

function handleVote(project, kind, id, body) {
  if (!project.analysis || project.analysis.status !== 'done') {
    throw httpError(409, '分析尚未完成，不能确认/否决。下一步：等待分析完成后再操作。');
  }
  const vote = String(body.vote || '');
  if (!['confirmed', 'denied', 'candidate'].includes(vote)) {
    throw httpError(400, '投票值无效。下一步：使用 confirmed / denied / candidate。');
  }
  const list = kind === 'gap' ? project.analysis.gaps : project.analysis.topics;
  const item = (list || []).find((x) => x.id === id);
  if (!item) {
    throw httpError(404, '未找到该条结论。下一步：刷新报告后重试。');
  }
  item.status = vote;
  project.analysis.updatedAt = new Date().toISOString();
  storage.saveProject(project);
  return { ok: true, item };
}

/* ============================== HTTP 路由 ============================== */

function serveStatic(req, res, pathname) {
  const allowed = {
    '/': 'index.html',
    '/index.html': 'index.html',
    '/app.js': 'app.js',
    '/style.css': 'style.css'
  };
  const rel = allowed[pathname];
  if (!rel) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 页面不存在。返回 http://localhost:8230 继续使用。');
    return;
  }
  const file = path.join(PUBLIC_DIR, rel);
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('页面文件读取失败。下一步：确认 mvp/public 目录完整，并重启 node mvp/server.js。');
      return;
    }
    const mime = rel.endsWith('.html') ? 'text/html; charset=utf-8'
      : (rel.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8');
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > BODY_LIMIT) {
        done = true;
        reject(httpError(413, '请求内容过大（超过 80MB）。下一步：减少一次上传的 PDF 数量，或改用摘要/题录导入。'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(httpError(400, '请求内容不是有效的 JSON。下一步：刷新页面后重试；若从脚本调用，请检查请求体。'));
      }
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

async function handleApi(req, res, parsedUrl) {
  const segments = parsedUrl.pathname.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch (_) {
      throw httpError(400, '请求路径编码无效。下一步：刷新页面后重试。');
    }
  });

  if (segments[0] !== 'api') {
    sendJson(res, 404, { error: '接口不存在。下一步：返回项目列表刷新后重试。' });
    return;
  }

  const method = req.method.toUpperCase();

  // GET /api/projects
  if (method === 'GET' && segments.length === 2 && segments[1] === 'projects') {
    const mode = llm.getModeInfo();
    sendJson(res, 200, {
      projects: storage.listProjects(),
      mode
    });
    return;
  }

  // POST /api/projects
  if (method === 'POST' && segments.length === 2 && segments[1] === 'projects') {
    const body = await readJson(req);
    const name = storage.validateProjectName(body.name);
    const project = storage.createProject(name);
    sendJson(res, 201, { project: projectSummary(project), mode: llm.getModeInfo() });
    return;
  }

  // POST /api/demo/fill
  if (method === 'POST' && segments.length === 3 && segments[1] === 'demo' && segments[2] === 'fill') {
    await handleDemoFill(req, res);
    return;
  }

  if (segments[1] !== 'projects' || !segments[2]) {
    sendJson(res, 404, { error: '接口不存在。下一步：刷新页面后重试。' });
    return;
  }
  const projectName = segments[2];
  const project = storage.getProject(projectName);
  if (!project) {
    sendJson(res, 404, { error: '项目不存在或已被删除。下一步：返回项目列表重新打开或新建项目。' });
    return;
  }

  // /api/projects/:name
  if (segments.length === 3) {
    if (method === 'GET') {
      sendJson(res, 200, { project: projectSummary(project) });
      return;
    }
    if (method === 'PUT' || method === 'PATCH') {
      const runningTask = TASKS.get(projectName);
      if ((runningTask && runningTask.status === 'running')
        || (project.analysis && project.analysis.status === 'running')) {
        throw httpError(409, '该项目正在分析中，暂不能重命名。下一步：等待分析完成后再重命名。');
      }
      const body = await readJson(req);
      const renamed = storage.renameProject(projectName, body.newName);
      TASKS.delete(projectName);
      sendJson(res, 200, {
        ok: true,
        oldName: projectName,
        newName: renamed.name,
        project: projectSummary(renamed),
        message: `项目已从「${projectName}」重命名为「${renamed.name}」，文献与分析结果均已保留。`
      });
      return;
    }
    if (method === 'DELETE') {
      storage.deleteProject(projectName);
      TASKS.delete(projectName);
      sendJson(res, 200, { ok: true, message: `已删除项目「${projectName}」及其文献与分析结果。` });
      return;
    }
  }

  // /api/projects/:name/papers
  if (segments.length === 4 && segments[3] === 'papers') {
    if (method === 'GET') {
      const mode = llm.getModeInfo();
      const analyzable = project.papers.filter((p) => p.parseStatus === 'ok' && String(p.fullText || '').trim());
      const textChars = analyzable.reduce((sum, p) => sum + String(p.fullText || '').length, 0);
      sendJson(res, 200, {
        project: projectSummary(project),
        papers: project.papers.map(publicPaper),
        mode,
        costEstimate: llm.estimateCost({
          textChars,
          paperCount: analyzable.length || project.papers.length,
          mode: mode.mode
        })
      });
      return;
    }
    if (method === 'POST') {
      await handleAddPapers(req, res, project);
      return;
    }
  }

  // /api/projects/:name/analyze
  if (segments.length === 4 && segments[3] === 'analyze' && method === 'POST') {
    await handleAnalyze(req, res, project);
    return;
  }

  // /api/projects/:name/status
  if (segments.length === 4 && segments[3] === 'status' && method === 'GET') {
    sendJson(res, 200, handleStatus(project));
    return;
  }

  // /api/projects/:name/report
  if (segments.length === 4 && segments[3] === 'report' && method === 'GET') {
    const report = handleReport(project);
    sendJson(res, 200, report);
    return;
  }

  // /api/projects/:name/export.md
  if (segments.length === 4 && segments[3] === 'export.md' && method === 'GET') {
    if (!project.analysis || project.analysis.status !== 'done') {
      throw httpError(409, '分析尚未完成，无法导出。下一步：等待分析完成后重试。');
    }
    const scope = String(parsedUrl.searchParams.get('scope') || 'default');
    const evi = String(parsedUrl.searchParams.get('evi') || 'full');
    if (!['default', 'all'].includes(scope) || !['full', 'brief'].includes(evi)) {
      throw httpError(400, '导出参数无效。下一步：使用 scope=default|all、evi=full|brief 后重试。');
    }
    const markdown = exporter.buildDoc(project, { scope, evi });
    const encoded = encodeURIComponent('GapSeeker-' + project.name + '.md');
    res.writeHead(200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="gapseeker-report.md"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'no-store'
    });
    res.end(markdown);
    return;
  }

  // /api/projects/:name/gap/:id/vote
  // /api/projects/:name/topic/:id/vote
  if (segments.length === 6 && segments[5] === 'vote' && method === 'POST'
    && (segments[3] === 'gap' || segments[3] === 'topic')) {
    const body = await readJson(req);
    const result = handleVote(project, segments[3], segments[4], body);
    sendJson(res, 200, result);
    return;
  }

  sendJson(res, 404, { error: '接口不存在。下一步：刷新页面后重试。' });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, 'http://localhost');
    if (parsedUrl.pathname.startsWith('/api/')) {
      await handleApi(req, res, parsedUrl);
      return;
    }
    serveStatic(req, res, parsedUrl.pathname);
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    const message = err && err.message
      ? err.message
      : '服务器内部错误。下一步：重启 node mvp/server.js 后重试。';
    if (!res.headersSent) {
      sendJson(res, status, {
        error: message,
        code: (err && err.code) || null
      });
    } else {
      try { res.end(); } catch (_) { /* ignore */ }
    }
    if (status >= 500) console.error('[error]', err && err.stack ? err.stack : err);
  }
});

storage.ensureDirs();
const recovered = storage.recoverInterrupted();

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。下一步：关闭占用程序，或设置环境变量 PORT 使用其他端口后重启。`);
  } else {
    console.error('服务启动失败：', err.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const mode = llm.getModeInfo();
  console.log(`GapSeeker MVP 已启动：http://localhost:${PORT}`);
  console.log(`监听地址：${HOST}:${PORT}；数据目录：${storage.DATA_DIR}`);
  console.log(mode.mode === 'llm'
    ? `模型：${mode.model}（已检测到密钥，分析时自动检测连通性）`
    : `模型：离线模式（${mode.reason}）`);
  if (recovered > 0) console.log(`检测到 ${recovered} 个重启前中断的分析任务，已标记为 interrupted（可恢复续跑）。`);
});

module.exports = { server, DEMO_PAPERS };
