// 6차: 서울회생법원 실무준칙·회생위원 직무편람 반영 점검. 실행: node tests/practice.test.js
const { chromium } = require('playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔ ' + m); } else { fail++; console.log('  ✘ ' + m); } };
const near = (a, b) => Math.abs(a - b) < 0.01;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-18T10:00:00'));
  await page.goto(url);
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} CFG = mergeCfg(null); });
  const set = (a, cred) => page.evaluate(([a, cred]) => { A = a; CRED = cred; renderAll(); refresh(); }, [a, cred]);
  const ev = f => page.evaluate(f);
  const notes = () => ev(() => activeNotes().map(x => x.lv + ':' + x.text));

  const base = { consent: true, name: '홍길동', birth_year: 1985, has_income: '있음', income_type: ['급여(4대보험)'], income_month: 300,
    marital: '미혼', kids: 0, overdue: '90일 이상' };
  const bank = [{ name: 'A은행', type: '은행', amt: 3000 }, { name: 'B카드', type: '카드', amt: 1000 }];

  console.log('[취약채무자 — 준칙 제424호 7호]');
  await set({ ...base, min_wage2y: true, recent12: 0 }, bank);
  let r = await ev(() => plan().short);
  ok(r.why.includes('취약채무자') && r.vu.all, '최저임금 미만 + 4천만 + 개인채권자 없음 + 1년 신규 0 → 취약채무자');
  await set({ ...base, min_wage2y: true, recent12: 0 }, [...bank, { name: '지인', type: '지인', amt: 500 }]);
  ok(!(await ev(() => plan().short.why.includes('취약채무자'))), '지인 채권자 있으면 해당 없음');
  await set({ ...base, min_wage2y: true }, bank);
  ok(!(await ev(() => vulnerable().all)), '최근 1년 신규 채무 미입력 → 확정 안 함');
  await set({ ...base, min_wage2y: true, recent12: 0 }, [{ name: 'A', type: '은행', amt: 6000 }]);
  ok(!(await ev(() => vulnerable().all)), '채무 6천만 → 5천만 초과로 해당 없음');
  ok((await notes()).some(x => x.includes('취약채무자 요건') && x.includes('✖')), '요건 체크 안내 표시');

  console.log('[임차보증금 — 소액임차인·전세대출 질권]');
  const rent = { ...base, region_zone: '서울', deposit_type: '전세', deposit_amt: 15000, deposit_owner: '본인', deposit_moved: '했음' };
  const dliq = () => ev(() => depositInfo().liq);
  await set(rent, bank); ok(near(await dliq(), 9500), '서울·전입 1.5억 → 1.5억 − 5,500 = 9,500만');
  await set({ ...rent, deposit_loan: 5000, deposit_pledge: '질권·채권양도 설정됨' }, bank); ok(near(await dliq(), 4500), '질권 대출 5천 공제 → 4,500만');
  await set({ ...rent, deposit_loan: 5000, deposit_pledge: '보증서 대출(HF·HUG·SGI)만' }, bank); ok(near(await dliq(), 9500), '보증서 대출만 → 공제 안 함');
  ok((await notes()).some(x => x.startsWith('caution') && x.includes('질권 없이')), '보증서 대출 경고');
  await set({ ...rent, deposit_moved: '안 했음' }, bank); ok(near(await dliq(), 15000), '전입신고 없음 → 전액');
  ok((await notes()).some(x => x.includes('전입신고가 없으면')), '전입신고 경고');
  await set({ ...rent, deposit_owner: '공동(본인·배우자)' }, bank); ok(near(await dliq(), 2000), '공동명의 → 7,500 − 5,500 = 2,000만');
  await set({ ...rent, region_zone: '그 밖의 지역' }, bank);
  ok(near(await dliq(), 12500) && await ev(() => depositInfo().small === false), '그 밖 지역 → 2,500만 공제, 기준 초과 표시');
  await set({ ...rent, deposit_lh: true, deposit_lh_amt: 9000, deposit_amt: 12000 }, bank); ok(near(await dliq(), 0), 'LH 지원금 9천 제외 → 3천 − 5,500 → 0');
  await set({ ...rent, jeonse_fraud: true }, bank); ok(near(await dliq(), 0), '전세사기(반환보증 없음) → 제외');
  await set({ ...rent, jeonse_fraud: true, deposit_guard: true }, bank); ok(near(await dliq(), 9500), '반환보증 있음 → 포함');
  await set({ ...base, deposit_type: '월세', deposit_amt: 1000, deposit_owner: '본인' }, bank);
  ok((await notes()).some(x => x.includes('지역 구분을 선택')), '지역 미선택 안내');

  console.log('[예금·보험·퇴직금 면제]');
  await set({ ...base, cash: 300, insurance: 200, insurance_save: 100, insurance_loan: 50 }, bank);
  ok(near(await ev(() => assets().liq), 115 + 100), '예금 300 − 185 = 115, 보험 (200−150) + 100 − 50 = 100');
  await set({ ...base, retire_type: '퇴직연금(DB·DC)', severance: 2000 }, bank);
  ok(await ev(() => v('severance') === undefined) && near(await ev(() => assets().liq), 0), '퇴직연금 → 퇴직금 질문 숨김, 0원');
  await set({ ...base, retire_type: '일반 퇴직금', severance: 1000, tenure: '8개월' }, bank);
  ok(near(await ev(() => assets().liq), 0), '재직 8개월 → 퇴직금 0원');
  await set({ ...base, retire_type: '일반 퇴직금', severance: 1000, tenure: '2년 3개월' }, bank);
  ok(near(await ev(() => assets().liq), 500), '재직 2년 3개월 → 1/2 = 500만');

  console.log('[부양가족 — 무소득 배우자·서울 70~130% 기준]');
  await set({ ...base, marital: '기혼', spouse_income_yn: '없음' }, bank);
  r = await ev(() => household());
  ok(r.total === 1 && r.spouseOut, '자녀 없는 무소득 배우자 → 부양가족 제외 (1인)');
  await set({ ...base, marital: '기혼', spouse_income_yn: '없음', spouse_care: true }, bank);
  ok(await ev(() => household().total) === 2, '배우자 질병·장애 체크 → 2인');
  await set({ ...base, marital: '기혼', spouse_income_yn: '없음', kids: 1 }, bank);
  ok(await ev(() => household().total) === 3, '자녀 1명 → 배우자 포함 3인');
  await set({ ...base, marital: '기혼', spouse_income_yn: '있음', spouse_income: 250, kids: 2 }, bank);
  r = await ev(() => household());
  ok(r.seoulKids === 1 && r.seoulTotal === 2, '배우자 소득 83% → 서울 실무 자녀 절반(1명), 2인 참고값');
  ok((await notes()).some(x => x.includes('70% 미만이면 자녀 전부')), '서울 실무 참고 안내');

  console.log('[외부 회생위원 — 준칙 제401호]');
  await set(base, [{ name: 'A', type: '은행', amt: 16000 }]);
  ok((await ev(() => extTrustee())).some(x => x.includes('급여소득자 총채무')), '급여 1.6억 → 외부 회생위원');
  await set(base, bank); ok((await ev(() => extTrustee())).length === 0, '급여 4천 → 해당 없음');
  await set({ ...base, job_flags: ['보험설계사·영업·방문판매 등 성과급'] }, bank);
  ok((await ev(() => extTrustee())).some(x => x.includes('성과급')), '보험설계사 → 외부 회생위원');
  ok((await ev(() => docList().map(x => x[0]))).some(x => x.includes('수수료 지급명세서')), '성과급 직종 서류');
  ok((await ev(() => candidates().list.find(x => x.name === '개인회생').warn)).some(x => x.includes('외부 회생위원')), '검토 후보 경고에 표시');

  console.log('[추가 생계비 한도 — 2026년도 생계비검토위원회 의결]');
  await set({ ...base, region_zone: '서울', rent: 60, edu: 30, kids: 1, medical: 20, medical_proof: '있음' }, bank);
  r = await ev(() => plan().ex);
  const hh = await ev(() => Math.round(household().total));
  ok(hh === 2 && near(r.rent, 60) && near(r.edu, 20) && near(r.medical, 20 - 10.5822), '2인: 월세 60(한도 98.2 이내), 교육비 1인당 20, 의료비 10.58 초과분');
  await set({ ...base, region_zone: '서울', edu: 50, kids: 2, marital: '이혼' }, bank);
  ok(near(await ev(() => plan().ex.edu), 40), '자녀 2명 → 교육비 한도 40만');
  await set({ ...base, region_zone: '서울', edu: 80, kids: 1, edu_special: true, marital: '이혼' }, bank);
  ok(near(await ev(() => plan().ex.edu), 50), '특수교육비 → 1인당 50만');
  await set({ ...base, region_zone: '그 밖의 지역', rent: 60 }, bank);
  ok(near(await ev(() => plan().ex.rent), 17.6762), '그 밖 지역 1인 월세 → 한도 176,762원');
  await set({ ...base, region_zone: '서울', rent: 50, utilities: 15 }, bank);
  r = await ev(() => plan().ex);
  ok(near(r.rent + r.util, 58.9208) && near(r.util, 15 * 58.9208 / 65), '서울 1인 월세 50 + 공과금 15 → 주거비 한도 589,208원 안에서 인정');
  ok(await ev(() => plan().extra) > 58 && (await ev(() => summaryHTML())).includes('공과금'), '요약에 공과금 표시');
  await set({ ...base, income_month: 1000 }, bank);
  ok((await notes()).some(x => x.includes('기타생계비')), '소득이 기준 중위소득 150% 초과 → 기타생계비 안내');
  ok(!(await ev(() => { A = { ...A, income_month: 300 }; return activeNotes().some(x => x.text.includes('기타생계비')); })), '월 300 → 기타생계비 안내 없음');

  console.log('[성년 자녀 부양가족 — 2026년 기준]');
  await set({ ...base, marital: '이혼', kids: 1, adult_kids: 1 }, bank);
  r = await ev(() => household());
  ok(r.total === 3 && r.adultKids === 1, '미성년 1 + 만 19~20세 무소득 1 → 3인');
  ok(!(await ev(() => plan().short.why.some(x => x.includes('자녀 2명')))), '성년 자녀는 단축 요건(미성년 2명)에 넣지 않음');

  console.log('[경고·보정 대비]');
  await set({ ...base, job_recent: true, pay_down: true, ins_premium: 50, recent_events: ['부동산 매각', '상속(상속재산 분할협의 포함)'] }, bank);
  const N = await notes();
  ok(N.some(x => x.includes('이전 경력·소득 자료')), '최근 취업 경고');
  ok(N.some(x => x.includes('이유를 소명하지 못하면')), '소득 감소 이직 경고');
  ok(N.some(x => x.includes('월 보험료') && x.includes('17%')), '보험료 과다 경고 (50/300)');
  ok(N.some(x => x.includes('부동산 매각 대금')) && N.some(x => x.includes('분할협의')), '최근 2년 매각·상속 경고');
  await set({ ...base, birth_year: 1968 }, bank);
  ok((await notes()).some(x => x.includes('정년')), '58세 급여 → 정년 안내');
  await set({ ...base, income_month: 100 }, bank);
  ok((await ev(() => candidates().list.find(x => x.name === '개인회생').no)).some(x => x.includes('제407호')), '소득 < 생계비 → 파산 전환 권유 안내');

  console.log('[상황별 진행 방법]');
  await set({ ...base, income_type: ['자영업'], income_month: 250, biz_kind: '치킨집', hist_rehab: '폐지·기각', cause: ['도박'] }, bank);
  const S = await ev(() => scenarios());
  const T = S.map(x => x.t);
  ok(T.includes('영업소득자 (자영업·3.3% 사업소득)') && S.find(x => x.t.startsWith('영업소득자')).s.some(x => x.includes('음식점')), '자영업(치킨집) → 영업소득자 + 음식점 안내');
  ok(T.includes('재신청 (이전 개인회생 폐지·기각)') && T.includes('도박 채무'), '재신청·도박 상황');
  ok(T[T.length - 1].startsWith('공통'), '공통 준수사항은 항상 마지막');
  await ev(() => go(11));
  ok(await page.locator('[data-calc="scenario"]').innerText().then(t => t.includes('문제 예방')), 'STEP 11에 상황별 진행 방법 표시');
  ok(await ev(() => summaryHTML().includes('적용 상황')), '요약에 적용 상황 한 줄');
  ok(await ev(() => consultSheets().some(x => x.name === '상황별 진행' && x.rows.length > 5)), '엑셀에 상황별 진행 시트');

  console.log('[기준값]');
  const c = await ev(() => { const m = mergeCfg({ shortMaxDebt: 15000, shortMinRatePct: 20, smallTenant: { z1: [20000, 6000], z2: [1] } }); return [m.shortMaxDebt, m.smallTenant.z1, m.smallTenant.z2, m.vulnerableMaxDebt]; });
  ok(c[0] === undefined && c[1][1] === 6000 && c[2][1] === 4800 && c[3] === 5000, '예전 저장값 정리 / 지역표 부분 저장 / 새 기본값');
  const old = await ev(() => { const m = mergeCfg({ housingCap: { z1: [47.87, 78.56, 100.66, 122.76] }, eduCap: 18, medicalBase: [0, 5.62, 9.28, 11.88, 14.44] }); return [m.housingCap.z1[0], m.eduCap, m.medicalBase[1], m.extraYear]; });
  ok(near(old[0], 58.9208) && old[1] === 20 && near(old[2], 6.4619) && old[3] === 2026, '2024년 기준이 저장돼 있어도 2026년 기준으로 교체');
  const kept = await ev(() => { const m = mergeCfg({ extraYear: 2026, eduCap: 25 }); return m.eduCap; });
  ok(kept === 25, '2026년 기준으로 직접 고친 값은 유지');
  ok(await ev(() => { showSettings(); const has = !!document.querySelector('[data-cfg="smallTenant.z1.1"]') && !!document.querySelector('[data-cfg="housingCap.z4.3"]'); closeModal(); return has; }), '설정 화면에 새 기준값');

  ok(errors.length === 0, '스크립트 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
