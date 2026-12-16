/* Word (.docx) をブラウザの中で開くための部品です (本人 12/16「ブラウザで開いてくれ」)。
   表示は lib/docx-preview (Apache-2.0)、ZIP を開くのは lib/jszip (MIT) が受け持ちます。
   ここでは、その前に行の高さを Word と同じに直します。
   日本語の Word には「行グリッド」(1ページの行数を決める設定) があり、Word は行の高さをその幅にそろえます。
   docx-preview も Slack の変換もこれを見ないので、「行間0.5行」の段落がくっついていました */
(function(){
  const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const kid = function(el, name){
    if (!el) return null;
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.namespaceURI === NS && c.localName === name) return c;
    return null;
  };
  const at = function(el, name){ return el ? el.getAttributeNS(NS, name) : null; };
  const off = function(el){ const v = at(el, 'val'); return v === '0' || v === 'false' || v === 'off'; };

  function fixLines(docXml, styXml, setXml){
    const doc = new DOMParser().parseFromString(docXml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return docXml;
    const grids = doc.getElementsByTagNameNS(NS, 'docGrid');
    const grid = grids[grids.length - 1];
    const pitch = grid && /^lines/.test(at(grid, 'type') || '') ? parseInt(at(grid, 'linePitch'), 10) : 0;
    if (!pitch) return docXml;

    const styles = {};
    let defPara = null;
    let base = {sz: 20};
    if (styXml){
      const sd = new DOMParser().parseFromString(styXml, 'application/xml');
      const rd = sd.getElementsByTagNameNS(NS, 'rPrDefault')[0];
      const ds = kid(kid(rd, 'rPr'), 'sz');
      if (ds) base.sz = parseInt(at(ds, 'val'), 10) || 20;
      Array.prototype.forEach.call(sd.getElementsByTagNameNS(NS, 'style'), function(s){
        styles[at(s, 'styleId')] = s;
        if (at(s, 'type') === 'paragraph' && /^(1|true|on)$/.test(at(s, 'default') || '')) defPara = at(s, 'styleId');
      });
    }
    /* 表の中の行もグリッドにそろえるのは、その設定 (adjustLineHeightInTable) がある文書だけです */
    const inTable = /<w:adjustLineHeightInTable(?![^>]*w:val="(?:0|false|off)")/.test(setXml || '');
    const cache = {};
    function styleOf(id, depth){
      if (!id || !styles[id] || depth > 12) return {sz: base.sz};
      if (cache[id]) return cache[id];
      const s = styles[id];
      const o = Object.assign({}, styleOf(at(kid(s, 'basedOn'), 'val'), (depth || 0) + 1));
      read(kid(s, 'pPr'), o);
      const z = kid(kid(s, 'rPr'), 'sz');
      if (z) o.sz = parseInt(at(z, 'val'), 10) || o.sz;
      return (cache[id] = o);
    }
    function read(pPr, o){
      const sp = kid(pPr, 'spacing');
      if (sp && at(sp, 'line')){ o.line = parseInt(at(sp, 'line'), 10); o.rule = at(sp, 'lineRule') || 'auto'; }
      const sn = kid(pPr, 'snapToGrid');
      if (sn) o.snap = !off(sn);
    }
    Array.prototype.forEach.call(doc.getElementsByTagNameNS(NS, 'p'), function(p){
      if (!inTable){ for (let q = p.parentNode; q; q = q.parentNode) if (q.localName === 'tc') return; }
      let pPr = kid(p, 'pPr');
      const o = Object.assign({}, styleOf(at(kid(pPr, 'pStyle'), 'val') || defPara, 0));
      read(pPr, o);
      if (o.snap === false || o.rule === 'exact') return;
      /* 段落の中で一番大きい字から、何行ぶんの高さが要るかを決めます */
      let sz = 0;
      let runs = 0;
      Array.prototype.forEach.call(p.getElementsByTagNameNS(NS, 'r'), function(r){
        runs++;
        const z = kid(kid(r, 'rPr'), 'sz');
        sz = Math.max(sz, z ? parseInt(at(z, 'val'), 10) || 0 : o.sz);
      });
      if (!runs){ const z = kid(kid(pPr, 'rPr'), 'sz'); sz = z ? parseInt(at(z, 'val'), 10) || o.sz : o.sz; }
      const one = pitch * Math.max(1, Math.ceil(sz * 10 / pitch - 0.01));
      let h = one;
      if (o.rule === 'auto' && o.line > 240) h = Math.round(one * o.line / 240);
      if (o.rule === 'atLeast') h = Math.max(one, o.line);
      if (!pPr){ pPr = doc.createElementNS(NS, 'w:pPr'); p.insertBefore(pPr, p.firstChild); }
      let sp = kid(pPr, 'spacing');
      if (!sp){ sp = doc.createElementNS(NS, 'w:spacing'); pPr.appendChild(sp); }
      sp.setAttributeNS(NS, 'w:line', String(h));
      sp.setAttributeNS(NS, 'w:lineRule', 'exact');
    });
    return new XMLSerializer().serializeToString(doc);
  }

  /* buf (ArrayBuffer か Uint8Array) の Word を、win の画面に出します */
  window.wordView = async function(buf, win, name){
    const zip = await JSZip.loadAsync(buf);
    const f = zip.file('word/document.xml');
    if (!f) throw new Error('Word の中身を読めませんでした');
    const sty = zip.file('word/styles.xml');
    const set = zip.file('word/settings.xml');
    zip.file('word/document.xml', fixLines(await f.async('string'), sty ? await sty.async('string') : '', set ? await set.async('string') : ''));
    const data = await zip.generateAsync({type: 'uint8array'});
    const d = win.document;
    d.title = name || 'Word';
    const body = d.createElement('div');
    const css = d.createElement('div');
    await docx.renderAsync(data, body, css, {className: 'docx', inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, useBase64URL: true, experimental: true, renderAltChunks: false});
    if (!body.textContent.trim() && !body.querySelector('img')) throw new Error('Word の中身を出せませんでした');
    /* ページの区切りは Word と同じにならないので、数字だけのページ番号は出しません */
    body.querySelectorAll('footer,header').forEach(function(f){ if (/^[\s0-9０-９\-－‐/]*$/.test(f.textContent) && !f.querySelector('img,svg')) f.textContent = ''; });
    /* 中に埋め込まれた別の画面やプログラムは動かさず、リンクは普通のサイトとメールだけにします */
    body.querySelectorAll('script,iframe,object,embed').forEach(function(x){ x.remove(); });
    body.querySelectorAll('a[href]').forEach(function(a){
      const h = a.getAttribute('href') || '';
      if (/^(https?:|mailto:)/i.test(h)){ a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      else if (h.charAt(0) !== '#') a.removeAttribute('href');
    });
    const st = d.createElement('style');
    st.textContent = 'html,body{margin:0;background:#808080;}.docx-wrapper section.docx table{float:none !important;}.docx-wrapper{padding:16px 8px !important;}' +
      '@media print{html,body{background:#fff;}.docx-wrapper{padding:0 !important;background:#fff !important;}.docx-wrapper>section.docx{box-shadow:none !important;margin:0 !important;}}';
    d.head.appendChild(css);
    d.head.appendChild(st);
    d.body.textContent = '';
    d.body.appendChild(body);
    /* 段落そのものの字はブラウザの標準の大きさなので、小さい字の行まで高くなります。中の一番大きい字に合わせます */
    body.querySelectorAll('p').forEach(function(p){
      let fam = '';
      let px = 0;
      p.querySelectorAll('span').forEach(function(e){
        if (!e.textContent.trim()) return;
        const c = win.getComputedStyle(e);
        const v = parseFloat(c.fontSize) || 0;
        if (v > px){ px = v; fam = c.fontFamily; }
      });
      if (px){ p.style.fontSize = px + 'px'; p.style.fontFamily = fam; }
    });
  };
})();
