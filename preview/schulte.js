(function (global) {
  'use strict';

  const width = 1440;
  const height = 810;
  const roundCount = 3;
  const full = { x: 0, y: 0, w: width, h: height };
  const allowedTags = new Set('main header section aside article div span strong small h1 h2 h3 p button ul ol li br b i'.split(' '));
  const unsafeStyle = /[\\<>\u0000-\u0008\u000b-\u000e\u001f]|@(?!(?:media|keyframes)\b)|(?:url|image-set|paint|element|image)\s*\(/i;
  const ids = [
    'grid1', 'grid2', 'target1', 'target2', 'done1', 'done2', 'status1', 'status2', 'errors1', 'errors2',
    'feedback', 'startBtn', 'resetBtn', 'resultScreen', 'resultTitle', 'resultNote', 'againBtn',
    'resultRow1', 'resultRow2', 'finalDetail1', 'finalDetail2', 'finalTime1', 'finalTime2',
  ];

  function safeCopy(node, doc) {
    if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent);
    if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !allowedTags.has(node.localName)) return null;
    const copy = doc.createElement(node.localName);
    for (const name of ['id', 'class']) {
      const value = node.getAttribute(name);
      if (value && /^[a-z0-9_ -]{1,160}$/i.test(value)) copy.setAttribute(name, value);
    }
    for (const child of node.childNodes) {
      const clean = safeCopy(child, doc);
      if (clean) copy.append(clean);
    }
    return copy;
  }

  function read(raw) {
    if (!/\b(?:dual-game|GamePhase)\b/.test(raw) || !/\bplayer-grid\b/.test(raw) || !/\bgrid[12]\b/.test(raw)) return null;
    const template = document.createElement('template');
    template.innerHTML = raw;
    const doc = template.content;
    const app = doc.querySelector('.app');
    const result = doc.querySelector('#resultScreen');
    const gameScript = [...doc.querySelectorAll('script:not([src])')].find(script =>
      /\bfunction\s+handleCell\s*\(/.test(script.textContent) &&
      /\bfunction\s+renderBoards\s*\(/.test(script.textContent));
    if (!app?.querySelector('.dual-game')) return null;
    if (!gameScript || !result || !ids.every(id => doc.querySelectorAll('#' + id).length === 1) ||
        !app.querySelector('h1') || !result.querySelector('.modal')) {
      throw Error('找到了双人方格，但盘面或按钮不全。请从飞象重新下载完整的 HTML。');
    }
    const total = Number(/\b(?:const|let|var)\s+TOTAL\s*=\s*(16|25|36)\s*[;,]/.exec(gameScript.textContent)?.[1]);
    if (!total) throw Error('已识别双人方格结构。当前支持 4×4、5×5 和 6×6 的顺序点数方格。');
    const css = [...doc.querySelectorAll('style')].map(style => style.textContent).join('\n');
    if (!css.includes('.player-grid') || css.length > 20000 || unsafeStyle.test(css)) {
      throw Error('已识别双人方格，但这份方格的样式超出可安全还原的范围。请使用飞象导出的独立方格 HTML。');
    }
    const detached = document.implementation.createHTMLDocument();
    const board = safeCopy(app, detached);
    const modal = safeCopy(result, detached);
    detached.body.append(board, modal);
    if (!ids.every(id => detached.getElementById(id)) || board.querySelectorAll('*').length > 420) {
      throw Error('这份双人方格的页面结构有变动，当前版本无法完整还原。');
    }
    const title = app.querySelector('h1').textContent.trim().slice(0, 100) || '舒尔特方格';
    return { title, intro: app.querySelector('.subtitle')?.textContent.trim() || '', css, board, modal, total };
  }

  function fallbackLesson(source) {
    return {
      title: source.title, brand: source.title, intro: source.intro, scoringEnabled: false,
      c: { canvas: 'F3F8FC', ink: '16324F', primary: '2D6CDF', muted: '6B8298', border: 'DCE8F2' },
      qs: [{
        title: '舒尔特方格规则', level: '方格规则',
        options: [
          { text: '从 1 开始，按顺序找到下一个数字', correct: true },
          { text: '任选一个数字开始', correct: false },
        ],
      }],
    };
  }

  function roundsOf(source) {
    let value = 2166136261;
    for (const digit of source.title + ':' + source.total) {
      value = Math.imul(value ^ digit.codePointAt(0), 16777619) >>> 0;
    }
    const random = () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
    return Array.from({ length: roundCount }, () => [0, 1].map(() => {
      const items = Array.from({ length: source.total }, (_, index) => index + 1);
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      return items;
    }));
  }

  function bounds(item) {
    const { x, y, width: w, height: h } = item.getBoundingClientRect();
    return { x, y, w, h };
  }

  function cut({ x, y, w, h }, pad) {
    const left = Math.max(0, Math.floor(x - pad));
    const top = Math.max(0, Math.floor(y - pad));
    return { x: left, y: top, w: Math.min(width, Math.ceil(x + w + pad)) - left,
      h: Math.min(height, Math.ceil(y + h + pad)) - top };
  }

  function fits({ x, y, w, h }) {
    return w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height;
  }

  function hexColor(value) {
    const parts = value.match(/\d+/g);
    return parts ? parts.slice(0, 3).map(part => Number(part).toString(16).padStart(2, '0')).join('') : '16324F';
  }

  async function makeStage() {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:absolute;left:-2000px;top:0;width:' + width + 'px;height:' + height +
      'px;border:0;pointer-events:none;opacity:0;';
    frame.srcdoc = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"></head><body></body></html>';
    const ready = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
    document.body.append(frame);
    await ready;
    if (!frame.contentDocument?.body) {
      frame.remove();
      throw Error('无法生成方格画面。请使用新版 Chrome 或 Edge。');
    }
    return frame;
  }

  async function render(source, settings, progress, signal) {
    const check = () => signal?.throwIfAborted();
    const size = Math.sqrt(source.total);
    const media = [];
    const slides = [];
    const frame = await makeStage();
    try {
      check();
      const doc = frame.contentDocument;
      const style = doc.createElement('style');
      style.textContent = source.css + '\n' +
        'html,body{width:1440px;height:810px;scrollbar-width:none} body{margin:0}' +
        '.app{padding-top:32px;padding-bottom:14px}.topbar{margin-bottom:18px}.dual-game{padding-block:20px}' +
        '.dual-feedback{min-height:42px;padding-block:9px}.dual-actions button{min-height:46px}' +
        '.player-grid{grid-template-columns:repeat(' + size + ',minmax(0,1fr))}' +
        '.result-player span{margin-left:.55em}.modal .classroom-continue{margin-left:8px}' +
        '*, *::before, *::after{animation:none!important;transition:none!important}';
      const board = doc.importNode(source.board, true);
      const dialog = doc.importNode(source.modal, true);
      doc.head.append(style);
      doc.body.append(board, dialog);
      const badge = board.querySelector('.badge');
      if (badge) badge.textContent = badge.textContent.replace(/\d+\s*[×x]\s*\d+/i, size + ' × ' + size);
      const subtitle = board.querySelector('.subtitle');
      if (subtitle) subtitle.textContent = subtitle.textContent.replace(/\b(1\s*(?:到|至|–|—|-)\s*)\d+/g,
        (_, range) => range + source.total);
      const get = id => doc.getElementById(id);
      const resume = settings.after.length ? Curriculum.button(doc) : null;
      if (resume) {
        resume.classList.add('secondary');
        get('againBtn').after(resume);
      }
      const hints = settings.hint === true;
      const image = new Image();
      const serializer = new XMLSerializer();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const png = () => new Promise((resolve, reject) => canvas.toBlob(blob =>
        blob ? resolve(blob) : reject(Error('无法保存方格画面。')), 'image/png'));

      async function snapshot() {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
          '<foreignObject width="' + width + '" height="' + height + '">' +
          serializer.serializeToString(doc.documentElement) + '</foreignObject></svg>';
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await image.decode();
        check();
      }

      async function layer(area, base = null) {
        canvas.width = area.w;
        canvas.height = area.h;
        context.drawImage(image, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h);
        if (base) {
          const current = context.getImageData(0, 0, area.w, area.h);
          for (let y = 0; y < area.h; y++) {
            let at = 4 * ((area.y + y) * width + area.x);
            for (let x = 0; x < area.w; x++, at += 4) {
              const out = 4 * (y * area.w + x);
              if (current.data[out] === base[at] && current.data[out + 1] === base[at + 1] &&
                  current.data[out + 2] === base[at + 2] && current.data[out + 3] === base[at + 3]) current.data[out + 3] = 0;
            }
          }
          context.putImageData(current, 0, 0);
        }
        const slot = media.length;
        media.push(null);
        const blob = await png();
        media[slot] = await blob.arrayBuffer();
        return { ...area, image: slot + 1 };
      }

      function paint(values, playing) {
        values.forEach((numbers, player) => {
          const side = player + 1;
          const grid = get('grid' + side);
          grid.replaceChildren(...numbers.map(number => {
            const cell = doc.createElement('button');
            cell.type = 'button';
            cell.className = 'cell';
            cell.disabled = true;
            cell.dataset.number = number;
            cell.textContent = number;
            return cell;
          }));
          get('status' + side).textContent = playing ? '进行中' : '等待开始';
          get('target' + side).textContent = '1';
          get('done' + side).textContent = '0';
          for (const id of ['target', 'done']) get(id + side).style.visibility = playing ? 'hidden' : '';
          const error = get('errors' + side);
          if (error.previousElementSibling) error.previousElementSibling.textContent = '点错';
          error.textContent = '可重试';
        });
        get('startBtn').textContent = playing ? '重新开始' : '开始对战';
        get('feedback').textContent = playing ? '从 1 开始，按顺序找到下一个数字。' : '点击“开始对战”，从数字 1 开始。';
        const rules = board.querySelectorAll('.steps .step span');
        if (rules[0]) rules[0].textContent = '点击开始后，两块方格进入同一局。';
        if (rules[2]) rules[2].textContent = '一方先完成全部 ' + source.total + ' 个数字，本局结束。';
        const introduction = board.querySelector('.side > div > p');
        if (introduction) introduction.textContent = '两位玩家各有一块 ' + size + '×' + size +
          ' 方格，从 1 开始依次点击到 ' + source.total + '。';
        for (let side = 1; side <= 2; side++) {
          const suffix = get('done' + side).nextSibling;
          if (suffix?.nodeType === Node.TEXT_NODE) suffix.textContent = ' /' + source.total;
        }
      }

      function metrics(key) {
        const target = get(key);
        const typography = doc.defaultView.getComputedStyle(target);
        return { ...bounds(target), size: Number.parseFloat(typography.fontSize), color: hexColor(typography.color) };
      }

      function hit(node, name, target, action) {
        return { ...bounds(node), name, target, action };
      }

      await doc.fonts.ready;
      const saved = [];
      for (const [index, values] of roundsOf(source).entries()) {
        check();
        paint(values, false);
        const content = board.querySelector('.dual-layout') ?? get('resetBtn');
        for (let scale = 100; scale >= 82; scale -= 2) {
          board.style.zoom = scale + '%';
          board.style.width = width * 100 / scale + 'px';
          const box = bounds(content);
          if (box.y + box.h <= height - 8) break;
        }
        const contentBounds = bounds(content);
        if (contentBounds.y + contentBounds.h > height - 8) throw Error('方格或规则文字超出了 16:9。请缩短说明后重试。');
        await snapshot();
        const waiting = await layer(full);
        const nextRound = (index + 1) % roundCount * 2 + 1;
        slides.push({
          kind: 'schulte-waiting', name: '第 ' + (index + 1) + ' 套方格 · 开始',
          layers: [waiting], hits: [hit(get('startBtn'), '开始对战', index * 2 + 2, 'next'),
            hit(get('resetBtn'), '重新排列', nextRound, 'shuffle')],
        });
        paint(values, true);
        await snapshot();
        const back = await layer(full);
        const base = context.getImageData(0, 0, width, height).data;
        const boards = [1, 2].map(side => {
          const positions = [...get('grid' + side).children];
          return {
            target: metrics('target' + side), count: metrics('done' + side),
            cells: positions.map(cell => ({ ...bounds(cell), number: Number(cell.dataset.number) }))
              .sort((a, b) => a.number - b.number),
          };
        });
        const cells = boards.flatMap(player => player.cells);
        if (!cells.every(fits) || !boards.every(player => fits(player.target) && fits(player.count))) {
          throw Error('这份方格的数字或进度区域超出了 16:9。请检查原方格的页面样式。');
        }
        const positions = cells.map((cell, i) => get('grid' + (i < source.total ? 1 : 2))
          .querySelector('[data-number="' + cell.number + '"]'));
        for (const [key, className, pad] of [['done', 'correct-answer', 1], ['wrong', 'wrong-answer', 1],
          ...(hints ? [['current', 'next', 3]] : [])]) {
          positions.forEach(item => { item.className = 'cell ' + className; });
          await snapshot();
          await Promise.all(cells.map(async cell => { cell[key] = await layer(cut(cell, pad), base); }));
          check();
        }
        const record = {
          kind: 'schulte-play', name: '第 ' + (index + 1) + ' 套方格 · 试玩', layers: [back],
          hits: [hit(get('startBtn'), '重新开始', nextRound, 'restart'),
            hit(get('resetBtn'), '重新排列', nextRound, 'shuffle')],
          game: { boards, results: [] },
        };
        saved.push({ nextRound, record });
        slides.push(record);
        progress(Math.round((index + 1) / roundCount * 58), '正在还原双人方格');
      }

      doc.body.style.background = 'transparent';
      board.style.visibility = 'hidden';
      dialog.style.background = 'transparent';
      dialog.classList.add('show');
      const results = [];
      for (const player of [1, 2]) {
        get('resultTitle').textContent = '玩家 ' + player + ' 获胜';
        get('resultNote').textContent = '玩家 ' + player + ' 先完成全部 ' + source.total + ' 个数字。';
        for (const side of [1, 2]) {
          get('resultRow' + side).classList.toggle('winner-row', side === player);
          get('finalDetail' + side).textContent = side === player ? '进度 ' + source.total + '/' + source.total : '本局结束';
          get('finalTime' + side).textContent = '';
        }
        await snapshot();
        results.push(await layer(cut(bounds(dialog.querySelector('.modal')), 65)));
      }
      for (const { nextRound, record } of saved) {
        record.hits.push(hit(get('againBtn'), '再来一局', nextRound, 'replay'));
        if (resume) record.hits.push(hit(resume, resume.textContent, 'classroom', 'continue'));
        record.game.results = results;
      }
      check();
      progress(64, '方格画面已就绪');
      return Curriculum.surround({
        width, height, media, slides, title: source.title, advanceMs: 0, type: 'schulte', colors: fallbackLesson(source).c,
      }, settings);
    } finally {
      frame.remove();
    }
  }

  global.SchulteGame = { read, fallbackLesson, render, roundCount };
})(globalThis);
