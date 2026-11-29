(function (global) {
  'use strict';
  const nonce = 'fxClassroom2026';
  const localWps = Boolean(global.FeixiangOffline?.localWps);
  const localPlayer = 'http://127.0.0.1:62316/preview/wps-player.html?v=1';
  const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  const width = 1440, height = 810;
  const get = id => document.getElementById(id);
  let source = '', title = '', originalFile = null, frame = null, token = '', pending = null;
  let captures = [], runtimePromise = null, runIssues = [], editionRunning = false, editionModules = null;
  const dialog = get('html-classroom');
  const offlineButton = get('html-offline-bundle');
  const exportButtons = [get('html-content-export'), get('html-wps-export'), offlineButton];
  if (localWps) get('html-wps-export').textContent = '导出离线 WPS 互动 PPT';
  offlineButton.hidden = Boolean(global.FeixiangOffline) || !/^https?:$/.test(location.protocol);

  function download(bytes, mime, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = (name || title || '课堂活动').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').slice(0, 100);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // This function runs inside an opaque-origin sandbox. Uploaded scripts never
  // receive the converter's cookies, storage or DOM.
  function bridge(channel) {
    const send = (type, detail) => parent.postMessage({ channel, type, ...detail }, '*');
    for (const name of ['localStorage', 'sessionStorage']) {
      try { window[name].getItem(''); } catch {
        const values = new Map();
        const storage = { get length() { return values.size; },
          key(index) { return Array.from(values.keys())[index] ?? null; },
          getItem(key) { return values.get(String(key)) ?? null; },
          setItem(key, value) { values.set(String(key), String(value)); },
          removeItem(key) { values.delete(String(key)); }, clear() { values.clear(); } };
        Object.defineProperty(window, name, { get: () => storage, configurable: true });
      }
    }
    addEventListener('error', event => send('issue', { text: event.message || '一项外部资源未能载入。' }), true);
    addEventListener('unhandledrejection', event => send('issue', { text: String(event.reason?.message || event.reason) }));
    addEventListener('load', () => send('ready', {}));
    addEventListener('message', async event => {
      if (event.source !== parent || event.data?.channel !== channel || event.data.action !== 'capture') return;
      try {
        const original = document.documentElement;
        if (original.querySelectorAll('*').length > 6000) throw Error('这页元素过多，请用浏览器截图保留画面。');
        await document.fonts.ready;
        const clone = original.cloneNode(true);
        const liveNodes = [original, ...original.querySelectorAll('*')];
        const copyNodes = [clone, ...clone.querySelectorAll('*')];
        const images = new Map();
        async function inline(url) {
          if (/^data:/i.test(url)) return url;
          if (!images.has(url)) images.set(url, (async () => {
            const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(7000) });
            if (!response.ok) throw Error('外链图片不支持截图，请下载 HTML 保留原课件。');
            const blob = await response.blob();
            if (blob.size > 8 * 1024 * 1024) throw Error('截图中的图片过大。');
            return new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          })());
          return images.get(url);
        }
        for (let index = 0; index < liveNodes.length; index++) {
          const live = liveNodes[index], copy = copyNodes[index], style = getComputedStyle(live);
          if (copy !== clone && !clone.contains(copy)) continue;
          if (style.display === 'none') { copy.remove(); continue; }
          copy.removeAttribute('nonce');
          copy.removeAttribute('srcset');
          for (const attribute of Array.from(copy.attributes)) {
            if (/^on/i.test(attribute.name)) copy.removeAttribute(attribute.name);
          }
          for (const key of style) copy.style.setProperty(key, style.getPropertyValue(key));
          copy.style.animation = 'none';
          copy.style.transition = 'none';
          if (live instanceof HTMLCanvasElement) {
            const image = document.createElement('img');
            image.src = live.toDataURL('image/png');
            image.style.cssText = copy.style.cssText;
            copy.replaceWith(image);
          }
          if (live instanceof HTMLImageElement && live.currentSrc) copy.src = await inline(live.currentSrc);
          if (live instanceof HTMLInputElement) copy.setAttribute('value', live.value);
          for (const match of style.backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
            copy.style.backgroundImage = copy.style.backgroundImage.replace(match[0], 'url("' + await inline(match[1]) + '")');
          }
        }
        clone.querySelectorAll('script, style, link, meta, iframe, object').forEach(node => node.remove());
        clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
        clone.style.width = '1440px';
        clone.style.height = '810px';
        clone.style.overflow = 'hidden';
        clone.querySelector('body').style.transform = 'translateY(' + -scrollY + 'px)';
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="810">' +
          '<foreignObject width="1440" height="810">' + new XMLSerializer().serializeToString(clone) +
          '</foreignObject></svg>';
        const visible = node => node && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
        const scene = Array.from(document.querySelectorAll('[data-scene]')).find(visible);
        const game = Array.from(document.querySelectorAll('.mr-panel[id]')).find(visible);
        const sceneId = scene?.getAttribute('data-scene');
        const gameId = game?.id.replace(/^mr-/, '');
        const selected = game?.querySelector('.mr-round-chip[aria-pressed="true"]')?.getAttribute('data-level') || '0';
        const revealed = sceneId === '1' && visible(document.getElementById('shortcut-result')) ||
          sceneId === '6' && visible(document.getElementById('alignment-result'));
        const contextKey = scene ? 'scene:' + sceneId + (revealed ? ':revealed' : '')
          : game ? 'game:' + gameId + ':' + selected : '';
        const links = [];
        for (const node of document.querySelectorAll('a[href], button')) {
          const rect = node.getBoundingClientRect();
          if (!visible(node) || node.disabled || rect.x < 0 || rect.y < 0 ||
              rect.right > 1440 || rect.bottom > 810) continue;
          let target = '', url = '';
          if (node.tagName === 'A' && /^https?:\/\//i.test(node.href)) url = node.href;
          if (node.id === 'play-original') url = document.getElementById('show-video')?.href || '';
          const openGame = node.dataset.openGame || node.dataset.game;
          if (openGame) target = 'game:' + openGame + ':0';
          if (node.id === 'show-directory' || node.classList.contains('show-game-nav') && node.textContent.trim() === '回目录') target = 'scene:0';
          if (node.classList.contains('show-game-nav') && node.textContent.trim() === '继续上课') target = 'scene:1';
          if (scene && node.id === 'show-next') target = 'scene:' + (Number(sceneId) + 1);
          if (scene && node.id === 'show-back') target = 'scene:' + (Number(sceneId) - 1);
          if (node.id === 'show-shortcut') target = 'scene:1' + (revealed ? '' : ':revealed');
          if (node.id === 'show-alignment') target = 'scene:6' + (revealed ? '' : ':revealed');
          if (game && node.dataset.level !== undefined) target = 'game:' + gameId + ':' + node.dataset.level;
          if (game && node.dataset.next) target = 'game:' + gameId + ':' + (Number(selected) + 1);
          if (target || url) links.push({ x: rect.x, y: rect.y, w: rect.width, h: rect.height, target, url });
        }
        send('capture', { svg, contextKey, links });
      } catch (error) {
        send('capture-error', { text: error.message || '画面暂时无法截图。' });
      }
    });
  }

  function encodeBase64(bytes) {
    const chunks = [];
    for (let start = 0; start < bytes.length; start += 16384) {
      chunks.push(String.fromCharCode(...bytes.subarray(start, start + 16384)));
    }
    return btoa(chunks.join(''));
  }

  async function fetchModule(path, message = '正文导出组件加载失败。请刷新网页再试，也可以使用单文件转换器。') {
    for (const timeout of [32000, 42000]) {
      try {
        const response = await fetch(path, { signal: AbortSignal.timeout(timeout) });
        if (response.ok) return new Uint8Array(await response.arrayBuffer());
      } catch { /* Retry a slow transfer once. */ }
    }
    throw Error(message);
  }

  async function loadEditionModules() {
    if (global.FeixiangOffline?.edition) return global.FeixiangOffline.edition;
    if (!editionModules) {
      editionModules = Promise.all([
        fetchModule('./dom-to-pptx.js.gz?v=1').then(bytes => encodeBase64(fflate.gunzipSync(bytes))),
        fetchModule('./edition-frame.js?v=1').then(encodeBase64)
      ]).catch(error => { editionModules = null; throw error; });
    }
    return editionModules;
  }

  function documentSource(raw, channel, edition = []) {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    doc.querySelectorAll('script').forEach(script => script.setAttribute('nonce', nonce));
    doc.querySelectorAll('base, meta[http-equiv="refresh" i]').forEach(node => node.remove());
    const helper = doc.createElement('script');
    helper.setAttribute('nonce', nonce);
    helper.textContent = '(' + bridge.toString() + ')(' + JSON.stringify(channel) + ');';
    doc.head.prepend(helper);
    for (const encoded of edition) {
      const script = doc.createElement('script');
      script.setAttribute('nonce', nonce);
      script.textContent = '(()=>{const s=document.createElement("script");' +
        's.setAttribute("nonce",' + JSON.stringify(nonce) + ');s.dataset.channel=' + JSON.stringify(channel) + ';' +
        's.textContent=new TextDecoder().decode(Uint8Array.from(atob(' + JSON.stringify(encoded) + '),c=>c.charCodeAt(0)));' +
        'document.head.append(s);})();';
      doc.head.append(script);
    }
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  }

  function scaleFrame() {
    if (!frame) return;
    const scale = get('html-stage').clientWidth / width;
    frame.style.transform = 'scale(' + scale + ')';
  }

  function loadFrame(target, markup) {
    if (global.FeixiangOffline || location.protocol === 'file:') {
      target.srcdoc = markup;
      return;
    }
    target.addEventListener('load', () => {
      target.contentWindow?.postMessage({ type: 'load-classroom-html', markup }, '*');
    }, { once: true });
    target.src = './runtime-host.html?v=1';
  }

  function start() {
    pending?.reject(Error('课件已重新载入。'));
    pending = null;
    token = crypto.randomUUID();
    runIssues = [];
    frame?.remove();
    frame = document.createElement('iframe');
    frame.title = title;
    frame.sandbox = 'allow-scripts allow-modals allow-downloads allow-popups';
    frame.referrerPolicy = 'no-referrer';
    loadFrame(frame, documentSource(source, token));
    get('html-stage').append(frame);
    get('html-runtime-status').textContent = '正在载入原课件…';
    get('html-runtime-title').textContent = title;
    scaleFrame();
  }

  async function runtime() {
    if (typeof global.PptxGenJS === 'function') return global.PptxGenJS;
    if (!runtimePromise) runtimePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '../pptxgen.bundle.js';
      script.onload = () => resolve(global.PptxGenJS);
      script.onerror = () => { runtimePromise = null; reject(Error('PPT 组件未能载入，请刷新后重试。')); };
      document.head.append(script);
    });
    return runtimePromise;
  }

  function setSource(raw, file = null) {
    source = '';
    originalFile = null;
    get('html-capture-export').disabled = true;
    exportButtons.forEach(button => { button.disabled = true; });
    get('html-actions').hidden = true;
    if (typeof raw !== 'string' || raw.length > 8 * 1024 * 1024 ||
        !/<(?:!doctype|html|head|body|main|section|div|h[1-6]|p|article|canvas|script)\b/i.test(raw)) return;
    const fenced = /^(?:~~~|\x60{3})(?:html)?\s*\n([\s\S]*?)\n(?:~~~|\x60{3})\s*$/i.exec(raw.trim());
    source = !file && fenced ? fenced[1] : raw;
    originalFile = file;
    const doc = new DOMParser().parseFromString(source, 'text/html');
    title = doc.querySelector('title, h1')?.textContent.trim().slice(0, 100) || 'HTML 课堂活动';
    captures = [];
    exportButtons.forEach(button => { button.disabled = editionRunning; });
    get('html-diagnosis').textContent = localWps
      ? '导出后把 PPTX 拖到「开始上课」图标上。正文可在 WPS 里改字和加页。'
      : offlineButton.hidden
        ? '用 Windows 桌面版 WPS 联网放映。互动页保留原网页，正文可改字和加页。'
        : '互动页保留原网页，正文可改字和加页。教室没网时可打包离线课件。';
    get('html-actions').hidden = false;
  }

  get('html-run').addEventListener('click', () => { if (source) { dialog.showModal(); start(); } });
  get('html-reload').addEventListener('click', start);
  get('html-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    frame?.remove();
    frame = null;
    pending?.reject(Error('课堂运行已关闭。'));
    pending = null;
    if (document.fullscreenElement === dialog) document.exitFullscreen();
  });
  get('html-fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await dialog.requestFullscreen();
    } catch { get('html-runtime-status').textContent = '浏览器未开启全屏，可用 F11 放大。'; }
  });
  new ResizeObserver(scaleFrame).observe(get('html-stage'));
  addEventListener('message', async event => {
    if (!frame || event.source !== frame.contentWindow || event.data?.channel !== token) return;
    const { type, text, svg, contextKey, links } = event.data;
    const status = get('html-runtime-status');
    if (type === 'ready' && !runIssues.length) status.textContent = '原课件已载入，可直接操作。';
    if (type === 'issue') {
      runIssues.push(String(text).slice(0, 240));
      status.textContent = '课件运行提示　' + runIssues.slice(-3).join('　');
    }
    if (type === 'capture-error') { pending?.reject(Error(text)); pending = null; }
    if (type === 'capture' && pending && typeof svg === 'string' && svg.length <= 16 * 1024 * 1024) {
      const request = pending;
      pending = null;
      try {
        const image = new Image();
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0);
        request.resolve({ data: canvas.toDataURL('image/png'),
          contextKey: typeof contextKey === 'string' ? contextKey.slice(0, 100) : '',
          links: Array.isArray(links) ? links.slice(0, 64).filter(link =>
            ['x', 'y', 'w', 'h'].every(key => Number.isFinite(link[key])) &&
            link.x >= 0 && link.y >= 0 && link.w > 0 && link.h > 0 &&
            link.x + link.w <= width && link.y + link.h <= height) : [] });
      } catch { request.reject(Error('画面含有无法截图的资源，请下载课堂 HTML 继续使用。')); }
    }
  });
  get('html-capture').addEventListener('click', async () => {
    if (!frame || pending) return;
    const status = get('html-runtime-status');
    if (captures.length >= 60) { status.textContent = '一份课件最多保留 60 张画面。'; return; }
    const button = get('html-capture');
    button.disabled = true;
    let timeout;
    try {
      const data = await new Promise((resolve, reject) => {
        pending = { resolve, reject };
        timeout = setTimeout(() => { pending = null; reject(Error('截图超时，可重新截取。')); }, 15000);
        frame.contentWindow.postMessage({ channel: token, action: 'capture' }, '*');
      });
      captures.push(data);
      get('html-capture-export').disabled = false;
      status.textContent = '已保留 ' + captures.length + ' 张画面，可继续操作再截图。截图 PPT 保留画面，互动请用原 HTML。';
    } catch (error) { status.textContent = error.message; }
    finally { clearTimeout(timeout); button.disabled = false; }
  });
  get('html-capture-export').addEventListener('click', async () => {
    const button = get('html-capture-export');
    button.disabled = true;
    try {
      const Pptx = await runtime(), ppt = new Pptx();
      ppt.layout = 'LAYOUT_WIDE';
      ppt.title = title;
      const destinations = new Map(captures.map((page, index) => [page.contextKey, index + 1]).filter(([key]) => key));
      for (const page of captures) {
        const slide = ppt.addSlide();
        slide.addImage({ data: page.data, x: 0, y: 0, w: 13.333333, h: 7.5 });
        for (const link of page.links) {
          const target = destinations.get(link.target);
          const hyperlink = target ? { slide: target } :
            typeof link.url === 'string' && /^https?:\/\//i.test(link.url) ? { url: link.url } : null;
          if (!hyperlink) continue;
          slide.addShape(ppt.ShapeType.rect, { x: link.x / width * 13.333333, y: link.y / height * 7.5,
            w: link.w / width * 13.333333, h: link.h / height * 7.5,
            fill: { color: 'FFFFFF', transparency: 99.9 }, line: { transparency: 100 }, hyperlink });
        }
      }
      download(await HTMLContent.browserPackage(ppt),
        'application/vnd.openxmlformats-officedocument.presentationml.presentation', title + ' - 课堂截图.pptx');
    } catch (error) { get('html-runtime-status').textContent = error.message; }
    finally { button.disabled = !captures.length; }
  });
  async function exportEdition(raw) {
    const modules = await loadEditionModules();
    const edition = document.createElement('iframe');
    edition.sandbox = 'allow-scripts';
    edition.referrerPolicy = 'no-referrer';
    edition.setAttribute('aria-hidden', 'true');
    edition.tabIndex = -1;
    Object.assign(edition.style, { position: 'fixed', left: '-16000px', top: '0', width: width + 'px', height: height + 'px', border: '0' });
    const channel = crypto.randomUUID();
    let receive, timeout;
    try {
      return await new Promise((resolve, reject) => {
        receive = event => {
          if (event.source !== edition.contentWindow || event.data?.channel !== channel) return;
          const { type, bytes, pages, links, text } = event.data;
          if (type === 'edition-error') reject(Error(String(text).slice(0, 200)));
          if (type !== 'edition') return;
          if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 1000 || !Number.isInteger(pages) || pages < 1 || pages > 60) {
            reject(Error('未能生成可用的 PPT。'));
            return;
          }
          resolve({ bytes, pages, links });
        };
        addEventListener('message', receive);
        timeout = setTimeout(() => reject(Error('版面导出超时。请确认原课件加载正常后重试。')), 90000);
        loadFrame(edition, documentSource(raw, channel, modules));
        document.body.append(edition);
      });
    } finally {
      clearTimeout(timeout);
      removeEventListener('message', receive);
      edition.remove();
    }
  }

  function finishEdition(bytes, links) {
    const parts = fflate.unzipSync(new Uint8Array(bytes));
    const presentation = fflate.strFromU8(parts['ppt/presentation.xml']);
    const size = /<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(presentation);
    if (!size) throw Error('缺少幻灯片尺寸。');
    const escape = text => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
    const navCommands = new Set(['nextslide', 'previousslide', 'firstslide']);
    const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    for (const path of Object.keys(parts).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))) {
      const number = Number(/(\d+)\.xml$/.exec(path)[1]);
      let xml = fflate.strFromU8(parts[path]);
      xml = xml.replace(/<p:sp\b[\s\S]*?<\/p:sp>/g, shape => {
        const height = Number(/<a:ext\b[^>]*\bcy="(\d+)"/.exec(shape)?.[1]);
        const font = Math.max(0, ...Array.from(shape.matchAll(/<a:rPr\b[^>]*\bsz="(\d+)"/g), match => +match[1]));
        // WPS can wrap a one-line HTML heading when its native font metrics differ slightly.
        return font && height > 0 && height <= font * 127 * 1.5 && (shape.match(/<a:p[\s>]/g) || []).length === 1
          ? shape.replace(/(<a:bodyPr\b[^>]*?)wrap="square"/, '$1wrap="none"') : shape;
      });
      const page = Array.isArray(links) ? links[number - 1] : null;
      if (page && Array.isArray(page.controls) && page.width > 0 && page.height > 0) {
        const relPath = 'ppt/slides/_rels/slide' + number + '.xml.rels';
        let rels = fflate.strFromU8(parts[relPath]);
        let last = Math.max(1, ...Array.from(xml.matchAll(/<p:cNvPr\b[^>]*id="(\d+)"/g), match => +match[1]));
        const units = (x, y) => [Math.round(x * size[1] / page.width), Math.round(y * size[2] / page.height)];
        const shapes = [];
        for (const { x, y, w, h, jump, url } of page.controls.slice(0, 30)) {
          if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
              x + w > page.width + 1 || y + h > page.height + 1) continue;
          const id = ++last;
          let action = '';
          if (navCommands.has(jump)) action = 'action="ppaction://hlinkshowjump?jump=' + jump + '"';
          else if (typeof url === 'string' && /^https?:\/\//i.test(url) && url.length <= 1024) {
            const rid = 'rIdOriginal' + id;
            rels = rels.replace('</Relationships>', '<Relationship Id="' + rid + '" Type="' + office +
              '/hyperlink" TargetMode="External" Target="' + escape(url) + '"/></Relationships>');
            action = 'r:id="' + rid + '"';
          }
          if (!action) continue;
          const [left, top] = units(x, y), [cx, cy] = units(w, h);
          shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="原课件链接 ' + id + '">' +
            '<a:hlinkClick ' + action + '/></p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
            '<p:spPr><a:xfrm><a:off x="' + left + '" y="' + top + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="100"/></a:srgbClr>' +
            '</a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>');
        }
        xml = xml.replace('</p:spTree>', shapes.join('') + '</p:spTree>');
        parts[relPath] = fflate.strToU8(rels);
      }
      parts[path] = fflate.strToU8(xml);
    }
    return parts;
  }

  function playerUrl(raw, offlineBundle) {
    const utf8 = fflate.strToU8(raw);
    if (utf8.length > 8 * 1024 * 1024) throw Error('HTML 文件超过 8 MB。可以先把大图片和视频另存后重新导出。');
    const compressed = fflate.gzipSync(utf8, { level: 6 });
    const payload = encodeBase64(compressed).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (payload.length > 1800000) throw Error('原网页里的资源太大，超出 WPS 网页控件的长度限制。试着压缩图片后重新导出。');
    const url = offlineBundle ? localPlayer :
      global.FeixiangOffline?.player || new URL('./wps-player.html?v=1', location.href).href;
    return url + '#html-v1.' + payload;
  }

  async function wpsWorkbook() {
    const encoded = global.FeixiangOffline?.wpsData;
    if (encoded) return Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const response = await fetch('./wps-data.xlsx');
    if (!response.ok) throw Error('WPS 导出组件未能载入，请刷新后重试。');
    return new Uint8Array(await response.arrayBuffer());
  }

  async function wpsThumbnail(label) {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#F7F3E9';
    ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = '#203233';
    ctx.font = '600 50px "Microsoft YaHei", sans-serif';
    ctx.fillText(label, 64, 244, 832);
    ctx.font = '25px "Microsoft YaHei", sans-serif';
    ctx.fillText('请用 Windows 桌面版 WPS 放映互动页。', 64, 310, 832);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('无法生成互动页封面。');
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function emptyPresentation() {
    const Pptx = await runtime();
    const ppt = new Pptx();
    ppt.layout = 'LAYOUT_WIDE';
    ppt.addSlide();
    return fflate.unzipSync(new Uint8Array(await HTMLContent.browserPackage(ppt)));
  }

  async function packOfflineLesson(deck, name) {
    const error = '离线打包组件加载失败。请刷新网页再试。';
    const [launcher, license] = await Promise.all([
      fetchModule('./wps-offline-launcher.exe?v=1', error),
      fetchModule('../LICENSE-fflate.txt', error)
    ]);
    if (launcher[0] !== 0x4d || launcher[1] !== 0x5a) throw Error(error);
    const instructions = [
      '解压 ZIP，把所有文件放在同一个文件夹。',
      '双击「开始上课.exe」打开课件。在 Windows 桌面版 WPS 中按 F5 放映。',
      '如果 WPS 提示确认网页，请核对地址为本机 127.0.0.1:62316 后确认。',
      '正文可在 WPS 中编辑和加页。课件自己引用的外部资源仍需联网。'
    ].join('\r\n\r\n');
    return fflate.zipSync({
      [name + ' - WPS 离线互动.pptx']: deck,
      '开始上课.exe': launcher,
      '使用说明.txt': fflate.strToU8('\ufeff' + instructions + '\r\n'),
      'LICENSE-fflate.txt': license
    }, { level: 3 });
  }

  async function exportOriginalPpt(interactive, offlineBundle = false) {
    if (!source || editionRunning) return;
    const selected = source, selectedTitle = title;
    const diagnosis = get('html-diagnosis');
    exportButtons.forEach(button => { button.disabled = true; });
    editionRunning = true;
    diagnosis.textContent = '正在读取原课件版面并生成可编辑 PPT…';
    try {
      const url = interactive ? playerUrl(selected, offlineBundle) : null;
      let edition, editionError = '';
      try { edition = await exportEdition(selected); }
      catch (error) {
        if (!interactive) throw error;
        editionError = error.message;
      }
      if (source !== selected) return;
      const parts = edition ? finishEdition(edition.bytes, edition.links) : await emptyPresentation();
      if (interactive) {
        const [thumbnail, workbook] = await Promise.all([wpsThumbnail(selectedTitle), wpsWorkbook()]);
        PptxComposer.addWebSlide(parts, { url, thumbnail, workbook, keepBody: Boolean(edition) });
      }
      if (source !== selected) return;
      const deck = fflate.zipSync(parts, { level: 3 });
      if (offlineBundle) {
        const name = selectedTitle.replace(/[<>:"/\\|?*\x00-\x1f.]+/g, ' ').slice(0, 64).trim() || '课堂活动';
        diagnosis.textContent = '正在打包课件和离线播放器…';
        const bundle = await packOfflineLesson(deck, name);
        if (source !== selected) return;
        download(bundle, 'application/zip', name + ' - WPS 离线课件.zip');
        diagnosis.textContent = '已打包。解压后双击「开始上课.exe」，在 Windows 桌面版 WPS 按 F5。' +
          (edition ? '包内含原网页互动和 ' + edition.pages + ' 页可编辑正文。' : editionError);
        return;
      }
      const suffix = !interactive ? ' - 版式可编辑.pptx' : localWps ? ' - WPS 离线互动.pptx' : ' - WPS 原网页互动.pptx';
      download(deck, mime, selectedTitle + suffix);
      diagnosis.textContent = interactive
        ? edition ? '已导出原网页互动页和 ' + edition.pages + ' 页可编辑正文。' +
          (localWps ? '把 PPTX 拖到「开始上课」图标，再从第一页放映。' : '从第一页用 WPS 联网放映。')
          : '已导出原网页互动页。' + editionError
        : '已导出 ' + edition.pages + ' 页可编辑正文。';
    } catch (error) { if (source === selected) diagnosis.textContent = error.message; }
    finally { editionRunning = false; exportButtons.forEach(button => { button.disabled = !source; }); }
  }

  get('html-content-export').addEventListener('click', () => exportOriginalPpt(false));
  get('html-wps-export').addEventListener('click', () => exportOriginalPpt(true));
  offlineButton.addEventListener('click', () => exportOriginalPpt(true, true));
  get('html-download').addEventListener('click', () => {
    if (source) download(originalFile || source, 'text/html;charset=utf-8', originalFile?.name || title + '.html');
  });
  global.HTMLClassroom = { setSource };
})(globalThis);
