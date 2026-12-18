// 2차 계산·검토 후보 절차·요약 1장 자동 점검. 실행: node tests/calc.test.js
const { chromium } = require('playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔ ' + m); } else { fail++; console.log('  ✘ ' + m); } };
const near = (a, b) => Math.abs(a - b) < 0.01;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  const set = (a, cred) => page.evaluate(([a, cred]) => { A = a; CRED = cred; renderAll(); refresh(); }, [a, cred]);
  const P = () => page.evaluate(() => { const p = plan(); const c = candidates();
    return { inc: p.inc, living: p.livingWon, avail: p.avail, liq: p.liq, months: p.months, t36: p.t36, ccrsPay: p.ccrsPay, ccrsMonthly: p.ccrsMonthly,
      list: c.list.map(x => ({ name: x.name, st: x.st, no: x.no })), primary: c.primary && c.primary.name, over: c.overAsset }; });

  const base = { consent: true, name: '홍길동', birth_year: 1985, has_income: '있음', income_type: ['급여(4대보험)'], income_month: 300,
    marital: '미혼', kids: 0, overdue: '90일 이상' };
  const cred = [{ name: 'A은행', type: '은행', amt: 3000 }, { name: 'B카드', type: '카드', amt: 2000 }, { name: '지인', type: '지인', amt: 1000 }];

  console.log('[사례 1: 미혼, 월 300만, 무담보 6천만]');
  await set({ ...base, cash: 500 }, cred);
  let r = await P();
  ok(r.living === 1538543, '1인 기준 생계비 1,538,543원');
  ok(near(r.avail, 300 - 153.8543), '월 가용소득 = 300 − 153.85 = 146.15만');
  ok(r.months === 36, '청산가치 500만 → 36개월');
  ok(r.primary === '개인회생', '1순위 검토 후보: 개인회생');
  ok(near(r.ccrsPay, 2500) && near(r.ccrsMonthly, 2500 / 96), '신복위: 협약 5천 × 50% = 2,500만, 96개월 월 26.04만');
  ok(r.list.find(x => x.name.startsWith('신용회복')).st === 'ok', '신복위 워크아웃 검토 후보');
  ok(r.list.find(x => x.name === '개인파산').st === 'low', '개인파산 우선순위 낮음');

  console.log('[사례 2: 예금 5,500만 → 기간 연장]');
  await set({ ...base, cash: 5500 }, cred);
  r = await P();
  ok(r.months === 37, '(5,500 − 압류금지 185) ÷ 146.15 → 37개월');
  ok(r.primary === '개인회생', '여전히 개인회생 후보');

  console.log('[사례 3: 재산 > 채무]');
  await set({ ...base, cash: 10000 }, cred);
  r = await P();
  ok(r.over && r.list.find(x => x.name === '개인회생').st === 'no' && r.list.find(x => x.name === '개인파산').st === 'no', '회생·파산 모두 어려움');

  console.log('[사례 4: 소득 없음]');
  await set({ ...base, has_income: '없음' }, cred);
  r = await P();
  ok(r.primary === '개인파산', '1순위 검토 후보: 개인파산');
  ok(r.list.find(x => x.name === '개인회생').st === 'no', '개인회생 어려움 (소득 없음)');

  console.log('[사례 5: 맞벌이 2.2인 비례 생계비]');
  await set({ ...base, marital: '기혼', spouse_income_yn: '있음', spouse_income: 200, kids: 2 }, cred);
  r = await P();
  ok(r.living === 2658744, '2.2인 → 2,519,575 + (3,215,422−2,519,575)×0.2 = 2,658,744원');

  console.log('[사례 6: 면책 3년 전 / 6개월 신규 40%]');
  const d3 = new Date(); d3.setFullYear(d3.getFullYear() - 3);
  await set({ ...base, hist_rehab: '면책 받음', hist_rehab_date: d3.toISOString().slice(0, 10), recent6: 2400 }, cred);
  r = await P();
  ok(r.list.find(x => x.name === '개인회생').st === 'no', '개인회생 어려움 (면책 5년 이내)');
  ok(r.list.find(x => x.name === '개인파산').no.some(t => t.includes('개인회생 면책')), '개인파산에도 개인회생 면책 5년 사유');
  ok(r.list.find(x => x.name.startsWith('신용회복')).no.some(t => t.includes('최근 6개월')), '신복위: 6개월 신규 40% 제한');

  console.log('[사례 7: 자영업 순이익 자동]');
  await set({ ...base, income_type: ['자영업'], income_month: '', biz_sales: 800, biz_cost: 550 }, cred);
  r = await P();
  ok(r.inc === 250, '매출 800 − 경비 550 = 소득 250만');

  console.log('[요약 화면 / 인쇄]');
  await set({ ...base, cash: 500, staff: '김상담', rent: 40 }, cred);
  await page.evaluate(() => go(11));
  const txt = await page.locator('[data-calc="result"]').innerText();
  for (const k of ['총 채무', '담보 / 무담보', '월 소득', '가구원 수', '기준 생계비', '예상 월 가용소득', '대략적 청산가치', '검토 후보 절차', '경고 사항', '준비 서류', '1차 참고용', '변호사', '법원'])
    ok(txt.includes(k), `요약에 "${k}" 포함`);
  ok(txt.includes('★ 1순위'), '1순위 표시');
  await page.evaluate(() => { $('#printRoot').innerHTML = summaryHTML(); });
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  require('fs').writeFileSync(process.env.PDF_OUT || '/dev/null', pdf);
  ok(pages === 1, `요약 인쇄가 A4 1장 (${pages}쪽)`);
  ok(errors.length === 0, '스크립트 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
