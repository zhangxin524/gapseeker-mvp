'use strict';

/**
 * 调用 scripts/pdfextract.py 抽取 PDF 文本（06-开发计划 §3）。
 * 错误分类：E1 扫描版（无文字层）、E2 加密、E3 解析失败/乱码、E4 超大（>50MB 或 >500 页）。
 */

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const storage = require('./storage');

const PYTHON = process.env.PYTHON || 'python';
const SCRIPT = path.join(__dirname, '..', 'scripts', 'pdfextract.py');
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 500;

function decodeBase64Pdf(input) {
  let b64 = String(input == null ? '' : input);
  const m = b64.match(/^data:[^;]*;base64,(.*)$/s);
  if (m) b64 = m[1];
  b64 = b64.replace(/\s+/g, '');
  return Buffer.from(b64, 'base64');
}

function fail(code, message) {
  return {
    status: 'failed',
    text: '',
    pages: 0,
    pageTexts: [],
    error: { code, message }
  };
}

function extractPdf(projectName, paperId, base64) {
  const buf = decodeBase64Pdf(base64);
  if (!buf || buf.length < 5) {
    return Promise.resolve(fail('E3',
      'PDF 文件内容为空或已损坏，无法解析。下一步：换一份能正常打开的 PDF，或改用摘要/题录导入。'));
  }
  if (buf.length > MAX_BYTES) {
    return Promise.resolve({
      status: 'big',
      text: '',
      pages: 0,
      pageTexts: [],
      error: {
        code: 'E4',
        message: '文件超过 50MB，已停止解析。下一步：改用摘要/题录导入，或将 PDF 拆分后再试。'
      }
    });
  }

  const dir = storage.uploadDirFor(projectName);
  fs.mkdirSync(dir, { recursive: true });
  const pdfPath = path.join(dir, paperId + '.pdf');
  fs.writeFileSync(pdfPath, buf);

  return new Promise((resolve) => {
    const env = Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' });
    execFile(PYTHON, [SCRIPT, pdfPath], {
      timeout: 120000,
      maxBuffer: 256 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
      env
    }, (err, stdout, stderr) => {
      let data = null;
      try {
        data = JSON.parse(String(stdout || '').trim());
      } catch (_) { /* 由下面统一处理 */ }

      if (data && data.error) {
        const raw = String(data.error);
        const encrypted = /encrypted|password|加密|密码/i.test(raw);
        if (encrypted) {
          resolve(fail('E2',
            'PDF 已加密，无法读取内容。下一步：解锁后重新上传，或跳过该篇改用摘要/题录导入。'));
        } else if (/PyMuPDF 不可用/.test(raw)) {
          resolve(fail('E3',
            '本机 PDF 解析组件不可用，暂时无法读取 PDF。下一步：确认已安装 Python 与 PyMuPDF，或改用摘要/题录导入。'));
        } else {
          resolve(fail('E3',
            'PDF 解析失败（文件可能损坏或编码异常）。下一步：跳过该篇，改用摘要/题录导入。'));
        }
        return;
      }

      if (err) {
        const msg = String(stderr || err.message || '');
        if (/password|encrypt|加密|密码/i.test(msg)) {
          resolve(fail('E2',
            'PDF 已加密，无法读取内容。下一步：解锁后重新上传，或跳过该篇改用摘要/题录导入。'));
        } else {
          resolve(fail('E3',
            'PDF 解析失败（文件可能损坏或编码异常）。下一步：跳过该篇，改用摘要/题录导入。'));
        }
        return;
      }

      if (!data || typeof data !== 'object') {
        resolve(fail('E3',
          'PDF 解析结果异常。下一步：跳过该篇，改用摘要/题录导入。'));
        return;
      }

      const pages = Number(data.pages) || 0;
      const text = String(data.text || '');
      const pageTexts = Array.isArray(data.pageTexts) ? data.pageTexts : [];

      if (pages > MAX_PAGES) {
        resolve({
          status: 'big',
          text: '',
          pages,
          pageTexts: [],
          error: {
            code: 'E4',
            message: `PDF 共 ${pages} 页，超过 500 页上限，已停止解析。下一步：改用摘要/题录导入，或拆分后再试。`
          }
        });
        return;
      }

      if (!text.trim()) {
        resolve({
          status: 'scanned',
          text: '',
          pages,
          pageTexts: [],
          error: {
            code: 'E1',
            message: '未检测到可提取的文字（可能是扫描版/图片型 PDF）。下一步：改用「摘要段落粘贴」导入，或换一份带文字层的 PDF。'
          }
        });
        return;
      }

      // E3 乱码：替换符/控制字符比例过高
      const replacement = (text.match(/�/g) || []).length;
      const controls = (text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
      if (text.length > 50 && (replacement + controls) / text.length > 0.08) {
        resolve(fail('E3',
          'PDF 文本出现大面积乱码（编码/CID 异常）。下一步：跳过该篇，改用摘要/题录导入。'));
        return;
      }

      resolve({
        status: 'ok',
        text,
        pages,
        pageTexts,
        error: null
      });
    });
  });
}

module.exports = { extractPdf, decodeBase64Pdf, MAX_BYTES, MAX_PAGES };
