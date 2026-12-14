const test = require('node:test');
const assert = require('node:assert');
const core = require('../js/core.js');
const OFFICES = require('../data/offices.js');

test('haversineKm 서울시청-구리 사노동 15~22km', () => {
  const km = core.haversineKm({lat:37.5663,lng:126.9779}, {lat:37.6350,lng:127.1427});
  assert.ok(km > 15 && km < 22, km);
});
test('rankOffices: 가까운 순, 소수 1자리', () => {
  const r = core.rankOffices({lat:35.2,lng:129.0}, OFFICES.team2);
  assert.strictEqual(r[0].name, '부산');
  assert.ok(r.every((x,i) => i === 0 || r[i-1].km <= x.km));
  assert.strictEqual(r[0].km, Math.round(r[0].km*10)/10);
});
test('1팀 후보는 경인·동부 6곳만', () => {
  assert.deepStrictEqual(OFFICES.team1.map(o=>o.name), ['수원·성남영업소','안산영업소','인천영업소','남양주영업소','원주영업소','강릉영업소']);
  assert.strictEqual(OFFICES.team2.length, 7);
});
test('parseRoster: 탭·쉼표·전체번호, 앞자리 0 유지', () => {
  const {rows, errors} = core.parseRoster('홍길동\t010-1234-0567\n 김철수 , 9876');
  assert.deepStrictEqual(rows, [{name:'홍길동',pin4:'0567',dept:''},{name:'김철수',pin4:'9876',dept:''}]);
  assert.deepStrictEqual(errors, []);
});
test('parseRoster: 중복 이름·4자리 미만은 오류', () => {
  const {rows, errors} = core.parseRoster('홍길동 1111\n홍길동 2222\n이몽룡 12');
  assert.deepStrictEqual(rows.map(r=>r.name), ['홍길동']);
  assert.ok(errors.includes('중복: 홍길동'));
  assert.ok(errors.some(e => e.includes('이몽룡')));
});
test('dongLabel: 다음 우편번호 결과에서 동까지만', () => {
  assert.deepStrictEqual(core.dongLabel({sido:'경기',sigungu:'구리시',bname:'사노동',bname1:'',roadAddress:'경기 구리시 동구릉로442번길 13'}), {sido:'경기',sigungu:'구리시',dong:'사노동'});
  assert.deepStrictEqual(core.dongLabel({sido:'충남',sigungu:'아산시',bname:'',bname1:'음봉면',roadAddress:'x'}), {sido:'충남',sigungu:'아산시',dong:'음봉면'});
});
test('parseRoster: 엑셀 머리글 줄(이름/성명 + 아무 글자)은 건너뜀', () => {
  const { rows, errors } = core.parseRoster('이름\t휴대폰\n성명, 연락처\n홍길동\t010-1234-0567');
  assert.deepStrictEqual(rows, [{ name: '홍길동', pin4: '0567', dept: '' }]);
  assert.deepStrictEqual(errors, []);
});

test('csvCell: 수식으로 시작하면 앞에 따옴표, 큰따옴표는 두 번', () => {
  const q = String.fromCharCode(39);
  assert.strictEqual(core.csvCell('=HYPERLINK("x")'), '"' + q + '=HYPERLINK(""x"")"');
  assert.strictEqual(core.csvCell('-1'), '"' + q + '-1"');
  assert.strictEqual(core.csvCell('홍길동'), '"홍길동"');
  assert.strictEqual(core.csvCell(null), '""');
});
test('parseRoster: 소속(R&D·일반관리·ENG) 읽기, 표기 달라도 통일, 순서 무관', () => {
  const { rows, errors } = core.parseRoster('이름\t번호\t소속\n홍길동\t5678\tR&D\n김철수\t0432\t일반관리\n이영희\tENG\t1209\n박민수, 3456, rnd\n최지우 7777 엔지니어링\n정하나\t1111');
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(rows.map(r => [r.name, r.pin4, r.dept]), [['홍길동','5678','R&D'],['김철수','0432','일반관리'],['이영희','1209','ENG'],['박민수','3456','R&D'],['최지우','7777','ENG'],['정하나','1111','']]);
});
