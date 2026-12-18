// 생계비 연도 전환·변제기간 단축·최저변제액·법원 비용·청산가치 추가 항목 점검. 실행: node tests/rules2027.test.js
const { chromium } = require('playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔ ' + m); } else { fail++; console.log('  ✘ ' + m); } };
const near = (a, b) => Math.abs(a - b) < 0.01;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function open(date) {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.setFixedTime(new Date(date + 'T10:00:00'));
    await page.goto(url);
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} CFG = mergeCfg(null); });
    return page;
  }
  const set = (page, a, cred) => page.evaluate(([a, cred]) => { A = a; CRED = cred; renderAll(); refresh(); }, [a, cred]);
  const P = page => page.evaluate(() => { const p = plan(); const c = candidates();
    return { living: p.livingWon, year: p.tableYear, avail: p.avail, liq: p.liq, next: p.next, short: p.short, minRepay: p.minRepay, cost: p.cost,
      fullMonths: p.fullMonths, rwhy: c.list.find(x => x.name === '개인회생').why, rwarn: c.list.find(x => x.name === '개인회생').warn }; });

  const base = { consent: true, name: '홍길동', birth_year: 1985, has_income: '있음', income_type: ['급여(4대보험)'], income_month: 300,
    marital: '미혼', kids: 0, overdue: '90일 이상' };
  const cred = [{ name: 'A은행', type: '은행', amt: 3000 }, { name: 'B카드', type: '카드', amt: 2000 }, { name: '지인', type: '지인', amt: 1000 }];

  console.log('[생계비 연도 전환]');
  let page = await open('2026-12-07');
  await set(page, base, cred);
  let r = await P(page);
  ok(r.year === 2026 && r.living === 1538543, '2026-12-07: 2026년 1인 1,538,543원');
  ok(r.next && r.next.year === 2027 && r.next.livingWon === 1641625, '2027년 적용 시 비교값 1,641,625원 표시');
  ok(await page.evaluate(() => /2027년 생계비 적용 시/.test(summaryHTML())), '요약에 2027년 비교 행');
  await page.close();
  page = await open('2027-01-02');
  await set(page, base, cred);
  r = await P(page);
  ok(r.year === 2027 && r.living === 1641625 && !r.next, '2027-01-02: 2027년 1인 1,641,625원 자동 적용');
  ok(near(r.avail, 300 - 164.1625), '가용소득 = 300 − 164.16');
  await set(page, { ...base, marital: '기혼', spouse_income_yn: '없음', kids: 4 }, cred);
  r = await P(page);
  ok(r.living === 5477521, '2027년 6인 5,477,521원');
  ok(await page.evaluate(() => $('#badgeCfg').textContent.includes('2027')), '기준값 배지 2027');

  console.log('[변제기간 단축]');
  await set(page, { ...base, birth_year: 2000, income_month: 400 }, cred);
  r = await P(page);
  ok(r.short.eligible && r.short.why.some(x => x.includes('30세 미만')), '만 26세 → 단축 대상');
  ok(r.short.ex.some(x => x.includes('개인 채권자')) === false, '지인 1명은 제외 사유 아님');
  ok(r.short.ok && r.rwhy.some(x => x.includes('단축')), '단축 검토 대상 표시');
  await set(page, { ...base, birth_year: 2000, income_month: 400, cause: ['도박'] }, cred);
  r = await P(page);
  ok(r.short.ok && r.short.risk.some(x => x.includes('도박')), '도박 채무 → 준칙 제424호상 제외 사유 아님, 법원 고려사항으로 표시');
  ok(r.rwarn.some(x => x.includes('달리 정할 수') && x.includes('도박')), '경고에 법원 고려사항(③항)');
  await set(page, { ...base, kids: 2, marital: '기혼', spouse_income_yn: '없음', income_month: 200 }, [{ name: 'A', type: '은행', amt: 20000 }]);
  r = await P(page);
  ok(r.short.why.some(x => x.includes('자녀 2명')) && !r.short.ex.some(x => x.includes('채무 총액')), '자녀 2명 대상 / 채무 2억은 제외 사유 아님 (준칙 제424호)');
  await set(page, { ...base, income_month: 400 }, cred);
  r = await P(page);
  ok(!r.short.eligible, '39세·자녀 없음 → 해당 없음');

  console.log('[원금 3년 내 전액 변제]');
  await set(page, { ...base, income_month: 500 }, cred);
  r = await P(page);
  ok(r.fullMonths === Math.ceil(6000 / (500 - 164.1625)), `무담보 6천 → ${r.fullMonths}개월 전액 변제 가능`);

  console.log('[최저변제액·법원 비용]');
  ok(near(await page.evaluate(() => minRepayOf(4000)), 200), '채무 4천 → 200만 (5%)');
  ok(near(await page.evaluate(() => minRepayOf(10000)), 400), '채무 1억 → 400만 (3%+100만)');
  ok(near(await page.evaluate(() => minRepayOf(200000)), 3000), '채무 20억 → 한도 3천만');
  ok(await page.evaluate(() => courtCost(10).postal) === 495000, '채권자 10명 송달료 495,000원');
  r = await P(page);
  ok(r.cost.cnt === 3 && r.cost.postal === (10 + 24) * 5500 && r.cost.stamp === 28800, '채권자 3명 → 송달료 187,000원 + 인지대 28,800원');
  await set(page, { ...base, income_month: 170 }, cred);
  r = await P(page);
  ok(r.rwarn.some(x => x.includes('최저변제액')), '가용소득 적어 총액 < 최저변제액 → 경고');

  console.log('[청산가치 추가 항목]');
  await set(page, { ...base, cash: 100, cause: ['도박'], gamble_amt: 500, recent12: 1000, unexplained_amt: 300,
    preferential: '있음', preferential_amt: 200, marital: '기혼', spouse_income_yn: '없음', sp_has: '있음', sp_trust: '있음', sp_trust_amt: 400 }, cred);
  r = await P(page);
  const spShown = await page.evaluate(() => v('sp_trust_amt') !== undefined);
  ok(near(r.liq, 0 + 500 + 300 + 200 + (spShown ? 400 : 0)), `청산가치 = 예금 100(압류금지 185 이하 → 0) + 도박 500 + 소명불가 300 + 편파 200${spShown ? ' + 배우자 명의신탁 400' : ''} (${r.liq}만)`);
  const rows = await page.evaluate(() => assets().rows.filter(x => x[2] > 0).map(x => x[0]));
  ok(rows.includes('도박 사용액') && rows.includes('사용처 소명 못 한 대출금') && rows.includes('편파변제 금액 (부인권 대상)'), '청산가치 항목 표시');
  await set(page, { ...base, car_has: '있음', car_value: 800, car_loan: 0, car_disabled: true }, cred);
  r = await P(page);
  ok(r.liq === 0, '장애인용 경형차 → 청산가치 제외');

  console.log('[새 질문 표시]');
  await set(page, { ...base, recent12: 0 }, cred);
  ok(await page.evaluate(() => v('unexplained_amt') === undefined), '최근 대출 0 → 소명 금액 질문 숨김');
  await set(page, { ...base, kids: 1, marital: '이혼' }, cred);
  ok(await page.evaluate(() => v('single_parent') !== undefined || !document.querySelector('[data-q="single_parent"]').classList.contains('hidden')), '자녀 있고 이혼 → 한부모 질문 표시');

  console.log('[묻는 이유 표시]');
  ok(await page.evaluate(() => { const all = STEPS.flatMap(s => s.qs.map(q => q.id)); return Object.keys(WHY).every(k => all.includes(k)); }), '묻는 이유가 실제 질문에만 연결됨');
  ok(await page.evaluate(() => !!document.querySelector('[data-q="debt_rough"] [data-why]')), '총 채무액 질문 옆에 묻는 이유 표시');
  await page.setViewportSize({ width: 1280, height: 900 });
  ok(await page.evaluate(() => { syncWhy(); return document.querySelector('[data-why]').open; }), '넓은 화면: 펼쳐서 표시');
  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.evaluate(() => { syncWhy(); return !document.querySelector('[data-why]').open; }), '휴대폰: 접어서 표시');
  await page.close();
  ok(errors.length === 0, '스크립트 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
