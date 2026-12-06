'use strict';

/**
 * 本地 JSON 持久化（06-开发计划 §3/§4）。
 * 数据文件：mvp/data/projects.json；上传的 PDF：mvp/data/uploads/<项目名哈希>/。
 * 单进程同步读写，避免并发写坏文件；写入采用临时文件 + rename。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_ROOT = path.join(DATA_DIR, 'uploads');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
}

function loadAll() {
  ensureDirs();
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    // 文件损坏：保留现场供排查，不静默覆盖
    try {
      fs.copyFileSync(PROJECTS_FILE, PROJECTS_FILE + '.corrupt-' + Date.now());
    } catch (_) { /* ignore */ }
    return {};
  }
}

function saveAll(all) {
  ensureDirs();
  const tmp = PROJECTS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2), 'utf8');
  fs.renameSync(tmp, PROJECTS_FILE);
}

function validateProjectName(name) {
  const n = String(name == null ? '' : name).trim();
  if (!n) {
    const e = new Error('项目名称不能为空。下一步：输入一个 1–60 字的项目名称。');
    e.status = 400;
    throw e;
  }
  if (n.length > 60) {
    const e = new Error('项目名称过长（最多 60 字）。下一步：缩短名称后重试。');
    e.status = 400;
    throw e;
  }
  if (/[\/\\:*?"<>|\u0000-\u001f]/.test(n)) {
    const e = new Error('项目名称不能包含 / \\ : * ? " < > | 或控制字符。下一步：换一个名称。');
    e.status = 400;
    throw e;
  }
  return n;
}

function createProject(name) {
  const n = validateProjectName(name);
  const all = loadAll();
  if (all[n]) {
    const e = new Error('同名项目已存在。下一步：换一个项目名称，或从项目列表打开已有项目。');
    e.status = 409;
    e.code = 'EEXIST';
    throw e;
  }
  const project = {
    name: n,
    createdAt: new Date().toISOString(),
    papers: [],
    analysis: null
  };
  all[n] = project;
  saveAll(all);
  return project;
}

/** 重命名项目：保留项目全部数据（文献、分析结果、创建时间），并迁移其上传目录。 */
function renameProject(oldName, newName) {
  const n = validateProjectName(newName);
  const all = loadAll();
  const project = all[oldName];
  if (!project) {
    const e = new Error('项目不存在或已被删除。下一步：返回项目列表刷新后重试。');
    e.status = 404;
    throw e;
  }
  if (n === oldName) {
    const e = new Error('新名称与当前名称相同。下一步：换一个新名称后重试。');
    e.status = 400;
    e.code = 'ESAME';
    throw e;
  }
  if (all[n]) {
    const e = new Error('同名项目已存在。下一步：换一个项目名称，或从项目列表打开已有项目。');
    e.status = 409;
    e.code = 'EEXIST';
    throw e;
  }
  delete all[oldName];
  project.name = n;
  all[n] = project;
  saveAll(all);
  // 迁移该项目的上传目录（如存在），避免重命名后已上传 PDF 丢失
  const from = uploadDirFor(oldName);
  const to = uploadDirFor(n);
  try {
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to);
  } catch (_) { /* 上传目录迁移失败不影响项目数据改名 */ }
  return project;
}

function getProject(name) {
  if (!name) return null;
  return loadAll()[name] || null;
}

function saveProject(project) {
  if (!project || !project.name) throw new Error('保存项目失败：缺少项目名称');
  const all = loadAll();
  all[project.name] = project;
  saveAll(all);
  return project;
}

function deleteProject(name) {
  const all = loadAll();
  if (!all[name]) return false;
  delete all[name];
  saveAll(all);
  // 级联清理该项目自己的上传目录（仅限 data/uploads/<sha1(name)>）
  const dir = uploadDirFor(name);
  try {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) { /* 文件清理失败不影响项目数据删除 */ }
  return true;
}

function uploadDirFor(name) {
  const h = crypto.createHash('sha1').update(String(name), 'utf8').digest('hex');
  return path.join(UPLOAD_ROOT, h);
}

function newId(prefix) {
  return (prefix || 'id') + '_' + crypto.randomBytes(6).toString('hex');
}

function listProjects() {
  return Object.values(loadAll())
    .map((p) => ({
      name: p.name,
      createdAt: p.createdAt,
      paperCount: Array.isArray(p.papers) ? p.papers.length : 0,
      analysisStatus: p.analysis ? p.analysis.status : 'none',
      gapCount: p.analysis && Array.isArray(p.analysis.gaps) ? p.analysis.gaps.length : 0,
      topicCount: p.analysis && Array.isArray(p.analysis.topics) ? p.analysis.topics.length : 0,
      mode: p.analysis ? p.analysis.mode : null,
      model: p.analysis ? p.analysis.model : null,
      updatedAt: p.analysis ? p.analysis.updatedAt : null
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** 服务重启时，把中断的「运行中」分析标为 interrupted，供用户恢复续跑或放弃重跑。 */
function recoverInterrupted() {
  const all = loadAll();
  let n = 0;
  for (const p of Object.values(all)) {
    if (p.analysis && p.analysis.status === 'running') {
      p.analysis.status = 'interrupted';
      p.analysis.error = '分析在服务重启时中断。下一步：打开项目选择『恢复续跑』（已完成阶段不重复执行、不重复计费）或『放弃并重跑』。';
      p.analysis.updatedAt = new Date().toISOString();
      n += 1;
    }
  }
  if (n > 0) saveAll(all);
  return n;
}

module.exports = {
  DATA_DIR,
  PROJECTS_FILE,
  ensureDirs,
  loadAll,
  createProject,
  renameProject,
  getProject,
  saveProject,
  deleteProject,
  uploadDirFor,
  newId,
  listProjects,
  validateProjectName,
  recoverInterrupted
};
