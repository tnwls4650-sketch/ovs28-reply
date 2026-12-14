/*
  OVS 28기 입문교육 안내·회신 저장소 (Google Apps Script)

  처음 한 번: 편집기에서 setup 실행 → 권한 승인. 시트·드라이브 폴더를 만들고 관리자 PIN을 정해 로그에 보여 줍니다.
  배포: [배포] → [새 배포] → 웹 앱 / 실행 사용자: 나 / 액세스: 모든 사용자
  코드 수정 후: [배포] → [배포 관리] → 연필 → 버전 "새 버전" → 배포 (URL 유지)

  관리자 PIN·시트 ID·폴더 ID는 '프로젝트 설정 → 스크립트 속성'(ADMIN_PIN, SHEET_ID, FOLDER_ID)에만 둡니다.
  이 파일은 공개 저장소에 사본이 올라가므로 여기에 개인정보·PIN을 쓰지 않습니다.

  탭: 설정[항목,값] / 명단[이름,뒤4자리,소속] / 회신[이름,참석,사유,시도,시군구,동,파일ID,파일URL,파일명,제출시각,배치,사유서ID,사유서URL,사유서명,숙소,숙소일자] / 좌표[키,lat,lng]
  회신 뒤쪽 칸(모바일사원증): 신청서ID,신청서URL,신청서명,사진ID,사진URL,사진명,사원증제출시각
  참석: Y 참석 / P 부분 불참 / N 전체 불참. 부분·전체 불참은 불참사유서 파일 필수(사유 칸은 없음, 예전 값만 보존).
  사전제출 한 번에: 참석·거주지·숙소·자기소개 + 모바일사원증 신청서·사진(jpg) 모두 필수 (모든 참석 유형).
*/

const TABS = {
  '설정': ['항목', '값'],
  '명단': ['이름', '뒤4자리', '소속'],
  '회신': ['이름', '참석', '사유', '시도', '시군구', '동', '파일ID', '파일URL', '파일명', '제출시각', '배치', '사유서ID', '사유서URL', '사유서명', '숙소', '숙소일자', '신청서ID', '신청서URL', '신청서명', '사진ID', '사진URL', '사진명', '사원증제출시각'],
  '좌표': ['키', 'lat', 'lng']
};
const C = { name: 0, attend: 1, reason: 2, sido: 3, sigungu: 4, dong: 5, fileId: 6, fileUrl: 7, fileName: 8, at: 9, placement: 10, absId: 11, absUrl: 12, absName: 13, lodge: 14, lodgeDays: 15, formId: 16, formUrl: 17, formName: 18, photoId: 19, photoUrl: 20, photoName: 21, idAt: 22 };
const ATTEND = ['Y', 'P', 'N'];
const DEPTS = ['R&D', '일반관리', 'ENG'];               // 소속 (빈칸 = 미지정)
const LODGE_DAYS = ['12/20', '12/23', '12/27', '12/28'];   // 숙소 지원 가능한 밤
const UPLOADS = { file: '28기_자기소개_', absence: '28기_불참사유서_', idform: '28기_사원증신청서_', photo: '26신입사원_' };   // 모바일사원증: 작성한 신청서 + 사진(jpg)
// 대상자에게 보여 주는 설정: 회신 마감일, 단체 카톡방, 연수원 이름·주소, 본사 주소, 모임 안내
const CONFIG_KEYS = ['deadline', 'kakaoUrl', 'campusName', 'campusAddr', 'hqAddr', 'notice'];
const MAX_BYTES = 35 * 1024 * 1024;   // 앱 자체 제한 없음. 구글 서버 한계(요청 50MB, base64로 약 1.33배)에 맞춘 안전선
// 파일은 브라우저 → 구글 드라이브로 직접 올림(빠름). 이 사이트 주소에서 온 업로드만 받도록 세션에 표시.
const UPLOAD_ORIGIN = 'https://tnwls4650-sketch.github.io';
const FAIL_LIMIT = 5, LOCK_SEC = 600, TOKEN_SEC = 6 * 3600;
const GLOBAL_FAIL_LIMIT = 30, GLOBAL_LOCK_SEC = 3600;     // 이름 상관없이 1시간에 30번 틀리면 전체 잠금
const ADMIN_FAIL_LIMIT = 5, ADMIN_LOCK_SEC = 1800;        // 관리자 PIN 5번 틀리면 30분 잠금

function doGet(){
  try { return out_({ ok: true }); }   // 설정은 로그인한 사람에게만
  catch(err){ return out_({ ok: false, error: String(err) }); }
}

function doPost(e){
  let b;
  try { b = JSON.parse((e.postData && e.postData.contents) || '{}'); }
  catch(err){ return out_({ ok: false, error: 'bad_json' }); }
  // 직접 업로드 주소 발급 (시트를 건드리지 않으므로 잠금 없이)
  if(b.action === 'uploadUrl'){
    try { return out_(uploadUrl_(b)); }
    catch(err){ return out_({ ok: false, error: 'upload_init' }); }
  }
  // 파일을 고르자마자 미리 올렸다가 제출 전에 다른 파일로 바꾼 경우, 앞서 올린 파일을 휴지통으로
  if(b.action === 'dropUpload'){
    try { return out_(dropUpload_(b)); }
    catch(err){ return out_({ ok: false, error: 'bad_file' }); }
  }
  // 큰 파일은 잠금 밖에서 먼저 드라이브에 올린다 (잠금을 오래 잡으면 다른 사람 요청이 밀림)
  if((b.action === 'submit' && (b.file || b.absence || b.idform || b.photo)) || (b.action === 'idcard' && (b.idform || b.photo))){
    try { const pre = preUpload_(b); if(pre) return out_(pre); }
    catch(err){ return out_({ ok: false, error: String(err) }); }
  }
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch(err){ discard_(b); return out_({ ok: false, error: 'busy' }); }
  try { return out_(route_(b)); }
  catch(err){ discard_(b); return out_({ ok: false, error: String(err) }); }
  finally { lock.releaseLock(); }
}

function route_(b){
  switch(b.action){
    case 'login':  return login_(b);
    case 'mine':   { const n = who_(b.token); return n ? { ok: true, me: me_(n), config: config_() } : { ok: false, error: 'auth' }; }
    case 'submit': return submit_(b);
    case 'idcard': return idcard_(b);
  }
  const cache = CacheService.getScriptCache();
  const afails = parseInt(cache.get('adminfail') || '0', 10);
  if(afails >= ADMIN_FAIL_LIMIT) return { ok: false, error: 'admin_locked' };
  const real = prop_('ADMIN_PIN');
  if(!real || String(b.pin || '') !== String(real)){
    cache.put('adminfail', String(afails + 1), ADMIN_LOCK_SEC);
    return { ok: false, error: 'pin' };
  }
  cache.remove('adminfail');
  switch(b.action){
    case 'adminLogin':   return { ok: true, config: config_() };
    case 'saveRoster':   return saveRoster_(b.rows, b.mode);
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
  const name = String(b.name || '').trim().slice(0, 40), pin = String(b.pin || '').trim().slice(0, 10);
  const cache = CacheService.getScriptCache(), fk = 'fail:' + name;
  const fails = parseInt(cache.get(fk) || '0', 10);
  const gfails = parseInt(cache.get('loginfail') || '0', 10);
  if(fails >= FAIL_LIMIT || gfails >= GLOBAL_FAIL_LIMIT) return { ok: false, error: 'locked' };
  const person = roster_().find(p => p.name === name);
  if(!person || person.pin4 !== pin){
    if(name) cache.put(fk, String(fails + 1), LOCK_SEC);
    cache.put('loginfail', String(gfails + 1), GLOBAL_LOCK_SEC);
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
  const attend = ATTEND.indexOf(b.attend) >= 0 ? b.attend : '';
  if(!attend){ discard_(b); return { ok: false, error: 'need_attend' }; }
  const absent = attend !== 'Y', comes = attend !== 'N';
  const reason = absent ? String(b.reason || '').trim().slice(0, 300) : '';
  const lodge = comes && (b.lodge === 'Y' || b.lodge === 'N') ? b.lodge : '';
  const lodgeDays = lodge === 'Y' ? LODGE_DAYS.filter(d => (Array.isArray(b.lodgeDays) ? b.lodgeDays : []).indexOf(d) >= 0) : [];
  const h = b.home || {};
  const home = { sido: String(h.sido || '').slice(0, 20), sigungu: String(h.sigungu || '').slice(0, 30), dong: String(h.dong || '').slice(0, 30) };
  const prev = me_(name);
  const fail = e => { discard_(b); return { ok: false, error: e }; };
  if(absent && !b.absence && !prev.absenceName) return fail('need_absence');
  if(comes && !home.dong) return fail('need_home');
  if(comes && !b.file && !prev.fileName) return fail('need_file');
  if(comes && !lodge) return fail('need_lodge');
  if(lodge === 'Y' && !lodgeDays.length) return fail('need_lodge_days');
  if(!b.idform && !prev.idformName) return fail('need_idform');
  if(!b.photo && !prev.photoName) return fail('need_photo');

  const r = replyRow_(name, false);
  const sh = sheet_('회신');
  const cur = sh.getDataRange().getValues()[r - 1] || [];
  const up = b.__up || {};
  const oldId = cur[C.fileId] || '', oldAbs = cur[C.absId] || '';
  let fileId = oldId, fileUrl = cur[C.fileUrl] || '', fileName = cur[C.fileName] || '';
  let absId = oldAbs, absUrl = cur[C.absUrl] || '', absName = cur[C.absName] || '';
  if(up.file){ fileId = up.file.id; fileUrl = up.file.url; fileName = up.file.name; }
  if(up.absence){ absId = up.absence.id; absUrl = up.absence.url; absName = up.absence.name; }
  sh.getRange(r, 1, 1, 10).setValues([[safe_(name), attend, safe_(reason), safe_(home.sido), safe_(home.sigungu), safe_(home.dong), fileId, fileUrl, safe_(fileName), stamp_()]]);
  sh.getRange(r, C.absId + 1, 1, 5).setValues([[absId, absUrl, safe_(absName), lodge, lodgeDays.join(', ')]]);
  if(up.idform || up.photo) writeIdcard_(sh, r, cur, up);
  // 시트에 새 파일이 적힌 뒤에야 이전 파일을 휴지통으로
  [[up.file, oldId], [up.absence, oldAbs], [up.idform, cur[C.formId]], [up.photo, cur[C.photoId]]].forEach(x => { if(x[0] && x[1] && x[1] !== x[0].id){ try { DriveApp.getFileById(x[1]).setTrashed(true); } catch(err){} } });
  return { ok: true, me: me_(name) };
}

// 모바일사원증: 양식을 작성한 신청서 파일 + 사진(jpg). 사전제출과 따로 저장.
function idcard_(b){
  const name = who_(b.token);
  if(!name) return { ok: false, error: 'auth' };
  if(deadlinePassed_()){ discard_(b); return { ok: false, error: 'deadline_passed' }; }
  const prev = me_(name), up = b.__up || {};
  const fail = e => { discard_(b); return { ok: false, error: e }; };
  if(!up.idform && !prev.idformName) return fail('need_idform');
  if(!up.photo && !prev.photoName) return fail('need_photo');
  const r = replyRow_(name, false), sh = sheet_('회신');
  const cur = sh.getDataRange().getValues()[r - 1] || [];
  writeIdcard_(sh, r, cur, up);
  [[up.idform, cur[C.formId]], [up.photo, cur[C.photoId]]].forEach(x => { if(x[0] && x[1] && x[1] !== x[0].id){ try { DriveApp.getFileById(x[1]).setTrashed(true); } catch(err){} } });
  return { ok: true, me: me_(name) };
}

// 사원증 칸 쓰기: 새로 올린 것만 바꾸고 나머지는 그대로
function writeIdcard_(sh, r, cur, up){
  const pick = (u, id, url, nm) => u ? [u.id, u.url, safe_(u.name)] : [cur[id] || '', cur[url] || '', cur[nm] || ''];
  const f = pick(up.idform, C.formId, C.formUrl, C.formName), ph = pick(up.photo, C.photoId, C.photoUrl, C.photoName);
  sh.getRange(r, C.formId + 1, 1, 7).setValues([f.concat(ph, [stamp_()])]);
}

// 드라이브에 저장될 이름: 28기_자기소개_홍길동.pdf / 사원증 사진은 26신입사원_홍길동.jpg
function uploadName_(key, name, fileName){
  const ext = (String(fileName || '').match(/\.([A-Za-z0-9]{1,6})$/) || [, 'bin'])[1].toLowerCase();
  return UPLOADS[key] + name + '.' + (key === 'photo' ? 'jpg' : ext);
}
const isJpg_ = (key, fileName) => key !== 'photo' || /\.(jpe?g)$/i.test(String(fileName || ''));
// 브라우저가 파일을 드라이브로 바로 보낼 수 있는 1회용 업로드 주소(resumable 세션)를 만들어 준다
function uploadUrl_(b){
  const name = who_(b.token);
  if(!name) return { ok: false, error: 'auth' };
  if(deadlinePassed_()) return { ok: false, error: 'deadline_passed' };
  if(!UPLOADS[b.key]) return { ok: false, error: 'bad_file' };
  if(!isJpg_(b.key, b.name)) return { ok: false, error: 'need_jpg' };
  const size = Math.floor(Number(b.size) || 0);
  if(size <= 0) return { ok: false, error: 'empty_file' };
  const mime = String(b.mime || 'application/octet-stream').slice(0, 120);
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size), Origin: UPLOAD_ORIGIN },
    payload: JSON.stringify({ name: uploadName_(b.key, name, b.name), parents: [prop_('FOLDER_ID')], mimeType: mime })
  });
  const h = res.getAllHeaders(), url = h.Location || h.location;
  if(res.getResponseCode() !== 200 || !url) return { ok: false, error: 'upload_init' };
  return { ok: true, url: url };
}
// 미리 올린 파일 버리기: 본인 파일이고 시트에 적힌(제출된) 파일이 아닐 때만
function dropUpload_(b){
  const name = who_(b.token);
  if(!name) return { ok: false, error: 'auth' };
  if(!UPLOADS[b.key] || !b.id) return { ok: false, error: 'bad_file' };
  const c = claimUpload_(b.key, name, { id: b.id, name: b.name });
  if(c.error) return { ok: false, error: c.error };
  const row = sheet_('회신').getDataRange().getValues().find((x, i) => i > 0 && x[C.name] === name) || [];
  if([C.fileId, C.absId, C.formId, C.photoId].some(k => row[k] && String(row[k]) === String(b.id))) return { ok: false, error: 'in_use' };
  DriveApp.getFileById(String(b.id)).setTrashed(true);
  return { ok: true };
}
// 직접 올린 파일 확인: 우리 폴더에 있고, 본인 이름으로 된 파일인지
function claimUpload_(key, name, x){
  let f;
  try { f = DriveApp.getFileById(String(x.id)); } catch(err){ return { error: 'bad_file' }; }
  if(f.getName() !== uploadName_(key, name, x.name)) return { error: 'bad_file' };
  const folderId = prop_('FOLDER_ID'), it = f.getParents();
  let inFolder = false;
  while(it.hasNext()) if(it.next().getId() === folderId) inFolder = true;
  if(!inFolder) return { error: 'bad_file' };
  if(!f.getSize()) return { error: 'empty_file' };
  return { up: { id: f.getId(), url: f.getUrl(), name: f.getName() } };
}
// 잠금 밖: 본인 확인·마감·크기 확인 후 드라이브에 새 파일을 만들어 b.__file에 둔다. 문제가 있으면 오류 객체를 돌려준다.
function preUpload_(b){
  const name = who_(b.token);
  if(!name) return { ok: false, error: 'auth' };
  if(deadlinePassed_()) return { ok: false, error: 'deadline_passed' };
  const blobs = {}, claimed = {};
  for(const key of Object.keys(UPLOADS)){
    const x = b[key];
    if(!x) continue;
    if(!isJpg_(key, x.name)) return { ok: false, error: 'need_jpg' };
    if(x.id){ const c = claimUpload_(key, name, x); if(c.error) return { ok: false, error: c.error }; claimed[key] = c.up; continue; }
    const b64 = String(x.b64 || '');
    if(b64.length * 3 / 4 > MAX_BYTES + 3) return { ok: false, error: 'too_big' };   // 풀기 전에 크기 확인
    const bytes = Utilities.base64Decode(b64);
    if(bytes.length > MAX_BYTES) return { ok: false, error: 'too_big' };
    if(!bytes.length) return { ok: false, error: 'empty_file' };
    blobs[key] = Utilities.newBlob(bytes, String(x.mime || 'application/octet-stream'), uploadName_(key, name, x.name));
  }
  b.__up = {};
  Object.keys(claimed).forEach(key => { b.__up[key] = claimed[key]; b[key] = true; });
  if(!Object.keys(blobs).length) return null;
  const folder = DriveApp.getFolderById(prop_('FOLDER_ID'));
  Object.keys(blobs).forEach(key => { const f = folder.createFile(blobs[key]); b.__up[key] = { id: f.getId(), url: f.getUrl(), name: f.getName() }; b[key] = true; });   // 원본 데이터는 더 들고 있지 않음
  return null;
}
// 미리 올린 파일이 쓰이지 못하게 되면 휴지통으로
function discard_(b){
  if(b && b.__up){ Object.keys(b.__up).forEach(k => { try { DriveApp.getFileById(b.__up[k].id).setTrashed(true); } catch(err){} }); b.__up = null; }
}

function me_(name){
  const rows = sheet_('회신').getDataRange().getValues();
  const x = rows.find((row, i) => i > 0 && row[C.name] === name);
  return view_(name, x || []);
}
function view_(name, x){
  return { name: name, attend: x[C.attend] || '', reason: x[C.reason] || '',
           home: x[C.dong] ? { sido: x[C.sido], sigungu: x[C.sigungu], dong: x[C.dong] } : null,
           fileName: x[C.fileName] || '', absenceName: x[C.absName] || '', lodge: x[C.lodge] || '',
           lodgeDays: String(x[C.lodgeDays] || '').split(',').map(s => s.trim()).filter(Boolean), submittedAt: String(x[C.at] || ''),
           idformName: x[C.formName] || '', photoName: x[C.photoName] || '', idAt: String(x[C.idAt] || '') };
}

/* ---------- 관리자 ---------- */
// 기본: 추가·수정(같은 이름은 번호·소속을 새 값으로, 없는 이름은 뒤에 추가, 나머지는 그대로). mode 'replace'면 명단 전체를 바꿈.
function saveRoster_(rows, mode){
  const list = (Array.isArray(rows) ? rows : []).slice(0, 100)
    .map(p => ({ name: String(p.name || '').trim(), pin4: String(p.pin4 || '').replace(/\D/g, ''), dept: String(p.dept || '').trim() }));
  const names = list.map(p => p.name);
  if(list.some(p => !p.name || p.pin4.length !== 4 || (p.dept && DEPTS.indexOf(p.dept) < 0)) || new Set(names).size !== names.length) return { ok: false, error: 'roster' };
  let all = list;
  if(mode !== 'replace'){
    all = roster_();
    list.forEach(p => { const k = all.findIndex(x => x.name === p.name); if(k >= 0) all[k] = p; else all.push(p); });
    if(all.length > 300) return { ok: false, error: 'roster' };
  }
  const sh = sheet_('명단'), last = sh.getLastRow();
  if(last > 1) sh.getRange(2, 1, last - 1, 3).clearContent();
  sh.getRange(2, 2, Math.max(all.length, 1), 1).setNumberFormat('@');      // 0으로 시작하는 번호 보존
  if(all.length) sh.getRange(2, 1, all.length, 3).setValues(all.map(p => [safe_(p.name), p.pin4, p.dept]));
  return list_();
}

function list_(){
  const replies = sheet_('회신').getDataRange().getValues();
  const rows = roster_().map(p => {
    const x = replies.find((row, i) => i > 0 && row[C.name] === p.name) || [];
    return Object.assign(view_(p.name, x), { dept: p.dept, fileUrl: x[C.fileUrl] || '', absenceUrl: x[C.absUrl] || '', idformUrl: x[C.formUrl] || '', photoUrl: x[C.photoUrl] || '', placement: x[C.placement] || '' });
  });
  const coords = {};
  sheet_('좌표').getDataRange().getValues().forEach((x, i) => { if(i > 0 && x[0]) coords[x[0]] = { lat: Number(x[1]), lng: Number(x[2]) }; });
  return { ok: true, rows: rows, coords: coords, config: config_(), sheetUrl: book_().getUrl() };
}

/* ---------- 공통 ---------- */
function roster_(){
  return sheet_('명단').getDataRange().getValues().slice(1)
    .filter(x => String(x[0]).trim())
    .map(x => ({ name: String(x[0]).trim(), pin4: ('0000' + String(x[1]).replace(/\D/g, '')).slice(-4), dept: DEPTS.indexOf(String(x[2] || '').trim()) >= 0 ? String(x[2]).trim() : '' }));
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
  } else if(sh.getLastColumn() < TABS[name].length || sh.getRange(1, 1, 1, TABS[name].length).getValues()[0].join('|') !== TABS[name].join('|')){   // 칸이 늘거나 이름이 바뀐 경우 머리글만 고침
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]);
  }
  return sh;
}
// 수식으로 읽히지 않게 (= + - @ 로 시작하는 값 앞에 ')
function safe_(v){ v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* 직접 업로드 권한 승인용: 편집기에서 이 함수를 한 번 실행 → 권한 허용 (외부 요청·드라이브) */
// 관리자 비밀번호를 여러 번 틀려 잠겼을 때: 편집기에서 이 함수를 골라 실행하면 바로 풀림
function unlockAdmin(){
  CacheService.getScriptCache().remove('adminfail');
  Logger.log('관리자 잠금 해제 완료');
}
function authorizeUpload(){
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  DriveApp.getFolderById(prop_('FOLDER_ID')).getName();
  console.log('직접 업로드 권한 확인 완료');
}

/* 처음 한 번 편집기에서 실행: 시트·폴더 생성, 관리자 PIN 지정 */
function setup(){
  const p = PropertiesService.getScriptProperties();
  if(!p.getProperty('SHEET_ID')) p.setProperty('SHEET_ID', SpreadsheetApp.create('OVS28기 회신 저장소').getId());
  if(!p.getProperty('FOLDER_ID')) p.setProperty('FOLDER_ID', DriveApp.createFolder('OVS28기 자기소개 파일').getId());
  if(String(p.getProperty('ADMIN_PIN') || '').length < 8) p.setProperty('ADMIN_PIN', String(Math.floor(10000000 + Math.random() * 90000000)));
  Object.keys(TABS).forEach(sheet_);
  console.log('관리자 PIN: ' + p.getProperty('ADMIN_PIN') + ' / 시트: ' + book_().getUrl());
}
