/* 워드(.docx) 채우기: zip 읽기·쓰기 + 모바일사원증 신청서 빈칸 채우기 (브라우저: window.docx / node: require) */
(function(root){
  const enc = new TextEncoder(), dec = new TextDecoder();
  const CRC = (() => { const t = new Uint32Array(256); for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u){ let c = 0xFFFFFFFF; for(let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  async function inflate(u){
    const s = new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // zip → [{ name, data }] (중앙 디렉터리 기준, 저장·deflate만)
  async function unzip(buf){
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let e = u.length - 22; while(e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if(e < 0) throw new Error('zip');
    const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
    const out = [];
    for(let i = 0; i < count; i++){
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
      const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nlen));
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      const raw = u.subarray(start, start + csize);
      out.push({ name, data: method === 0 ? raw.slice() : await inflate(raw) });
      p += 46 + nlen + xlen + clen;
    }
    return out;
  }
  // [{ name, data }] → zip (압축 없이 저장, 한글 파일 이름은 UTF-8 표시)
  function zip(files){
    const parts = [], cen = []; let off = 0;
    const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)), dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
    files.forEach(f => {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), name, data); cen.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    });
    const csize = cen.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = parts.concat(cen, [new Uint8Array(e.buffer)]), out = new Uint8Array(off + csize + 22);
    let p = 0; all.forEach(x => { out.set(x, p); p += x.length; });
    return out;
  }

  const xml = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // 직급: R&D는 주임연구원, 그 외 사원A
  const rankOf = dept => dept === 'R&D' ? '주임연구원' : dept ? '사원A' : '';
  // 010-1234-5678 꼴로 (아니면 '')
  function phoneOf(t){ const d = String(t || '').replace(/\D/g, ''); return /^01[016789]\d{7,8}$/.test(d) ? d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : ''; }
  // 서식 안의 {{칸}}을 값으로 (date: 'YYYY-MM-DD')
  function fillIdcard(docXml, p){
    const [y, m, d] = String(p.date || '').split('-');
    const v = { KNAME: p.name, ENAME: p.engName, PHONE: String(p.phone || '').replace(/-/g, ' – '), RANK: p.rank, Y: y || '', M: m ? +m : '', D: d ? +d : '', SIGN: p.name };
    return docXml.replace(/\{\{([A-Z]+)\}\}/g, (all, k) => k in v ? xml(v[k]) : all);
  }
  async function idcardDocx(template, p){
    const files = await unzip(template);
    const doc = files.find(f => f.name === 'word/document.xml');
    doc.data = enc.encode(fillIdcard(dec.decode(doc.data), p));
    return zip(files);
  }
  const api = { crc32, unzip, zip, fillIdcard, idcardDocx, rankOf, phoneOf };
  if(typeof module !== 'undefined' && module.exports) module.exports = api; else root.docx = api;
})(this);
