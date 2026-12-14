/* 화면·테스트 공용 계산 (브라우저: window.core / node: require) */
(function(root){
  const R = 6371;
  function haversineKm(a, b){
    const rad = d => d * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng/2)**2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function rankOffices(home, list){
    return list.map(o => ({ name: o.name, km: Math.round(haversineKm(home, o) * 10) / 10 }))
               .sort((x, y) => x.km - y.km);
  }
  // 소속: R&D / 일반관리 / ENG (여러 표기를 하나로)
  const DEPTS = ['R&D', '일반관리', 'ENG'];
  const DEPT_RE = /(R\s*[&\/]\s*D|RnD|알앤디|일반\s*관리|관리|ENG|엔지니어링)/i;
  function deptOf(t){
    t = String(t || '').trim();
    if (/^(R\s*[&\/]\s*D|RnD|알앤디)$/i.test(t)) return 'R&D';
    if (/^(일반\s*관리|관리)$/.test(t)) return '일반관리';
    if (/^(ENG|엔지니어링)$/i.test(t)) return 'ENG';
    return '';
  }
  // 한 줄에 한 명: "이름 [구분] 번호 [구분] 소속(선택)" — 구분은 탭·쉼표·공백. 번호는 숫자만 뽑아 마지막 4자리.
  function parseRoster(text){
    const rows = [], errors = [], seen = {};
    String(text || '').split(/\r?\n/).forEach(line => {
      line = line.trim();
      if (!line) return;
      let dept = '';
      const dm = line.match(DEPT_RE);
      if (dm && !/^(이름|성명)([\s,]|$)/.test(line)){ dept = deptOf(dm[1]); line = line.replace(dm[0], ' ').replace(/[\t,\s]+$/, '').trim(); }
      const m = line.match(/^([^\t,\d]+?)\s*[\t,]?\s*([\d\s\-]*)$/);
      const name = m ? m[1].trim() : line;
      const digits = m ? m[2].replace(/\D/g, '') : '';
      if (!name || /^(이름|성명)([\s,]|$)/.test(line)) return;   // 머리글 줄 무시
      if (digits.length < 4){ errors.push(name + ': 뒤 4자리가 아니에요' + (digits.length === 3 ? ' (엑셀에서 맨 앞 0이 빠졌을 수 있어요. 셀 서식을 텍스트로 바꿔 주세요)' : '')); return; }
      if (seen[name]){ errors.push('중복: ' + name); return; }
      seen[name] = 1;
      rows.push({ name: name, pin4: digits.slice(-4), dept: dept });
    });
    return { rows, errors };
  }
  function dongLabel(d){
    return { sido: d.sido || '', sigungu: d.sigungu || '', dong: d.bname || d.bname1 || '' };
  }
  // 엑셀이 수식으로 실행하지 않게 = + - @ 로 시작하면 앞에 ' 를 붙이고 큰따옴표로 감싼다
  function csvCell(v){
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  const core = { haversineKm, rankOffices, parseRoster, dongLabel, csvCell, DEPTS, deptOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = core; else root.core = core;
})(this);
