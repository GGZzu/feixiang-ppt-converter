(function () {
  'use strict';
  const status = document.getElementById('status');
  const lesson = document.getElementById('lesson');
  const prefix = '#html-v1.';
  const limit = 8 * 1024 * 1024;
  function play() {
    status.hidden = false;
    lesson.hidden = true;
    lesson.removeAttribute('srcdoc');
    try {
      const fragment = location.hash;
      if (!fragment.startsWith(prefix)) throw Error('请从 WPS 的互动课件页打开。');
      const encoded = fragment.slice(prefix.length);
      if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length > Math.ceil(limit * 4 / 3)) {
        throw Error('课件数据不完整，请重新导出。');
      }
      const compressed = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
      if (compressed.length < 18) throw Error('课件数据不完整，请重新导出。');
      const size = new DataView(compressed.buffer).getUint32(compressed.length - 4, true);
      if (!size || size > limit) throw Error('课件超出可播放的大小。');
      const buffer = fflate.gunzipSync(compressed, { out: new Uint8Array(size) });
      const html = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      const documentCopy = new DOMParser().parseFromString(html, 'text/html');
      const script = documentCopy.createElement('script');
      script.textContent = '(' + applyWpsPaintCompatibility.toString() + ')();';
      documentCopy.head.prepend(script);
      const doctype = documentCopy.doctype ? new XMLSerializer().serializeToString(documentCopy.doctype) : '';
      lesson.srcdoc = doctype + documentCopy.documentElement.outerHTML;
      lesson.hidden = false;
      status.hidden = true;
    } catch (error) {
      status.textContent = error.message;
    }
  }
  addEventListener('hashchange', play);
  play();
})();
