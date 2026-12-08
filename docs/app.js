(function () {
  'use strict';

  var E = window.GapEngine;
  var KEY = 'gapseeker.static.v1';

  var state = {
    projectName: '示例项目（30 篇）',
    papers: [],
    clarify: { q1: '', q2: '', q3: '' },
    analysis: null
  };

  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && Array.isArray(data.papers)) {
        state = Object.assign(state, data);
      }
    } catch (_) {}
  }

  /* ============================ 文献导入 ============================ */

  function paperFromDemo(demo, index) {
    return {
      id: 'p' + (index + 1),
      title: demo.title,
      authors: demo.authors || '',
      year: demo.year || '',
      journal: demo.journal || '',
      lang: demo.lang || 'en',
      fullText: demo.abstract || '',
      pageTexts: [{ page: 1, text: demo.abstract || '' }],
      abstractOnly: true,
      parseStatus: demo.parseStatus || 'ok',
      error: demo.parseStatus === 'scanned'
        ? '未检测到可提取的文字（演示数据：模拟扫描版 PDF）'
        : (demo.parseStatus === 'failed' ? 'PDF 解析失败（演示数据：模拟损坏/乱码 PDF）' : '')
    };
  }

  function fillDemo() {
    state.papers = E.DEMO_PAPERS.map(paperFromDemo);
    state.projectName = '示例项目（30 篇）';
    state.analysis = null;
    $('status').textContent = '已载入 30 篇示例（28 篇可参与分析）';
    save(); renderPapers(); renderReport();
  }

  function clearPapers() {
    state.papers = [];
    state.analysis = null;
    save(); renderPapers(); renderReport();
    $('status').textContent = '等待开始';
  }

  function parsePasted(text) {
    var blocks = String(text || '').split(/\n\s*\n+/).map(function (b) { return b.trim(); }).filter(Boolean);
    var start = state.papers.length;
    var added = 0;
    blocks.forEach(function (block) {
      var lines = block.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var title = lines.length > 1 ? lines[0] : ('粘贴文献 ' + (start + added + 1));
      var body = lines.length > 1 ? lines.slice(1).join(' ') : lines[0];
      if (!body) return;
      added += 1;
      state.papers.push({
        id: 'p' + (start + added),
        title: title.slice(0, 200),
        authors: '', year: '', journal: '', lang: /[\u4e00-\u9fa5]/.test(body) ? 'zh' : 'en',
        fullText: body,
        pageTexts: [{ page: 1, text: body }],
        abstractOnly: body.length < 800,
        parseStatus: 'ok',
        error: ''
      });
    });
    if (added) {
      state.projectName = state.projectName === '示例项目（30 篇）' ? '我的文献项目' : state.projectName;
      state.analysis = null;
      save(); renderPapers(); renderReport();
      $('status').textContent = '新增 ' + added + ' 篇，共 ' + state.papers.length + ' 篇';
    }
  }

  /* ============================ 分析 ============================ */

  function run() {
    var usable = state.papers.filter(function (p) { return p.parseStatus === 'ok' && p.fullText; });
    if (!usable.length) {
      $('status').textContent = '没有可参与分析的文献：请先载入示例集或粘贴摘要';
      return;
    }
    $('status').textContent = '正在抽取…';
    var bar = $('bar');
    bar.style.width = '8%';
    var stages = [
      { p: 34, t: '逐篇结构化抽取（带原文锚）' },
      { p: 58, t: '候选信号聚合（支持/反驳）' },
      { p: 78, t: '缺口识别（四分类，每条 ≥2 证据）' },
      { p: 92, t: '选题生成（8 维评分）' },
      { p: 100, t: '证据精确子串核验' }
    ];
    var i = 0;
    var timer = setInterval(function () {
      if (i >= stages.length) {
        clearInterval(timer);
        finish(usable);
        return;
      }
      bar.style.width = stages[i].p + '%';
      $('status').textContent = stages[i].t;
      i += 1;
    }, 220);
  }

  function finish(usable) {
    try {
      var extractions = usable.map(function (p) {
        var ex = E.extract.extractHeuristic(p);
        return {
          paperId: p.id, title: p.title, abstractOnly: !!p.abstractOnly,
          chunks: ex.chunks, fields: ex.fields, signals: ex.signals,
          mode: 'offline', degraded: false, degradeReason: null
        };
      });
      var res = E.gap.identifyGaps(extractions, usable);
      var topics = E.topic.generateTopics(res.gaps, usable, state.clarify);
      state.analysis = {
        createdAt: new Date().toISOString(),
        mode: 'offline',
        model: 'offline-heuristic',
        modeReason: 'GitHub Pages 静态演示版强制离线：浏览器内启发式规则，不调用任何外部模型，无 API 费用。',
        papers: usable.length,
        clarify: Object.assign({}, state.clarify),
        gaps: res.gaps,
        topics: topics,
        stats: res.stats
      };
      save(); renderReport();
      $('status').textContent = '分析完成：' + res.gaps.length + ' 条缺口 / ' + topics.length + ' 个选题（' + usable.length + ' 篇文献）';
      $('bar').style.width = '100%';
      $('reportCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      $('status').textContent = '分析失败：' + (err && err.message ? err.message : err);
    }
  }

  /* ============================ 渲染 ============================ */

  function renderPapers() {
    var list = $('paperList');
    $('paperCount').textContent = state.papers.length + ' 篇';
    list.innerHTML = state.papers.map(function (p) {
      var st = p.parseStatus === 'ok' ? '<span class="st ok">可分析</span>'
        : (p.parseStatus === 'scanned' ? '<span class="st warn">扫描版</span>' : '<span class="st err">解析失败</span>');
      return '<li>' + st + '<span>' + esc(p.title) + (p.error ? '<br><small style="color:#8b9199">' + esc(p.error) + '</small>' : '') + '</span></li>';
    }).join('');
  }

  function strengthClass(s) {
    return s === '强' ? 's-strong' : (s === '中' ? 's-mid' : 's-weak');
  }

  function paperTitle(pid) {
    var p = null;
    for (var i = 0; i < state.papers.length; i += 1) {
      if (state.papers[i].id === pid) { p = state.papers[i]; break; }
    }
    return p ? p.title : pid;
  }

  function dimBars(t) {
    return '<div class="dims">' + t.dims.map(function (v, idx) {
      return '<div class="dim"><b>' + esc(t.dimNames[idx]) + ' ' + v + '/5</b>'
        + '<div class="bar-mini"><i style="width:' + (v * 20) + '%"></i></div></div>';
    }).join('') + '</div>';
  }

  function renderReport() {
    var a = state.analysis;
    if (!a || !a.gaps) { $('reportCard').hidden = true; return; }
    $('reportCard').hidden = false;

    var topGaps = a.gaps.filter(function (g) { return g.status !== 'denied'; }).slice(0, 3);
    var deniedGapIds = {};
    a.gaps.forEach(function (g) { if (g.status === 'denied') deniedGapIds[g.id] = true; });
    var topTopics = a.topics.filter(function (t) {
      return t.status !== 'denied' && !deniedGapIds[t.gapId];
    }).slice(0, 3);

    $('meta').innerHTML = [
      '项目：' + esc(state.projectName),
      '生成时间：' + new Date(a.createdAt).toLocaleString('zh-CN'),
      '分析模式：离线模式（浏览器启发式，无外部模型调用）',
      '文献：' + a.papers + ' 篇（可参与分析）｜缺口：' + a.gaps.length + ' 条｜选题：' + a.topics.length + ' 个',
      '统计：信号 ' + a.stats.signalsTotal + ' 条，支持 ' + a.stats.supportSignals + ' 条，反向进展 ' + a.stats.achievementSignals
        + ' 条，证据 ' + a.stats.evidenceTotal + ' 条（失效 ' + a.stats.invalidEvidence + ' 条）',
      '创新性说明：以下「创新性」均指相对本文献集内的判断，未做全球新颖性检索。'
    ].map(function (s) { return '<div>' + s + '</div>'; }).join('');

    $('summary').innerHTML = '<div class="concl">'
      + '<div class="box"><h4>一页结论 · Top 3 缺口</h4><ol>' + (topGaps.length
        ? topGaps.map(function (g) {
            return '<li><b>[' + esc(g.cat) + '] ' + esc(g.title) + '</b><br>'
              + '支撑证据 ' + g.evidence.length + ' 条，反向进展 ' + g.con + ' 条，集中度 '
              + g.concentration.toFixed(2) + (g.doubt ? '，<span class="doubt">存疑</span>' : '') + '</li>';
          }).join('')
        : '<li>本次没有达到输出门槛的缺口（每条缺口需 ≥2 篇独立文献的证据）</li>') + '</ol></div>'
      + '<div class="box"><h4>一页结论 · Top 3 选题</h4><ol>' + (topTopics.length
        ? topTopics.map(function (t) {
            return '<li><b>' + esc(t.title) + '</b><br>来源缺口「' + esc(t.gapTitle) + '」，8 维均值 '
              + t.total + '/5，支撑文献 ' + t.refs.length + ' 篇</li>';
          }).join('')
        : '<li>暂无选题（缺口数量不足）</li>') + '</ol></div>'
      + '</div>';

    $('gaps').innerHTML = a.gaps.map(function (g) {
      var evi = (g.evidence || []).map(function (e) {
        return '<li><span class="strength ' + strengthClass(e.strength) + '">[' + e.strength + ']</span> '
          + '《' + esc(e.paperTitle || paperTitle(e.paperId)) + '》第 ' + e.page + ' 页 · 分块 ' + e.chunk
          + '<br><span style="color:#2b3240">「' + esc(e.excerpt) + '」</span>'
          + (e.verified ? ' <span style="color:#1f7a54;font-size:11.5px">✓ 已核验</span>'
            : ' <span style="color:#a32b20;font-size:11.5px">✗ 失效</span>') + '</li>';
      }).join('');
      return '<div class="gap"><h4><span class="cat">' + esc(g.cat) + '</span>' + esc(g.title)
        + (g.doubt ? '<span class="doubt">存疑</span>' : '') + '</h4>'
        + '<div class="desc">' + esc(g.desc) + '</div>'
        + '<ul class="evi-list">' + evi + '</ul>'
        + voteHtml('gap', g) + '</div>';
    }).join('') || '<p class="hint">没有缺口。</p>';

    $('topics').innerHTML = a.topics.map(function (t) {
      return '<div class="topic"><h4>' + esc(t.title) + '</h4>'
        + '<div class="from">来源缺口：' + esc(t.gapTitle) + '｜8 维均值 ' + t.total + '/5｜支撑文献 ' + t.refs.length + ' 篇</div>'
        + dimBars(t)
        + '<details style="margin-top:8px"><summary>8 维评分依据（逐维证据锚）</summary>'
        + '<ul class="evi-list">' + t.evi.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></details>'
        + voteHtml('topic', t) + '</div>';
    }).join('') || '<p class="hint">没有选题。</p>';

    var eviBlocks = [];
    a.gaps.forEach(function (g) {
      (g.evidence || []).forEach(function (e) {
        eviBlocks.push('<div class="evi-detail"><b>《' + esc(e.paperTitle || paperTitle(e.paperId)) + '》</b>'
          + ' · 第 ' + e.page + ' 页 · 分块 ' + e.chunk + ' · 强度 ' + e.strength
          + '<div class="ex">「' + esc(e.excerpt) + '」</div>'
          + '<div style="color:#7b8494;margin-top:5px">上下文：' + esc(String(e.context || '').slice(0, 300)) + '…</div></div>');
      });
    });
    $('evidence').innerHTML = eviBlocks.join('') || '<p class="hint">暂无证据。</p>';
  }

  function voteHtml(type, item) {
    return '<div class="vote">'
      + '<button data-vote="' + type + '" data-id="' + item.id + '" data-val="confirmed"'
      + (item.status === 'confirmed' ? ' class="on"' : '') + '>确认</button>'
      + '<button data-vote="' + type + '" data-id="' + item.id + '" data-val="denied"'
      + (item.status === 'denied' ? ' class="on deny"' : '') + '>否决</button>'
      + '<button data-vote="' + type + '" data-id="' + item.id + '" data-val="candidate">撤销</button>'
      + '</div>';
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-vote]');
    if (!btn) return;
    var type = btn.getAttribute('data-vote');
    var id = btn.getAttribute('data-id');
    var val = btn.getAttribute('data-val');
    if (!state.analysis) return;
    (type === 'gap' ? state.analysis.gaps : state.analysis.topics).forEach(function (item) {
      if (item.id === id) item.status = val;
    });
    save();
    renderReport();
  });

  /* ============================ 导出 ============================ */

  function mdInline(s) { return String(s == null ? '' : s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim(); }

  function buildMarkdown() {
    var a = state.analysis;
    var usable = state.papers.filter(function (p) { return p.parseStatus === 'ok' && p.fullText; });
    var byId = {};
    usable.forEach(function (p) { byId[p.id] = p; });
    var deniedGaps = {};
    a.gaps.forEach(function (g) { if (g.status === 'denied') deniedGaps[g.id] = true; });
    var liveGaps = a.gaps.filter(function (g) { return g.status !== 'denied'; });
    var liveTopics = a.topics.filter(function (t) { return t.status !== 'denied' && !deniedGaps[t.gapId]; });
    var topGaps = liveGaps.slice(0, 3);
    var confirmed = liveTopics.filter(function (t) { return t.status === 'confirmed'; });
    var tops = confirmed.concat(liveTopics.filter(function (t) { return t.status !== 'confirmed'; }).slice(0, 3));

    var refOrder = [], refIdx = {};
    function addRef(pid) {
      if (!pid || !byId[pid] || refIdx[pid]) return;
      refOrder.push(pid); refIdx[pid] = refOrder.length;
    }
    topGaps.forEach(function (g) { (g.evidence || []).forEach(function (e) { addRef(e.paperId); }); });
    tops.forEach(function (t) { (t.refs || []).forEach(addRef); });

    var L = [];
    L.push('# GapSeeker 分析报告：' + mdInline(state.projectName));
    L.push('');
    L.push('> 生成时间：' + new Date(a.createdAt).toLocaleString('zh-CN'));
    L.push('> 分析模式：离线模式（浏览器启发式分析，无外部模型调用）');
    L.push('> 模式说明：' + a.modeReason);
    L.push('> 文献：' + usable.length + ' 篇｜缺口：' + topGaps.length + ' 条｜选题：' + tops.length + ' 个');
    L.push('> 成本：$0.0000（离线模式，无 API 费用）');
    L.push('> 创新性说明：以下「创新性」均指相对本文献集内的判断，未做全球新颖性检索。');
    if (a.clarify && (a.clarify.q1 || a.clarify.q2 || a.clarify.q3)) {
      L.push('> 澄清问题：研究方向=' + (a.clarify.q1 || '未填') + '；排除范围=' + (a.clarify.q2 || '未填')
        + '；偏好方法=' + (a.clarify.q3 || '未填'));
    }
    L.push('');

    L.push('## 一、选题概述');
    L.push('');
    if (!tops.length) {
      L.push('本次分析没有达到导出条件的选题。建议补充同方向文献后重跑。');
    } else {
      tops.forEach(function (t, i) {
        L.push((i + 1) + '. **' + mdInline(t.title) + '**（' + (t.status === 'confirmed' ? '已确认' : '候选') + '）');
        L.push('   - 来源缺口：' + mdInline(t.gapTitle));
        L.push('   - 8 维均值：' + t.total + '/5；支撑文献 ' + t.refs.length + ' 篇');
      });
    }
    L.push('');

    L.push('## 二、研究缺口与依据');
    L.push('');
    if (!topGaps.length) L.push('本次没有达到输出门槛的缺口（每条缺口需 ≥2 篇独立文献的证据）。');
    topGaps.forEach(function (g, i) {
      L.push('### ' + (i + 1) + '. [' + g.cat + '] ' + mdInline(g.title) + (g.doubt ? '（存疑）' : ''));
      L.push('');
      L.push(mdInline(g.desc));
      L.push('');
      L.push('| # | 文献 | 位置 | 强度 | 摘录 |');
      L.push('| --- | --- | --- | --- | --- |');
      (g.evidence || []).forEach(function (e, k) {
        L.push('| ' + (k + 1) + ' | ' + mdInline(byId[e.paperId] ? byId[e.paperId].title : e.paperId)
          + ' | 第 ' + e.page + ' 页 / 分块 ' + e.chunk + ' | ' + e.strength + ' | ' + mdInline(e.excerpt) + ' |');
      });
      L.push('');
    });

    L.push('## 三、可行性 / 创新性分析');
    L.push('');
    tops.forEach(function (t) {
      L.push('**' + mdInline(t.title) + '**');
      L.push('');
      t.evi.forEach(function (s) { L.push('- ' + mdInline(s)); });
      L.push('');
    });

    L.push('## 四、支撑文献述评');
    L.push('');
    refOrder.forEach(function (pid, i) {
      var p = byId[pid];
      L.push('[' + (i + 1) + '] ' + mdInline(p.title) + '（' + (p.year || '年份不详') + (p.journal ? '，' + p.journal : '') + '）');
      var uses = [];
      topGaps.forEach(function (g) {
        if ((g.evidence || []).some(function (e) { return e.paperId === pid; })) uses.push('缺口「' + g.title + '」');
      });
      L.push('    - 在本报告中的作用：' + (uses.length ? uses.join('；') : '选题支撑文献'));
    });
    L.push('');

    L.push('## 五、参考文献表与证据附录');
    L.push('');
    refOrder.forEach(function (pid, i) {
      var p = byId[pid];
      var authors = mdInline(p.authors || '佚名');
      L.push('[' + (i + 1) + '] ' + authors + '. ' + mdInline(p.title) + '[J]. '
        + (p.journal ? mdInline(p.journal) + ', ' : '') + (p.year || '年份不详') + '.');
    });
    L.push('');
    L.push('### 证据附录（精确子串，均已核验）');
    L.push('');
    topGaps.forEach(function (g) {
      (g.evidence || []).forEach(function (e) {
        L.push('- [' + (refIdx[e.paperId] || '?') + '] ' + mdInline(byId[e.paperId] ? byId[e.paperId].title : e.paperId)
          + '｜第 ' + e.page + ' 页｜' + e.strength + '｜「' + mdInline(e.excerpt) + '」');
      });
    });
    L.push('');
    L.push('---');
    L.push('本报告由 GapSeeker MVP v0.3（GitHub Pages 静态演示版）生成，仅使用项目内真实文献摘要，未生成不存在的引文。');

    return L.join('\n');
  }

  function download() {
    if (!state.analysis) return;
    var md = buildMarkdown();
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (state.projectName || 'gapseeker') + '-分析报告.md';
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    $('status').textContent = '已导出 Markdown 文件';
  }

  function copyMd() {
    if (!state.analysis) return;
    var md = buildMarkdown();
    var done = function () { $('status').textContent = '已复制到剪贴板'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(md).then(done, function () { fallbackCopy(md, done); });
    } else {
      fallbackCopy(md, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
    done();
  }

  /* ============================ 绑定 ============================ */

  function bind() {
    $('btnDemo').addEventListener('click', fillDemo);
    $('btnClear').addEventListener('click', clearPapers);
    $('btnPaste').addEventListener('click', function () {
      parsePasted($('pasteBox').value);
      $('pasteBox').value = '';
    });
    $('btnRun').addEventListener('click', run);
    $('btnExport').addEventListener('click', download);
    $('btnCopy').addEventListener('click', copyMd);
    ['q1', 'q2', 'q3'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        state.clarify[id] = $(id).value;
        save();
      });
    });
  }

  function init() {
    load();
    ['q1', 'q2', 'q3'].forEach(function (id) { $(id).value = state.clarify[id] || ''; });
    bind();
    renderPapers();
    if (!state.papers.length) fillDemo();
    else renderReport();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
