// 분기 규칙 자동 점검 (개발용). 실행: node tests/branching.test.js
const { chromium } = require('playwright');
const path = require('path');

const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✔ ' + msg); } else { fail++; console.log('  ✘ ' + msg); } };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);

  const visible = id => page.evaluate(id => { const el = document.querySelector(`[data-q="${id}"]`); return !!el && !el.classList.contains('hidden'); }, id);
  const radio = (id, val) => page.locator(`input[data-id="${id}"][value="${val}"]`).check();
  const fill = (id, val) => page.locator(`[data-id="${id}"]`).fill(String(val));
  const check = id => page.locator(`input[data-id="${id}"]`).check();
  const go = i => page.evaluate(i => go(i), i);
  const notes = id => page.locator(`[data-notes="${id}"]`).innerText();
  const tabVisible = i => page.evaluate(i => document.querySelector(`#steps button[data-go="${i}"]`).style.display !== 'none', i);

  console.log('[동의 잠금]');
  ok(await page.locator('#btnNext').isDisabled(), '동의 전 다음 버튼 비활성');
  ok((await notes('consent')).includes('진행할 수 없습니다'), '동의 전 경고 표시');
  await check('consent');
  ok(!(await page.locator('#btnNext').isDisabled()), '동의 후 다음 버튼 활성');

  console.log('[STEP 0~1 분기]');
  ok(!(await visible('route_etc')), '기타 경로 칸 기본 숨김');
  await radio('route', '기타'); ok(await visible('route_etc'), '기타 선택 시 표시');
  await go(1);
  ok(!(await visible('addr_real')), '실거주지 기본 숨김');
  await radio('addr_same', '다름'); ok(await visible('addr_real'), '주소 다름 → 실거주지 표시');
  await check('secret'); ok(await visible('secret_memo'), '가족 비밀 → 연락 메모 표시');
  ok(await page.locator('input[type=text][data-id*="jumin"], [data-id*="rrn"]').count() === 0, '주민번호 칸 없음');

  console.log('[STEP 2 긴급]');
  await go(2);
  ok(!(await page.locator('#badgeUrgent').isVisible()), '긴급 배지 기본 숨김');
  await check('urg_auction');
  ok(await page.locator('#badgeUrgent').isVisible(), '경매 체크 → 긴급 배지');
  ok(await visible('urg_memo'), '긴급 메모 표시');

  console.log('[STEP 3 이력]');
  await go(3);
  await radio('hist_rehab', '면책 받음');
  ok(await visible('hist_rehab_date'), '면책 날짜 칸 표시');
  const d3 = new Date(); d3.setFullYear(d3.getFullYear() - 3);
  await fill('hist_rehab_date', d3.toISOString().slice(0, 10));
  ok((await notes('hist_rehab_date')).includes('개인회생 신청 불가'), '면책 3년 전 → 개인회생 불가');
  const d6 = new Date(); d6.setFullYear(d6.getFullYear() - 6);
  await fill('hist_rehab_date', d6.toISOString().slice(0, 10));
  ok(!(await notes('hist_rehab_date')).includes('불가'), '면책 6년 전 → 경고 없음');
  await radio('hist_bk', '있음');
  await fill('hist_bk_date', d6.toISOString().slice(0, 10));
  const bk = await notes('hist_bk_date');
  ok(bk.includes('개인파산(면책) 불가') && !bk.includes('개인회생 신청 불가'), '파산 면책 6년 전 → 파산 불가만');
  await radio('hist_rehab', '없음');
  ok(!(await visible('hist_rehab_date')), '이력 없음 → 날짜 칸 숨김');
  await radio('hist_ccrs', '진행 중');
  ok((await notes('hist_ccrs')).includes('전환'), '신복위 진행 중 → 전환 검토 메모');

  console.log('[STEP 4 채무]');
  await go(4);
  for (const [name, type, amt, sec] of [['A은행', '은행', 5000, false], ['사채업자', '사채', 3000, false], ['B캐피탈', '캐피탈', 2000, true]]) {
    await page.click('#btnAddCred');
    const i = (await page.locator('.cred').count()) - 1;
    await page.locator(`[data-c="${i}"][data-f="name"]`).fill(name);
    await page.locator(`[data-c="${i}"][data-f="type"]`).selectOption(type);
    await page.locator(`[data-c="${i}"][data-f="amt"]`).fill(String(amt));
    if (sec) await page.locator(`[data-c="${i}"][data-f="sec"]`).check();
  }
  const sum = await page.locator('[data-calc="debt_sum"]').innerText();
  ok(sum.includes('1억 원') && sum.includes('2,000만 원') && sum.includes('8,000만 원'), '총 1억 / 담보 2천 / 무담보 8천 계산');
  ok((await notes('creditors')).includes('사채·지인 채무 비중 30%'), '사채 30% → 개인회생 유리 안내');
  await radio('overdue', '31~89일');
  ok((await notes('overdue')).includes('사전채무조정'), '31~89일 → 사전채무조정');
  await radio('overdue', '90일 이상');
  ok((await notes('overdue')).includes('개인워크아웃'), '90일 이상 → 개인워크아웃');
  await fill('recent12', 4000);
  ok((await notes('recent12')).includes('40%'), '최근 1년 대출 40% → 주의');
  await fill('recent6', 3500);
  ok((await notes('recent6')).includes('개인워크아웃이 제한'), '최근 6개월 35% → 워크아웃 제한 주의');
  await page.locator(`[data-c="0"][data-f="amt"]`).fill('200000');
  ok((await notes('debt_sum')).includes('개인회생 불가'), '무담보 10억 초과 → 개인회생 불가');
  await page.locator(`[data-c="0"][data-f="amt"]`).fill('5000');

  console.log('[STEP 5 원인]');
  await go(5);
  ok(!(await visible('invest_loss')), '투자 손실 칸 기본 숨김');
  await page.locator('input[data-id="cause"][value="주식·코인"]').check();
  ok(await visible('invest_loss') && await visible('invest_balance'), '주식·코인 → 손실·잔고 칸 표시');

  console.log('[STEP 6 소득]');
  await go(6);
  await radio('has_income', '없음');
  ok(!(await visible('income_type')) && !(await visible('income_month')), '소득 없음 → 세부 생략');
  ok((await notes('has_income')).includes('개인파산'), '소득 없음 → 파산 트랙');
  await radio('has_income', '있음');
  ok(await visible('income_type'), '소득 있음 → 세부 표시');
  ok(!(await visible('biz_sales')), '자영업 질문 기본 숨김');
  await page.locator('input[data-id="income_type"][value="자영업"]').check();
  ok(await visible('biz_sales') && await visible('biz_cost'), '자영업 → 매출·경비 표시');
  await page.locator('input[data-id="income_type"][value="급여(4대보험)"]').check();
  ok(await visible('severance'), '급여 → 퇴직금 표시');
  await fill('income_month', 300);

  console.log('[STEP 7 가족 / STEP 9 분기]');
  await go(7);
  await radio('marital', '미혼');
  ok(!(await visible('spouse_income_yn')), '미혼 → 배우자 소득 숨김');
  ok(!(await tabVisible(9)), '미혼 → STEP 9 숨김');
  await radio('marital', '이혼');
  ok(await visible('divorce_date') && await visible('divorce_split') && await visible('child_support'), '이혼 → 이혼·분할·양육비 질문');
  ok(!(await tabVisible(9)), '이혼 → STEP 9 숨김');
  await radio('divorce_split', '있음(내가 넘겨줌)');
  const d1 = new Date(); d1.setFullYear(d1.getFullYear() - 1);
  await fill('divorce_date', d1.toISOString().slice(0, 10));
  ok((await notes('divorce_split')).includes('빼돌리기'), '최근 이혼+재산 넘김 → 주의');
  await radio('marital', '사별');
  ok(!(await tabVisible(9)) && !(await visible('divorce_date')), '사별 → STEP 9·이혼질문 숨김');
  await radio('marital', '기혼');
  ok(await tabVisible(9) && await visible('spouse_income_yn'), '기혼 → STEP 9·배우자 소득 표시');
  await fill('kids', 2);
  await radio('spouse_income_yn', '없음');
  let hh = await page.locator('[data-calc="household"]').innerText();
  ok(/가구원 수\s+4인/.test(hh), '외벌이 + 자녀 2 → 4인');
  await radio('spouse_income_yn', '있음');
  await fill('spouse_income', 200);
  hh = await page.locator('[data-calc="household"]').innerText();
  ok(/가구원 수\s+2\.2인/.test(hh), '맞벌이(300:200) + 자녀 2 → 1+2×0.6 = 2.2인');
  await radio('marital', '별거');
  ok(await tabVisible(9), '별거 → STEP 9 표시 (부록 B 기준)');

  console.log('[STEP 8 재산]');
  await go(8);
  await radio('re_has', '있음');
  await fill('re_value', 50000);
  ok((await notes('asset_sum')).includes('불가'), '재산 5억 > 채무 1억 → 불가 경고');
  await radio('re_has', '없음');
  ok(!(await notes('asset_sum')).includes('불가'), '부동산 없음 → 경고 해제 (숨긴 값 제외)');
  await radio('disposal', '있음');
  ok((await notes('disposal_memo')).includes('명의 이전'), '재산 처분 → 주의');

  console.log('[STEP 이동 / 임시보관]');
  await radio('marital', '미혼').catch(() => {});
  await go(7); await radio('marital', '미혼');
  await go(8);
  await page.click('#btnNext');
  ok(await page.evaluate(() => cur) === 10, 'STEP 8 다음 → (STEP 9 건너뜀) STEP 10');
  await page.click('#btnPrev');
  ok(await page.evaluate(() => cur) === 8, 'STEP 10 이전 → STEP 8');
  await go(12);
  ok((await page.locator('[data-calc="docs"]').innerText()).includes('증권·코인 거래내역'), '서류 목록 자동 반영');
  await page.waitForTimeout(600);
  await page.reload();
  ok(await page.locator('#restore').isVisible(), '새로고침 후 임시보관 복원 안내');
  await page.click('#btnRestore');
  ok(await page.evaluate(() => A.marital === '미혼' && CRED.length === 3), '복원 후 입력값 유지');

  console.log('[모바일 화면]');
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  ok(!overflow, '휴대폰 폭에서 가로 스크롤 없음');

  ok(errors.length === 0, '스크립트 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
