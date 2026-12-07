/*
  OVS 28기 입문교육 안내·회신 저장소 (Google Apps Script)

  처음 한 번: 편집기에서 setup 실행 → 권한 승인. 시트·드라이브 폴더를 만들고 관리자 PIN을 정해 로그에 보여 줍니다.
  배포: [배포] → [새 배포] → 웹 앱 / 실행 사용자: 나 / 액세스: 모든 사용자
  코드 수정 후: [배포] → [배포 관리] → 연필 → 버전 "새 버전" → 배포 (URL 유지)

  관리자 PIN·시트 ID·폴더 ID는 '프로젝트 설정 → 스크립트 속성'(ADMIN_PIN, SHEET_ID, FOLDER_ID)에만 둡니다.
  이 파일은 공개 저장소에 사본이 올라가므로 여기에 개인정보·PIN을 쓰지 않습니다.

  탭: 설정[항목,값] / 명단[이름,뒤4자리] / 회신[이름,참석,사유,시도,시군구,동,파일ID,파일URL,파일명,제출시각,배치] / 좌표[키,lat,lng]
*/

const TABS = {
  '설정': ['항목', '값'],
  '명단': ['이름', '뒤4자리'],
  '회신': ['이름', '참석', '사유', '시도', '시군구', '동', '파일ID', '파일URL', '파일명', '제출시각', '배치'],
  '좌표': ['키', 'lat', 'lng']
};
const C = { name: 0, attend: 1, reason: 2, sido: 3, sigungu: 4, dong: 5, fileId: 6, fileUrl: 7, fileName: 8, at: 9, placement: 10 };
// 대상자에게 보여 주는 설정: 회신 마감일, 단체 카톡방, 연수원 이름·주소, 본사 주소, 모임 안내
const CONFIG_KEYS = ['deadline', 'kakaoUrl', 'campusName', 'campusAddr', 'hqAddr', 'notice'];
const MAX_BYTES = 10 * 1024 * 1024;
const FAIL_LIMIT = 5, LOCK_SEC = 600, TOKEN_SEC = 6 * 3600;

function doGet(){
  try { return out_({ ok: true, config: config_() }); }
  catch(err){ return out_({ ok: false, error: String(err) }); }
}

function doPost(e){
  let b;
  try { b = JSON.parse((e.postData && e.postData.contents) || '{}'); }
  catch(err){ return out_({ ok: false, error: 'bad_json' }); }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return out_(route_(b)); }
  catch(err){ return out_({ ok: false, error: String(err) }); }
  finally { lock.releaseLock(); }
}

function route_(b){
  switch(b.action){
    case 'login':  return login_(b);
    case 'mine':   { const n = who_(b.token); return n ? { ok: true, me: me_(n), config: config_() } : { ok: false, error: 'auth' }; }
    case 'submit': return submit_(b);
  }
  if(String(b.pin || '') !== String(prop_('ADMIN_PIN'))) return { ok: false, error: 'pin' };
  switch(b.action){
    case 'adminLogin':   return { ok: true, config: config_() };
    case 'saveRoster':   return saveRoster_(b.rows);
    case 'list':         return list_();
    case 'setConfig':
      CONFIG_KEYS.forEach(k => { if(b[k] !== undefined) setSetting_(k, String(b[k] || '').slice(0, k === 'deadline' ? 10 : 300)); });
      return { ok: true, config: config_() };
    case 'setPlacement': {
      const r = replyRow_(String(b.name || '').trim(), true);
      if(!r) return { ok: false, error: 'unknown' };
      sheet_('회신').getRange(r, C.placement + 1).setValue(safe_(String(b.placement || '').slice(0, 60)));
      return { ok: true };
    }
    case 'saveCoord': {
      const key = String(b.key || '').slice(0, 80), lat = Number(b.lat), lng = Number(b.lng);
      if(!key || !isFinite(lat) || !isFinite(lng)) return { ok: false, error: 'coord' };
      const sh = sheet_('좌표'), rows = sh.getDataRange().getValues();
      let r = rows.findIndex((x, i) => i > 0 && x[0] === key) + 1;
      if(r < 1) r = rows.length + 1;
      sh.getRange(r, 1, 1, 3).setValues([[safe_(key), lat, lng]]);
      return { ok: true };
    }
  }
  return { ok: false, error: 'unknown_action' };
}

/* ---------- 대상자 ---------- */
function login_(b){
  const name = String(b.name || '').trim(), pin = String(b.pin || '').trim();
  const cache = CacheService.getScriptCache(), fk = 'fail:' + name;
  const fails = parseInt(cache.get(fk) || '0', 10);
  if(fails >= FAIL_LIMIT) return { ok: false, error: 'locked' };
  const person = roster_().find(p => p.name === name);
  if(!person || person.pin4 !== pin){
    if(name) cache.put(fk, String(fails + 1), LOCK_SEC);
    return { ok: false, error: fails + 1 >= FAIL_LIMIT ? 'locked' : 'wrong' };
  }
  cache.remove(fk);
  const token = Utilities.getUuid();
  cache.put('tok:' + token, name, TOKEN_SEC);
  return { ok: true, token: token, me: me_(name), config: config_() };
}

function who_(token){
  if(!token) return null;
  const name = CacheService.getScriptCache().get('tok:' + token);
  return name && roster_().some(p => p.name === name) ? name : null;
}

function submit_(b){
  const name = who_(b.token);
  if(!name) return { ok: false, error: 'auth' };
  if(deadlinePassed_()) return { ok: false, error: 'deadline_passed' };
  const attend = b.attend === 'Y' || b.attend === 'N' ? b.attend : '';
  if(!attend) return { ok: false, error: 'need_attend' };
  const reason = String(b.reason || '').trim().slice(0, 300);
  const h = b.home || {};
  const home = { sido: String(h.sido || '').slice(0, 20), sigungu: String(h.sigungu || '').slice(0, 30), dong: String(h.dong || '').slice(0, 30) };
  const prev = me_(name);
  if(attend === 'N' && !reason) return { ok: false, error: 'need_reason' };
  if(attend === 'Y' && !home.dong) return { ok: false, error: 'need_home' };
  if(attend === 'Y' && !b.file && !prev.fileName) return { ok: false, error: 'need_file' };

  const r = replyRow_(name, false);
  const sh = sheet_('회신');
  const cur = sh.getDataRange().getValues()[r - 1] || [];
  let fileId = cur[C.fileId] || '', fileUrl = cur[C.fileUrl] || '', fileName = cur[C.fileName] || '';
  if(b.file){
    const bytes = Utilities.base64Decode(String(b.file.b64 || ''));
    if(bytes.length > MAX_BYTES) return { ok: false, error: 'too_big' };
    if(!bytes.length) return { ok: false, error: 'empty_file' };
    const ext = (String(b.file.name || '').match(/\.([A-Za-z0-9]{1,6})$/) || [, 'bin'])[1].toLowerCase();
    const f = DriveApp.getFolderById(prop_('FOLDER_ID')).createFile(Utilities.newBlob(bytes, String(b.file.mime || 'application/octet-stream'), '28기_자기소개_' + name + '.' + ext));
    if(fileId){ try { DriveApp.getFileById(fileId).setTrashed(true); } catch(err){} }
    fileId = f.getId(); fileUrl = f.getUrl(); fileName = f.getName();
  }
  sh.getRange(r, 1, 1, 10).setValues([[safe_(name), attend, safe_(reason), safe_(home.sido), safe_(home.sigungu), safe_(home.dong), fileId, fileUrl, safe_(fileName), stamp_()]]);
  return { ok: true, me: me_(name) };
}

function me_(name){
  const rows = sheet_('회신').getDataRange().getValues();
  const x = rows.find((row, i) => i > 0 && row[C.name] === name);
  if(!x) return { name: name, attend: '', reason: '', home: null, fileName: '', submittedAt: '' };
  return { name: name, attend: x[C.attend] || '', reason: x[C.reason] || '',
           home: x[C.dong] ? { sido: x[C.sido], sigungu: x[C.sigungu], dong: x[C.dong] } : null,
           fileName: x[C.fileName] || '', submittedAt: String(x[C.at] || '') };
}

/* ---------- 관리자 ---------- */
function saveRoster_(rows){
  const list = (Array.isArray(rows) ? rows : []).slice(0, 100)
    .map(p => ({ name: String(p.name || '').trim(), pin4: String(p.pin4 || '').replace(/\D/g, '') }));
  const names = list.map(p => p.name);
  if(list.some(p => !p.name || p.pin4.length !== 4) || new Set(names).size !== names.length) return { ok: false, error: 'roster' };
  const sh = sheet_('명단'), last = sh.getLastRow();
  if(last > 1) sh.getRange(2, 1, last - 1, 2).clearContent();
  sh.getRange(2, 2, Math.max(list.length, 1), 1).setNumberFormat('@');      // 0으로 시작하는 번호 보존
  if(list.length) sh.getRange(2, 1, list.length, 2).setValues(list.map(p => [safe_(p.name), p.pin4]));
  return list_();
}

function list_(){
  const replies = sheet_('회신').getDataRange().getValues();
  const rows = roster_().map(p => {
    const x = replies.find((row, i) => i > 0 && row[C.name] === p.name) || [];
    return { name: p.name, attend: x[C.attend] || '', reason: x[C.reason] || '',
             home: x[C.dong] ? { sido: x[C.sido], sigungu: x[C.sigungu], dong: x[C.dong] } : null,
             fileName: x[C.fileName] || '', fileUrl: x[C.fileUrl] || '', submittedAt: String(x[C.at] || ''), placement: x[C.placement] || '' };
  });
  const coords = {};
  sheet_('좌표').getDataRange().getValues().forEach((x, i) => { if(i > 0 && x[0]) coords[x[0]] = { lat: Number(x[1]), lng: Number(x[2]) }; });
  return { ok: true, rows: rows, coords: coords, config: config_(), sheetUrl: book_().getUrl() };
}

/* ---------- 공통 ---------- */
function roster_(){
  return sheet_('명단').getDataRange().getValues().slice(1)
    .filter(x => String(x[0]).trim())
    .map(x => ({ name: String(x[0]).trim(), pin4: ('0000' + String(x[1]).replace(/\D/g, '')).slice(-4) }));
}
function replyRow_(name, mustExist){
  const rows = sheet_('회신').getDataRange().getValues();
  const i = rows.findIndex((x, k) => k > 0 && x[C.name] === name);
  if(i > 0) return i + 1;
  if(mustExist && !roster_().some(p => p.name === name)) return 0;
  const r = Math.max(rows.length, 1) + 1;
  sheet_('회신').getRange(r, 1).setValue(safe_(name));
  return r;
}
function config_(){
  const s = {};
  sheet_('설정').getDataRange().getValues().forEach((x, i) => { if(i > 0) s[x[0]] = String(x[1] || ''); });
  const o = {};
  CONFIG_KEYS.forEach(k => { o[k] = s[k] || ''; });
  return o;
}
function setSetting_(k, v){
  const sh = sheet_('설정'), rows = sh.getDataRange().getValues();
  let r = rows.findIndex((x, i) => i > 0 && x[0] === k) + 1;
  if(r < 1) r = rows.length + 1;
  sh.getRange(r, 1, 1, 2).setValues([[k, "'" + v]]);
}
function deadlinePassed_(){
  const d = config_().deadline;
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date() > new Date(d + 'T23:59:59+09:00');
}
function stamp_(){
  const d = new Date(Date.now() + 9 * 3600 * 1000);   // KST
  return "'" + d.toISOString().slice(0, 16).replace('T', ' ');   // ' = 시트가 날짜로 바꾸지 않게
}
function prop_(k){ return PropertiesService.getScriptProperties().getProperty(k); }
function book_(){ return SpreadsheetApp.openById(prop_('SHEET_ID')); }
function sheet_(name){
  const ss = book_();
  let sh = ss.getSheetByName(name);
  if(!sh){
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]);
    sh.setFrozenRows(1);
  }
  return sh;
}
// 수식으로 읽히지 않게 (= + - @ 로 시작하는 값 앞에 ')
function safe_(v){ v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* 처음 한 번 편집기에서 실행: 시트·폴더 생성, 관리자 PIN 지정 */
function setup(){
  const p = PropertiesService.getScriptProperties();
  if(!p.getProperty('SHEET_ID')) p.setProperty('SHEET_ID', SpreadsheetApp.create('OVS28기 회신 저장소').getId());
  if(!p.getProperty('FOLDER_ID')) p.setProperty('FOLDER_ID', DriveApp.createFolder('OVS28기 자기소개 파일').getId());
  if(!p.getProperty('ADMIN_PIN')) p.setProperty('ADMIN_PIN', String(Math.floor(1000 + Math.random() * 9000)));
  Object.keys(TABS).forEach(sheet_);
  console.log('관리자 PIN: ' + p.getProperty('ADMIN_PIN') + ' / 시트: ' + book_().getUrl());
}
