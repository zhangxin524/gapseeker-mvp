#!/usr/bin/env node
/**
 * 生成 GitHub Pages 静态演示版的分析内核。
 *
 * 目的：让线上演示与仓库源码共用同一份算法，避免“演示一套、源码一套”。
 * 做法：把 lib/extract.js、lib/gap.js、lib/topic.js 原样包进浏览器模块壳，
 *       并从 server.js 里取出内置示例集 DEMO_PAPERS。
 * 输出：docs/engine.js（CI 与本地预览都会调用本脚本生成，不提交到仓库）
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function body(file) {
  const raw = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return raw.replace(/^'use strict';\s*/m, '');
}

const extractSrc = body('lib/extract.js');
const gapSrc = body('lib/gap.js');
const topicSrc = body('lib/topic.js');

const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const start = server.indexOf('const DEMO_PAPERS = [');
if (start < 0) throw new Error('server.js 中未找到 DEMO_PAPERS');
const end = server.indexOf('\n];', start);
const DEMO_PAPERS = eval(server.slice(start + 'const DEMO_PAPERS = '.length, end + 3));

const out = `/*! GapSeeker 浏览器版 · 离线分析内核（自动生成，请勿手改）
 *  由 lib/extract.js、lib/gap.js、lib/topic.js 原样打包（仅移除 'use strict' 与模块加载胶水），
 *  供 GitHub Pages 静态演示使用；不含任何密钥读取或外部网络调用逻辑。
 *  重新生成：node tools/build-pages-engine.js
 */
(function () {
  'use strict';

  var DEMO_PAPERS = ${JSON.stringify(DEMO_PAPERS, null, 2)};

  var __llmStub = {
    chat: function () { return Promise.reject(new Error('静态演示版不调用外部模型')); },
    resolveKey: function () { return { key: null, source: null }; },
    getModeInfo: function () { return { mode: 'offline', model: 'offline-heuristic', hasKey: false, reason: '静态演示版强制离线' }; }
  };

  var __mods = {};
  function __load(name, fn) {
    var module = { exports: {} };
    __mods[name] = module.exports;
    fn(module, module.exports, function (dep) {
      if (dep === './extract') return __mods['./extract'];
      if (dep === './llm') return __llmStub;
      if (dep === './topic') return __mods['./topic'];
      if (dep === './gap') return __mods['./gap'];
      return {};
    });
    __mods[name] = module.exports;
  }

  __load('./extract', function (module, exports, require) {
${extractSrc}
  });

  __load('./gap', function (module, exports, require) {
${gapSrc}
  });

  __load('./topic', function (module, exports, require) {
${topicSrc}
  });

  window.GapEngine = {
    DEMO_PAPERS: DEMO_PAPERS,
    extract: __mods['./extract'],
    gap: __mods['./gap'],
    topic: __mods['./topic']
  };
})();
`;

fs.writeFileSync(path.join(ROOT, 'docs/engine.js'), out);
console.log('docs/engine.js generated · demo papers=' + DEMO_PAPERS.length);
