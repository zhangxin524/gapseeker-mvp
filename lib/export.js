'use strict';

/**
 * Markdown 导出（06-开发计划 §5 / PRD US5）：
 * 五段式：①选题概述 ②研究缺口与依据 ③可行性/创新性分析 ④支撑文献述评 ⑤参考文献表+证据附录
 * 参考文献按 GB/T 7714 简化格式；只引用项目内真实文献，不生成不存在的引文。
 */

function fileSafeTitle(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function mdInline(text) {
  return String(text == null ? '' : text)
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function formatAuthors(paper) {
  const raw = String(paper.authors || '').trim();
  const zh = paper.lang === 'zh';
  if (!raw) return zh ? '佚名' : 'Anon.';
  let parts;
  if (/\s+and\s+/i.test(raw)) {
    parts = raw.split(/\s+and\s+|[;；]/i);
  } else if (/[;；]/.test(raw)) {
    parts = raw.split(/[;；]/);
  } else if ((raw.match(/,/g) || []).length === 1) {
    // 单个「姓, 名」形式的作者，不拆分
    parts = [raw];
  } else {
    parts = raw.split(/[,，]/);
  }
  parts = parts.map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return raw;
  if (parts.length > 3) {
    return parts.slice(0, 3).join(', ') + (zh ? ', 等' : ', et al');
  }
  return parts.join(', ');
}

function gb7714(paper) {
  const authors = formatAuthors(paper);
  const title = fileSafeTitle(paper.title) || '（无标题）';
  const journal = fileSafeTitle(paper.journal);
  const year = String(paper.year || '').trim() || '年份不详';
  const type = journal ? '[J]' : '[Z]';
  const doi = paper.doi ? ` DOI: ${paper.doi}.` : '';
  return `${authors}. ${title}${type}. ${journal ? journal + ', ' : ''}${year}.${doi}`;
}

function refNumberOf(index) {
  return `[${index}]`;
}

function buildDoc(project, options) {
  const opts = options || {};
  const scope = opts.scope === 'all' ? 'all' : 'default';
  const eviMode = opts.evi === 'brief' ? 'brief' : 'full';
  const analysis = project.analysis || {};
  const papers = project.papers || [];
  const paperById = new Map(papers.map((p) => [p.id, p]));
  const deniedGaps = new Set((analysis.gaps || []).filter((g) => g.status === 'denied').map((g) => g.id));
  const allGaps = (analysis.gaps || []).filter((g) => g.status !== 'denied');
  const topicsAll = (analysis.topics || []).filter((t) => t.status !== 'denied' && !deniedGaps.has(t.gapId));
  const confirmedTopics = topicsAll.filter((t) => t.status === 'confirmed');
  const candidateTopics = topicsAll.filter((t) => t.status !== 'confirmed');
  // scope=default：缺口 Top 3；选题=最终选题（已确认）+ Top 3 候选（最终选题恒在）
  const gaps = scope === 'all' ? allGaps : allGaps.slice(0, 3);
  const exportTopics = scope === 'all'
    ? topicsAll
    : confirmedTopics.concat(candidateTopics.slice(0, 3));

  const refOrder = [];
  const refIndex = new Map();
  const addRef = (paperId) => {
    if (!paperId || !paperById.has(paperId) || refIndex.has(paperId)) return;
    refOrder.push(paperId);
    refIndex.set(paperId, refOrder.length);
  };
  gaps.forEach((g) => (g.evidence || []).forEach((e) => addRef(e.paperId)));
  exportTopics.forEach((t) => (t.refs || []).forEach(addRef));

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const time = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const modeLabel = analysis.mode === 'llm'
    ? `LLM 模式（${analysis.model || 'DeepSeek'}）`
    : '离线模式（本机启发式分析）';
  const stats = analysis.stats || {};
  const cost = analysis.cost || {};
  const costText = analysis.mode === 'llm'
    ? `$${Number(cost.usd || 0).toFixed(4)}（输入 ${Number(cost.tokensIn || 0)} tokens / 输出 ${Number(cost.tokensOut || 0)} tokens）`
    : '$0.0000（离线模式，无 API 费用）';

  const lines = [];
  lines.push(`# GapSeeker 分析报告：${fileSafeTitle(project.name)}`);
  lines.push('');
  lines.push(`> 生成时间：${time}`);
  lines.push(`> 分析模式：${modeLabel}`);
  if (analysis.modeReason) lines.push(`> 模式说明：${mdInline(analysis.modeReason)}`);
  lines.push(`> 文献：${papers.length} 篇（可参与分析 ${stats.analyzedPapers == null ? '—' : stats.analyzedPapers} 篇）｜缺口：${gaps.length} 条｜选题：${exportTopics.length} 个`);
  lines.push(`> 导出范围：${scope === 'all' ? '全量缺口/选题清单' : '默认（最终选题 + Top 3 候选）'}｜证据附录：${eviMode === 'brief' ? '精简（缺口部分仅列依据文献）' : '详细'}`);
  lines.push(`> 成本：${costText}`);
  lines.push('> 创新性说明：以下「创新性」均指相对本文献集内的判断，未做全球新颖性检索。');
  if (analysis.clarify && (analysis.clarify.q1 || analysis.clarify.q2 || analysis.clarify.q3)) {
    lines.push(`> 澄清问题：研究方向=${analysis.clarify.q1 || '未填'}；排除范围=${analysis.clarify.q2 || '未填'}；偏好方法=${analysis.clarify.q3 || '未填'}`);
  }
  lines.push('');

  /* ------------------------- 一、选题概述 ------------------------- */
  lines.push('## 一、选题概述');
  lines.push('');
  if (!exportTopics.length) {
    lines.push('本次分析没有达到导出条件的选题（可能为 0 缺口，或候选选题均被否决）。');
    lines.push('');
    lines.push('建议：补充同方向文献后重跑，或在分析设置中放宽排除范围。');
  } else {
    if (!confirmedTopics.length) {
      lines.push('> 说明：尚未确认选题，以下导出 Top 3 候选选题，均标注「候选」，请人工确认后再作为开题选题。');
      lines.push('');
    }
    exportTopics.forEach((topic, i) => {
      const gap = (analysis.gaps || []).find((g) => g.id === topic.gapId);
      lines.push(`### 1.${i + 1} ${fileSafeTitle(topic.title)}`);
      lines.push('');
      lines.push(`- 状态：${topic.status === 'confirmed' ? '已确认' : '候选（尚未确认）'}`);
      lines.push(`- 对应缺口：${gap ? `[${gap.cat}] ${fileSafeTitle(gap.title)}` : '（缺口记录缺失）'}`);
      lines.push(`- 8 维均分：${topic.total == null ? '—' : topic.total}/5（仅作辅助展示，不单独决策）`);
      const refs = (topic.refs || []).map((id) => {
        const p = paperById.get(id);
        return p ? `[${refIndex.get(id) || '?'}] ${fileSafeTitle(p.title)}` : '';
      }).filter(Boolean);
      lines.push(`- 支撑文献：${refs.length ? refs.join('；') : '无'}`);
      lines.push('');
    });
  }
  lines.push('');

  /* ---------------------- 二、研究缺口与依据 ---------------------- */
  lines.push('## 二、研究缺口与依据');
  lines.push('');
  if (!gaps.length) {
    lines.push('本次分析未产出达到证据门槛的缺口（每条缺口至少需要 2 篇独立文献的证据）。');
    lines.push('');
  } else {
    gaps.forEach((gap, i) => {
      lines.push(`### 2.${i + 1} [${gap.cat}] ${fileSafeTitle(gap.title)}`);
      lines.push('');
      lines.push(`- 支持证据：${gap.support} 篇独立文献；反向进展描述：${gap.con} 条${gap.doubt ? '；**存疑**（证据不足 3 条或强度偏弱）' : ''}`);
      lines.push(`- 状态：${gap.status === 'confirmed' ? '已确认' : '候选'}`);
      lines.push(`- 描述：${mdInline(gap.desc)}`);
      lines.push('');
      (gap.evidence || []).forEach((ev) => {
        const p = paperById.get(ev.paperId);
        const ref = refIndex.get(ev.paperId);
        const title = p ? fileSafeTitle(p.title) : ev.paperTitle || ev.paperId;
        if (eviMode === 'brief') {
          // 精简附录：缺口部分只列依据文献，不含「证据摘录」行
          lines.push(`- ${ref ? refNumberOf(ref) : '[?]'} 《${title}》`);
        } else {
          lines.push(`- ${ref ? refNumberOf(ref) : '[?]'} 《${title}》第 ${ev.page} 页 · 分块 ${ev.chunk}（强度：${ev.strength}，核验：${ev.verified ? '通过' : '未通过'}）：「${mdInline(ev.excerpt)}」`);
        }
      });
      lines.push('');
    });
  }

  /* ------------------- 三、可行性/创新性分析 ------------------- */
  lines.push('## 三、可行性/创新性分析');
  lines.push('');
  if (!exportTopics.length) {
    lines.push('无选题可分析。');
    lines.push('');
  } else {
    exportTopics.forEach((topic, i) => {
      lines.push(`### 3.${i + 1} ${fileSafeTitle(topic.title)}`);
      lines.push('');
      lines.push('| 维度 | 评分（1–5） | 依据（证据锚：文献/页码/摘录） |');
      lines.push('| --- | --- | --- |');
      const names = topic.dimNames || ['可行性', '创新性（相对本文献集）', '重要性', '应用价值', '跨学科性', '风险（反向）', '工作量', '个人适配'];
      const anchors = topic.eviAnchors || [];
      (topic.dims || []).forEach((score, d) => {
        const basis = (topic.evi && topic.evi[d]) ? topic.evi[d] : '—';
        const anchor = anchors.find((a) => a.dimIndex === d) || anchors[d] || null;
        let anchorText = '（无锚点）';
        if (anchor) {
          const p = paperById.get(anchor.paperId);
          const ref = refIndex.get(anchor.paperId);
          const title = p ? fileSafeTitle(p.title) : anchor.paperId;
          anchorText = `${ref ? refNumberOf(ref) : '[?]'} 《${title}》第 ${anchor.page} 页 · 分块 ${anchor.chunk}：「${mdInline(anchor.excerpt)}」`;
        }
        lines.push(`| ${mdInline(names[d] || ('维度 ' + (d + 1)))} | ${score} | ${mdInline(anchorText || basis)} |`);
      });
      lines.push('');
      lines.push(`> 创新性：${topic.dims ? topic.dims[1] : '—'}/5，仅相对本文献集；未做全球新颖性检索。风险维度为反向计分（1=风险极高，5=风险很低）。`);
      lines.push('');
    });
  }

  /* --------------------- 四、支撑文献述评 --------------------- */
  lines.push('## 四、支撑文献述评');
  lines.push('');
  if (!exportTopics.length) {
    lines.push('无选题可述评。');
    lines.push('');
  } else {
    exportTopics.forEach((topic, i) => {
      const gap = (analysis.gaps || []).find((g) => g.id === topic.gapId);
      lines.push(`### 4.${i + 1} ${fileSafeTitle(topic.title)}`);
      lines.push('');
      if (!gap || !gap.evidence || !gap.evidence.length) {
        lines.push('该选题缺少可用的证据摘录。');
        lines.push('');
        return;
      }
      const parts = gap.evidence.map((ev) => {
        const p = paperById.get(ev.paperId);
        const title = p ? fileSafeTitle(p.title) : (ev.paperTitle || ev.paperId);
        const snippet = mdInline(ev.excerpt).slice(0, 180);
        return `《${title}》提出「${snippet}${ev.excerpt.length > 180 ? '…' : ''}」`;
      });
      lines.push(`围绕该选题，本文献集中有 ${gap.support} 篇独立文献提供了可核验的判断：${parts.join('；')}。`);
      lines.push('');
      lines.push(`综合来看，这些文献在「${gap.cat}」层面共同指向同一空白；${gap.doubt ? '但证据数量或强度有限，需补充文献后再确认。' : '证据数量达到最低门槛，可作为开题论证的起点。'}`);
      lines.push('');
    });
  }

  /* ----------------- 五、参考文献表与证据附录 ----------------- */
  lines.push('## 五、参考文献表与证据附录');
  lines.push('');
  lines.push('### 5.1 参考文献（GB/T 7714 简化格式）');
  lines.push('');
  if (!refOrder.length) {
    lines.push('（无引用文献）');
  } else {
    refOrder.forEach((id, i) => {
      const p = paperById.get(id);
      if (p) lines.push(`${refNumberOf(i + 1)} ${gb7714(p)}`);
    });
  }
  lines.push('');
  lines.push('### 5.2 证据附录（结论 ↔ 原文精确子串）');
  lines.push('');
  if (!gaps.length) {
    lines.push('（无缺口证据）');
  } else {
    gaps.forEach((gap, gi) => {
      lines.push(`**${gi + 1}. ${fileSafeTitle(gap.title)}**`);
      lines.push('');
      (gap.evidence || []).forEach((ev) => {
        const p = paperById.get(ev.paperId);
        const ref = refIndex.get(ev.paperId);
        const title = p ? fileSafeTitle(p.title) : (ev.paperTitle || ev.paperId);
        lines.push(`- ${ref ? refNumberOf(ref) : '[?]'} 《${title}》第 ${ev.page} 页 · 分块 ${ev.chunk}；强度：${ev.strength}；核验：${ev.verified ? '通过' : '未通过'}；摘录：「${mdInline(ev.excerpt)}」`);
      });
      lines.push('');
    });
  }
  lines.push('---');
  lines.push('');
  lines.push('> 本报告由 GapSeeker MVP 生成。所有缺口与选题均受证据门禁约束：无原文精确子串支持的结论不输出。请在提交前人工复核证据与选题价值。');
  lines.push('');

  return lines.join('\n');
}

function buildMarkdown(project, options) {
  return buildDoc(project, options || {});
}

module.exports = { buildDoc, buildMarkdown, gb7714, formatAuthors };
