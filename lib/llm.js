'use strict';

/**
 * DeepSeek 调用（06-开发计划 §2/§6）+ 密钥读取顺序：
 *   1. 环境变量 DEEPSEEK_API_KEY
 *   2. mvp/config.json（deepseekApiKey / apiKey / env.DEEPSEEK_API_KEY）
 *   3. %USERPROFILE%\.claude\settings.json 的 env 块（尽力解析，不搬移、不打印密钥）
 * 无密钥或模型不可达时由调用方降级为离线启发式分析（UI 明示「离线模式」）。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const CONFIG_PATH = path.join(__dirname, '..', 'config.json');
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_PRICING = { inputPerMillionUSD: 0.14, outputPerMillionUSD: 0.28 };

function loadConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^﻿/, '');
    return JSON.parse(raw);
  } catch (_) {
    return {};
  }
}

function modelConfig() {
  const cfg = loadConfig();
  return {
    model: cfg.model || DEFAULT_MODEL,
    pricing: Object.assign({}, DEFAULT_PRICING, cfg.pricing || {})
  };
}

function deepFindString(obj, wanted, depth) {
  if (obj == null || depth > 6) return null;
  if (typeof obj === 'string') return null;
  if (typeof obj !== 'object') return null;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && (k === wanted || k.toUpperCase() === wanted)) return v;
    if (v && typeof v === 'object') {
      const found = deepFindString(v, wanted, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function readClaudeSettingsKey() {
  const candidates = [];
  if (process.env.CLAUDE_CONFIG_DIR) {
    candidates.push(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'));
  }
  candidates.push(path.join(os.homedir(), '.claude', 'settings.json'));
  for (const file of candidates) {
    let raw = '';
    try {
      raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    } catch (_) {
      continue;
    }
    try {
      const parsed = JSON.parse(raw);
      const found = deepFindString(parsed, 'DEEPSEEK_API_KEY', 0);
      if (found) return { key: found.trim(), source: file };
    } catch (_) { /* 尝试正则兜底 */ }
    const m = raw.match(/DEEPSEEK_API_KEY\s*["']?\s*[:=]\s*["']([^"']+)["']/);
    if (m && m[1]) return { key: m[1].trim(), source: file };
  }
  return { key: null, source: null };
}

function isForcedOffline() {
  return String(process.env.GAPSEEKER_OFFLINE || '') === '1';
}

function resolveKey() {
  // 公网/演示实例：GAPSEEKER_OFFLINE=1 时不加载任何密钥
  // （不读环境变量、不读 config.json、不读 Claude settings.json），从机制上杜绝密钥进入公开服务。
  if (isForcedOffline()) return { key: null, source: null };
  if (process.env.DEEPSEEK_API_KEY && String(process.env.DEEPSEEK_API_KEY).trim()) {
    return { key: String(process.env.DEEPSEEK_API_KEY).trim(), source: '环境变量 DEEPSEEK_API_KEY' };
  }
  const cfg = loadConfig();
  const cfgKey = cfg.deepseekApiKey || cfg.apiKey || (cfg.env && cfg.env.DEEPSEEK_API_KEY);
  if (cfgKey && String(cfgKey).trim()) {
    return { key: String(cfgKey).trim(), source: 'mvp/config.json' };
  }
  const settings = readClaudeSettingsKey();
  if (settings.key) return { key: settings.key, source: settings.source };
  return { key: null, source: null };
}

function getModeInfo() {
  const { key, source } = resolveKey();
  const cfg = modelConfig();
  if (!key) {
    return {
      mode: 'offline',
      model: 'offline-heuristic',
      hasKey: false,
      keySource: null,
      reason: isForcedOffline()
        ? '公共服务实例已强制离线模式（GAPSEEKER_OFFLINE=1），不加载任何密钥。'
        : '未找到 DeepSeek 密钥（已检查环境变量、mvp/config.json、Claude settings.json 的 env 块）。'
    };
  }
  return {
    mode: 'llm',
    model: cfg.model,
    hasKey: true,
    keySource: source,
    reason: '已检测到密钥；分析开始时会自动检测连通性，不可达则降级为离线模式。'
  };
}

let probeCache = { at: 0, ok: null, reason: '', fingerprint: '' };

function fingerprint(key) {
  return String(key).slice(-6) + ':' + String(key).length;
}

function probe(key) {
  const fp = fingerprint(key);
  if (probeCache.ok != null && probeCache.fingerprint === fp && Date.now() - probeCache.at < 10 * 60 * 1000) {
    return Promise.resolve({ ok: probeCache.ok, reason: probeCache.reason });
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      probeCache = { at: Date.now(), ok: result.ok, reason: result.reason, fingerprint: fp };
      resolve(result);
    };
    let req;
    try {
      req = https.request({
        hostname: 'api.deepseek.com',
        path: '/models',
        method: 'GET',
        headers: { Authorization: 'Bearer ' + key },
        timeout: 4000
      }, (res) => {
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 300) {
          done({ ok: true, reason: '' });
        } else if (res.statusCode === 401 || res.statusCode === 403) {
          done({ ok: false, reason: '密钥无效或没有权限（HTTP ' + res.statusCode + '）' });
        } else {
          done({ ok: false, reason: '模型服务返回 HTTP ' + res.statusCode });
        }
      });
    } catch (err) {
      done({ ok: false, reason: '无法连接模型服务（' + (err.code || err.message) + '）' });
      return;
    }
    req.on('timeout', () => {
      req.destroy();
      done({ ok: false, reason: '模型服务连接超时（网络不可用或被限制）' });
    });
    req.on('error', (err) => {
      done({ ok: false, reason: '无法连接模型服务（' + (err.code || err.message) + '）' });
    });
    req.end();
  });
}

async function resolveMode(requested) {
  const { key, source } = resolveKey();
  const cfg = modelConfig();
  const requestedMode = String(requested || 'auto').toLowerCase();
  if (requestedMode === 'offline') {
    return {
      mode: 'offline',
      model: 'offline-heuristic',
      hasKey: !!key,
      keySource: source,
      reason: '已按请求使用离线模式。'
    };
  }
  if (!key) {
    return {
      mode: 'offline',
      model: 'offline-heuristic',
      hasKey: false,
      keySource: null,
      reason: isForcedOffline()
        ? '公共服务实例已强制离线模式（GAPSEEKER_OFFLINE=1），不加载任何密钥，自动使用离线分析。'
        : '未找到 DeepSeek 密钥（已检查环境变量、mvp/config.json、Claude settings.json 的 env 块），自动使用离线模式。'
    };
  }
  const result = await probe(key);
  if (!result.ok) {
    return {
      mode: 'offline',
      model: 'offline-heuristic',
      hasKey: true,
      keySource: source,
      reason: '已找到密钥，但模型服务不可达：' + result.reason + '。已自动降级为离线模式。'
    };
  }
  return {
    mode: 'llm',
    model: cfg.model,
    hasKey: true,
    keySource: source,
    reason: null
  };
}

function classifyHttpError(status, bodyText) {
  if (status === 401 || status === 403) {
    return '模型鉴权失败（HTTP ' + status + '）。下一步：检查 DEEPSEEK_API_KEY 是否正确，或改用离线模式。';
  }
  if (status === 402) {
    return '模型账户额度不足（HTTP 402）。下一步：充值或改用离线模式。';
  }
  if (status === 429) {
    return '模型请求过多（HTTP 429 限流）。下一步：稍等后重试，或改用离线模式。';
  }
  if (status >= 500) {
    return '模型服务暂时不可用（HTTP ' + status + '）。下一步：稍后重试，或改用离线模式。';
  }
  return '模型请求失败（HTTP ' + status + '）：' + String(bodyText || '').slice(0, 200);
}

function chat({ messages, temperature = 0.2, maxTokens = 1200, timeout = 120000 }) {
  const { key } = resolveKey();
  if (!key) return Promise.reject(new Error('未配置 DeepSeek 密钥。下一步：改用离线模式。'));
  const cfg = modelConfig();
  const payload = JSON.stringify({
    model: cfg.model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    let req;
    try {
      req = https.request({
        hostname: 'api.deepseek.com',
        path: '/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key,
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout
      }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode < 200 || res.statusCode >= 300) {
            finish(reject, new Error(classifyHttpError(res.statusCode, raw)));
            return;
          }
          try {
            const data = JSON.parse(raw);
            const content = data.choices && data.choices[0] && data.choices[0].message
              ? data.choices[0].message.content
              : '';
            finish(resolve, {
              content: String(content || ''),
              usage: data.usage || {},
              model: data.model || cfg.model
            });
          } catch (_) {
            finish(reject, new Error('模型返回内容无法解析为 JSON。下一步：重试，或改用离线模式。'));
          }
        });
      });
    } catch (err) {
      finish(reject, new Error('无法连接模型服务（' + (err.code || err.message) + '）。下一步：改用离线模式。'));
      return;
    }
    req.on('timeout', () => {
      req.destroy();
      finish(reject, new Error('模型请求超时（' + Math.round(timeout / 1000) + ' 秒）。下一步：改用离线模式，或稍后重试。'));
    });
    req.on('error', (err) => {
      finish(reject, new Error('无法连接模型服务（' + (err.code || err.message) + '）。下一步：改用离线模式。'));
    });
    req.write(payload);
    req.end();
  });
}

function priceFor() {
  return modelConfig().pricing;
}

function estimateCost({ textChars = 0, paperCount = 0, mode = 'offline' }) {
  if (mode !== 'llm') {
    return {
      mode: 'offline',
      tokensIn: 0,
      tokensOut: 0,
      usd: 0,
      note: '离线模式不调用外部模型，无 API 费用。'
    };
  }
  const pricing = priceFor();
  const tokensIn = Math.ceil(textChars / 4) + paperCount * 80;
  const tokensOut = paperCount * 450;
  const usd = (tokensIn / 1000000) * Number(pricing.inputPerMillionUSD || 0)
    + (tokensOut / 1000000) * Number(pricing.outputPerMillionUSD || 0);
  return {
    mode: 'llm',
    tokensIn,
    tokensOut,
    usd,
    note: '按配置费率估算，实际以 API 账单为准；未计重试与网络失败。'
  };
}

function computeCost({ usage, mode, textChars = 0, paperCount = 0 }) {
  if (mode !== 'llm') {
    return {
      mode: 'offline',
      tokensIn: 0,
      tokensOut: 0,
      usd: 0,
      charsProcessed: textChars,
      note: '离线模式不调用外部模型，无 API 费用。'
    };
  }
  const pricing = priceFor();
  const tokensIn = Number(usage && usage.prompt_tokens) || 0;
  const tokensOut = Number(usage && usage.completion_tokens) || 0;
  const usd = (tokensIn / 1000000) * Number(pricing.inputPerMillionUSD || 0)
    + (tokensOut / 1000000) * Number(pricing.outputPerMillionUSD || 0);
  return {
    mode: 'llm',
    tokensIn,
    tokensOut,
    usd,
    charsProcessed: textChars,
    note: '按配置费率计算的 API 费用，实际以账单为准。'
  };
}

module.exports = {
  CONFIG_PATH,
  DEFAULT_MODEL,
  resolveKey,
  getModeInfo,
  resolveMode,
  chat,
  estimateCost,
  computeCost,
  modelConfig
};
