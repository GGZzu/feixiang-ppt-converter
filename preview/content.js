(function (global) {
  'use strict';

  function read(raw) {
    if (typeof raw !== 'string' || !/<(?:!doctype|html|body|main|section|div|h[1-6]|p|article|canvas|script)\b/i.test(raw)) return null;
    const template = document.createElement('template');
    template.innerHTML = raw;
    const fragment = template.content;
    const title = fragment.querySelector('title, h1')?.textContent.trim().slice(0, 100) || 'HTML 课堂活动';
    const external = fragment.querySelectorAll('script[src], link[rel="stylesheet"], img[src^="http"]').length;
    fragment.querySelectorAll('script, style, title, noscript, template, button, input, select, textarea, svg').forEach(node => node.remove());
    const pageSelector = '.slide, [data-slide], [data-scene], .lesson-scene';
    const explicitPages = Array.from(fragment.querySelectorAll(pageSelector));
    const sections = explicitPages.length ? explicitPages.filter(node => !node.parentElement?.closest(pageSelector))
      : Array.from(fragment.querySelectorAll('main > section, article'))
        .filter(node => !node.parentElement?.closest('main > section, article'));
    const pages = [];
    for (const section of sections.length ? sections : [fragment.querySelector('body') || fragment]) {
      const heading = section.querySelector('h1, h2, h3')?.textContent.trim().slice(0, 100) || title;
      const copy = section.cloneNode(true);
      copy.querySelector('h1, h2, h3')?.remove();
      copy.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
      copy.querySelectorAll('h2, h3, p, li, div, section').forEach(node => node.append('\n'));
      const text = copy.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
      if (!text && !section.querySelector('h1, h2, h3')) continue;
      const chunks = text.match(/[\s\S]{1,480}(?:\n|$)|[\s\S]{1,480}/gu) || [''];
      for (const body of chunks) pages.push({ title: heading, body: body.trim() });
    }
    if (!pages.length) return null;
    if (pages.length > 60) throw Error('内容超过 60 页，请分成几份 HTML 后导出。');
    return { kind: 'html-content', title, pages, external };
  }

  function draw(ppt, slide, page, index, count) {
    slide.background = { color: 'ECEDE8' };
    const text = (value, options) => slide.addText(value, {
      margin: 0, fontFace: 'Microsoft YaHei', color: '242620', breakLine: false, ...options
    });
    text(page.title, { x: 0.7, y: 0.55, w: 11.9, h: 0.85, fontSize: 29, bold: true, fit: 'shrink' });
    slide.addShape(ppt.ShapeType.line, { x: 0.7, y: 1.62, w: 11.9, h: 0, line: { color: 'AAADA2', width: 0.8 } });
    text(page.body, { x: 0.7, y: 1.95, w: 11.9, h: 4.6, fontSize: 22, fit: 'shrink', valign: 'top', paraSpaceAfterPt: 12 });
    text((index + 1) + ' / ' + count, { x: 11.6, y: 6.9, w: 1, h: 0.2, fontSize: 10, align: 'right', color: '55594F' });
  }

  async function exportPptx(content, Pptx, packageDeck) {
    const ppt = new Pptx();
    ppt.layout = 'LAYOUT_WIDE';
    ppt.title = content.title;
    ppt.subject = 'HTML 图文内容，文字与形状可编辑';
    content.pages.forEach((page, index) => draw(ppt, ppt.addSlide(), page, index, content.pages.length));
    if (packageDeck) return packageDeck(ppt, content.pages);
    return { bytes: await browserPackage(ppt),
      pages: content.pages.length, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  }

  async function browserPackage(ppt) {
    const bytes = await ppt.write({ outputType: 'arraybuffer' });
    const parts = global.fflate.unzipSync(new Uint8Array(bytes));
    const key = '[Content_Types].xml';
    const types = new TextDecoder().decode(parts[key]).replace(
      /<Override\b[^>]*\bPartName="(\/ppt\/slideMasters\/slideMaster\d+\.xml)"[^>]*\/>/g,
      (entry, file) => parts[file.slice(1)] ? entry : '');
    parts[key] = new TextEncoder().encode(types);
    return global.fflate.zipSync(parts, { level: 3 });
  }

  global.HTMLContent = { read, draw, exportPptx, browserPackage };
})(globalThis);
