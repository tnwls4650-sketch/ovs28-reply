const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const dx = require('../js/docx.js');
test('zip 쓰고 다시 읽기 (한글 이름)', async () => {
  const z = dx.zip([{ name: '가.txt', data: '안녕' }, { name: 'b/c.bin', data: new Uint8Array([1, 2, 3]) }]);
  const back = await dx.unzip(z);
  assert.deepStrictEqual(back.map(f => f.name), ['가.txt', 'b/c.bin']);
  assert.strictEqual(new TextDecoder().decode(back[0].data), '안녕');
});
test('사원증 신청서 서식 채우기: 빈칸 없이, 특수문자 안전', async () => {
  const tpl = fs.readFileSync(path.join(__dirname, '../forms/28기_모바일사원증_신청서.docx'));
  const out = await dx.idcardDocx(tpl, { name: '홍길동', engName: 'O<Brien & Co', phone: '010-1234-5678', rank: '사원A', date: '2026-12-05' });
  const doc = new TextDecoder().decode((await dx.unzip(out)).find(f => f.name === 'word/document.xml').data);
  const text = doc.replace(/<[^>]+>/g, '');
  assert.ok(!/\{\{/.test(doc));
  ['26신입사원_홍길동', '010 – 1234 – 5678', 'O&lt;Brien &amp; Co', '사원A', '2026년', '12월', '5일'].forEach(s => assert.ok(text.includes(s), s));
});
test('직급·휴대폰 도우미', () => {
  assert.strictEqual(dx.rankOf('R&D'), '주임연구원'); assert.strictEqual(dx.rankOf('ENG'), '사원A'); assert.strictEqual(dx.rankOf(''), '');
  assert.strictEqual(dx.phoneOf('01012345678'), '010-1234-5678'); assert.strictEqual(dx.phoneOf('010-123-4567'), '010-123-4567'); assert.strictEqual(dx.phoneOf('1234'), '');
});
