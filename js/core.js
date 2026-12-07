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
  // 한 줄에 한 명: "이름 [구분] 번호" — 구분은 탭·쉼표·공백. 번호는 숫자만 뽑아 마지막 4자리.
  function parseRoster(text){
    const rows = [], errors = [], seen = {};
    String(text || '').split(/\r?\n/).forEach(line => {
      line = line.trim();
      if (!line) return;
      const m = line.match(/^([^\t,\d]+?)\s*[\t,]?\s*([\d\s\-]*)$/);
      const name = m ? m[1].trim() : line;
      const digits = m ? m[2].replace(/\D/g, '') : '';
      if (!name || /^(이름|성명)$/.test(name)) return;           // 머리글 줄 무시
      if (digits.length < 4){ errors.push(name + ': 번호 4자리가 없어요'); return; }
      if (seen[name]){ errors.push('중복: ' + name); return; }
      seen[name] = 1;
      rows.push({ name: name, pin4: digits.slice(-4) });
    });
    return { rows, errors };
  }
  function dongLabel(d){
    return { sido: d.sido || '', sigungu: d.sigungu || '', dong: d.bname || d.bname1 || '' };
  }
  const core = { haversineKm, rankOffices, parseRoster, dongLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = core; else root.core = core;
})(this);
