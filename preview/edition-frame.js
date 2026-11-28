(function () {
  'use strict';

  const channel = document.currentScript.dataset.channel;
  const WIDTH = 1440;
  const HEIGHT = 810;
  const numberedPages = '.slide, [data-slide], .lesson-scene, [data-scene]';
  const send = (type, detail) => parent.postMessage({ channel, type, ...detail }, '*');
  const rect = element => element.getBoundingClientRect();
  const usableColor = color => color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)';

  function background(element) {
    for (let node = element; node; node = node.parentElement) {
      const { backgroundColor } = getComputedStyle(node);
      if (usableColor(backgroundColor)) return backgroundColor;
    }
    return '#ffffff';
  }

  function preserveImageBlend(original, copy) {
    const style = getComputedStyle(original);
    if (style.mixBlendMode !== 'multiply' || !original.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = original.naturalWidth;
    canvas.height = original.naturalHeight;
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = background(original.parentElement);
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    drawing.globalCompositeOperation = 'multiply';
    drawing.globalAlpha = Number(style.opacity);
    drawing.drawImage(original, 0, 0);
    try {
      copy.removeAttribute('srcset');
      copy.src = canvas.toDataURL();
      copy.style.mixBlendMode = 'normal';
      copy.style.opacity = '1';
    } catch { /* The converter will use the image's original URL. */ }
  }

  function copyStyle(element, style) {
    for (const property of style) element.style.setProperty(property, style.getPropertyValue(property));
  }

  function preserveOrderedLists(original, copy) {
    const lists = Array.from(original.querySelectorAll('ol'));
    Array.from(copy.querySelectorAll('ol')).forEach((target, index) => {
      const list = lists[index];
      if (!rect(list).height || !list.children.length) return;
      const replacement = document.createElement('div');
      replacement.className = target.className;
      copyStyle(replacement, getComputedStyle(list));
      let counter = list.hasAttribute('start') ? list.start : list.reversed ? list.children.length : 1;
      Array.from(target.children).forEach((child, itemIndex) => {
        const originalItem = list.children[itemIndex];
        if (originalItem.tagName !== 'LI') { replacement.append(child); return; }
        if (originalItem.hasAttribute('value')) counter = originalItem.value;
        const item = document.createElement('div');
        const style = getComputedStyle(originalItem);
        copyStyle(item, style);
        if (style.display === 'list-item') item.style.display = 'block';
        const originalChildren = Array.from(originalItem.querySelectorAll('*'));
        child.querySelectorAll('*').forEach((element, index) => copyStyle(element, getComputedStyle(originalChildren[index])));
        if (Array.from(child.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
          const textBlock = document.createElement('div');
          textBlock.append(...child.childNodes);
          item.append(textBlock);
        } else item.append(...child.childNodes);
        const before = getComputedStyle(originalItem, '::before');
        const usesCounter = /counter\(/.test(before.content);
        if (usesCounter || ['decimal', 'decimal-leading-zero'].includes(style.listStyleType)) {
          const marker = document.createElement('span');
          const markerStyle = usesCounter ? before : getComputedStyle(originalItem, '::marker');
          copyStyle(marker, markerStyle);
          marker.style.content = 'normal';
          marker.textContent = String(counter).padStart(style.listStyleType === 'decimal-leading-zero' ? 2 : 1, '0') + '.';
          if (item.style.position === 'static') item.style.position = 'relative';
          if (marker.style.position !== 'absolute') {
            Object.assign(marker.style, { position: 'absolute', left: '-1.55em', top: '0' });
          }
          item.append(marker);
        }
        counter += list.reversed ? -1 : 1;
        replacement.append(item);
      });
      target.replaceWith(replacement);
    });
  }

  function freezePage(original) {
    const copy = original.cloneNode(true);
    copy.querySelectorAll('script').forEach(script => script.remove());
    const style = getComputedStyle(original);
    const bounds = rect(original);
    const width = bounds.width || WIDTH;
    const height = bounds.height || HEIGHT;
    Object.assign(copy.style, {
      position: 'absolute', inset: '0 auto auto 0', margin: '0', boxSizing: 'border-box',
      width: width + 'px', height: height + 'px', backgroundColor: background(original)
    });
    copy.hidden = false;
    if (style.display === 'none') copy.style.setProperty('display', 'block', 'important');
    const images = Array.from(original.querySelectorAll('img'));
    copy.querySelectorAll('img').forEach((image, index) => preserveImageBlend(images[index], image));
    preserveOrderedLists(original, copy);
    document.body.append(copy);
    return copy;
  }

  function originalControls(stage) {
    const bounds = rect(stage);
    const jumps = { 'show-next': 'nextslide', 'show-back': 'previousslide', 'show-directory': 'firstslide' };
    const controls = [];
    for (const button of stage.querySelectorAll('a[href], #show-next, #show-back, #show-directory, #play-original')) {
      const box = rect(button);
      if (!box.width || !box.height || getComputedStyle(button).visibility !== 'visible') continue;
      const url = button.id === 'play-original' ? stage.querySelector('#show-video')?.href : button.href;
      const jump = jumps[button.id];
      if (jump || /^https?:\/\//i.test(url)) {
        controls.push({ x: box.left - bounds.left, y: box.top - bounds.top, w: box.width, h: box.height, jump, url });
      }
    }
    return { width: bounds.width, height: bounds.height, controls };
  }

  function teachingSlides() {
    const deck = document.getElementById('classroom-show');
    const scenes = Array.from(deck?.querySelectorAll('[data-scene]') || []);
    const next = deck?.querySelector('#show-next');
    if (!next || !scenes.length || scenes.length > 60 ||
        !scenes.every((scene, index) => scene.dataset.scene === String(index))) return null;
    return { deck, scenes, next };
  }

  function originalOrder() {
    const lesson = teachingSlides();
    if (lesson) {
      const { deck, scenes, next } = lesson;
      return scenes.map((scene, index) => {
        if (scene.hidden || !rect(scene).height) throw Error('此课件的正文翻页未按预期运行。');
        const result = { stage: freezePage(deck), links: originalControls(deck) };
        if (index + 1 < scenes.length) next.click();
        return result;
      });
    }
    const pages = Array.from(document.querySelectorAll(numberedPages))
      .filter(page => !page.parentElement?.closest(numberedPages));
    if (pages.length > 60) throw Error('识别到超过 60 页，请分段导出。');
    if (pages.length) return pages.map(page => ({ stage: freezePage(page), links: originalControls(page) }));
    const main = document.querySelector('main') || document.body;
    if (!main || main.scrollHeight > HEIGHT * 1.1) throw Error('这份 HTML 没有可识别的分页，长页面需要先在原课件中分页。');
    if (main === document.body) {
      const stage = document.createElement('div');
      stage.append(...Array.from(main.children).filter(child => child.tagName !== 'SCRIPT').map(child => child.cloneNode(true)));
      Object.assign(stage.style, { width: WIDTH + 'px', height: HEIGHT + 'px', backgroundColor: background(main),
        position: 'absolute', inset: '0 auto auto 0' });
      document.body.append(stage);
      return [{ stage, links: originalControls(stage) }];
    }
    return [{ stage: freezePage(main), links: originalControls(main) }];
  }

  addEventListener('load', async () => {
    try {
      await document.fonts.ready;
      if (!window.domToPptx) throw Error('PPT 导出组件未能载入。');
      const pages = originalOrder();
      const blob = await domToPptx.exportToPptx(pages.map(page => page.stage), {
        skipDownload: true, autoEmbedFonts: false, overflowHandling: 'ignore', exportCanvas: true
      });
      send('edition', { bytes: await blob.arrayBuffer(), pages: pages.length, links: pages.map(page => page.links) });
    } catch (error) {
      send('edition-error', { text: error.message });
    }
  }, { once: true });
})();
