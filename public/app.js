'use strict';

/* GapSeeker MVP 前端逻辑（06-开发计划 §3）：中文单页，无外部依赖。 */

const $ = (id) => document.getElementById(id);

const state = {
  mode: null,
  projects: [],
  project: null,
  papers: [],
  costEstimate: null,
  report: null,
  pollTimer: null,
  polling: false,
  interruptedPrompted: {}
};

/* ------------------------------ 基础工具 ------------------------------ */

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function enc(name) {
  return encodeURIComponent(name);
}

function toast(message) {
  const t = $('toast');
  t.textContent = message;
  t.style.display = 'block';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.display = 'none'; }, 2800);
}

function goPage(id) {
  document.querySelectorAll('.pg').forEach((section) => section.classList.remove('on'));
  const page = $(id);
  if (page) page.classList.add('on');
  window.scrollTo(0, 0);
}

function openModal(html) {
  $('modalBox').innerHTML = html;
  $('modalBg').classList.add('on');
}

function closeModal() {
  $('modalBg').classList.remove('on');
}

function showError(err) {
  const message = err && err.message ? err.message : '操作没有完成。下一步：刷新页面后重试。';
  openModal(`<h3>操作没有完成</h3>
    <div class="banner bad break">${esc(message)}</div>
    <div class="row"><button id="modalCloseError">知道了</button></div>`);
  const btn = $('modalCloseError');
  if (btn) btn.addEventListener('click', closeModal);
}

async function api(url, options) {
  let res;
  try {
    res = await fetch(url, Object.assign({
      headers: { 'Content-Type': 'application/json' }
    }, options || {}));
  } catch (e) {
    throw new Error('无法连接本机服务（localhost:8230）。下一步：确认已运行 node mvp/server.js，然后刷新页面。');
  }
  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    data = await res.text();
  }
  if (!res.ok) {
    const msg = data && data.error ? data.error : (typeof data === 'string' && data ? data : '请求失败（HTTP ' + res.status + '）。下一步：刷新页面后重试。');
    throw new Error(msg);
  }
  return data;
}

function safeName() {
  return state.project && state.project.name ? state.project.name : '';
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtMoney(n) {
  return '$' + (Number(n) || 0).toFixed(4);
}

function fmtDuration(ms) {
  const n = Number(ms) || 0;
  if (n < 1000) return Math.round(n) + ' 毫秒';
  if (n < 60000) return (n / 1000).toFixed(1) + ' 秒';
  return Math.round(n / 60000) + ' 分 ' + Math.round((n % 60000) / 1000) + ' 秒';
}

function statusText(status) {
  return ({
    none: '未分析',
    running: '分析中',
    interrupted: '有未完成任务',
    done: '已分析',
    failed: '分析失败'
  })[status] || status || '—';
}

function paperById(id) {
  return (state.papers || []).find((p) => p.id === id);
}

function setCurrentProject(name) {
  $('curProj').textContent = name ? '当前项目：' + name : '';
  $('importProjName').textContent = name || '';
  $('setupProjName').textContent = name || '';
  $('progressProj').textContent = name || '';
  $('reportProj').textContent = name || '';
}

function typeText(type) {
  return ({ pdf: 'PDF', meta: '题录', abstract: '摘要', bib: '引文' })[type] || type || '—';
}

function langText(lang) {
  return lang === 'zh' ? '中文' : '英文';
}

/* ------------------------------ 模式与项目列表 ------------------------------ */

function renderMode() {
  const el = $('modeBadge');
  const m = state.mode || { mode: 'offline', reason: '未获取到模式信息，按离线模式显示。' };
  if (m.mode === 'llm') {
    el.textContent = 'LLM 模式' + (m.model ? '（' + m.model + '）' : '');
    el.className = 'tag ok';
  } else {
    el.textContent = '离线模式';
    el.className = 'tag warn';
  }
  el.title = m.reason || '';
  el.onclick = () => openModal(`<h3>分析模式</h3>
    <div class="kv"><b>当前模式</b><span>${m.mode === 'llm' ? 'LLM 模式（' + esc(m.model || 'DeepSeek') + '）' : '离线模式（本机启发式）'}</span></div>
    <p class="break">${esc(m.reason || '')}</p>
    <p class="mut">密钥读取顺序：环境变量 DEEPSEEK_API_KEY → mvp/config.json → Claude settings.json 的 env 块。无密钥或模型不可达时自动使用离线模式，界面会明示。</p>
    <div class="row"><button id="modalCloseMode">关闭</button></div>`);
  const btn = $('modalCloseMode');
  if (btn) btn.addEventListener('click', closeModal);
}

async function loadProjects() {
  const data = await api('/api/projects');
  state.projects = data.projects || [];
  state.mode = data.mode || null;
  renderMode();
  renderProjects();
  await promptInterruptedFromList();
}

async function promptInterruptedFromList() {
  const first = (state.projects || []).find((p) => p.analysisStatus === 'interrupted'
    && !state.interruptedPrompted[p.name]);
  if (!first) return;
  state.interruptedPrompted[first.name] = true;
  try {
    const status = await api('/api/projects/' + enc(first.name) + '/status');
    showInterruptedTask(first.name, status);
  } catch (_) { /* 列表提示失败不阻断页面 */ }
}

function renderProjects() {
  const box = $('projectList');
  if (!state.projects.length) {
    box.innerHTML = '<div class="mut">（暂无项目）新建项目后开始导入文献。</div>';
    return;
  }
  box.innerHTML = state.projects.map((p, idx) => `
    <div class="proj-row">
      <div class="grow">
        <div class="proj-name">${esc(p.name)}</div>
        <div class="mut">${p.paperCount} 篇文献 · ${statusText(p.analysisStatus)} · ${p.gapCount} 缺口 / ${p.topicCount} 选题 · 创建于 ${fmtDate(p.createdAt)}</div>
      </div>
      <div class="paper-actions">
        <button data-open="${idx}">打开</button>
        <button data-rename="${idx}">重命名</button>
        <button class="danger" data-delete="${idx}">删除</button>
      </div>
    </div>`).join('');
  box.querySelectorAll('[data-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = state.projects[Number(btn.getAttribute('data-open'))];
      if (p) openProject(p.name);
    });
  });
  box.querySelectorAll('[data-rename]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = state.projects[Number(btn.getAttribute('data-rename'))];
      if (p) confirmRenameProject(p.name);
    });
  });
  box.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = state.projects[Number(btn.getAttribute('data-delete'))];
      if (p) confirmDeleteProject(p.name);
    });
  });
}

function confirmRenameProject(name) {
  openModal(`<h3>重命名项目</h3>
    <p>当前名称：<b>${esc(name)}</b>。文献与分析结果会全部保留。</p>
    <div class="row">
      <input type="text" id="renameProjectName" value="${esc(name)}" maxlength="60" placeholder="输入新的项目名称">
      <button class="primary" id="modalConfirmRename">保存新名称</button>
      <button id="modalCancelRename">取消</button>
    </div>`);
  const input = $('renameProjectName');
  const btn = $('modalConfirmRename');
  const submit = async () => {
    const newName = input.value.trim();
    if (!newName) {
      toast('新名称不能为空');
      return;
    }
    if (newName === name) {
      toast('新名称与当前名称相同');
      return;
    }
    btn.disabled = true;
    try {
      await api('/api/projects/' + enc(name), {
        method: 'PUT',
        body: JSON.stringify({ newName })
      });
      closeModal();
      toast('项目已重命名为「' + newName + '」');
      if (state.project && state.project.name === name) {
        state.project.name = newName;
        setCurrentProject(newName);
      }
      await loadProjects();
    } catch (e) {
      closeModal();
      showError(e);
    } finally {
      btn.disabled = false;
    }
  };
  $('modalCancelRename').addEventListener('click', closeModal);
  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  input.focus();
  input.select();
}

function confirmDeleteProject(name) {
  openModal(`<h3>删除项目</h3>
    <p>即将删除项目「<b>${esc(name)}</b>」及其全部文献、分析结果与上传文件。</p>
    <div class="banner bad">二次确认：此操作不可恢复。请点击下方「确认删除」。</div>
    <div class="row">
      <button class="danger" id="modalConfirmDelete">确认删除（不可恢复）</button>
      <button id="modalCancelDelete">取消</button>
    </div>`);
  $('modalCancelDelete').addEventListener('click', closeModal);
  $('modalConfirmDelete').addEventListener('click', async () => {
    try {
      await api('/api/projects/' + enc(name), { method: 'DELETE' });
      closeModal();
      toast('已删除项目「' + name + '」');
      if (state.project && state.project.name === name) {
        state.project = null;
        setCurrentProject('');
      }
      await loadProjects();
    } catch (e) {
      closeModal();
      showError(e);
    }
  });
}

async function createProject() {
  const name = $('newProjectName').value.trim();
  if (!name) {
    toast('请先输入项目名称');
    return;
  }
  const btn = $('btnCreateProject');
  btn.disabled = true;
  try {
    const data = await api('/api/projects', { method: 'POST', body: JSON.stringify({ name }) });
    $('newProjectName').value = '';
    await enterProject(data.project.name, 'import');
    toast('项目已创建，请先确认隐私告知再导入文献');
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = false;
  }
}

async function openProject(name) {
  try {
    const data = await api('/api/projects/' + enc(name) + '/papers');
    state.project = data.project;
    state.papers = data.papers || [];
    state.costEstimate = data.costEstimate || null;
    if (data.mode) {
      state.mode = data.mode;
      renderMode();
    }
    setCurrentProject(name);
    stopPolling();
    const status = await api('/api/projects/' + enc(name) + '/status');
    if (status.status === 'running') {
      goPage('page-progress');
      renderProgress(status);
      renderParsedList();
      startPolling();
      return;
    }
    if (status.status === 'done' && status.done) {
      await loadReport();
      return;
    }
    if (status.status === 'interrupted') {
      showInterruptedTask(name, status);
      return;
    }
    if (status.status === 'failed') {
      toast('该项目上次分析失败，可调整设置后重新分析');
    }
    showImportPage();
  } catch (e) {
    showError(e);
  }
}

async function enterProject(name, page) {
  const data = await api('/api/projects/' + enc(name) + '/papers');
  state.project = data.project;
  state.papers = data.papers || [];
  state.costEstimate = data.costEstimate || null;
  setCurrentProject(name);
  if (page === 'import') showImportPage();
  else if (page === 'setup') await showSetupPage();
  else if (page === 'report') await loadReport();
  else goPage('page-home');
}

/* ------------------------------ 导入页 ------------------------------ */

function applyPrivacy() {
  const on = $('privacyCk').checked;
  ['pdfFiles', 'btnUploadPdf', 'metaText', 'btnAddMeta', 'absText', 'absTitle', 'btnAddAbs',
    'bibFile', 'btnUploadBib', 'btnDemoFill', 'btnToSetup'].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = !on;
  });
  const zone = $('importZone');
  if (zone) zone.classList.toggle('locked', !on);
}

function showImportPage() {
  setCurrentProject(safeName());
  $('privacyCk').checked = false;
  applyPrivacy();
  $('importFeedback').innerHTML = '';
  renderPapers();
  goPage('page-import');
}

function switchImportTab(tab) {
  document.querySelectorAll('#importTabs .tab').forEach((btn) => {
    btn.classList.toggle('on', btn.getAttribute('data-tab') === tab);
  });
  ['pdf', 'meta', 'abs', 'bib'].forEach((key) => {
    const panel = $('tab-' + key);
    if (panel) panel.hidden = key !== tab;
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取文件失败：' + file.name + '。下一步：重新选择文件后再试。'));
    reader.readAsDataURL(file);
  });
}

function tagForPaper(p) {
  if (p.parseStatus === 'scanned') return '<span class="tag warn">扫描版（E1）</span>';
  if (p.parseStatus === 'failed') return '<span class="tag bad">解析失败（E3）</span>';
  if (p.parseStatus === 'big') return '<span class="tag bad">超大（E4）</span>';
  if (!p.hasText) return '<span class="tag dup">仅题录</span>';
  return '<span class="tag ok">解析成功</span>';
}

function renderPapers() {
  const list = $('paperList');
  const count = (state.papers || []).length;
  $('paperCount').textContent = String(count);
  $('lessBanner').hidden = count >= 30;
  if (!count) {
    list.innerHTML = '<div class="li mut">（空）请先确认隐私告知，再导入文献。</div>';
    return;
  }
  list.innerHTML = state.papers.map((p) => {
    const meta = [p.authors, p.year, p.journal].filter(Boolean).join(' · ');
    const extra = [
      langText(p.lang),
      typeText(p.sourceType),
      p.abstractOnly ? '仅摘要级' : '',
      p.textLength ? p.textLength + ' 字' : ''
    ].filter(Boolean).join(' · ');
    const note = p.error && p.error.message
      ? `<div class="meta mode-bad">${esc(p.error.message)}</div>`
      : (p.note ? `<div class="meta">${esc(p.note)}</div>` : '');
    return `<div class="li">
      <div class="t">
        <div class="paper-title">${esc(p.title)}</div>
        <div class="meta">${esc(meta || '（无作者/年份信息）')} · ${esc(extra)}</div>
        ${note}
      </div>
      <div class="paper-actions">${tagForPaper(p)}</div>
    </div>`;
  }).join('');
}

function resultStatusTag(result) {
  if (result.status === 'duplicate') return '<span class="tag dup">重复已跳过</span>';
  if (result.status === 'bad') return '<span class="tag bad">坏行/跳过</span>';
  if (result.status === 'added' && result.paper) {
    if (result.paper.parseStatus === 'scanned') return '<span class="tag warn">已导入·扫描版</span>';
    if (result.paper.parseStatus === 'failed') return '<span class="tag bad">已导入·失败</span>';
    if (result.paper.parseStatus === 'big') return '<span class="tag bad">已导入·超大</span>';
    return '<span class="tag ok">已导入</span>';
  }
  return '<span class="tag">—</span>';
}

function renderImportResults(data) {
  const box = $('importFeedback');
  const s = data.summary || {};
  const parser = data.parser;
  const head = `新增 ${s.added || 0} 篇；重复跳过 ${s.duplicate || 0} 篇；坏行/跳过 ${s.bad || 0} 行。`;
  let html = `<div class="feedback-head">本次导入结果：${head}</div>`;
  if (parser) {
    html += `<div class="banner info" style="margin:6px 0">引文文件：格式 ${esc(parser.format)}；编码 ${esc(parser.encoding)}${parser.bom ? '（含 BOM）' : ''}；解析出 ${parser.recordCount} 条记录，坏行 ${parser.badLines.length} 条。</div>`;
  }
  const results = data.results || [];
  if (results.length) {
    html += '<div class="list" style="max-height:320px">' + results.map((r) => `
      <div class="li">
        <div class="t">
          <div class="paper-title">${esc(r.title || '（无标题）')}</div>
          <div class="meta">${esc(r.message || '')}</div>
        </div>
        <div class="paper-actions">${resultStatusTag(r)}</div>
      </div>`).join('') + '</div>';
  }
  box.innerHTML = html;
}

async function refreshPapers() {
  if (!safeName()) return;
  const data = await api('/api/projects/' + enc(safeName()) + '/papers');
  state.project = data.project;
  state.papers = data.papers || [];
  state.costEstimate = data.costEstimate || null;
  if (data.mode) {
    state.mode = data.mode;
    renderMode();
  }
  renderPapers();
}

async function uploadPdfs() {
  if (!$('privacyCk').checked) {
    toast('请先勾选隐私告知确认');
    return;
  }
  const input = $('pdfFiles');
  const files = Array.from(input.files || []);
  if (!files.length) {
    toast('请先选择 PDF 文件');
    return;
  }
  const btn = $('btnUploadPdf');
  btn.disabled = true;
  const oldText = btn.textContent;
  try {
    for (let i = 0; i < files.length; i += 1) {
      btn.textContent = `上传中 ${i + 1}/${files.length}…`;
      const base64 = await fileToBase64(files[i]);
      const data = await api('/api/projects/' + enc(safeName()) + '/papers', {
        method: 'POST',
        body: JSON.stringify({ type: 'pdf', filename: files[i].name, pdf: base64 })
      });
      renderImportResults(data);
      await refreshPapers();
    }
    input.value = '';
    toast('PDF 导入完成，请查看逐篇状态');
  } catch (e) {
    showError(e);
  } finally {
    btn.textContent = oldText;
    btn.disabled = !$('privacyCk').checked;
  }
}

async function addMeta() {
  if (!$('privacyCk').checked) return;
  const text = $('metaText').value.trim();
  if (!text) {
    toast('请先粘贴题录或 DOI');
    return;
  }
  const btn = $('btnAddMeta');
  btn.disabled = true;
  try {
    const data = await api('/api/projects/' + enc(safeName()) + '/papers', {
      method: 'POST',
      body: JSON.stringify({ type: 'meta', text })
    });
    renderImportResults(data);
    $('metaText').value = '';
    await refreshPapers();
    toast('题录已处理');
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = !$('privacyCk').checked;
  }
}

async function addAbstract() {
  if (!$('privacyCk').checked) return;
  const text = $('absText').value.trim();
  if (!text) {
    toast('请先粘贴摘要文本');
    return;
  }
  const btn = $('btnAddAbs');
  btn.disabled = true;
  try {
    const data = await api('/api/projects/' + enc(safeName()) + '/papers', {
      method: 'POST',
      body: JSON.stringify({ type: 'abstract', text, title: $('absTitle').value.trim() })
    });
    renderImportResults(data);
    $('absText').value = '';
    $('absTitle').value = '';
    await refreshPapers();
    toast('摘要已作为「仅摘要级」文献导入');
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = !$('privacyCk').checked;
  }
}

async function uploadBib() {
  if (!$('privacyCk').checked) return;
  const file = ($('bibFile').files || [])[0];
  if (!file) {
    toast('请先选择引文文件');
    return;
  }
  const btn = $('btnUploadBib');
  btn.disabled = true;
  try {
    const base64 = await fileToBase64(file);
    const data = await api('/api/projects/' + enc(safeName()) + '/papers', {
      method: 'POST',
      body: JSON.stringify({ type: 'bib', filename: file.name, contentBase64: base64 })
    });
    renderImportResults(data);
    $('bibFile').value = '';
    await refreshPapers();
    toast('引文文件已处理');
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = !$('privacyCk').checked;
  }
}

async function fillDemo() {
  if (!$('privacyCk').checked) {
    toast('请先勾选隐私告知确认');
    return;
  }
  const btn = $('btnDemoFill');
  btn.disabled = true;
  try {
    const data = await api('/api/demo/fill', {
      method: 'POST',
      body: JSON.stringify({ name: safeName() })
    });
    const summary = data.summary || {};
    $('importFeedback').innerHTML = `<div class="feedback-head">${esc(data.message || '示例集已处理')}</div>
      <div class="banner info">新增 ${summary.added || 0} 篇；重复跳过 ${summary.duplicate || 0} 篇。当前项目共 ${data.project ? data.project.paperCount : '—'} 篇。</div>`;
    await refreshPapers();
    toast('示例文献集已填充（30 篇）');
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = !$('privacyCk').checked;
  }
}

/* ------------------------------ 分析设置 ------------------------------ */

async function showSetupPage() {
  setCurrentProject(safeName());
  await refreshPapers();
  renderSetup();
  goPage('page-setup');
}

function renderSetup() {
  const total = (state.papers || []).length;
  const analyzable = (state.papers || []).filter((p) => p.parseStatus === 'ok' && p.hasText);
  $('setupCount').textContent = `${total} 篇（可参与分析 ${analyzable.length} 篇）`;
  const m = state.mode || { mode: 'offline', reason: '未获取到模式信息' };
  if (m.mode === 'llm') {
    $('setupMode').textContent = `DeepSeek（${m.model || 'deepseek-chat'}）；分析开始时自动检测连通性，不可达则降级离线`;
  } else {
    $('setupMode').textContent = '离线模式（本机启发式，无 API 费用）';
  }
  const cost = state.costEstimate;
  if (!cost) {
    $('setupCost').textContent = '—';
  } else if (cost.mode === 'llm') {
    $('setupCost').textContent = `${fmtMoney(cost.usd)}（约输入 ${Number(cost.tokensIn || 0)} / 输出 ${Number(cost.tokensOut || 0)} tokens；${cost.note || '按配置费率估算'}）`;
  } else {
    $('setupCost').textContent = '$0.0000（离线模式，本机计算）';
  }
  const warn = $('setupWarn');
  if (!total) {
    warn.hidden = false;
    warn.textContent = '项目还没有文献。下一步：返回导入页添加至少 1 篇带摘要/全文的文献。';
  } else if (!analyzable.length) {
    warn.hidden = false;
    warn.textContent = '当前没有可参与分析的文献（全部为解析失败、扫描版或仅题录）。分析会得到空结果。下一步：用「摘要段落粘贴」补充摘要后再分析。';
  } else if (analyzable.length < 10) {
    warn.hidden = false;
    warn.textContent = `只有 ${analyzable.length} 篇可参与分析。结论可能较少或标注「存疑」；建议补充到 20–30 篇同方向文献。`;
  } else {
    warn.hidden = true;
    warn.textContent = '';
  }
}

async function launchAnalyze(payload, initialDetail) {
  if (!safeName()) throw new Error('未选择项目。下一步：返回项目列表重新打开项目。');
  const data = await api('/api/projects/' + enc(safeName()) + '/analyze', {
    method: 'POST',
    body: JSON.stringify(payload || {})
  });
  $('progressError').hidden = true;
  $('btnViewReport').disabled = true;
  await refreshPapers();
  renderParsedList();
  renderProgress({
    stage: data.stage || '准备',
    progress: Number(data.progress) || 0,
    eta: null,
    done: false,
    status: 'running',
    detail: initialDetail || ('任务 ' + data.taskId + ' 已启动…')
  });
  goPage('page-progress');
  startPolling();
  return data;
}

async function ensureProjectContext(name) {
  if (state.project && state.project.name === name) return;
  const data = await api('/api/projects/' + enc(name) + '/papers');
  state.project = data.project;
  state.papers = data.papers || [];
  state.costEstimate = data.costEstimate || null;
  setCurrentProject(name);
  if (data.mode) {
    state.mode = data.mode;
    renderMode();
  }
}

function showInterruptedTask(name, status) {
  const stage = status.stage || '未知阶段';
  const progress = Number(status.progress) || 0;
  openModal(`<h3>检测到未完成任务</h3>
    <div class="banner warn break">${esc(status.error || '上一次分析在服务重启时中断。')}</div>
    <p>项目：<b>${esc(name)}</b>；中断于「${esc(stage)}」阶段（${progress}%）。恢复续跑会跳过已完成阶段，不重复计费。</p>
    <div class="row">
      <button class="primary" id="btnResumeTask">恢复续跑</button>
      <button id="btnAbandonTask">放弃并重跑</button>
      <button id="btnLaterTask">稍后处理</button>
    </div>`);
  const resumeBtn = $('btnResumeTask');
  const abandonBtn = $('btnAbandonTask');
  const laterBtn = $('btnLaterTask');
  if (resumeBtn) resumeBtn.addEventListener('click', async () => {
    resumeBtn.disabled = true;
    try {
      await ensureProjectContext(name);
      await launchAnalyze({ resume: true }, '恢复续跑：读取检查点，跳过已完成阶段…');
      closeModal();
    } catch (e) {
      showError(e);
    } finally {
      resumeBtn.disabled = false;
    }
  });
  if (abandonBtn) abandonBtn.addEventListener('click', async () => {
    abandonBtn.disabled = true;
    try {
      await api('/api/projects/' + enc(name) + '/analyze', {
        method: 'POST',
        body: JSON.stringify({ abandon: true })
      });
      await ensureProjectContext(name);
      await launchAnalyze({ clarify: status.clarify || {}, model: 'auto' }, '已放弃中断任务，重新分析…');
      closeModal();
    } catch (e) {
      showError(e);
    } finally {
      abandonBtn.disabled = false;
    }
  });
  if (laterBtn) laterBtn.addEventListener('click', () => {
    closeModal();
    toast('已保留中断任务，稍后可再次打开该项目恢复续跑');
  });
}

async function startAnalyze() {
  if (!safeName()) return;
  const btn = $('btnStartAnalyze');
  btn.disabled = true;
  try {
    const clarify = {
      q1: $('q1').value.trim(),
      q2: $('q2').value.trim(),
      q3: $('q3').value.trim()
    };
    await launchAnalyze({ clarify, model: 'auto' });
  } catch (e) {
    showError(e);
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------------ 进度轮询 ------------------------------ */

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  state.polling = false;
}

function startPolling() {
  stopPolling();
  state.pollTimer = setInterval(pollOnce, 800);
  pollOnce();
}

async function pollOnce() {
  if (state.polling || !safeName()) return;
  state.polling = true;
  try {
    const status = await api('/api/projects/' + enc(safeName()) + '/status');
    renderProgress(status);
    if (status.done) {
      stopPolling();
      if (status.status === 'done') {
        await loadReport();
      } else {
        $('progressError').hidden = false;
        $('progressError').textContent = status.error || status.detail || '分析失败。下一步：返回分析设置后重试。';
      }
    }
  } catch (e) {
    stopPolling();
    $('progressError').hidden = false;
    $('progressError').textContent = e.message;
  } finally {
    state.polling = false;
  }
}

function renderProgress(status) {
  const progress = Math.max(0, Math.min(100, Number(status.progress) || 0));
  $('stageName').textContent = status.stage || '准备';
  $('stageFill').style.width = progress + '%';
  $('stagePct').textContent = progress + '%';
  $('progressDetail').textContent = status.detail || '';
  if (status.done) {
    $('etaText').textContent = status.status === 'done' ? '已完成' : '已结束';
  } else if (status.eta == null) {
    $('etaText').textContent = '预计剩余 —';
  } else if (Number(status.eta) <= 1) {
    $('etaText').textContent = '即将完成';
  } else {
    $('etaText').textContent = `预计剩余约 ${Number(status.eta)} 秒`;
  }
  if (status.status === 'failed') {
    $('progressError').hidden = false;
    $('progressError').textContent = status.error || status.detail || '分析失败。下一步：返回分析设置后重试。';
    $('btnViewReport').disabled = true;
  } else {
    $('progressError').hidden = true;
  }
  if (status.done && status.status === 'done') {
    $('btnViewReport').disabled = false;
  }
}

function renderParsedList() {
  const list = $('parsedList');
  const papers = state.papers || [];
  const ok = papers.filter((p) => p.parseStatus === 'ok').length;
  $('parsedCount').textContent = String(ok);
  $('parsedTotal').textContent = String(papers.length);
  if (!papers.length) {
    list.innerHTML = '<div class="li mut">（暂无文献）</div>';
    return;
  }
  list.innerHTML = papers.map((p) => `
    <div class="li">
      <div class="t">
        <div class="paper-title">${esc(p.title)}</div>
        <div class="meta">${langText(p.lang)} · ${typeText(p.sourceType)}${p.hasText ? ' · 文本 ' + p.textLength + ' 字' : ' · 无文本'}</div>
      </div>
      <div class="paper-actions">${tagForPaper(p)}</div>
    </div>`).join('');
}

/* ------------------------------ 报告 ------------------------------ */

async function loadReport() {
  const data = await api('/api/projects/' + enc(safeName()) + '/report');
  state.report = data;
  state.papers = data.papers || state.papers;
  renderReport();
  goPage('page-report');
}

function renderReport() {
  const r = state.report;
  if (!r) return;
  setCurrentProject(safeName());
  const stats = r.stats || {};
  const mode = r.mode === 'llm'
    ? `LLM 模式（${esc(r.model || 'DeepSeek')}）`
    : '离线模式（本机启发式分析）';
  const modeReason = r.modeReason ? ' 说明：' + r.modeReason : '';
  const cost = r.cost || {};
  const costText = r.mode === 'llm'
    ? `${fmtMoney(cost.usd)}（输入 ${Number(cost.tokensIn || 0)} / 输出 ${Number(cost.tokensOut || 0)} tokens）`
    : '$0.0000（离线模式）';
  $('modeBanner').innerHTML = `分析模式：${mode}。${esc(modeReason)}<br>
    文献 ${r.papers.length} 篇（可参与分析 ${stats.analyzedPapers == null ? '—' : stats.analyzedPapers} 篇） ·
    缺口 ${(r.gaps || []).length} 条 · 选题 ${(r.topics || []).length} 个 ·
    证据 ${stats.evidenceTotal == null ? '—' : stats.evidenceTotal} 条（核验通过） ·
    用时 ${fmtDuration(stats.durationMs)} · 成本 ${costText}`;

  const empty = !!(r.empty || !(r.gaps || []).length);
  $('emptyState').hidden = !empty;
  $('conclusionCard').hidden = empty;
  $('gapList').closest('.card').hidden = empty;
  $('topicList').closest('.card').hidden = empty;
  if (empty) {
    $('emptyReason').textContent = r.emptyReason || (stats.emptyReason || '本次分析没有产出达到证据门槛的缺口或选题。');
  }

  if (!empty) renderConclusion(r);
  renderGaps(r);
  renderTopics(r);
  renderFinalZone(r);
}

function renderConclusion(r) {
  const c = r.conclusion || { topGaps: [], topTopics: [], text: '' };
  let html = '<h3>Top 3 研究缺口</h3>';
  if (!c.topGaps || !c.topGaps.length) {
    html += '<p class="mut">（无）</p>';
  } else {
    c.topGaps.forEach((g, i) => {
      html += `<div class="conclusion-gap">
        <div><b>${i + 1}. [${esc(g.cat)}] ${esc(g.title)}</b>
        <span class="tag ${g.doubt ? 'warn' : 'c1'}">${g.doubt ? '存疑' : '证据达标'}</span>
        <span class="mut">支持 ${g.support} / 反向 ${g.con}</span></div>`;
      (g.evidence || []).forEach((e) => {
        html += `<div class="snippet">· 《${esc(e.paperTitle)}》第 ${e.page} 页 · 分块 ${e.chunk}：「${esc(String(e.excerpt).slice(0, 160))}${String(e.excerpt).length > 160 ? '…' : ''}」</div>`;
      });
      html += '</div>';
    });
  }
  html += '<h3>Top 3 选题</h3>';
  if (!c.topTopics || !c.topTopics.length) {
    html += '<p class="mut">（无）</p>';
  } else {
    c.topTopics.forEach((t, i) => {
      html += `<div class="conclusion-gap">
        <div><b>${i + 1}. ${esc(t.title)}</b></div>
        <div class="snippet">对应缺口：${esc(t.gapTitle || t.gapId)}；8 维均分：${t.total}/5</div>
      </div>`;
    });
  }
  $('conclusionBox').innerHTML = html;
}

function strengthTag(strength) {
  if (strength === '强') return '<span class="tag ok">强</span>';
  if (strength === '中') return '<span class="tag warn">中</span>';
  return '<span class="tag">弱</span>';
}

function gapStatusTag(status) {
  if (status === 'confirmed') return '<span class="tag ok">已确认</span>';
  if (status === 'denied') return '<span class="tag bad">已否决</span>';
  return '<span class="tag c1">候选</span>';
}

function topicStatusTag(status) {
  if (status === 'confirmed') return '<span class="tag ok">已确认</span>';
  if (status === 'denied') return '<span class="tag bad">已否决</span>';
  return '<span class="tag c1">候选</span>';
}

function renderGaps(r) {
  const gaps = r.gaps || [];
  $('gapCount').textContent = String(gaps.length);
  if (!gaps.length) {
    $('gapList').innerHTML = '<div class="mut">（无达到证据门槛的缺口）</div>';
    return;
  }
  $('gapList').innerHTML = gaps.map((g) => {
    const denied = g.status === 'denied';
    const evi = (g.evidence || []).map((e, idx) => `
      <div class="evi ${e.strength === '弱' ? 'weak' : ''} ${g.doubt ? 'doubt' : ''}">
        <div>${strengthTag(e.strength)}
          <span class="mut">《${esc(e.paperTitle || (paperById(e.paperId) || {}).title || e.paperId)}》 · 第 ${e.page} 页 · 分块 ${e.chunk}</span>
          <span class="tag ok">已核验</span>
        </div>
        <div class="evi-q break">「${esc(e.excerpt)}」</div>
        <div class="evi-actions">
          <button class="ghost" data-evi-gap="${esc(g.id)}" data-evi-idx="${idx}">查看原文分块</button>
        </div>
      </div>`).join('');
    return `<div class="gap ${denied ? 'denied' : ''}">
      <div class="row" style="justify-content:space-between">
        <div>
          <span class="tag c1">${esc(g.cat)}</span>
          ${gapStatusTag(g.status)}
          ${g.doubt ? '<span class="tag warn">存疑</span>' : ''}
          <b>${esc(g.title)}</b>
        </div>
        <div class="mut">支持 ${g.support} · 反向 ${g.con} · 主题集中度 ${(Number(g.concentration || 0) * 100).toFixed(0)}%</div>
      </div>
      <p class="small">${esc(g.desc)}</p>
      ${evi || '<div class="mut">（无有效证据）</div>'}
      <div class="row" style="margin-top:6px">
        <button data-vote-kind="gap" data-id="${esc(g.id)}" data-vote="confirmed">确认缺口</button>
        <button class="danger" data-vote-kind="gap" data-id="${esc(g.id)}" data-vote="denied">否决缺口</button>
        <button class="ghost" data-vote-kind="gap" data-id="${esc(g.id)}" data-vote="candidate">取消状态</button>
      </div>
    </div>`;
  }).join('');
}

function renderTopics(r) {
  const topics = r.topics || [];
  $('topicCount').textContent = String(topics.length);
  const dimNames = r.dimNames || ['可行性', '创新性（相对本文献集）', '重要性', '应用价值', '跨学科性', '风险（反向）', '工作量', '个人适配'];
  const gapDenied = new Set((r.gaps || []).filter((g) => g.status === 'denied').map((g) => g.id));
  if (!topics.length) {
    $('topicList').innerHTML = '<div class="mut">（无选题）</div>';
    return;
  }
  $('topicList').innerHTML = topics.map((t) => {
    const denied = t.status === 'denied' || gapDenied.has(t.gapId);
    const anchors = t.eviAnchors || [];
    const dims = (t.dims || []).map((score, idx) => {
      const anchor = anchors.find((a) => a.dimIndex === idx) || anchors[idx] || null;
      let anchorHtml = '<div class="anchor mut">（无证据锚）</div>';
      if (anchor) {
        const p = paperById(anchor.paperId);
        const excerpt = String(anchor.excerpt || '');
        anchorHtml = `<div class="anchor">证据锚：${esc(p ? '《' + p.title + '》' : anchor.paperId)} · 第 ${anchor.page} 页 · 分块 ${anchor.chunk}
          「${esc(excerpt.slice(0, 50))}${excerpt.length > 50 ? '…' : ''}」
          <button class="ghost" data-topic-evi="${esc(t.id)}" data-dim-idx="${idx}">查看原文</button></div>`;
      }
      return `<div class="dim"><div><span class="score">${score}/5</span><b>${esc(dimNames[idx] || ('维度 ' + (idx + 1)))}</b></div>${anchorHtml}</div>`;
    }).join('');
    const evi = (t.evi || []).map((line) => `<li>${esc(line)}</li>`).join('');
    const refs = (t.refs || []).map((id) => {
      const p = paperById(id);
      return `<li>《${esc(p ? p.title : id)}》</li>`;
    }).join('');
    return `<div class="topic ${denied ? 'denied' : ''}">
      <div class="row" style="justify-content:space-between">
        <div>
          <span class="tag c1">选题</span>
          ${topicStatusTag(t.status)}
          <b>${esc(t.title)}</b>
        </div>
        <div class="mut">8 维均分 ${t.total == null ? '—' : t.total}/5</div>
      </div>
      <div class="mut">对应缺口：${esc(t.gapTitle || t.gapId)}${gapDenied.has(t.gapId) ? '（所属缺口已否决）' : ''}</div>
      <div class="dims">${dims}</div>
      <div class="evi-list"><b>评分依据：</b><ul>${evi}</ul></div>
      <div class="refs"><b>支撑文献：</b><ul>${refs || '<li>（无）</li>'}</ul></div>
      <div class="row" style="margin-top:6px">
        <button data-vote-kind="topic" data-id="${esc(t.id)}" data-vote="confirmed">确认选题</button>
        <button class="danger" data-vote-kind="topic" data-id="${esc(t.id)}" data-vote="denied">否决选题</button>
        <button class="ghost" data-vote-kind="topic" data-id="${esc(t.id)}" data-vote="candidate">取消状态</button>
      </div>
    </div>`;
  }).join('');
}

function renderFinalZone(r) {
  const gapDenied = new Set((r.gaps || []).filter((g) => g.status === 'denied').map((g) => g.id));
  const confirmed = (r.topics || []).filter((t) => t.status === 'confirmed' && !gapDenied.has(t.gapId));
  $('finalZone').hidden = !confirmed.length;
  if (!confirmed.length) {
    $('finalList').innerHTML = '';
    return;
  }
  $('finalList').innerHTML = confirmed.map((t) => `
    <div class="final-topic">
      <b>${esc(t.title)}</b>
      <div class="mut">对应缺口：${esc(t.gapTitle || t.gapId)} · 8 维均分 ${t.total}/5</div>
    </div>`).join('');
}

async function refreshReport() {
  const data = await api('/api/projects/' + enc(safeName()) + '/report');
  state.report = data;
  state.papers = data.papers || state.papers;
  renderReport();
}

async function vote(kind, id, value) {
  try {
    await api('/api/projects/' + enc(safeName()) + '/' + kind + '/' + enc(id) + '/vote', {
      method: 'POST',
      body: JSON.stringify({ vote: value })
    });
    await refreshReport();
    toast(value === 'confirmed' ? '已确认' : (value === 'denied' ? '已否决' : '已取消状态'));
  } catch (e) {
    showError(e);
  }
}

function openEvidenceModal(e, heading) {
  const context = String(e.context || e.excerpt || '');
  const pos = context.indexOf(e.excerpt);
  let html;
  if (pos >= 0) {
    html = esc(context.slice(0, pos)) + '<mark>' + esc(e.excerpt) + '</mark>' + esc(context.slice(pos + e.excerpt.length));
  } else {
    html = esc(context);
  }
  const paperTitle = e.paperTitle || (paperById(e.paperId) || {}).title || e.paperId;
  const meta = [`《${esc(paperTitle)}》`, `第 ${e.page} 页`, `分块 ${e.chunk}`];
  if (e.strength) meta.push('强度 ' + esc(e.strength));
  openModal(`<h3>${heading || '证据原文分块'}</h3>
    <p class="mut">${meta.join(' · ')}</p>
    <div class="evi break">${html}</div>
    ${e.verified == null ? '' : `<p class="mut">精确子串核验：${e.verified ? '通过（摘录可在原文中找到）' : '未通过（该证据应已被排除）'}</p>`}
    <div class="row"><button id="modalCloseEvidence">关闭</button></div>`);
  const btn = $('modalCloseEvidence');
  if (btn) btn.addEventListener('click', closeModal);
}

function showEvidence(gapId, idx) {
  const gap = (state.report && state.report.gaps || []).find((g) => g.id === gapId);
  if (!gap || !gap.evidence || !gap.evidence[idx]) return;
  openEvidenceModal(gap.evidence[idx], '证据原文分块');
}

function showTopicEvidence(topicId, dimIdx) {
  const topic = (state.report && state.report.topics || []).find((t) => t.id === topicId);
  if (!topic || !topic.eviAnchors) return;
  const anchor = topic.eviAnchors.find((a) => a.dimIndex === dimIdx) || topic.eviAnchors[dimIdx];
  if (!anchor) return;
  const gap = (state.report && state.report.gaps || []).find((g) => g.id === topic.gapId);
  const ev = gap && (gap.evidence || []).find((x) => x.paperId === anchor.paperId && x.excerpt === anchor.excerpt);
  const p = paperById(anchor.paperId);
  openEvidenceModal({
    paperId: anchor.paperId,
    paperTitle: p ? p.title : anchor.paperId,
    page: anchor.page,
    chunk: anchor.chunk,
    excerpt: anchor.excerpt,
    context: ev ? ev.context : anchor.excerpt,
    strength: ev ? ev.strength : null,
    verified: ev ? ev.verified : null
  }, '评分证据锚（第 ' + (dimIdx + 1) + ' 维）');
}

/* ------------------------------ 复制与导出 ------------------------------ */

async function copyText(text) {
  const value = String(text || '');
  if (!value) {
    toast('没有可复制的内容');
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast('已复制到剪贴板');
  } catch (e) {
    openModal(`<h3>复制失败</h3><div class="banner bad">浏览器拒绝了剪贴板访问。下一步：手动选择文本复制，或使用「下载 Markdown」。</div><div class="row"><button id="modalCloseCopy">知道了</button></div>`);
    const btn = $('modalCloseCopy');
    if (btn) btn.addEventListener('click', closeModal);
  }
}

function exportQuery(scope, evi) {
  return '?scope=' + encodeURIComponent(scope || 'default') + '&evi=' + encodeURIComponent(evi || 'full');
}

function openExportDialog(action) {
  if (!safeName()) return;
  openModal(`<h3>导出 Markdown</h3>
    <div class="kv"><b>导出范围</b></div>
    <label class="checkline"><input type="radio" name="exportScope" value="default" checked> 默认：最终选题 + Top 3 候选</label>
    <label class="checkline"><input type="radio" name="exportScope" value="all"> 全量非否决缺口/选题清单</label>
    <div class="kv" style="margin-top:10px"><b>证据附录</b></div>
    <label class="checkline"><input type="radio" name="exportEvi" value="full" checked> 详细：缺口部分含证据摘录</label>
    <label class="checkline"><input type="radio" name="exportEvi" value="brief"> 精简：缺口部分仅列依据文献</label>
    <p class="mut">默认范围=最终选题+Top 3 候选；精简附录时参考文献表与证据附录结构保持不变。</p>
    <div class="row">
      <button class="primary" id="modalExportConfirm">${action === 'copy' ? '确认并复制' : '确认并下载'}</button>
      <button id="modalExportCancel">取消</button>
    </div>`);
  const confirmBtn = $('modalExportConfirm');
  const cancelBtn = $('modalExportCancel');
  const checkedValue = (name) => {
    const el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  };
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
  if (confirmBtn) confirmBtn.addEventListener('click', async () => {
    const scope = checkedValue('exportScope') || 'default';
    const evi = checkedValue('exportEvi') || 'full';
    closeModal();
    if (action === 'copy') await copyMarkdown(scope, evi);
    else await exportMarkdown(scope, evi);
  });
}

async function exportMarkdown(scope, evi) {
  if (!safeName()) return;
  try {
    const res = await fetch('/api/projects/' + enc(safeName()) + '/export.md' + exportQuery(scope, evi));
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data && data.error ? data.error : '导出失败（HTTP ' + res.status + '）。下一步：刷新页面后重试。');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'GapSeeker-' + safeName() + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Markdown 已下载');
  } catch (e) {
    showError(e);
  }
}

async function copyMarkdown(scope, evi) {
  if (!safeName()) return;
  try {
    const res = await fetch('/api/projects/' + enc(safeName()) + '/export.md' + exportQuery(scope, evi));
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data && data.error ? data.error : '导出失败（HTTP ' + res.status + '）。下一步：刷新页面后重试。');
    }
    const text = await res.text();
    await copyText(text);
  } catch (e) {
    showError(e);
  }
}

/* ------------------------------ 事件绑定 ------------------------------ */

function bindEvents() {
  $('btnHome').addEventListener('click', async () => {
    stopPolling();
    try { await loadProjects(); } catch (e) { showError(e); }
    goPage('page-home');
  });
  $('btnRefreshProjects').addEventListener('click', async () => {
    try { await loadProjects(); toast('项目列表已刷新'); } catch (e) { showError(e); }
  });
  $('btnCreateProject').addEventListener('click', createProject);
  $('newProjectName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') createProject();
  });

  $('privacyCk').addEventListener('change', applyPrivacy);
  document.querySelectorAll('#importTabs .tab').forEach((btn) => {
    btn.addEventListener('click', () => switchImportTab(btn.getAttribute('data-tab')));
  });
  $('btnUploadPdf').addEventListener('click', uploadPdfs);
  $('btnAddMeta').addEventListener('click', addMeta);
  $('btnAddAbs').addEventListener('click', addAbstract);
  $('btnUploadBib').addEventListener('click', uploadBib);
  $('btnDemoFill').addEventListener('click', fillDemo);
  $('btnToSetup').addEventListener('click', async () => {
    try { await showSetupPage(); } catch (e) { showError(e); }
  });
  $('btnBackHome').addEventListener('click', async () => {
    try { await loadProjects(); } catch (e) { showError(e); }
    goPage('page-home');
  });

  $('btnStartAnalyze').addEventListener('click', startAnalyze);
  $('btnSetupBack').addEventListener('click', () => showImportPage());
  $('btnSetupHome').addEventListener('click', async () => {
    try { await loadProjects(); } catch (e) { showError(e); }
    goPage('page-home');
  });

  $('btnViewReport').addEventListener('click', async () => {
    try { await loadReport(); } catch (e) { showError(e); }
  });
  $('btnProgressHome').addEventListener('click', async () => {
    stopPolling();
    try { await loadProjects(); } catch (e) { showError(e); }
    goPage('page-home');
  });

  $('btnReportHome').addEventListener('click', async () => {
    stopPolling();
    try { await loadProjects(); } catch (e) { showError(e); }
    goPage('page-home');
  });
  $('btnExportMd').addEventListener('click', () => openExportDialog('download'));
  $('btnCopyMd').addEventListener('click', () => openExportDialog('copy'));
  $('btnCopyConclusion').addEventListener('click', () => {
    if (state.report && state.report.conclusion) copyText(state.report.conclusion.text);
    else toast('暂无可复制的结论');
  });

  $('btnEmptyImport').addEventListener('click', () => showImportPage());
  $('btnEmptySetup').addEventListener('click', async () => {
    try { await showSetupPage(); } catch (e) { showError(e); }
  });
  $('btnEmptyReport').addEventListener('click', () => showImportPage());

  $('gapList').addEventListener('click', (event) => {
    const eviBtn = event.target.closest('button[data-evi-gap]');
    if (eviBtn) {
      showEvidence(eviBtn.getAttribute('data-evi-gap'), Number(eviBtn.getAttribute('data-evi-idx')));
      return;
    }
    const voteBtn = event.target.closest('button[data-vote-kind]');
    if (voteBtn) {
      vote(voteBtn.getAttribute('data-vote-kind'), voteBtn.getAttribute('data-id'), voteBtn.getAttribute('data-vote'));
    }
  });
  $('topicList').addEventListener('click', (event) => {
    const anchorBtn = event.target.closest('button[data-topic-evi]');
    if (anchorBtn) {
      showTopicEvidence(anchorBtn.getAttribute('data-topic-evi'), Number(anchorBtn.getAttribute('data-dim-idx')));
      return;
    }
    const voteBtn = event.target.closest('button[data-vote-kind]');
    if (voteBtn) {
      vote(voteBtn.getAttribute('data-vote-kind'), voteBtn.getAttribute('data-id'), voteBtn.getAttribute('data-vote'));
    }
  });

  $('modalBg').addEventListener('click', (event) => {
    if (event.target === $('modalBg')) closeModal();
  });
}

async function init() {
  bindEvents();
  applyPrivacy();
  try {
    await loadProjects();
  } catch (e) {
    $('projectList').innerHTML = '<div class="banner bad">无法连接本机服务。下一步：运行 node mvp/server.js，然后刷新页面。</div>';
    showError(e);
  }
}

init();
