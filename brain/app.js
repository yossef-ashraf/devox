/* devox Brain viewer: no dependencies, no build step.
 * Data lives in ../.AGENTS (in the repo) or ./agents (on GitHub Pages).
 * Routes: #/  #/guide/<id>  #/doc/<id>  #/map  #/timeline
 */
(function () {
  'use strict';

  var REPO = 'https://github.com/yossef-ashraf/devox';
  var BRANCH = 'master';

  var UI = {
    en: {
      search: 'Search guides and docs…', map: 'Map', timeline: 'Timeline', home: 'Home',
      guides: 'Guides', docs: 'Docs', files: 'Files involved', steps: 'Step by step',
      pitfalls: 'Watch out', related: 'Related', prev: 'Previous', next: 'Next',
      edit: 'Edit this page on GitHub', openGh: 'Open on GitHub', copy: 'Copy', copied: 'Copied',
      noResults: 'Nothing found.', loadErr: 'Could not load this page.', notFound: 'Page not found.',
      start: 'Start reading', mapBtn: 'See the system map', modules: 'modules', guidesN: 'guides', docsN: 'docs',
      mapTitle: 'System map', mapLead: 'How the pieces fit: Docker runs on your laptop, GitHub tests and deploys, and the scripts prepare the server once. Click any box to open its guide.',
      tlTitle: 'Timeline', tlLead: 'How the repository changed over time, newest first.',
      kind: { concept: 'Concept', howto: 'How-to', reference: 'Reference' },
      laptop: 'Your laptop', github: 'GitHub', server: 'Your server', choose: 'pick one or more',
      legendDocker: 'Docker stacks', legendPipe: 'Pipelines', legendScripts: 'Setup scripts', legendQuality: 'Quality', legendStart: 'Your code',
      langBtn: 'ع', skip: 'Skip to content', menu: 'Menu',
      stepsN: 'steps', replay: 'Replay', pause: 'Pause', play: 'Play', back: 'Back', done: 'Guide finished', allSteps: 'Read all steps on one page', kStep: 'step',
      lgReq: 'request', lgRes: 'answer', lgWrite: 'write'
    },
    ar: {
      search: 'دوّر في الأدلة والملفات…', map: 'الخريطة', timeline: 'التسلسل', home: 'الرئيسية',
      guides: 'الأدلة', docs: 'الملفات', files: 'الملفات اللي ليها دعوة', steps: 'خطوة بخطوة',
      pitfalls: 'خلي بالك', related: 'مواضيع قريبة', prev: 'اللي قبله', next: 'اللي بعده',
      edit: 'عدّل الصفحة دي على GitHub', openGh: 'افتح على GitHub', copy: 'انسخ', copied: 'اتنسخ',
      noResults: 'مفيش نتايج.', loadErr: 'الصفحة دي مش راضية تفتح.', notFound: 'الصفحة مش موجودة.',
      start: 'ابدأ القراية', mapBtn: 'شوف خريطة النظام', modules: 'أقسام', guidesN: 'دليل', docsN: 'ملف',
      mapTitle: 'خريطة النظام', mapLead: 'الحاجات بتتركب إزاي: Docker بيشتغل على جهازك، و GitHub بيختبر وينشر، والسكربتات بتجهّز السيرفر مرة واحدة. دوس على أي مربع يفتحلك الدليل بتاعه.',
      tlTitle: 'التسلسل الزمني', tlLead: 'الـ repo اتغيّر إزاي مع الوقت، الأحدث الأول.',
      kind: { concept: 'فكرة', howto: 'إزاي تعمل', reference: 'مرجع' },
      laptop: 'جهازك', github: 'GitHub', server: 'السيرفر بتاعك', choose: 'اختار واحد أو أكتر',
      legendDocker: 'Docker', legendPipe: 'الـ Pipelines', legendScripts: 'سكربتات التجهيز', legendQuality: 'الجودة', legendStart: 'الكود بتاعك',
      langBtn: 'EN', skip: 'اتنقل للمحتوى', menu: 'القايمة',
      stepsN: 'خطوات', replay: 'إعادة', pause: 'إيقاف', play: 'تشغيل', back: 'رجوع', done: 'خلصت الدليل', allSteps: 'اقرا كل الخطوات في صفحة واحدة', kStep: 'خطوة',
      lgReq: 'طلب', lgRes: 'رد', lgWrite: 'كتابة'
    }
  };

  var state = {
    lang: (new URLSearchParams(location.search).get('lang') || localStorage.getItem('devox-lang')) === 'ar' ? 'ar' : 'en',
    brain: null,
    guides: {},          // id -> guide json
    guideModule: {},     // id -> module
    guideOrder: [],      // flat order for prev/next
    docs: {},            // id -> {doc, module}
    docByFile: {},       // repo path -> doc id
    docText: {},         // id -> markdown
    timeline: null,
    searchIndex: [],
    docsIndexed: false
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var main = $('#main');
  var sidebar = $('#sidebar');

  function t(key) { return UI[state.lang][key]; }
  function L(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    return obj[state.lang] || obj.en || '';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function slug(s) {
    return String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w؀-ۿ]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function ghUrl(path) {
    var isDir = /\/$/.test(path);
    return REPO + (isDir ? '/tree/' : '/blob/') + BRANCH + '/' + path.replace(/\/$/, '');
  }

  /* ---------- data loading ---------- */
  // On Pages, .AGENTS is published as agents/ and docs sit next to index.html.
  // Inside the repo (serving the root and opening /brain/), everything is one level up.
  function candidates(repoPath) {
    var site = repoPath.replace(/^\.AGENTS\//, 'agents/');
    return [site, '../' + repoPath];
  }
  function fetchText(repoPath) {
    var list = candidates(repoPath);
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.reject(new Error('Not found: ' + repoPath));
      var url = list[i++];
      return fetch(url, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) return next();
        return r.text().then(function (txt) {
          // A static server may answer a missing file with an HTML page.
          if (/\.(json|md)$/.test(repoPath) && /^\s*<!doctype html/i.test(txt)) return next();
          return txt;
        });
      }, next);
    }
    return next();
  }
  function fetchJSON(p) { return fetchText(p).then(JSON.parse); }

  function loadBrain() {
    return fetchJSON('.AGENTS/brain.json').then(function (brain) {
      state.brain = brain;
      if (brain.repo) REPO = brain.repo;
      if (brain.branch) BRANCH = brain.branch;
      var jobs = [];
      brain.modules.forEach(function (m) {
        m.guides.forEach(function (id) {
          state.guideModule[id] = m;
          state.guideOrder.push(id);
          jobs.push(fetchJSON('.AGENTS/guides/' + m.id + '/' + id + '.json').then(function (g) {
            g.id = id;
            state.guides[id] = g;
          }, function () { /* missing guide: shown as an error when opened */ }));
        });
        m.docs.forEach(function (d) {
          state.docs[d.id] = { doc: d, module: m };
          state.docByFile[d.file] = d.id;
        });
      });
      return Promise.all(jobs);
    }).then(buildSearchIndex);
  }

  /* ---------- markdown ---------- */
  function inline(src) {
    var codes = [];
    var s = esc(src).replace(/`([^`]+)`/g, function (_, c) {
      codes.push('<code>' + c + '</code>');
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    s = s
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, alt, src2) { return '<img alt="' + alt + '" src="' + src2 + '">'; })
      .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (_, text, href) {
        return '<a href="' + href + '" data-md-link="1">' + text + '</a>';
      })
      .replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1" data-md-link="1">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;!?]|$)/g, '$1<em>$2</em>')
      .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,:;!?]|$)/g, '$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return codes[+i]; });
  }

  function codeBlock(code, lang) {
    return '<div class="code"><pre' + (lang ? ' data-lang="' + esc(lang) + '"' : '') + '><code>' +
      esc(code) + '</code></pre><button class="copy" type="button">' + t('copy') + '</button></div>';
  }

  var RE_LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  var RE_FENCE = /^(\s*)(```|~~~)\s*([\w+-]*)/;
  var RE_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  var RE_HEAD = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
  var RE_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;

  function indentOf(line) { return line.match(/^\s*/)[0].replace(/\t/g, '    ').length; }
  function cells(row) { return row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); }); }

  function renderMd(text) {
    return renderBlocks(text.replace(/\r\n?/g, '\n').split('\n'));
  }

  function renderBlocks(lines) {
    var out = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var m;
      if (!line.trim()) { i++; continue; }

      if ((m = line.match(RE_FENCE))) {
        var fence = m[2], ind = m[1].length, lang = m[3], buf = [];
        i++;
        while (i < lines.length && lines[i].trim().indexOf(fence) !== 0) {
          buf.push(lines[i].slice(Math.min(ind, indentOf(lines[i]))));
          i++;
        }
        i++;
        out.push(codeBlock(buf.join('\n'), lang));
        continue;
      }
      if ((m = line.match(RE_HEAD))) {
        var lvl = m[1].length, html = inline(m[2]), id = slug(m[2]);
        out.push('<h' + lvl + ' id="' + id + '">' + html +
          (lvl > 1 && lvl < 4 ? '<a class="anchor" href="#' + id + '" data-anchor="' + id + '" aria-hidden="true">#</a>' : '') +
          '</h' + lvl + '>');
        i++;
        continue;
      }
      if (RE_HR.test(line)) { out.push('<hr>'); i++; continue; }
      if (line.indexOf('|') !== -1 && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) {
        var head = cells(line), rows = [];
        i += 2;
        while (i < lines.length && lines[i].indexOf('|') !== -1 && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
        out.push('<table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') +
          '</tr></thead><tbody>' + rows.map(function (r) {
            return '<tr>' + head.map(function (_, k) { return '<td>' + inline(r[k] || '') + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table>');
        continue;
      }
      if (/^\s*>/.test(line)) {
        var q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        out.push('<blockquote>' + renderBlocks(q) + '</blockquote>');
        continue;
      }
      if ((m = line.match(RE_LIST))) {
        var res = parseList(lines, i);
        out.push(res.html);
        i = res.next;
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !RE_FENCE.test(lines[i]) && !RE_HEAD.test(lines[i]) &&
             !/^\s*>/.test(lines[i]) && !(para.length && RE_LIST.test(lines[i])) &&
             !(lines[i].indexOf('|') !== -1 && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]))) {
        para.push(lines[i].trim());
        i++;
      }
      if (!para.length) { para.push(lines[i].trim()); i++; }
      out.push('<p>' + inline(para.join(' ')) + '</p>');
    }
    return out.join('\n');
  }

  function parseList(lines, start) {
    var first = lines[start].match(RE_LIST);
    var base = indentOf(lines[start]);
    var ordered = /\d/.test(first[2]);
    var items = [];
    var cur = null;
    var i = start;
    var inFence = false;
    while (i < lines.length) {
      var line = lines[i];
      var m = line.match(RE_LIST);
      var ind = indentOf(line);
      if (!inFence && m && ind === base && (/\d/.test(m[2]) === ordered)) {
        cur = { lines: [m[3]], pad: ind + m[2].length + 1 };
        items.push(cur);
        i++;
        continue;
      }
      if (!line.trim()) {
        var j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (inFence || (j < lines.length && (indentOf(lines[j]) > base ||
            (RE_LIST.test(lines[j]) && indentOf(lines[j]) === base)))) {
          cur.lines.push('');
          i++;
          continue;
        }
        break;
      }
      if (inFence || ind > base) {
        if (RE_FENCE.test(line)) inFence = !inFence;
        cur.lines.push(line.slice(Math.min(cur.pad, ind)));
        i++;
        continue;
      }
      if (m && ind === base) break; // a list of the other kind starts
      // lazy continuation of the paragraph
      if (!RE_HEAD.test(line) && !RE_FENCE.test(line) && cur.lines[cur.lines.length - 1].trim()) {
        cur.lines.push(line.trim());
        i++;
        continue;
      }
      break;
    }
    var html = items.map(function (it) {
      var body = renderBlocks(it.lines);
      var single = /^<p>[\s\S]*?<\/p>/.exec(body);
      if (single && body.indexOf('<p>', 3) === -1) body = body.replace(/^<p>([\s\S]*?)<\/p>/, '$1');
      return '<li>' + body + '</li>';
    }).join('');
    return { html: ordered ? '<ol>' + html + '</ol>' : '<ul>' + html + '</ul>', next: i };
  }

  function resolvePath(baseFile, href) {
    var parts = baseFile.split('/');
    parts.pop();
    href.split('/').forEach(function (p) {
      if (p === '..') parts.pop();
      else if (p !== '.' && p !== '') parts.push(p);
    });
    return parts.join('/') + (/\/$/.test(href) ? '/' : '');
  }

  // Point links in a rendered doc at the Brain (when the target is a doc) or at GitHub.
  function fixLinks(root, baseFile) {
    root.querySelectorAll('a[data-md-link]').forEach(function (a) {
      var href = a.getAttribute('href');
      if (/^(https?:|mailto:)/.test(href)) {
        a.target = '_blank';
        a.rel = 'noopener';
        return;
      }
      if (href.charAt(0) === '#') {
        a.dataset.anchor = slug(decodeURIComponent(href.slice(1)));
        return;
      }
      var hash = '';
      var k = href.indexOf('#');
      if (k !== -1) { hash = href.slice(k + 1); href = href.slice(0, k); }
      var path = resolvePath(baseFile, href);
      var docId = state.docByFile[path];
      if (docId) {
        a.setAttribute('href', '#/doc/' + docId + (hash ? '/' + slug(hash) : ''));
      } else {
        a.setAttribute('href', ghUrl(path));
        a.target = '_blank';
        a.rel = 'noopener';
      }
    });
    root.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src');
      if (!/^(https?:|data:)/.test(src)) img.src = REPO.replace('github.com', 'raw.githubusercontent.com') + '/' + BRANCH + '/' + resolvePath(baseFile, src);
    });
  }

  /* ---------- sidebar ---------- */
  function renderSidebar() {
    var b = state.brain;
    var html = '<div class="side-label">' + esc(L(b.tagline)) + '</div>';
    b.modules.forEach(function (m) {
      var items = m.guides.map(function (id) {
        var g = state.guides[id];
        return '<li><a href="#/guide/' + id + '" data-route="guide/' + id + '">' + esc(g ? L(g.title) : id) + '</a></li>';
      }).concat(m.docs.map(function (d) {
        return '<li><a class="doc-link" href="#/doc/' + d.id + '" data-route="doc/' + d.id + '">' + esc(L(d.title)) + '</a></li>';
      })).join('');
      html += '<div class="mod tone-' + m.tone + '" data-mod="' + m.id + '">' +
        '<button class="mod-head" type="button" aria-expanded="true"><span class="mod-num">' + m.num + '</span>' +
        '<span>' + esc(L(m.title)) + '</span><span class="mod-chev" aria-hidden="true">▾</span></button>' +
        '<ul class="mod-items">' + items + '</ul></div>';
    });
    sidebar.innerHTML = html;
    sidebar.querySelectorAll('.mod-head').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mod = btn.parentNode;
        mod.classList.toggle('closed');
        btn.setAttribute('aria-expanded', String(!mod.classList.contains('closed')));
      });
    });
  }

  function markActive(route) {
    sidebar.querySelectorAll('a.active').forEach(function (a) { a.classList.remove('active'); a.removeAttribute('aria-current'); });
    var a = sidebar.querySelector('a[data-route="' + route + '"]');
    if (a) {
      a.classList.add('active');
      a.setAttribute('aria-current', 'page');
      var mod = a.closest('.mod');
      if (mod) mod.classList.remove('closed');
      var r = a.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight) a.scrollIntoView({ block: 'center' });
    }
    document.querySelectorAll('.top-link').forEach(function (l) {
      l.classList.toggle('active', l.getAttribute('href') === '#/' + route);
    });
  }

  /* ---------- views ---------- */
  function viewHome() {
    var b = state.brain;
    var nGuides = state.guideOrder.length;
    var nDocs = Object.keys(state.docs).length;
    var first = state.guideOrder[0];
    var cards = b.modules.map(function (m) {
      var list = m.guides.slice(0, 4).map(function (id) {
        var g = state.guides[id];
        return '<li><a href="#/guide/' + id + '">' + esc(g ? L(g.title) : id) + '</a></li>';
      }).join('');
      var extra = m.guides.length - 4;
      var more = (extra > 0 ? '+' + extra + ' ' + t('guidesN') : '') +
        (m.docs.length ? (extra > 0 ? ' · ' : '') + m.docs.length + ' ' + t('docsN') : '');
      return '<div class="card mod-card tone-' + m.tone + '"><h3><span class="mod-num">' + m.num + '</span>' +
        esc(L(m.title)) + '</h3><ul>' + list + '</ul>' + (more ? '<div class="more">' + more + '</div>' : '') + '</div>';
    }).join('');
    main.innerHTML =
      '<section class="hero"><span class="chip">' + esc(b.name) + ' · ' + esc(b.updated || '') + '</span>' +
      '<h1>' + esc(L(b.tagline)) + '</h1>' +
      '<p class="lead">' + esc(state.guides[first] ? L(state.guides[first].summary) : '') + '</p>' +
      '<div class="hero-actions"><a class="btn primary" href="#/guide/' + first + '">' + t('start') + ' →</a>' +
      '<a class="btn" href="#/map">' + t('mapBtn') + '</a>' +
      '<a class="btn" href="' + REPO + '" target="_blank" rel="noopener">GitHub ↗</a></div>' +
      '<div class="stats"><div class="stat"><b>' + b.modules.length + '</b><span>' + t('modules') + '</span></div>' +
      '<div class="stat"><b>' + nGuides + '</b><span>' + t('guidesN') + '</span></div>' +
      '<div class="stat"><b>' + nDocs + '</b><span>' + t('docsN') + '</span></div></div></section>' +
      '<div class="mod-grid">' + cards + '</div>';
    document.title = 'devox Brain';
    markActive('');
  }

  var player = null;

  function sceneList(g) {
    var last = null;
    return (g.steps || []).map(function (s) { if (s.scene) last = s.scene; return last; });
  }

  function hudHtml(items) {
    return (items || []).map(function (h) {
      var icon = h.icon && window.DEVOX_GLYPHS && window.DEVOX_GLYPHS[h.icon]
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + window.DEVOX_GLYPHS[h.icon] + '</svg>' : '';
      return '<div class="hud-chip"><span class="hud-label">' + icon + esc(L(h.label)) + '</span><span class="hud-value">' + esc(L(h.value)) + '</span></div>';
    }).join('');
  }

  function iconSvg(name) {
    var gl = window.DEVOX_GLYPHS && window.DEVOX_GLYPHS[name];
    return gl ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + gl + '</svg>' : '';
  }

  function stepHtml(s) {
    return '<h3>' + esc(L(s.title)) + '</h3>' + (s.body ? '<p>' + esc(L(s.body)) + '</p>' : '') + (s.code ? codeBlock(s.code, 'bash') : '');
  }

  function viewGuide(id, stepArg) {
    var g = state.guides[id];
    var m = state.guideModule[id];
    player = null;
    if (!m) return viewMissing();
    if (!g) { main.innerHTML = '<p class="error">' + t('loadErr') + '</p>'; return; }
    var idx = state.guideOrder.indexOf(id);
    var prev = state.guideOrder[idx - 1], next = state.guideOrder[idx + 1];
    var steps = g.steps || [];
    var scenes = sceneList(g);
    var hasStage = !!window.DevoxStage && scenes.some(Boolean);
    var html = '<div class="tone-' + m.tone + '">' +
      '<div class="crumbs"><span class="chip tone">' + m.num + ' · ' + esc(L(m.title)) + '</span>' +
      (g.kind ? '<span class="chip">' + esc(t('kind')[g.kind] || g.kind) + '</span>' : '') +
      (steps.length ? '<span class="chip">' + steps.length + ' ' + t('stepsN') + '</span>' : '') + '</div>' +
      '<h1>' + esc(L(g.title)) + '</h1><p class="lead">' + esc(L(g.summary)) + '</p>';

    if (hasStage) {
      html += '<div class="stage-wrap"><div class="stage">' +
        '<div class="stage-hud" id="stageHud"></div>' +
        '<div class="stage-canvas" id="stageCanvas"></div>' +
        '<div class="stage-legend"><span><i class="lg-dot lg-req"></i>' + t('lgReq') + '</span><span><i class="lg-dot lg-res"></i>' + t('lgRes') + '</span>' +
        '<span><i class="lg-dot lg-write"></i>' + t('lgWrite') + '</span></div>' +
        '<div class="stage-tools"><button class="tool" type="button" data-act="replay" title="R">' + iconSvg('replay') + '<span class="tool-label">' + t('replay') + '</span></button>' +
        '<button class="tool" type="button" data-act="pause" title="Space" aria-pressed="false">' + iconSvg('pause') + '<span class="tool-label">' + t('pause') + '</span></button></div>' +
        '</div></div>' +
        '<div class="player"><div class="player-meta"><span class="player-count" id="stepCount"></span><div class="step-pills" role="tablist">' +
        steps.map(function (s, i) { return '<button class="step-pill" type="button" data-step="' + i + '" title="' + esc(L(s.title)) + '">' + (i + 1) + '</button>'; }).join('') +
        '</div></div><div class="card step-card"><div id="stepBody" aria-live="polite"></div><div class="player-nav">' +
        '<button class="btn" type="button" data-act="back">' + (state.lang === 'ar' ? '→ ' : '← ') + t('back') + '</button>' +
        '<button class="btn primary" type="button" data-act="next" id="nextBtn"></button></div></div>' +
        '<div class="kbd-hint"><kbd>←</kbd> <kbd>→</kbd> ' + t('kStep') + ' · <kbd>R</kbd> ' + t('replay') + ' · <kbd>Space</kbd> ' + t('pause') + '</div></div>';
    }

    if (g.files && g.files.length) {
      html += '<h2>' + t('files') + '</h2><div class="card"><table class="files"><tbody>' +
        g.files.map(function (f) {
          return '<tr><td><a href="' + ghUrl(f.path) + '" target="_blank" rel="noopener"><code>' + esc(f.path) + '</code></a></td>' +
            '<td>' + esc(L(f.role)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (steps.length) {
      var list = '<ol class="steps">' + steps.map(function (s) { return '<li class="step">' + stepHtml(s) + '</li>'; }).join('') + '</ol>';
      html += hasStage
        ? '<details class="all-steps"><summary>' + t('allSteps') + '</summary>' + list + '</details>'
        : '<h2>' + t('steps') + '</h2>' + list;
    }
    if (g.pitfalls && g.pitfalls.length) {
      html += '<h2>' + t('pitfalls') + '</h2><div class="pitfalls"><ul>' +
        g.pitfalls.map(function (p) { return '<li>' + esc(L(p)) + '</li>'; }).join('') + '</ul></div>';
    }
    var rel = (g.related || []).filter(function (r) { return state.guides[r]; });
    if (rel.length) {
      html += '<h2>' + t('related') + '</h2><div class="related">' + rel.map(function (r) {
        var rm = state.guideModule[r];
        return '<a class="tone-' + rm.tone + '" href="#/guide/' + r + '"><span class="mod-num">' + rm.num + '</span> ' + esc(L(state.guides[r].title)) + '</a>';
      }).join('') + '</div>';
    }
    html += '<nav class="pager">' +
      (prev ? '<a class="card prev" href="#/guide/' + prev + '"><small>← ' + t('prev') + '</small>' + esc(L(state.guides[prev] && state.guides[prev].title)) + '</a>' : '') +
      (next ? '<a class="card next" href="#/guide/' + next + '"><small>' + t('next') + ' →</small>' + esc(L(state.guides[next] && state.guides[next].title)) + '</a>' : '') +
      '</nav><a class="edit-link" href="' + ghUrl('.AGENTS/guides/' + m.id + '/' + id + '.json') + '" target="_blank" rel="noopener">✎ ' + t('edit') + '</a></div>';
    main.innerHTML = html;
    document.title = L(g.title) + ' · devox Brain';
    markActive('guide/' + id);

    if (hasStage) {
      player = { id: id, g: g, scenes: scenes, i: -1, next: next, stage: DevoxStage.create(document.getElementById('stageCanvas')) };
      var start = Math.min(steps.length - 1, Math.max(0, (parseInt(stepArg, 10) || 1) - 1));
      goStep(start, 0);
    }
  }

  function goStep(i, dir) {
    if (!player) return;
    var g = player.g, steps = g.steps, n = steps.length;
    if (i < 0 || i >= n) return;
    player.i = i;
    var s = steps[i];
    document.getElementById('stepCount').textContent = state.lang === 'ar' ? 'خطوة ' + (i + 1) + ' من ' + n : 'Step ' + (i + 1) + ' / ' + n;
    main.querySelectorAll('.step-pill').forEach(function (b, k) {
      if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    var body = document.getElementById('stepBody');
    body.className = dir ? 'step-anim' : '';
    body.style.setProperty('--slide', (dir * (state.lang === 'ar' ? -28 : 28)) + 'px');
    void body.offsetWidth;
    body.innerHTML = stepHtml(s);
    main.querySelector('[data-act="back"]').disabled = i === 0;
    var nb = document.getElementById('nextBtn');
    var arrow = state.lang === 'ar' ? ' ←' : ' →';
    if (i < n - 1) nb.innerHTML = '<span>' + t('next') + ': ' + esc(L(steps[i + 1].short || steps[i + 1].title)) + '</span>' + arrow;
    else if (player.next) nb.innerHTML = '<span>' + t('next') + ': ' + esc(L(state.guides[player.next].title)) + '</span>' + arrow;
    else nb.innerHTML = '<span>' + t('done') + '</span> ✓';
    document.getElementById('stageHud').innerHTML = hudHtml(s.hud || g.hud || state.brain.hud);
    player.stage.show(player.scenes[i], state.lang, L(s.title));
    var hash = '#/guide/' + player.id + (i ? '/' + (i + 1) : '');
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
  }

  function playerAction(act) {
    if (!player) return false;
    if (act === 'next') {
      if (player.i < player.g.steps.length - 1) goStep(player.i + 1, 1);
      else if (player.next) location.hash = '#/guide/' + player.next;
    } else if (act === 'back') goStep(player.i - 1, -1);
    else if (act === 'replay') player.stage.replay();
    else if (act === 'pause') {
      var p = !player.stage.isPaused();
      player.stage.setPaused(p);
      var b = main.querySelector('[data-act="pause"]');
      b.setAttribute('aria-pressed', String(p));
      b.innerHTML = iconSvg(p ? 'play' : 'pause') + '<span class="tool-label">' + t(p ? 'play' : 'pause') + '</span>';
    } else return false;
    return true;
  }

  function viewDoc(id, anchor) {
    var entry = state.docs[id];
    if (!entry) return viewMissing();
    var d = entry.doc, m = entry.module;
    main.innerHTML = '<p class="loading">…</p>';
    markActive('doc/' + id);
    loadDoc(id).then(function (md) {
      if (currentRoute().id !== id) return;
      main.innerHTML = '<div class="tone-' + m.tone + '"><div class="crumbs"><span class="chip tone">' + m.num + ' · ' + esc(L(m.title)) +
        '</span><span class="chip"><code>' + esc(d.file) + '</code></span></div>' +
        '<div class="doc-tools"><a class="btn" href="' + ghUrl(d.file) + '" target="_blank" rel="noopener">' + t('openGh') + ' ↗</a></div>' +
        '<article class="md">' + renderMd(md) + '</article>' +
        '<a class="edit-link" href="' + ghUrl(d.file) + '" target="_blank" rel="noopener">✎ ' + t('edit') + '</a></div>';
      fixLinks(main, d.file);
      var h1 = main.querySelector('.md h1');
      document.title = (h1 ? h1.textContent : L(d.title)) + ' · devox Brain';
      if (anchor) {
        var el = document.getElementById(anchor);
        if (el) el.scrollIntoView();
      }
    }, function () {
      main.innerHTML = '<p class="error">' + t('loadErr') + ' <a href="' + ghUrl(d.file) + '" target="_blank" rel="noopener">' + t('openGh') + ' ↗</a></p>';
    });
  }

  function loadDoc(id) {
    if (state.docText[id] != null) return Promise.resolve(state.docText[id]);
    return fetchText(state.docs[id].doc.file).then(function (md) { state.docText[id] = md; return md; });
  }

  function viewMissing() {
    main.innerHTML = '<h1>404</h1><p class="lead">' + t('notFound') + '</p><a class="btn" href="#/">' + t('home') + '</a>';
    markActive('-');
  }

  /* ---------- timeline ---------- */
  function parseTimeline(md) {
    var entries = [];
    var cur = null;
    md.replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      var h = line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s+[—-]\s+(.*)$/);
      if (h) {
        var parts = h[2].split(/\s+\/\s+/);
        cur = { date: h[1], title: { en: parts[0], ar: parts[1] || parts[0] }, tags: [], en: [], ar: [] };
        entries.push(cur);
        return;
      }
      if (!cur) return;
      var tg = line.match(/^tags:\s*(.*)$/);
      if (tg) { cur.tags = tg[1].split(',').map(function (s) { return s.trim(); }).filter(Boolean); return; }
      var b = line.match(/^-\s+\*\*(EN|AR):\*\*\s*(.*)$/);
      if (b) cur[b[1].toLowerCase()].push(b[2]);
    });
    return entries;
  }

  function viewTimeline() {
    markActive('timeline');
    var p = state.timeline ? Promise.resolve(state.timeline)
      : fetchText('.AGENTS/TIMELINE.md').then(function (md) { return (state.timeline = parseTimeline(md)); });
    main.innerHTML = '<p class="loading">…</p>';
    p.then(function (entries) {
      if (currentRoute().name !== 'timeline') return;
      main.innerHTML = '<h1>' + t('tlTitle') + '</h1><p class="lead">' + t('tlLead') + '</p><ol class="tl">' +
        entries.map(function (e) {
          var lines = e[state.lang].length ? e[state.lang] : e.en;
          return '<li class="tl-item"><div class="tl-date">' + e.date + '</div><h3>' + esc(L(e.title)) + '</h3>' +
            '<ul>' + lines.map(function (l) { return '<li>' + inline(l) + '</li>'; }).join('') + '</ul>' +
            '<div class="tl-tags">' + e.tags.map(function (tg) { return '<span class="chip">' + esc(tg) + '</span>'; }).join('') + '</div></li>';
        }).join('') + '</ol>';
      document.title = t('tlTitle') + ' · devox Brain';
    }, function () { main.innerHTML = '<p class="error">' + t('loadErr') + '</p>'; });
  }

  /* ---------- map ---------- */
  var MAP = {
    w: 1080, h: 600,
    lanes: [
      { x: 10, key: 'laptop' }, { x: 375, key: 'github' }, { x: 740, key: 'server' }
    ],
    nodes: [
      { id: 'pam', x: 35, y: 62, w: 280, label: 'php-apache-mysql', sub: 'PHP 8.3 · Apache · MySQL 8.4', tone: 'violet', go: 'docker-stacks' },
      { id: 'pnm', x: 35, y: 124, w: 280, label: 'php-nginx-mysql', sub: 'PHP-FPM · Nginx · MySQL', tone: 'violet', go: 'docker-stacks' },
      { id: 'nmy', x: 35, y: 186, w: 280, label: 'node-mysql', sub: 'Node 22 · MySQL', tone: 'violet', go: 'docker-stacks' },
      { id: 'nmo', x: 35, y: 248, w: 280, label: 'node-mongo', sub: 'Node 22 · MongoDB 8', tone: 'violet', go: 'docker-stacks' },
      { id: 'lar', x: 35, y: 310, w: 280, label: 'laravel', sub: 'queue · scheduler · Redis · Mailpit', tone: 'violet', go: 'laravel-docker' },
      { id: 'code', x: 35, y: 440, w: 280, label: { en: 'Your project', ar: 'مشروعك' }, sub: { en: 'copy a pipeline template in', ar: 'انسخ فيه قالب pipeline' }, tone: 'sand', go: 'choose-your-path' },

      { id: 'push', x: 400, y: 62, w: 280, label: 'git push → main', sub: { en: 'pull requests: tests only', ar: 'الـ PR: اختبارات بس' }, tone: 'sand', go: 'how-pipelines-work' },
      { id: 'test', x: 400, y: 162, w: 280, label: 'deploy.yml · test', sub: 'npm / phpunit · MySQL · Redis', tone: 'green', go: 'how-pipelines-work' },
      { id: 'ssh', x: 400, y: 262, w: 280, label: 'deploy.yml · deploy', sub: 'appleboy/ssh-action@v1', tone: 'green', go: 'how-pipelines-work' },
      { id: 'lint', x: 400, y: 392, w: 280, label: 'lint.yml', sub: 'ShellCheck · compose · actionlint', tone: 'red', go: 'quality-checks' },
      { id: 'pages', x: 400, y: 492, w: 280, label: 'pages.yml → Brain', sub: 'GitHub Pages', tone: 'red', go: 'quality-checks' },

      { id: 'boot', x: 765, y: 62, w: 280, label: 'server-bootstrap.sh', sub: 'user · SSH · UFW · fail2ban · swap', tone: 'blue', go: 'server-bootstrap' },
      { id: 'lemp', x: 765, y: 172, w: 135, label: 'lemp-setup', sub: 'Nginx · PHP · MySQL', tone: 'blue', go: 'lemp-setup' },
      { id: 'node', x: 910, y: 172, w: 135, label: 'node-setup', sub: 'Node · PM2', tone: 'blue', go: 'node-setup' },
      { id: 'n8n', x: 765, y: 234, w: 135, label: 'n8n-setup', sub: 'systemd', tone: 'blue', go: 'n8n-setup' },
      { id: 'rmq', x: 910, y: 234, w: 135, label: 'rabbitmq-setup', sub: 'Supervisor', tone: 'blue', go: 'rabbitmq-setup' },
      { id: 'ssl', x: 765, y: 352, w: 280, label: 'ssl-setup.sh', sub: "Let's Encrypt · auto-renew", tone: 'blue', go: 'ssl-setup' },
      { id: 'dep', x: 765, y: 462, w: 280, label: '.scripts/deploy.sh', sub: { en: 'runs inside your project', ar: 'بيشتغل جوه مشروعك' }, tone: 'green', go: 'deploy-scripts' }
    ],
    group: { x: 755, y: 146, w: 300, h: 150 },
    edges: [
      ['code', 'push', 'strong'], ['push', 'test'], ['test', 'ssh'], ['ssh', 'dep', 'strong'],
      ['push', 'lint', 'right'], ['push', 'pages', 'right'],
      ['boot', 'GROUP'], ['GROUP', 'ssl'], ['ssl', 'dep']
    ]
  };

  function viewMap() {
    var H = 50;
    function bidi(s) { return /[؀-ۿ]/.test(s) ? ' direction="rtl"' : ''; }
    var byId = {};
    MAP.nodes.forEach(function (n) { byId[n.id] = n; });
    byId.GROUP = { x: MAP.group.x, y: MAP.group.y, w: MAP.group.w, h: MAP.group.h };
    function box(n) { return { x: n.x, y: n.y, w: n.w, h: n.h || H }; }
    function edgePath(a, b, mode) {
      a = box(a); b = box(b);
      if (mode === 'right') {
        var x = a.x + a.w, bx = b.x + b.w, off = 18 + (b.y - a.y) / 25;
        return 'M' + x + ' ' + (a.y + a.h / 2) + ' C' + (x + off) + ' ' + (a.y + a.h / 2) + ' ' + (bx + off) + ' ' + (b.y + b.h / 2) + ' ' + bx + ' ' + (b.y + b.h / 2);
      }
      if (b.x > a.x + a.w) {
        var x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
        return 'M' + x1 + ' ' + y1 + ' C' + mx + ' ' + y1 + ' ' + mx + ' ' + y2 + ' ' + x2 + ' ' + y2;
      }
      var cx = a.x + a.w / 2, sy = a.y + a.h, ey = b.y;
      return 'M' + cx + ' ' + sy + ' L' + cx + ' ' + ey;
    }
    var svg = '<svg class="map-svg" viewBox="0 0 ' + MAP.w + ' ' + MAP.h + '" role="img" aria-label="' + esc(t('mapTitle')) + '" direction="ltr" style="color:var(--muted)">' +
      '<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '<path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>';
    MAP.lanes.forEach(function (l) {
      svg += '<rect class="lane-bg" x="' + l.x + '" y="8" width="330" height="' + (MAP.h - 16) + '" rx="14"/>' +
        '<text class="lane-title" x="' + (l.x + 165) + '" y="38" text-anchor="middle">' + esc(t(l.key)) + '</text>';
    });
    var g = MAP.group;
    svg += '<rect x="' + g.x + '" y="' + g.y + '" width="' + g.w + '" height="' + g.h + '" rx="10" fill="none" stroke="var(--blue)" stroke-dasharray="4 4" opacity=".6"/>' +
      '<text x="' + (g.x + 12) + '" y="' + (g.y + 17) + '" style="font-size:11px;fill:var(--muted)">' + esc(t('choose')) + '</text>';
    MAP.edges.forEach(function (e) {
      svg += '<path class="edge' + (e[2] === 'strong' ? ' strong' : '') + '" style="color:var(--muted)" marker-end="url(#arr)" d="' +
        edgePath(byId[e[0]], byId[e[1]], e[2]) + '"/>';
    });
    MAP.nodes.forEach(function (n) {
      var cx = n.x + n.w / 2;
      svg += '<a class="node tone-' + n.tone + '" href="#/guide/' + n.go + '" aria-label="' + esc(L(n.label)) + '">' +
        '<rect x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + H + '" rx="9"/>' +
        '<text x="' + cx + '" y="' + (n.y + 21) + '" text-anchor="middle"' + bidi(L(n.label)) + '>' + esc(L(n.label)) + '</text>' +
        '<text class="sub" x="' + cx + '" y="' + (n.y + 38) + '" text-anchor="middle"' + bidi(L(n.sub)) + '>' + esc(L(n.sub)) + '</text></a>';
    });
    svg += '</svg>';
    main.innerHTML = '<h1>' + t('mapTitle') + '</h1><p class="lead">' + t('mapLead') + '</p>' +
      '<div class="card map-wrap">' + svg + '</div>' +
      '<div class="map-legend"><span class="tone-violet">' + t('legendDocker') + '</span><span class="tone-green">' + t('legendPipe') +
      '</span><span class="tone-blue">' + t('legendScripts') + '</span><span class="tone-red">' + t('legendQuality') +
      '</span><span class="tone-sand">' + t('legendStart') + '</span></div>';
    document.title = t('mapTitle') + ' · devox Brain';
    markActive('map');
  }

  /* ---------- search ---------- */
  function buildSearchIndex() {
    state.searchIndex = [];
    state.guideOrder.forEach(function (id) {
      var g = state.guides[id];
      if (!g) return;
      var text = { en: [], ar: [] };
      ['en', 'ar'].forEach(function (lg) {
        text[lg].push(g.summary && g.summary[lg]);
        (g.steps || []).forEach(function (s) { text[lg].push(s.title && s.title[lg], s.body && s.body[lg], s.code); });
        (g.files || []).forEach(function (f) { text[lg].push(f.path, f.role && f.role[lg]); });
        (g.pitfalls || []).forEach(function (p) { text[lg].push(p[lg]); });
      });
      state.searchIndex.push({
        href: '#/guide/' + id, module: state.guideModule[id], title: g.title,
        text: { en: text.en.filter(Boolean).join(' \n '), ar: text.ar.filter(Boolean).join(' \n ') }
      });
    });
    Object.keys(state.docs).forEach(function (id) {
      var d = state.docs[id].doc;
      state.searchIndex.push({
        href: '#/doc/' + id, module: state.docs[id].module, title: d.title, doc: id,
        text: { en: L(d.summary) + ' ' + d.file, ar: (d.summary && d.summary.ar) + ' ' + d.file }
      });
    });
  }

  function indexDocsOnce() {
    if (state.docsIndexed) return;
    state.docsIndexed = true;
    Object.keys(state.docs).forEach(function (id) {
      loadDoc(id).then(function (md) {
        state.searchIndex.forEach(function (e) {
          if (e.doc === id) {
            e.text.en += ' \n ' + md;
            e.text.ar += ' \n ' + md;
          }
        });
      }, function () {});
    });
  }

  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ْـ]/g, '')       // Arabic diacritics and tatweel
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  }

  function snippet(text, q) {
    var flat = text.replace(/\s+/g, ' ');
    var k = norm(flat).indexOf(q);
    if (k < 0) return '';
    var s = Math.max(0, k - 40);
    var piece = flat.slice(s, k + q.length + 60);
    var off = k - s;
    return (s > 0 ? '…' : '') + esc(piece.slice(0, off)) + '<mark>' + esc(piece.slice(off, off + q.length)) + '</mark>' + esc(piece.slice(off + q.length));
  }

  var searchInput = $('#search');
  var resultsBox = $('#searchResults');
  var activeResult = -1;

  function runSearch() {
    var raw = searchInput.value.trim();
    var q = norm(raw);
    activeResult = -1;
    if (q.length < 2) { resultsBox.hidden = true; return; }
    var terms = q.split(/\s+/);
    var hits = [];
    state.searchIndex.forEach(function (e) {
      var title = norm(L(e.title)) + ' ' + norm(e.title && e.title.en);
      var body = norm(e.text[state.lang]) + ' ' + norm(e.text.en);
      var score = 0;
      for (var i = 0; i < terms.length; i++) {
        var inTitle = title.indexOf(terms[i]) !== -1, inBody = body.indexOf(terms[i]) !== -1;
        if (!inTitle && !inBody) return;
        score += inTitle ? 10 : 1;
      }
      if (title.indexOf(q) !== -1) score += 20;
      hits.push({ e: e, score: score });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    hits = hits.slice(0, 12);
    if (!hits.length) {
      resultsBox.innerHTML = '<div class="search-empty">' + t('noResults') + '</div>';
    } else {
      resultsBox.innerHTML = hits.map(function (h) {
        var e = h.e;
        var snip = snippet(e.text[state.lang], terms[0]) || snippet(e.text.en, terms[0]);
        return '<a href="' + e.href + '" class="tone-' + e.module.tone + '" role="option"><span class="r-title">' + esc(L(e.title)) + '</span> ' +
          '<span class="r-meta">· ' + e.module.num + ' ' + esc(L(e.module.title)) + (e.doc ? ' · ' + t('docs') : '') + '</span>' +
          (snip ? '<span class="r-snip">' + snip + '</span>' : '') + '</a>';
      }).join('');
    }
    resultsBox.hidden = false;
  }

  function moveActive(d) {
    var links = resultsBox.querySelectorAll('a');
    if (!links.length) return;
    activeResult = (activeResult + d + links.length) % links.length;
    links.forEach(function (a, i) { a.classList.toggle('active', i === activeResult); });
    links[activeResult].scrollIntoView({ block: 'nearest' });
  }

  function closeSearch() { resultsBox.hidden = true; activeResult = -1; }

  searchInput.addEventListener('focus', function () { indexDocsOnce(); if (searchInput.value.trim().length > 1) runSearch(); });
  searchInput.addEventListener('input', runSearch);
  searchInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); moveActive(1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); moveActive(-1); }
    else if (ev.key === 'Enter') {
      var links = resultsBox.querySelectorAll('a');
      var a = links[activeResult >= 0 ? activeResult : 0];
      if (a) { location.hash = a.getAttribute('href'); closeSearch(); searchInput.blur(); }
    } else if (ev.key === 'Escape') { closeSearch(); searchInput.blur(); }
  });
  resultsBox.addEventListener('click', function (ev) {
    if (ev.target.closest('a')) { closeSearch(); searchInput.value = ''; }
  });
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest('.search')) closeSearch();
  });
  document.addEventListener('keydown', function (ev) {
    if (player && !/input|textarea|select/i.test(document.activeElement.tagName) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      var fwd = state.lang === 'ar' ? 'ArrowLeft' : 'ArrowRight', bwd = state.lang === 'ar' ? 'ArrowRight' : 'ArrowLeft';
      var act = ev.key === fwd ? 'next' : ev.key === bwd ? 'back' : (ev.key === 'r' || ev.key === 'R') ? 'replay' : ev.key === ' ' ? 'pause' : null;
      if (act && !(act === 'pause' && /button|a/i.test(document.activeElement.tagName))) { ev.preventDefault(); playerAction(act); return; }
    }
    if (ev.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) { ev.preventDefault(); searchInput.focus(); }
  });

  /* ---------- copy buttons, anchors ---------- */
  main.addEventListener('click', function (ev) {
    var actBtn = ev.target.closest('[data-act]');
    if (actBtn && playerAction(actBtn.dataset.act)) return;
    var pillBtn = ev.target.closest('[data-step]');
    if (pillBtn && player) { var to = +pillBtn.dataset.step; goStep(to, to > player.i ? 1 : -1); return; }
    var btn = ev.target.closest('.copy');
    if (btn) {
      var code = btn.parentNode.querySelector('code').textContent;
      var done = function () {
        btn.textContent = t('copied');
        btn.classList.add('done');
        setTimeout(function () { btn.textContent = t('copy'); btn.classList.remove('done'); }, 1400);
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code).then(done, function () {});
      else {
        var ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
        document.body.removeChild(ta);
      }
      return;
    }
    var a = ev.target.closest('a[data-anchor]');
    if (a) {
      ev.preventDefault();
      var el = document.getElementById(a.dataset.anchor);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  });

  /* ---------- language, theme, menu ---------- */
  function applyLang() {
    var root = document.documentElement;
    root.lang = state.lang;
    root.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    searchInput.placeholder = t('search');
    $('#langBtn').textContent = t('langBtn');
    $('#langBtn').title = state.lang === 'ar' ? 'English' : 'العربية';
    $('.skip').textContent = t('skip');
    $('#menuBtn').setAttribute('aria-label', t('menu'));
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.dataset.i18n); });
  }

  $('#langBtn').addEventListener('click', function () {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    localStorage.setItem('devox-lang', state.lang);
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    applyLang();
    renderSidebar();
    route();
    if (!resultsBox.hidden) runSearch();
  });
  $('#themeBtn').addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('devox-theme', next);
  });
  $('#menuBtn').addEventListener('click', function () {
    var open = document.body.classList.toggle('nav-open');
    this.setAttribute('aria-expanded', String(open));
  });

  /* ---------- router ---------- */
  function currentRoute() {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    var parts = h.split('/');
    return { name: parts[0] || 'home', id: parts[1], anchor: parts[2] };
  }

  var lastRouteKey = '';
  function route() {
    var r = currentRoute();
    var key = r.name + '/' + (r.id || '');
    document.body.classList.remove('nav-open');
    $('#menuBtn').setAttribute('aria-expanded', 'false');
    if (r.name === 'home') viewHome();
    else if (r.name === 'guide') viewGuide(r.id, r.anchor);
    else if (r.name === 'doc') viewDoc(r.id, r.anchor);
    else if (r.name === 'map') viewMap();
    else if (r.name === 'timeline') viewTimeline();
    else viewMissing();
    if (key !== lastRouteKey && (!r.anchor || r.name === 'guide')) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
    lastRouteKey = key;
  }

  window.addEventListener('hashchange', route);

  applyLang();
  loadBrain().then(function () {
    renderSidebar();
    route();
  }, function (err) {
    main.innerHTML = '<p class="error">' + t('loadErr') + '<br><small>' + esc(err.message) + '</small></p>';
  });
})();
