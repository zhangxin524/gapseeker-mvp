'use strict';

/**
 * 选题生成（06-开发计划 §6⑥）：
 * 从排序后的 Top 缺口生成选题；每项含 8 维评分（1–5 分，每维附依据）与支撑文献。
 * 创新性明确标注「相对本文献集」，不做全球新颖性检索。
 */

const DIM_NAMES = [
  '可行性',
  '创新性（相对本文献集）',
  '重要性',
  '应用价值',
  '跨学科性',
  '风险（反向：1=极高）',
  '工作量（1=很大）',
  '个人适配'
];

function clamp(n) {
  return Math.max(1, Math.min(5, Math.round(n)));
}

function keywordOverlap(text, gap) {
  const s = String(text || '').toLowerCase();
  if (!s) return false;
  const title = String(gap.title || '');
  if (title && s.includes(title.slice(0, Math.min(8, title.length)))) return true;
  const keys = {
    small_sample: ['小样本', '可靠性', '泛化', 'small', 'reliab'],
    federated_privacy: ['联邦', '隐私', 'federated', 'privacy'],
    llm_trust: ['大模型', '大语言模型', 'llm', '幻觉', '可信'],
    xai_operator: ['可解释', '调度', 'explain', 'operator'],
    benchmark: ['基准', '评测', 'benchmark'],
    forecast_drift: ['预测', '漂移', 'forecast', 'drift'],
    market_fairness: ['市场', '公平', 'market', 'fair'],
    resilience: ['韧性', '极端天气', 'resilience'],
    digital_twin: ['数字孪生', '监测', 'digital twin'],
    multi_agent: ['强化学习', '多智能体', 'multi-agent', 'reinforcement'],
    carbon: ['碳', '数据中心', 'carbon', 'data center'],
    gnn_fault: ['图神经网络', '故障', 'gnn', 'fault']
  };
  return (keys[gap.themeKey] || []).some((k) => s.includes(k));
}

function fitScore(gap, clarify) {
  const q1 = String((clarify && clarify.q1) || '').trim();
  const q2 = String((clarify && clarify.q2) || '').trim();
  const q3 = String((clarify && clarify.q3) || '').trim();
  let score = 3;
  if (q2 && keywordOverlap(q2, gap)) score -= 2;
  if (q1) {
    if (keywordOverlap(q1, gap)) score = 5;
    else if (/电力|能源|电网|人工智能|ai|机器学习|深度学习/i.test(q1)) score = 4;
  }
  if (q3 && gap.cat === '方法' && /模型|算法|数据|仿真|实验|ai|机器学习|深度学习/i.test(q3)) {
    score += 1;
  }
  return clamp(score);
}

function excerptBrief(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const limit = max == null ? 48 : max;
  return s.length > limit ? s.slice(0, limit) + '…' : s;
}

function buildTopic(gap, papers, clarify, index) {
  const paperById = new Map((papers || []).map((p) => [p.id, p]));
  const n = gap.evidence.length;
  const con = gap.con || 0;
  const theme = gap.themeKey;

  let feasibility = 3;
  if (n >= 3) feasibility += 1;
  if (theme === 'benchmark' || theme === 'carbon') feasibility += 1;
  if (theme === 'llm_trust' || theme === 'multi_agent') feasibility -= 1;
  feasibility = clamp(feasibility);

  let innovation = 3;
  if (!gap.doubt) innovation += 1;
  if (con === 0) innovation += 1;
  if (con >= 2) innovation -= 1;
  innovation = clamp(innovation);

  let importance = 3;
  if (n >= 3) importance += 1;
  if (con === 0) importance += 1;
  importance = clamp(importance);

  const application = gap.cat === '应用' ? 5 : (gap.cat === '方法' ? 4 : (gap.cat === '跨学科' ? 4 : 3));
  const interdisciplinary = gap.cat === '跨学科' ? 5
    : ((theme === 'llm_trust' || theme === 'federated_privacy') ? 4 : 3);

  let risk = gap.doubt ? 3 : 4;
  if (theme === 'llm_trust') risk = 2;
  if (theme === 'benchmark') risk = 4;
  risk = clamp(risk);

  let workload = 3;
  if (theme === 'benchmark' || theme === 'carbon') workload = 4;
  if (theme === 'llm_trust') workload = 2;
  if (theme === 'xai_operator') workload = 3;
  workload = clamp(workload);

  const fit = fitScore(gap, clarify);

  const dims = [feasibility, innovation, importance, application, interdisciplinary, risk, workload, fit];
  const refs = [];
  const evidenceList = Array.isArray(gap.evidence) ? gap.evidence : [];
  evidenceList.forEach((e) => {
    if (!refs.includes(e.paperId)) refs.push(e.paperId);
  });

  // 每维证据锚：excerpt 直接取自该缺口 gap.evidence 的真实摘录（精确子串），
  // 文献/页码/分块也来自同一条证据，禁止模板化文字。
  const anchorAt = (dimIndex) => {
    if (!evidenceList.length) return null;
    const e = evidenceList[dimIndex % evidenceList.length];
    return {
      dimIndex,
      paperId: e.paperId,
      page: e.page,
      chunk: e.chunk,
      excerpt: e.excerpt
    };
  };
  const eviAnchors = dims.map((_, dimIndex) => anchorAt(dimIndex)).filter(Boolean);
  const anchorText = (dimIndex) => {
    const a = anchorAt(dimIndex);
    if (!a) return '（该缺口无可用证据锚）';
    const p = paperById.get(a.paperId);
    const title = p ? '《' + p.title + '》' : '文献 ' + a.paperId;
    return `${title}第 ${a.page} 页 · 分块 ${a.chunk}：「${excerptBrief(a.excerpt)}」`;
  };
  const direction = clarify && clarify.q1 ? String(clarify.q1) : '';

  const evi = [
    `可行性 ${feasibility}/5：证据锚 ${anchorText(0)}。`,
    `创新性（相对本文献集） ${innovation}/5：证据锚 ${anchorText(1)}；未做全球新颖性检索。`,
    `重要性 ${importance}/5：证据锚 ${anchorText(2)}。`,
    `应用价值 ${application}/5：缺口分类「${gap.cat}」；证据锚 ${anchorText(3)}。`,
    `跨学科性 ${interdisciplinary}/5：缺口分类「${gap.cat}」；证据锚 ${anchorText(4)}。`,
    `风险 ${risk}/5（反向：1=风险极高）：${gap.doubt ? '缺口标记为存疑' : '证据数量达到门槛'}；证据锚 ${anchorText(5)}。`,
    `工作量 ${workload}/5（1=工作量很大）：证据锚 ${anchorText(6)}。`,
    `个人适配 ${fit}/5：${direction ? `研究方向「${direction}」` : '未填写研究方向'}；证据锚 ${anchorText(7)}。`
  ];

  const total = Number((dims.reduce((a, b) => a + b, 0) / dims.length).toFixed(1));

  return {
    id: 't' + (index + 1),
    title: gap.topicTitle || ('面向“' + gap.title + '”的研究'),
    gapId: gap.id,
    gapTitle: gap.title,
    dims,
    dimNames: DIM_NAMES.slice(),
    eviAnchors,
    evi,
    refs,
    status: 'candidate',
    total
  };
}

function generateTopics(gaps, papers, clarify) {
  const chosen = (gaps || []).filter((g) => g.status !== 'denied').slice(0, 4);
  return chosen.map((gap, idx) => buildTopic(gap, papers, clarify, idx));
}

module.exports = { generateTopics, DIM_NAMES };
