function applyWpsPaintCompatibility() {
  'use strict';
  const namespace = 'http://www.w3.org/2000/svg';
  const paints = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color'];
  const selector = paints.map(name => '[' + name + '*="color-mix(" i]').join(',');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const palette = new Map();

  function split(value) {
    let level = 0;
    let start = 0;
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '(') level++;
      if (value[i] === ')') level--;
      if (value[i] === ',' && level === 0) {
        parts.push(value.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(value.slice(start).trim());
    return parts;
  }

  function channels(value, style, depth = 0) {
    if (!value || depth > 12) return null;
    const variable = /^var\((.*)\)$/i.exec(value);
    if (variable) {
      const [name, ...fallback] = split(variable[1]);
      return channels(style.getPropertyValue(name).trim() || fallback.join(','), style, depth + 1);
    }
    if (/^currentcolor$/i.test(value)) return channels(style.color, style, depth + 1);
    const mix = /^color-mix\(in\s+srgb\s*,(.*)\)$/i.exec(value);
    if (mix) {
      const colors = split(mix[1]);
      if (colors.length !== 2) return null;
      const stops = colors.map(stop => {
        const weight = /\s+([0-9.]+)%$/.exec(stop);
        return { color: channels(weight ? stop.slice(0, weight.index) : stop, style, depth + 1),
          weight: weight ? Number(weight[1]) : undefined };
      });
      const [a, b] = stops;
      const wa = a.weight ?? (b.weight === undefined ? 50 : 100 - b.weight);
      const wb = b.weight ?? 100 - wa;
      const weight = wa + wb;
      if (!a.color || !b.color || !weight || wa < 0 || wb < 0 || wa > 100 || wb > 100) return null;
      const adjustedA = a.color[3] * wa / weight;
      const adjustedB = b.color[3] * wb / weight;
      const alpha = adjustedA + adjustedB;
      return [0, 1, 2].map(i => alpha ? (a.color[i] * adjustedA + b.color[i] * adjustedB) / alpha : 0)
        .concat(alpha * Math.min(weight, 100) / 100);
    }
    if (palette.has(value)) return palette.get(value);
    if (!CSS.supports('color', value)) return null;
    ctx.fillStyle = value;
    const normalized = ctx.fillStyle;
    const rgb = /^#([0-9a-f]{6})$/i.exec(normalized);
    const rgba = /^rgba?\(([^)]+)\)$/.exec(normalized);
    let color;
    if (rgb) color = [0, 2, 4].map(i => parseInt(rgb[1].slice(i, i + 2), 16)).concat(1);
    else if (rgba) {
      color = rgba[1].split(',').map(Number);
      if (color.length === 3) color.push(1);
    } else {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      color = [r, g, b, a / 255];
    }
    palette.set(value, color);
    return color;
  }

  function fix(node) {
    if (node.namespaceURI !== namespace) return;
    for (const name of paints) {
      const original = node.getAttribute(name);
      if (!original || !/^color-mix\(/i.test(original.trim())) continue;
      const color = channels(original.trim(), getComputedStyle(node));
      if (color) {
        const [r, g, b, a] = color.map(value => Math.round(value * 10000) / 10000);
        node.setAttribute(name, 'rgba(' + [r, g, b, a].join(',') + ')');
      }
    }
  }

  function inspect(node) {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches(selector)) fix(node);
    node.querySelectorAll(selector).forEach(fix);
  }

  const sizedImages = new WeakSet();

  function restoreImageHeight(img) {
    if (!(img instanceof HTMLImageElement) || !img.naturalWidth || sizedImages.has(img)) return;
    const frame = img.parentElement;
    const button = frame?.parentElement;
    if (button?.localName !== 'button' || !frame.clientWidth || frame.clientHeight ||
        getComputedStyle(img).position !== 'absolute' || getComputedStyle(button).display !== 'grid') return;
    // Chromium 104 can give an absolute image's grid cell inside a button zero height.
    function sizeFrame() {
      const top = frame.getBoundingClientRect().top;
      const labels = Array.from(button.children).filter(node => node !== frame && node.getBoundingClientRect().top > top);
      const nextRow = Math.min(...labels.map(node => node.getBoundingClientRect().top));
      const gap = parseFloat(getComputedStyle(button).rowGap) || 0;
      if (Number.isFinite(nextRow) && nextRow - top > gap) frame.style.height = Math.floor(nextRow - top - gap) + 'px';
    }
    sizedImages.add(img);
    sizeFrame();
    const observer = new ResizeObserver(sizeFrame);
    observer.observe(button);
  }

  // Observe generated game pieces as well as SVG already present in the document.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') fix(record.target);
      else record.addedNodes.forEach(inspect);
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: paints });
  addEventListener('load', event => restoreImageHeight(event.target), true);
  addEventListener('DOMContentLoaded', () => {
    inspect(document.documentElement);
    for (const img of document.images) if (img.complete) restoreImageHeight(img);
  }, { once: true });
}
