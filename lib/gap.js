'use strict';

/**
 * 候选信号聚合 + 缺口识别 + 精确子串核验（06-开发计划 §6④⑤⑦）。
 * 证据门禁：
 * - 每条缺口至少 2 篇独立文献的证据
 * - 摘录必须能在原文中精确找到（includes），否则标失效并排除；
 *   排除后不足 2 条证据的缺口不输出（E9）
 * - 证据数 <3 或全部为「弱」时标记「存疑」
 */

const extract = require('./extract');

const THEMES = [
  {
    key: 'small_sample',
    cat: '方法',
    title: '小样本与分布漂移场景下电力 AI 模型的可靠性评估方法缺失',
    topicTitle: '面向小样本与分布漂移场景的电力 AI 模型可靠性评估框架',
    desc: '现有文献多在数据充足场景验证模型，对故障、极端天气与数据缺失等小样本/分布漂移场景的可靠性评估缺少系统方法。',
    keywords: [
      ['小样本', 4], ['零样本', 4], ['数据稀缺', 3], ['分布漂移', 4], ['可靠性评估', 4],
      ['可靠性', 2], ['泛化', 3], ['鲁棒性', 2],
      ['small-sample', 4], ['small sample', 4], ['zero-shot', 4], ['distribution shift', 4],
      ['data-scarce', 3], ['scarce data', 3], ['reliability evaluation', 4], ['reliability', 2],
      ['generalization', 3], ['generalisation', 3], ['robustness', 2]
    ]
  },
  {
    key: 'federated_privacy',
    cat: '跨学科',
    title: '联邦学习与电网隐私/通信约束的结合研究不足',
    topicTitle: '面向电力实时约束的联邦学习隐私-通信联合优化方法',
    desc: '联邦学习在智能电表隐私方向有零星工作，但面向电力系统实时性、通信开销与非独立同分布数据的框架仍不成熟。',
    keywords: [
      ['联邦学习', 4], ['隐私', 4], ['差分隐私', 4], ['通信开销', 4], ['非独立同分布', 4],
      ['安全聚合', 4], ['数据孤岛', 3], ['聚合', 1],
      ['federated', 4], ['privacy', 4], ['communication overhead', 4], ['non-iid', 4],
      ['secure aggregation', 4], ['data silo', 3], ['aggregation', 1]
    ]
  },
  {
    key: 'llm_trust',
    cat: '理论',
    title: '大模型在电力系统中的可信性与幻觉问题缺乏理论保障',
    topicTitle: '面向电力调度的大模型幻觉检测与可信性保障机制',
    desc: '大模型开始进入电力调度与知识问答场景，但幻觉、安全约束与可信性评估的理论框架仍缺失。',
    keywords: [
      ['大语言模型', 4], ['大模型', 4], ['幻觉', 4], ['可信', 3], ['安全约束', 3],
      ['安全保证', 4], ['理论保证', 4], ['理论支撑', 4], ['理论', 2],
      ['llm', 4], ['large language model', 4], ['hallucination', 4], ['trustworth', 3],
      ['safety guarantee', 4], ['theoretical guarantee', 4], ['theoretical foundation', 3]
    ]
  },
  {
    key: 'xai_operator',
    cat: '应用',
    title: '可解释 AI 在电网调度员决策支持中的应用空白',
    topicTitle: '面向电网调度员的可解释决策支持界面与评估方法',
    desc: '调度员难以信任黑箱模型，面向真实调度员的解释界面与评估研究仍稀缺。',
    keywords: [
      ['可解释', 4], ['解释性', 3], ['解释界面', 4], ['解释', 3], ['调度员', 4],
      ['操作员', 3], ['黑箱', 4], ['决策支持', 3],
      ['explain', 4], ['interpretab', 4], ['operator', 3], ['black-box', 4], ['black box', 4],
      ['decision support', 3], ['dispatcher', 3]
    ]
  },
  {
    key: 'benchmark',
    cat: '理论',
    title: 'AI 能源系统标准化评测基准与可比性缺失',
    topicTitle: 'AI 能源系统标准化评测基准与可比性框架',
    desc: '缺少统一的数据划分、指标与评测协议，导致不同论文的结果难以比较与复现。',
    keywords: [
      ['评测基准', 4], ['基准', 3], ['标准化', 4], ['可比', 3], ['评测协议', 4], ['数据集', 2],
      ['benchmark', 4], ['standardized', 4], ['standardised', 4], ['comparab', 3],
      ['evaluation protocol', 4], ['baseline', 2], ['testbed', 3], ['reproducib', 2]
    ]
  },
  {
    key: 'forecast_drift',
    cat: '方法',
    title: '新能源功率预测模型的在线更新与漂移适应研究不足',
    topicTitle: '新能源功率预测模型的在线更新与漂移自适应方法',
    desc: '数据驱动预测模型多在离线数据上训练，对天气、装机与需求变化引起的概念漂移缺少在线更新与不确定性量化。',
    keywords: [
      ['功率预测', 4], ['负荷预测', 4], ['预测模型', 3], ['在线更新', 4], ['模型更新', 4],
      ['重训练', 3], ['预测误差', 2], ['概念漂移', 4],
      ['forecast', 4], ['load forecasting', 4], ['wind power forecasting', 4],
      ['online updating', 4], ['online model updating', 4], ['model update', 3],
      ['retrain', 3], ['concept drift', 4], ['drift-aware', 4]
    ]
  },
  {
    key: 'market_fairness',
    cat: '应用',
    title: '电力市场 AI 决策的公平性与监管合规评估缺失',
    topicTitle: '电力市场 AI 交易决策的公平性评估与监管合规方法',
    desc: 'AI 代理参与电力市场报价与交易时，公平性、可解释性与监管合规的量化评估方法少有研究。',
    keywords: [
      ['电力市场', 4], ['市场报价', 4], ['报价', 3], ['交易', 2], ['公平性', 4],
      ['监管合规', 4], ['合规', 3], ['审计', 2],
      ['electricity market', 4], ['market', 2], ['bidding', 3], ['fairness', 4],
      ['trading', 2], ['regulatory compliance', 4], ['regulat', 2], ['audit', 2]
    ]
  },
  {
    key: 'resilience',
    cat: '应用',
    title: '极端天气下配电网韧性评估的数据与方法缺口',
    topicTitle: '极端天气下配电网韧性评估的多源数据融合方法',
    desc: '极端天气样本稀缺，韧性指标不统一，导致评估结果难以验证。',
    keywords: [
      ['极端天气', 4], ['韧性', 4], ['灾害', 3], ['停电', 3], ['故障场景', 2], ['恢复', 2], ['应急', 3],
      ['extreme weather', 4], ['resilience', 4], ['disaster', 3], ['outage', 3],
      ['restoration', 2], ['storm', 2], ['emergency', 2]
    ]
  },
  {
    key: 'digital_twin',
    cat: '应用',
    title: '数字孪生与配电网实时监测的模型同步与验证不足',
    topicTitle: '数字孪生与配电网实时监测的模型同步与保真度验证方法',
    desc: '数字孪生平台在实时监测中受通信延迟影响，模型同步与保真度验证仍缺少可复现方法。',
    keywords: [
      ['数字孪生', 4], ['实时监测', 4], ['状态估计', 3], ['同步', 3], ['保真度', 3], ['孪生', 3],
      ['digital twin', 4], ['real-time monitoring', 4], ['state estimation', 3],
      ['synchroniz', 3], ['fidelity', 3], ['validation', 2]
    ]
  },
  {
    key: 'multi_agent',
    cat: '方法',
    title: '多智能体强化学习在配网控制中的可扩展性与安全性不足',
    topicTitle: '可扩展且安全的多智能体强化学习配网重构方法',
    desc: '多智能体方法在仿真中有效，但面向大网络的可扩展性与探索过程中的安全约束仍缺少系统研究。',
    keywords: [
      ['多智能体', 4], ['强化学习', 4], ['配网重构', 4], ['网络重构', 4], ['可扩展', 4], ['安全约束', 3],
      ['multi-agent', 4], ['reinforcement learning', 4], ['reconfiguration', 4],
      ['scalab', 4], ['scalability', 4], ['safe', 2]
    ]
  },
  {
    key: 'carbon',
    cat: '跨学科',
    title: '碳感知计算与绿色数据中心的跨学科评估缺口',
    topicTitle: '碳感知数据中心与电力系统协同优化的评估框架',
    desc: '数据中心与电力系统的碳耦合日益紧密，但碳核算假设、需求灵活性与可持续性评估缺少跨学科方法。',
    keywords: [
      ['碳', 3], ['低碳', 4], ['绿色', 3], ['数据中心', 4], ['能耗', 3], ['可持续', 3],
      ['carbon', 3], ['low-carbon', 4], ['green', 3], ['data center', 4], ['data centre', 4],
      ['energy consumption', 3], ['sustainability', 3]
    ]
  },
  {
    key: 'gnn_fault',
    cat: '方法',
    title: '图神经网络故障定位的跨拓扑泛化与可解释性不足',
    topicTitle: '跨拓扑可解释图神经网络故障定位方法',
    desc: '图神经网络在训练拓扑上定位准确，但对未见拓扑的泛化能力与故障决策的可解释性仍不足。',
    keywords: [
      ['图神经网络', 4], ['故障定位', 4], ['拓扑', 4], ['泛化', 3], ['可解释', 3],
      ['graph neural', 4], ['gnn', 4], ['fault localization', 4], ['fault localisation', 4],
      ['topology', 4], ['generaliz', 3], ['interpretab', 3], ['explainab', 3]
    ]
  }
];

const CAT_ORDER = { 方法: 0, 理论: 1, 应用: 2, 跨学科: 3 };

function matchTheme(sentence) {
  const s = String(sentence || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const theme of THEMES) {
    let score = 0;
    for (const [kw, weight] of theme.keywords) {
      if (s.includes(String(kw).toLowerCase())) score += weight;
    }
    if (score > bestScore) {
      bestScore = score;
      best = theme;
    }
  }
  return bestScore >= 5 ? { theme: best, score: bestScore } : null;
}

function strengthOf(signal, paper) {
  let base = extract.RE_LIMITATION_STRONG.test(signal.excerpt) ? 3 : 2;
  if (paper && paper.abstractOnly) base -= 1;
  base = Math.max(1, Math.min(3, base));
  return base === 3 ? '强' : (base === 2 ? '中' : '弱');
}

function strengthRank(s) {
  return s === '强' ? 3 : (s === '中' ? 2 : 1);
}

function kindRank(kind) {
  return kind === 'limitation' ? 3 : (kind === 'future' ? 2 : 1);
}

function writability(gap) {
  const base = gap.cat === '方法' ? 3 : (gap.cat === '应用' ? 2 : (gap.cat === '理论' ? 2 : 1.5));
  return base + (gap.doubt ? 0 : 0.5);
}

function compareGaps(a, b) {
  if (b.evidence.length !== a.evidence.length) return b.evidence.length - a.evidence.length;
  if (Math.abs(b.concentration - a.concentration) > 1e-9) return b.concentration - a.concentration;
  const wb = writability(b);
  const wa = writability(a);
  if (Math.abs(wb - wa) > 1e-9) return wb - wa;
  const cb = CAT_ORDER[b.cat] == null ? 9 : CAT_ORDER[b.cat];
  const ca = CAT_ORDER[a.cat] == null ? 9 : CAT_ORDER[a.cat];
  if (cb !== ca) return ca - cb;
  return String(a.themeKey).localeCompare(String(b.themeKey));
}

function verifyEvidence(evidence, paper, extraction) {
  const fullText = String(paper.fullText || '');
  if (!fullText.includes(evidence.excerpt)) {
    return { ok: false, evidence: null };
  }
  const chunk = extract.findChunkForExcerpt(extraction.chunks, evidence.excerpt);
  if (!chunk) {
    return { ok: false, evidence: null };
  }
  return {
    ok: true,
    evidence: {
      paperId: paper.id,
      page: chunk.page,
      chunk: chunk.chunk,
      excerpt: evidence.excerpt,
      strength: evidence.strength,
      verified: true,
      context: String(chunk.text || '').slice(0, 900),
      paperTitle: paper.title
    }
  };
}

function identifyGaps(extractions, papers) {
  const paperById = new Map((papers || []).map((p) => [p.id, p]));
  const extractionById = new Map((extractions || []).map((e) => [e.paperId, e]));

  const supportByTheme = new Map();
  const achievementByTheme = new Map();
  const stats = {
    signalsTotal: 0,
    supportSignals: 0,
    achievementSignals: 0,
    themesMatched: 0,
    invalidEvidence: 0,
    droppedGaps: 0,
    evidenceTotal: 0
  };

  for (const extraction of extractions || []) {
    const paper = paperById.get(extraction.paperId);
    if (!paper) continue;
    for (const signal of extraction.signals || []) {
      stats.signalsTotal += 1;
      if (signal.kind !== 'limitation' && signal.kind !== 'future' && signal.kind !== 'achievement') continue;
      const matched = matchTheme(signal.excerpt);
      if (!matched) continue;
      const theme = matched.theme;
      if (signal.kind === 'achievement') {
        stats.achievementSignals += 1;
        if (!achievementByTheme.has(theme.key)) achievementByTheme.set(theme.key, new Set());
        achievementByTheme.get(theme.key).add(paper.id);
        continue;
      }
      stats.supportSignals += 1;
      const strength = strengthOf(signal, paper);
      const item = {
        paperId: paper.id,
        themeKey: theme.key,
        kind: signal.kind,
        page: signal.page,
        chunk: signal.chunk,
        excerpt: signal.excerpt,
        strength,
        abstractOnly: !!paper.abstractOnly
      };
      if (!supportByTheme.has(theme.key)) supportByTheme.set(theme.key, new Map());
      const byPaper = supportByTheme.get(theme.key);
      const old = byPaper.get(paper.id);
      if (!old
        || strengthRank(item.strength) > strengthRank(old.strength)
        || (strengthRank(item.strength) === strengthRank(old.strength) && kindRank(item.kind) > kindRank(old.kind))) {
        byPaper.set(paper.id, item);
      }
    }
  }

  const built = [];
  for (const theme of THEMES) {
    const byPaper = supportByTheme.get(theme.key);
    if (!byPaper || byPaper.size < 2) continue;
    stats.themesMatched += 1;

    const candidates = Array.from(byPaper.values())
      .sort((a, b) => {
        const d = strengthRank(b.strength) - strengthRank(a.strength);
        if (d !== 0) return d;
        const k = kindRank(b.kind) - kindRank(a.kind);
        if (k !== 0) return k;
        return String(a.paperId).localeCompare(String(b.paperId));
      })
      .slice(0, 3);

    const verified = [];
    for (const candidate of candidates) {
      const paper = paperById.get(candidate.paperId);
      const extraction = extractionById.get(candidate.paperId);
      if (!paper || !extraction) {
        stats.invalidEvidence += 1;
        continue;
      }
      const result = verifyEvidence(candidate, paper, extraction);
      if (!result.ok) {
        stats.invalidEvidence += 1; // E9：精确子串找不到，标失效并排除
        continue;
      }
      verified.push(result.evidence);
    }

    if (verified.length < 2) {
      stats.droppedGaps += 1; // 证据不足 2 条：不输出
      continue;
    }

    const support = verified.length;
    const con = (achievementByTheme.get(theme.key) || new Set()).size;
    const concentration = support / Math.max(1, support + con);
    const doubt = support < 3 || verified.every((e) => e.strength === '弱');

    built.push({
      title: theme.title,
      cat: theme.cat,
      desc: theme.desc + `（本文献集中 ${support} 篇独立文献的局限/未来工作指向该方向；检测到 ${con} 条反向进展描述。）`,
      support,
      con,
      concentration,
      evidence: verified,
      doubt,
      status: 'candidate',
      themeKey: theme.key,
      topicTitle: theme.topicTitle,
      writability: writability({ cat: theme.cat, doubt })
    });
    stats.evidenceTotal += verified.length;
  }

  built.sort(compareGaps);
  built.forEach((gap, idx) => { gap.id = 'g' + (idx + 1); });
  return { gaps: built, stats };
}

function getTopGaps(gaps, n) {
  return (gaps || [])
    .filter((g) => g.status !== 'denied')
    .slice(0, n == null ? 3 : n);
}

function getTopTopics(topics, gaps, n) {
  const deniedGaps = new Set((gaps || []).filter((g) => g.status === 'denied').map((g) => g.id));
  return (topics || [])
    .filter((t) => t.status !== 'denied' && !deniedGaps.has(t.gapId))
    .slice(0, n == null ? 3 : n);
}

module.exports = {
  THEMES,
  matchTheme,
  identifyGaps,
  getTopGaps,
  getTopTopics
};
