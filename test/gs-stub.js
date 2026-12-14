// Apps Script 전역을 메모리로 흉내 내고 Code.gs를 불러온다.
const fs = require('fs'), vm = require('vm'), path = require('path');
function makeSheet(name){
  const sh = { name, data: [], fmt: {} };
  const ensure = (r, c) => { while (sh.data.length < r) sh.data.push([]); const row = sh.data[r-1]; while (row.length < c) row.push(''); };
  sh.getLastRow = () => sh.data.length;
  sh.getLastColumn = () => sh.data.reduce((m, r) => Math.max(m, r.length), 0);
  sh.getDataRange = () => ({ getValues: () => sh.data.map(r => r.slice()) });
  sh.appendRow = row => { sh.data.push(row.map(v => (typeof v === 'string' && /^\d+$/.test(v) && !sh.fmt.text) ? Number(v) : v)); };
  sh.setFrozenRows = () => sh;
  sh.getRange = (r, c, nr = 1, nc = 1) => ({
    setValues(vals){ vals.forEach((row, i) => row.forEach((v, j) => { ensure(r+i, c+j);
      const isText = (sh.fmt[c+j] === '@') || (typeof v === 'string' && v.startsWith("'"));
      let val = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
      if (!isText && typeof val === 'string' && /^\d+$/.test(val)) val = Number(val);   // 시트처럼 숫자로 바꿈
      sh.data[r+i-1][c+j-1] = val; })); return this; },
    setValue(v){ return this.setValues([[v]]); },
    getValues(){ return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((sh.data[r+i-1] || [])[c+j-1] ?? ''))); },
    clearContent(){ for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++){ ensure(r+i, c+j); sh.data[r+i-1][c+j-1] = ''; } return this; },
    setNumberFormat(f){ for (let j = 0; j < nc; j++) sh.fmt[c+j] = f; return this; }
  });
  sh.deleteRows = (r, n) => { sh.data.splice(r-1, n); };
  return sh;
}
function load(opts = {}){
  const sheets = {};
  const ss = { getId: () => 'S', getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)), getUrl: () => 'https://sheet' };
  const files = {}, fetches = []; let fid = 0;
  const props = Object.assign({ ADMIN_PIN: '13572468', SHEET_ID: 'S', FOLDER_ID: 'F' }, opts.props);
  Object.keys(props).forEach(k => { if (props[k] === null) delete props[k]; });
  const cache = {}; let now = opts.now || Date.now();
  const ctx = {
    console,
    SpreadsheetApp: { openById: () => ss, create: () => ss },
    DriveApp: {
      getFolderById: () => ({ createFile(blob){ const id = 'f' + (++fid); files[id] = { name: blob.name, trashed: false, size: blob.bytes.length };
        return { getId: () => id, getUrl: () => 'https://drive/' + id, getName: () => blob.name }; } }),
      getFileById: id => { if(!files[id]) throw new Error('no file'); return { setTrashed(t){ files[id].trashed = t; }, getId: () => id, getName: () => files[id].name,
        getUrl: () => 'https://drive/' + id, getSize: () => files[id].size, getParents: () => { const p = [files[id].parent || 'F']; return { hasNext: () => p.length > 0, next: () => ({ getId: () => p.shift() }) }; } }; },
      createFolder: () => ({ getId: () => 'F' })
    },
    ScriptApp: { getOAuthToken: () => 'T' },
    UrlFetchApp: { fetch: (url, o) => { fetches.push({ url, o }); return { getResponseCode: () => 200, getAllHeaders: () => ({ Location: 'https://upload/session1' }) }; } },
    Utilities: { getUuid: () => 'tok' + Math.random().toString(36).slice(2), base64Decode: s => Buffer.from(s, 'base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }) },
    CacheService: { getScriptCache: () => ({ get: k => (cache[k] && cache[k].exp > now) ? cache[k].v : null,
      put: (k, v, ttl) => { cache[k] = { v: String(v), exp: now + (ttl || 600) * 1000 }; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock(){ if (opts.lockBusy) throw new Error('Lock timeout'); }, releaseLock(){} }) },
    ContentService: { createTextOutput: s => ({ s, setMimeType(){ return this; } }), MimeType: { JSON: 'json' } },
    Date: class extends Date { constructor(...a){ a.length ? super(...a) : super(now); } static now(){ return now; } }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  const post = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).s);
  const get = () => JSON.parse(ctx.doGet({}).s);
  // 브라우저가 드라이브에 직접 올린 것처럼 파일을 만든다
  const directUpload = (name, size = 10, parent = 'F') => { const id = 'd' + (++fid); files[id] = { name, trashed: false, size, parent }; return id; };
  return { ctx, post, get, sheets, files, props, fetches, directUpload, advance: ms => { now += ms; } };
}
module.exports = { load };
