const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./gs-stub.js');
const ROSTER = [{ name: '홍길동', pin4: '0567' }, { name: '김철수', pin4: '9876' }];
const HOME = { sido: '경기', sigungu: '구리시', dong: '사노동' };
function ready(){ const g = load(); assert.ok(g.post({ action: 'saveRoster', pin: '13572468', rows: ROSTER }).ok); return g; }

test('앞자리 0인 번호(0567)로 로그인 성공, 틀리면 실패', () => {
  const g = ready();
  const ok = g.post({ action: 'login', name: ' 홍길동 ', pin: '0567' });
  assert.ok(ok.ok && ok.token); assert.strictEqual(ok.me.name, '홍길동');
  assert.strictEqual(g.post({ action: 'login', name: '홍길동', pin: '1111' }).error, 'wrong');
  assert.strictEqual(g.post({ action: 'login', name: '없는사람', pin: '0567' }).error, 'wrong');
});
test('5회 틀리면 맞는 번호도 10분 잠금, 10분 뒤 풀림', () => {
  const g = ready();
  for (let i = 0; i < 5; i++) g.post({ action: 'login', name: '김철수', pin: '0000' });
  assert.strictEqual(g.post({ action: 'login', name: '김철수', pin: '9876' }).error, 'locked');
  g.advance(10 * 60 * 1000 + 1000);
  assert.ok(g.post({ action: 'login', name: '김철수', pin: '9876' }).ok);
});
test('본인 token으로는 본인 회신만 돌아온다', () => {
  const g = ready();
  const a = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const b = g.post({ action: 'login', name: '김철수', pin: '9876' }).token;
  g.post({ action: 'submit', token: a, attend: 'Y', lodge: 'N', home: HOME, file: { name: 'me.pdf', mime: 'application/pdf', b64: Buffer.from('hi').toString('base64') } });
  const mineB = g.post({ action: 'mine', token: b });
  assert.strictEqual(mineB.me.name, '김철수'); assert.strictEqual(mineB.me.attend, '');
  assert.ok(!JSON.stringify(mineB).includes('홍길동'));
  const mineA = g.post({ action: 'mine', token: a });
  assert.strictEqual(mineA.me.attend, 'Y'); assert.deepStrictEqual(mineA.me.home, HOME); assert.strictEqual(mineA.me.fileName, '28기_자기소개_홍길동.pdf');
  assert.strictEqual(g.post({ action: 'mine', token: 'nope' }).error, 'auth');
});
test('다시 올리면 이전 파일은 휴지통, 파일 없이 고치면 기존 파일 유지', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const f = n => ({ name: n, mime: 'x', b64: Buffer.from(n).toString('base64') });
  g.post({ action: 'submit', token: t, attend: 'Y', lodge: 'N', home: HOME, file: f('a.docx') });
  g.post({ action: 'submit', token: t, attend: 'Y', lodge: 'N', home: HOME, file: f('b.hwp') });
  assert.deepStrictEqual(Object.values(g.files).map(x => [x.name, x.trashed]), [['28기_자기소개_홍길동.docx', true], ['28기_자기소개_홍길동.hwp', false]]);
  const r = g.post({ action: 'submit', token: t, attend: 'N', reason: '병가', home: HOME, absence: f('사유서.pdf') });
  assert.ok(r.ok); assert.strictEqual(r.me.fileName, '28기_자기소개_홍길동.hwp'); assert.strictEqual(r.me.reason, '병가');
});
test('필수값: 참석이면 거주지·파일, 불참이면 사유', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', home: HOME }).error, 'need_file');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', file: { name: 'a.pdf', mime: 'x', b64: 'aGk=' } }).error, 'need_home');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'N' }).error, 'need_reason');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: '?' }).error, 'need_attend');
});
test('35MB 넘는 파일은 거부(서버 한계)', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const big = Buffer.alloc(35 * 1024 * 1024 + 1).toString('base64');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', lodge: 'N', home: HOME, file: { name: 'a.pdf', mime: 'x', b64: big } }).error, 'too_big');
});
test('마감 지나면 제출 거부, 조회는 됨', () => {
  const g = ready();
  g.post({ action: 'setConfig', pin: '13572468', deadline: '2000-01-01', kakaoUrl: 'https://open.kakao.com/o/x' });
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'N', reason: 'x' }).error, 'deadline_passed');
  assert.ok(g.post({ action: 'mine', token: t }).ok);
});
test('doGet에는 설정만, 명단·번호 없음', () => {
  const g = ready();
  const s = JSON.stringify(g.get());
  assert.ok(!s.includes('홍길동') && !s.includes('0567'));
});
test('관리자: PIN 틀리면 거부, 맞으면 전원·배치·좌표', () => {
  const g = ready();
  assert.strictEqual(g.post({ action: 'list', pin: '0000' }).error, 'pin');
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  g.post({ action: 'submit', token: t, attend: 'Y', lodge: 'N', home: HOME, file: { name: 'a.pdf', mime: 'x', b64: 'aGk=' } });
  assert.ok(g.post({ action: 'setPlacement', pin: '13572468', name: '홍길동', placement: '1팀 남양주영업소' }).ok);
  assert.ok(g.post({ action: 'saveCoord', pin: '13572468', key: '경기 구리시 사노동', lat: 37.63, lng: 127.14 }).ok);
  const L = g.post({ action: 'list', pin: '13572468' });
  assert.strictEqual(L.rows.length, 2);
  const h = L.rows.find(r => r.name === '홍길동');
  assert.strictEqual(h.placement, '1팀 남양주영업소'); assert.ok(h.fileUrl.startsWith('https://drive/'));
  assert.deepStrictEqual(L.coords['경기 구리시 사노동'], { lat: 37.63, lng: 127.14 });
  assert.strictEqual(L.rows.find(r => r.name === '김철수').submittedAt, '');
});
test('명단 다시 저장해도 기존 회신·배치는 남고, 새로 저장(replace)하면 빠진 사람은 목록에서 빠짐', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  g.post({ action: 'submit', token: t, attend: 'N', reason: 'x', absence: { name: 's.pdf', mime: 'x', b64: 'aGk=' } });
  g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: '홍길동', pin4: '0567' }], mode: 'replace' });
  const L = g.post({ action: 'list', pin: '13572468' });
  assert.deepStrictEqual(L.rows.map(r => [r.name, r.attend]), [['홍길동', 'N']]);
  assert.strictEqual(g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: 'a', pin4: '1' }, { name: 'a', pin4: '2222' }] }).error, 'roster');
});
test('설정: 장소 주소·모임 안내도 저장되고 대상자에게 보임', () => {
  const g = ready();
  g.post({ action: 'setConfig', pin: '13572468', deadline: '2099-12-31', kakaoUrl: 'k', campusName: '오리온 연수원', campusAddr: '경기 어딘가 1', hqAddr: '서울 용산구 백범로90다길 13', notice: '21일 08:00 본사 1층 집결' });
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' });
  assert.strictEqual(t.config.campusAddr, '경기 어딘가 1');
  assert.strictEqual(t.config.notice, '21일 08:00 본사 1층 집결');
  assert.strictEqual(t.config.hqAddr, '서울 용산구 백범로90다길 13');
});

test('관리자 PIN 5번 틀리면 30분 동안 맞는 PIN도 거부', () => {
  const g = ready();
  for (let i = 0; i < 5; i++) assert.strictEqual(g.post({ action: 'list', pin: '0000000' + i }).error, 'pin');
  assert.strictEqual(g.post({ action: 'list', pin: '13572468' }).error, 'admin_locked');
  g.advance(30 * 60 * 1000 + 1000);
  assert.ok(g.post({ action: 'list', pin: '13572468' }).ok);
});
test('ADMIN_PIN이 없으면 "null"로 들어갈 수 없음', () => {
  const g = load({ props: { ADMIN_PIN: null } });
  assert.strictEqual(g.post({ action: 'adminLogin', pin: 'null' }).error, 'pin');
  assert.strictEqual(g.post({ action: 'adminLogin', pin: '' }).error, 'pin');
});
test('doGet은 카톡 링크·공지·주소를 주지 않음', () => {
  const g = ready();
  g.post({ action: 'setConfig', pin: '13572468', kakaoUrl: 'https://open.kakao.com/o/secret', notice: '비밀 공지', campusAddr: '연수원' });
  const s = JSON.stringify(g.get());
  assert.ok(!s.includes('secret') && !s.includes('비밀') && !s.includes('연수원'), s);
});
test('전체 로그인 실패 30번이면 모든 이름 잠금', () => {
  const g = ready();
  for (let i = 0; i < 30; i++) g.post({ action: 'login', name: '없는사람' + i, pin: '0000' });
  assert.strictEqual(g.post({ action: 'login', name: '홍길동', pin: '0567' }).error, 'locked');
});
test('잠금을 못 얻으면 busy JSON으로 답함', () => {
  const g = load({ lockBusy: true });
  assert.strictEqual(g.post({ action: 'login', name: 'a', pin: '1111' }).error, 'busy');
});
test('setup은 8자리 관리자 PIN을 만들고, 4자리였으면 바꿈', () => {
  const g = load({ props: { ADMIN_PIN: '1234', SHEET_ID: null, FOLDER_ID: null } });
  g.ctx.setup();
  assert.match(g.props.ADMIN_PIN, /^[0-9]{8}$/);
});
test('이름이 아주 길어도 정상 오류', () => {
  const g = ready();
  assert.strictEqual(g.post({ action: 'login', name: 'x'.repeat(500), pin: '0000' }).error, 'wrong');
});
test('파일을 미리 올렸는데 필수값이 빠지면 그 파일은 휴지통', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', file: { name: 'a.pdf', mime: 'x', b64: 'aGk=' } }).error, 'need_home');
  assert.deepStrictEqual(Object.values(g.files).map(f => f.trashed), [true]);
  assert.strictEqual(g.post({ action: 'mine', token: t }).me.fileName, '');
});

test('부분·전체 불참은 불참사유서 필수, 부분 불참은 거주지·자기소개·숙소도', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const f = n => ({ name: n, mime: 'x', b64: Buffer.from(n).toString('base64') });
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'N', reason: '병가' }).error, 'need_absence');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'P', reason: '24일 불참', absence: f('s.pdf'), lodge: 'N', file: f('a.pdf') }).error, 'need_home');
  assert.strictEqual(Object.values(g.files).filter(x => !x.trashed).length, 0);
  const r = g.post({ action: 'submit', token: t, attend: 'P', reason: '24일 불참', absence: f('s.pdf'), home: HOME, lodge: 'N', file: f('a.pdf') });
  assert.ok(r.ok); assert.strictEqual(r.me.absenceName, '28기_불참사유서_홍길동.pdf'); assert.strictEqual(r.me.fileName, '28기_자기소개_홍길동.pdf');
  const L = g.post({ action: 'list', pin: '13572468' }).rows.find(x => x.name === '홍길동');
  assert.strictEqual(L.attend, 'P'); assert.ok(L.absenceUrl.startsWith('https://drive/'));
});
test('숙소: 참석이면 필수, 희망이면 날짜 하나 이상(허용된 날짜만 저장)', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const file = { name: 'a.pdf', mime: 'x', b64: 'aGk=' };
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', home: HOME, file }).error, 'need_lodge');
  assert.strictEqual(g.post({ action: 'submit', token: t, attend: 'Y', home: HOME, file, lodge: 'Y', lodgeDays: ['12/25'] }).error, 'need_lodge_days');
  const r = g.post({ action: 'submit', token: t, attend: 'Y', home: HOME, file, lodge: 'Y', lodgeDays: ['12/28', '12/20', 'x'] });
  assert.ok(r.ok); assert.strictEqual(r.me.lodge, 'Y'); assert.deepStrictEqual(r.me.lodgeDays, ['12/20', '12/28']);
  const r2 = g.post({ action: 'submit', token: t, attend: 'Y', home: HOME, lodge: 'N' });
  assert.ok(r2.ok); assert.deepStrictEqual(r2.me.lodgeDays, []);
});
test('명단 소속 저장·조회, 목록에 없는 소속은 거부', () => {
  const g = load();
  const r = g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: '홍길동', pin4: '0567', dept: 'R&D' }, { name: '김철수', pin4: '9876', dept: '' }] });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.rows.map(x => [x.name, x.dept]), [['홍길동', 'R&D'], ['김철수', '']]);
  assert.strictEqual(g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: 'a', pin4: '1111', dept: '영업' }] }).error, 'roster');
  assert.ok(g.post({ action: 'login', name: '홍길동', pin: '0567' }).token);
});
test('명단 추가 입력: 새 이름은 추가, 같은 이름은 번호·소속 수정, 나머지는 유지', () => {
  const g = ready();   // 홍길동 0567, 김철수 9876
  const t = g.post({ action: 'login', name: '김철수', pin: '9876' }).token;
  g.post({ action: 'submit', token: t, attend: 'N', reason: 'x', absence: { name: 's.pdf', mime: 'x', b64: 'aGk=' } });
  const r = g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: '이영희', pin4: '1209', dept: 'ENG' }, { name: '홍길동', pin4: '1111', dept: 'R&D' }] });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.rows.map(x => [x.name, x.dept]), [['홍길동', 'R&D'], ['김철수', ''], ['이영희', 'ENG']]);
  assert.strictEqual(r.rows.find(x => x.name === '김철수').attend, 'N');
  assert.ok(g.post({ action: 'login', name: '홍길동', pin: '1111' }).token);
  assert.strictEqual(g.post({ action: 'login', name: '홍길동', pin: '0567' }).ok, false);
  assert.ok(g.post({ action: 'login', name: '이영희', pin: '1209' }).token);
});
test('직접 업로드: 업로드 주소 발급(본인 이름으로 저장, 사이트 주소 표시)', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const r = g.post({ action: 'uploadUrl', token: t, key: 'file', name: '나.PDF', mime: 'application/pdf', size: 123 });
  assert.deepStrictEqual(r, { ok: true, url: 'https://upload/session1' });
  const f = g.fetches[0];
  assert.strictEqual(JSON.parse(f.o.payload).name, '28기_자기소개_홍길동.pdf');
  assert.deepStrictEqual(JSON.parse(f.o.payload).parents, ['F']);
  assert.strictEqual(f.o.headers['X-Upload-Content-Length'], '123');
  assert.strictEqual(f.o.headers.Origin, 'https://tnwls4650-sketch.github.io');
  assert.strictEqual(g.post({ action: 'uploadUrl', token: 'x', key: 'file', name: 'a.pdf', size: 1 }).error, 'auth');
  assert.strictEqual(g.post({ action: 'uploadUrl', token: t, key: 'etc', name: 'a.pdf', size: 1 }).error, 'bad_file');
  assert.strictEqual(g.post({ action: 'uploadUrl', token: t, key: 'file', name: 'a.pdf', size: 0 }).error, 'empty_file');
});
test('직접 업로드: 올린 파일 id로 제출, 남의 이름·다른 폴더 파일은 거부, 35MB 넘어도 됨', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const base = { action: 'submit', token: t, attend: 'Y', lodge: 'N', home: { sido: '서울', sigungu: '용산구', dong: '한강로동' } };
  const other = g.directUpload('28기_자기소개_김철수.pdf');
  assert.strictEqual(g.post(Object.assign({}, base, { file: { id: other, name: 'a.pdf' } })).error, 'bad_file');
  const outside = g.directUpload('28기_자기소개_홍길동.pdf', 10, 'X');
  assert.strictEqual(g.post(Object.assign({}, base, { file: { id: outside, name: 'a.pdf' } })).error, 'bad_file');
  assert.strictEqual(g.post(Object.assign({}, base, { file: { id: 'nope', name: 'a.pdf' } })).error, 'bad_file');
  const mine = g.directUpload('28기_자기소개_홍길동.pdf', 200 * 1024 * 1024);
  const r = g.post(Object.assign({}, base, { file: { id: mine, name: '자소서.pdf' } }));
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.me.fileName, '28기_자기소개_홍길동.pdf');
  const mine2 = g.directUpload('28기_자기소개_홍길동.pdf', 5);
  assert.ok(g.post(Object.assign({}, base, { file: { id: mine2, name: 'b.pdf' } })).ok);
  assert.strictEqual(g.files[mine].trashed, true);   // 새 파일로 바꾸면 이전 파일은 휴지통
});

test('모바일사원증: 영문·휴대폰·jpg 사진·동의 필수, 직급은 소속으로, 사진은 26신입사원_이름.jpg', () => {
  const g = load(); g.post({ action: 'saveRoster', pin: '13572468', rows: [{ name: '홍길동', pin4: '0567', dept: 'R&D' }, { name: '김철수', pin4: '9876' }] });
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  const jpg = { name: 'IMG_01.JPEG', mime: 'image/jpeg', b64: 'aGk=' };
  const base = { action: 'idcard', token: t, engName: 'Hong Gil Dong', phone: '010 1234 0567', agree: true };
  assert.strictEqual(g.post(Object.assign({}, base, { engName: '홍길동', photo: jpg })).error, 'need_eng');
  assert.strictEqual(g.post(Object.assign({}, base, { phone: '1234', photo: jpg })).error, 'need_phone');
  assert.strictEqual(g.post(Object.assign({}, base)).error, 'need_photo');
  assert.strictEqual(g.post(Object.assign({}, base, { agree: false, photo: jpg })).error, 'need_agree');
  assert.strictEqual(g.post(Object.assign({}, base, { photo: { name: 'a.png', mime: 'image/png', b64: 'aGk=' } })).error, 'need_jpg');
  assert.ok(Object.values(g.files).every(f => f.trashed), '실패한 사진은 휴지통');
  const r = g.post(Object.assign({}, base, { rank: '사원A', photo: jpg }));
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.me.rank, '주임연구원'); assert.strictEqual(r.me.phone, '010-1234-0567'); assert.strictEqual(r.me.photoName, '26신입사원_홍길동.jpg');
  assert.strictEqual(r.me.attend, '', '사전제출과 따로 저장');
  // 사진 없이 고치면 기존 사진 유지, 사전제출 해도 사원증 값 유지
  assert.strictEqual(g.post(Object.assign({}, base, { engName: 'HONG GILDONG' })).me.engName, 'HONG GILDONG');
  g.post({ action: 'submit', token: t, attend: 'N', reason: 'x', absence: { name: 's.pdf', mime: 'x', b64: 'aGk=' } });
  const L = g.post({ action: 'list', pin: '13572468' }).rows.find(x => x.name === '홍길동');
  assert.strictEqual(L.engName, 'HONG GILDONG'); assert.strictEqual(L.photoName, '26신입사원_홍길동.jpg'); assert.ok(L.photoUrl.startsWith('https://drive/')); assert.ok(L.idAt);
  // 소속 없으면 고른 직급, 안 고르면 거부
  const k = g.post({ action: 'login', name: '김철수', pin: '9876' }).token;
  assert.strictEqual(g.post({ action: 'idcard', token: k, engName: 'Kim', phone: '01098769876', agree: true, photo: jpg }).error, 'need_rank');
  assert.strictEqual(g.post({ action: 'idcard', token: k, engName: 'Kim', phone: '01098769876', agree: true, rank: '사원A', photo: jpg }).me.rank, '사원A');
});
test('모바일사원증 사진 직접 업로드: jpg만 주소 발급, 이름 확인', () => {
  const g = ready();
  const t = g.post({ action: 'login', name: '홍길동', pin: '0567' }).token;
  assert.strictEqual(g.post({ action: 'uploadUrl', token: t, key: 'photo', name: 'a.heic', size: 10 }).error, 'need_jpg');
  assert.ok(g.post({ action: 'uploadUrl', token: t, key: 'photo', name: 'a.jpg', size: 10 }).ok);
  assert.ok(g.fetches[0].o.payload.includes('26신입사원_홍길동.jpg'));
  const id = g.directUpload('26신입사원_홍길동.jpg');
  const r = g.post({ action: 'idcard', token: t, engName: 'Hong', phone: '010-1111-0567', rank: '사원A', agree: true, photo: { id, name: 'a.jpg' } });
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.me.photoName, '26신입사원_홍길동.jpg');
});
