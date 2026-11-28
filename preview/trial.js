(function (global) {
  'use strict';

  const WIDTH = 960;
  const HEIGHT = 540;
  const SCALE = 72;
  const get = id => document.getElementById(id);
  const unit = value => (value ?? 0) * SCALE;
  const colors = value => '#' + (/^[\da-f]{6}$/i.test(value ?? '') ? value : 'FFFFFF');
  const shapeTypes = new Proxy({}, { get: (_, name) => name });
  const label = (tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  };

  function draw(page) {
    const items = [];
    const slide = {
      addText(value, options) { items.push({ kind: 'text', value, options }); },
      addShape(value, options) { items.push({ kind: 'shape', value, options }); },
      addImage(options) { items.push({ kind: 'image', options }); },
    };
    page.draw({ ShapeType: shapeTypes }, slide);
    const allLinks = items.filter(item => item.options.hyperlink?.slide);
    const links = [];
    for (const item of allLinks) {
      const { x, y, w, h, hyperlink } = item.options;
      const inside = items.find(({ kind, options }) => kind === 'text' &&
        Math.abs(options.y - y) < 0.05 && Math.abs(options.h - h) < 0.05 &&
        options.x >= x - 0.03 && options.x + options.w <= x + w + 0.03);
      const caption = inside?.value || '前往下一页';
      if (item.kind === 'text' && allLinks.some(other => other.kind === 'shape' &&
        other.options.hyperlink.slide === hyperlink.slide && Math.abs(other.options.y - y) < 0.05 &&
        Math.abs(other.options.h - h) < 0.05 && x >= other.options.x - 0.03 &&
        x + w <= other.options.x + other.options.w + 0.03)) continue;
      if (!links.some(link => link.x === x && link.y === y && link.target === hyperlink.slide)) {
        links.push({ x, y, w, h, name: caption, target: hyperlink.slide });
      }
    }
    return { items, links, color: slide.background?.color };
  }

  function native(pages) {
    return pages.map(page => ({ ...page, drawNative: () => draw(page) }));
  }

  function wide(plan) {
    const mx = WIDTH / plan.width;
    const my = HEIGHT / plan.height;
    const area = item => ({ ...item, x: item.x * mx, y: item.y * my, w: item.w * mx, h: item.h * my });
    return plan.slides.map(slide => {
      if (slide.teaching) {
        return { kind: 'teaching', name: slide.name, drawNative: () => draw({
          draw: (ppt, canvas) => Curriculum.drawTeaching(ppt, canvas, slide.teaching, plan.colors),
        }) };
      }
      const game = slide.game && {
        results: slide.game.results.map(area),
        boards: slide.game.boards.map(side => ({
          target: { ...area(side.target), size: side.target.size * my },
          count: { ...area(side.count), size: side.count.size * my },
          cells: side.cells.map(cell => ({
            ...area(cell), done: area(cell.done), wrong: area(cell.wrong), current: cell.current && area(cell.current),
          })),
        })),
      };
      return { kind: slide.kind, name: slide.name, layers: slide.layers.map(area), hits: slide.hits.map(area), game,
        ms: slide.auto ? plan.advanceMs : 0, hideMs: plan.hideMs };
    });
  }

  function rectangle(node, area, scale = 1) {
    node.style.left = (area.x ?? 0) * scale + 'px';
    node.style.top = (area.y ?? 0) * scale + 'px';
    node.style.width = (area.w ?? 0) * scale + 'px';
    node.style.height = (area.h ?? 0) * scale + 'px';
  }

  function renderNative(art, appearance) {
    art.style.background = colors(appearance.color);
    for (const { kind, options: o, value } of appearance.items) {
      let node;
      if (kind === 'shape') {
        node = document.createElement('div');
        if (o.fill?.transparency !== 100) node.style.background = colors(o.fill?.color);
        if (o.line && o.line.transparency !== 100) {
          node.style.border = Math.max(0.5, o.line.width ?? 1) + 'px solid ' + colors(o.line.color);
        }
        if (value === 'roundRect') node.style.borderRadius = Math.min(unit(o.w) / 2, unit(o.h) / 2, unit(o.rectRadius ?? 0.12)) + 'px';
        if (value === 'ellipse') node.style.borderRadius = '50%';
      } else if (kind === 'image') {
        node = document.createElement('img');
        node.alt = '';
        node.className = 'slide-media';
        node.src = o.data;
      } else {
        node = document.createElement('div');
        node.className = 'slide-copy';
        node.style.color = colors(o.color);
        node.style.alignItems = o.valign === 'top' ? 'start' : 'center';
        const span = label('span', value);
        span.style.fontWeight = o.bold ? '700' : '400';
        span.style.textAlign = o.align ?? 'left';
        node.append(span);
        const size = o.fontSize ?? 14;
        span.style.fontSize = size + 'px';
        span.style.lineHeight = '1.17';
        rectangle(node, o, SCALE);
        art.append(node);
        if (o.fit === 'shrink') {
          for (let pt = size - 1; span.scrollHeight > unit(o.h) + 1 && pt >= (o.minFontSize ?? size * 0.68); pt--) {
            span.style.fontSize = pt + 'px';
          }
        }
        continue;
      }
      rectangle(node, o, SCALE);
      art.append(node);
    }
  }

  function inspect(pages, imageCount) {
    if (!pages.length) throw Error('课件没有可放映的页面。');
    const broken = [];
    const routes = [];
    let linkCount = 0;
    let mediaCount = 0;
    for (const [index, page] of pages.entries()) {
      const links = page.drawNative ? page.drawNative().links : page.hits;
      linkCount += links.length;
      const media = [...(page.layers ?? [])];
      let invalidGame = false;
      if (page.game) {
        const { boards, results } = page.game;
        media.push(...results);
        invalidGame = results.length !== 2 || boards.length !== 2 ||
          boards[0]?.cells.length !== boards[1]?.cells.length ||
          boards.some(board => ![16, 25, 36].includes(board.cells.length) ||
            board.cells.some(({ number, done, wrong }, i) => number !== i + 1 || !done || !wrong)) ||
          !links.some(link => link.action === 'replay');
        for (const { cells } of boards) {
          for (const cell of cells) media.push(...[cell.done, cell.wrong, cell.current].filter(Boolean));
        }
      }
      mediaCount += media.length;
      if (links.some(link => !Number.isInteger(link.target) || link.target < 1 || link.target > pages.length) ||
          links.some(link => link.action === 'next' && link.target !== index + 2) ||
          media.some(layer => !Number.isInteger(layer.image) || layer.image < 1 || layer.image > imageCount) ||
          invalidGame || (page.ms && index + 1 === pages.length)) broken.push(index + 1);
      routes.push(links.map(link => link.target - 1));
      if (page.ms) routes[index].push(index + 1);
    }
    const reached = new Set([0]);
    for (const index of reached) {
      for (const next of routes[index]) if (pages[next]) reached.add(next);
    }
    const afterClassroom = pages.at(-1).kind === 'teaching';
    const canFinish = afterClassroom ? reached.has(pages.length - 1)
      : [...reached].some(index => pages[index].game || ['end', 'wrap', 'done'].includes(pages[index].kind));
    return { pageCount: pages.length, linkCount, mediaCount, broken, canFinish };
  }

  function playRound(art, page, placeImage, addHit, status) {
    const pending = new Map();
    const playButtons = [];
    const end = page.hits.filter(hit => hit.action === 'replay' || hit.action === 'continue');
    let concluded = false;
    function counter(metric) {
      const item = label('div', '');
      item.className = 'trial-duel-count';
      item.style.fontSize = metric.size + 'px';
      item.style.color = colors(metric.color);
      rectangle(item, metric);
      art.append(item);
      return item;
    }
    const sides = page.game.boards.map(board => ({
      next: 1, status: counter(board.target), progress: counter(board.count), outline: null,
    }));
    function advanceLabel(board, side) {
      const state = sides[side];
      const current = board.cells[state.next - 1];
      state.status.textContent = current ? String(state.next) : '完成';
      state.progress.textContent = state.next - 1;
      state.outline?.remove();
      state.outline = current?.current ? placeImage(current.current) : null;
    }
    function wrong(cell) {
      if (pending.has(cell)) return;
      const error = placeImage({ ...cell.wrong, effect: 'shake' });
      pending.set(cell, setTimeout(() => {
        error.remove();
        pending.delete(cell);
      }, 370));
    }
    function finish(side) {
      concluded = true;
      playButtons.forEach(button => { button.disabled = true; });
      const shade = label('div', '');
      shade.className = 'trial-duel-shade';
      art.append(shade);
      placeImage({ ...page.game.results[side], effect: 'fade' });
      for (const hit of end) addHit(hit, 1);
      status.textContent = '方格互动 · 玩家 ' + (side + 1) + ' 获胜';
    }
    for (const [side, board] of page.game.boards.entries()) {
      const visualOrder = [...board.cells].sort((a, b) => a.y - b.y || a.x - b.x);
      for (const cell of visualOrder) {
        const hit = { ...cell, name: '玩家 ' + (side + 1) + ' · 数字 ' + cell.number };
        const button = addHit(hit, 1, () => {
          if (concluded) return;
          const state = sides[side];
          if (cell.number !== state.next) {
            wrong(cell);
            status.textContent = '玩家 ' + (side + 1) + ' 点错了，请找数字 ' + state.next;
            return;
          }
          button.disabled = true;
          placeImage({ ...cell.done, effect: 'fade' });
          state.next++;
          advanceLabel(board, side);
          if (state.next > board.cells.length) finish(side);
          else status.textContent = '玩家 ' + (side + 1) + ' 已找到 ' + (state.next - 1) + ' 个数字';
        });
        playButtons.push(button);
      }
      advanceLabel(board, side);
    }
    for (const hit of page.hits.filter(hit => !end.includes(hit))) playButtons.push(addHit(hit, 1));
    return () => { for (const timer of pending.values()) clearTimeout(timer); };
  }

  function mount(pages, plan, heading) {
    const frame = get('trial-frame');
    const stages = get('trial-stage');
    const back = get('trial-back');
    const reset = get('trial-reset');
    const status = get('trial-status');
    const urls = new Map();
    const history = [];
    let index = 0;
    let timer;
    let effectTimer;
    let disposeRound;
    let art;
    const observer = new ResizeObserver(() => drawSize());
    function drawSize() {
      if (art) art.style.transform = 'scale(' + frame.clientWidth / WIDTH + ')';
    }
    function addHit(item, scale, onClick) {
      const hit = label('button', '');
      hit.type = 'button';
      hit.className = 'trial-hit';
      hit.setAttribute('aria-label', item.name || '继续');
      rectangle(hit, item, scale);
      hit.addEventListener('click', event => {
        if (onClick) onClick();
        else move(item.target - 1, event.detail === 0);
      });
      art.append(hit);
      return hit;
    }
    function placeImage(item) {
      if (!urls.has(item.image)) {
        urls.set(item.image, URL.createObjectURL(new Blob([plan.media[item.image - 1]], { type: 'image/png' })));
      }
      const img = label('img', '');
      img.alt = '';
      img.className = 'slide-media' + (item.effect === 'wipe' ? ' trial-wipe' : item.effect === 'shake'
        ? ' trial-shake' : item.effect === 'fade' || item.effect === 'toast' ? ' trial-fade' : '');
      img.src = urls.get(item.image);
      rectangle(img, item);
      art.append(img);
      return img;
    }
    function render(focus = false) {
      clearTimeout(timer);
      clearTimeout(effectTimer);
      disposeRound?.();
      disposeRound = null;
      const page = pages[index];
      art = label('div', '');
      art.className = 'trial-art' + (page.kind === 'feedback' ? ' trial-fade' : '');
      frame.replaceChildren(art);
      frame.tabIndex = -1;
      drawSize();
      if (page.drawNative) {
        const appearance = page.drawNative();
        renderNative(art, appearance);
        for (const hit of appearance.links) addHit(hit, SCALE);
      } else {
        for (const item of page.layers) {
          const img = placeImage(item);
          if (page.hideMs && item.effect === 'toast') effectTimer = setTimeout(() => { img.hidden = true; }, page.hideMs);
        }
        if (page.game) disposeRound = playRound(art, page, placeImage, addHit, status);
        else for (const hit of page.hits) addHit(hit, 1);
      }
      back.disabled = !history.length;
      stages.value = [...stages.options].findLast(option => option.textContent === page.name)?.value ?? '0';
      status.textContent = heading + ' · ' + page.name + (page.ms ? ' · ' + page.ms / 1000 + ' 秒后继续' : '');
      if (page.ms && index + 1 < pages.length) timer = setTimeout(() => move(index + 1), page.ms);
      if (focus) frame.focus();
    }
    function move(next, focus) {
      if (!pages[next] || next === index) return;
      history.push(index);
      index = next;
      render(focus);
    }
    const seen = new Set();
    const choices = [];
    for (const [i, page] of pages.entries()) {
      if (seen.has(page.name)) continue;
      seen.add(page.name);
      const option = label('option', page.name);
      option.value = i;
      choices.push(option);
    }
    stages.replaceChildren(...choices);
    stages.disabled = reset.disabled = false;
    stages.onchange = () => move(Number(stages.value));
    back.onclick = () => {
      index = history.pop() ?? index;
      render();
    };
    reset.onclick = () => {
      history.length = 0;
      index = 0;
      render();
    };
    observer.observe(frame);
    render();
    return () => {
      clearTimeout(timer);
      clearTimeout(effectTimer);
      disposeRound?.();
      observer.disconnect();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      frame.replaceChildren();
      stages.replaceChildren();
      stages.disabled = back.disabled = reset.disabled = true;
    };
  }

  global.PptxTrial = { native, wide, inspect, mount };
})(globalThis);
