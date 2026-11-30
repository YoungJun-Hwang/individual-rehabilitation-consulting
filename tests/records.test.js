// 3차: 기록 저장·검색·불러오기·삭제, 엑셀, 백업, 기준값 설정 자동 점검. 실행: node tests/records.test.js
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const OUT = process.env.XLSX_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'irc-'));
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔ ' + m); } else { fail++; console.log('  ✘ ' + m); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(url);
  const fillCase = async (name, phone, amt) => {
    await page.click('#btnNew');
    await page.locator('input[data-id="consent"]').check();
    await page.evaluate(() => go(1));
    await page.locator('[data-id="name"]').fill(name);
    await page.locator('[data-id="phone"]').fill(phone);
    await page.locator('[data-id="birth_year"]').fill('1980');
    await page.evaluate(() => go(4));
    await page.click('#btnAddCred');
    await page.locator('[data-c="0"][data-f="name"]').fill('A은행');
    await page.locator('[data-c="0"][data-f="type"]').selectOption('은행');
    await page.locator('[data-c="0"][data-f="amt"]').fill(String(amt));
    await page.evaluate(() => go(6));
    await page.locator('input[data-id="has_income"][value="있음"]').check();
    await page.locator('input[data-id="income_type"][value="급여(4대보험)"]').check();
    await page.locator('[data-id="income_month"]').fill('300');
  };

  console.log('[기록 저장]');
  await fillCase('김철수', '010-1111-2222', 6000);
  ok((await page.locator('#saved').innerText()).includes('저장 안 됨'), '저장 전 "저장 안 됨" 표시');
  await page.click('#btnSave');
  ok((await page.locator('#saved').innerText()).includes('저장됨'), '저장 후 "저장됨" 표시');
  await page.locator('[data-id="income_month"]').fill('320');
  ok((await page.locator('#saved').innerText()).includes('저장 안 됨'), '수정하면 다시 "저장 안 됨"');
  await page.click('#btnSave');
  ok(await page.evaluate(() => readRecs().length) === 1, '같은 상담 다시 저장 → 기록 1건 유지 (덮어쓰기)');
  await fillCase('이영희', '010-3333-4444', 9000);
  await page.click('#btnSave');
  ok(await page.evaluate(() => readRecs().length) === 2, '새 상담 저장 → 기록 2건');

  console.log('[검색·불러오기]');
  await page.click('#btnRecs');
  ok(await page.locator('.rec').count() === 2, '기록 목록 2건 표시');
  await page.locator('#recSearch').fill('철수');
  ok(await page.locator('.rec').count() === 1, '"철수" 검색 → 1건');
  await page.locator('#recSearch').fill('3333');
  ok(await page.locator('.rec').count() === 1 && (await page.locator('.rec').innerText()).includes('이영희'), '연락처 검색 → 이영희');
  await page.locator('#recSearch').fill('철수');
  await page.locator('.rec button[data-rload]').click();
  ok(await page.evaluate(() => A.name === '김철수' && A.income_month === '320' && CRED.length === 1), '불러오기 → 김철수 내용 복원');
  ok(await page.evaluate(() => cur) === 11, '불러오면 결과(STEP 11) 화면으로 이동');

  console.log('[엑셀 — 한 건]');
  let [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-calc="result"] button[data-xls]').click()]);
  const f1 = path.join(OUT, 'one.xlsx'); await dl.saveAs(f1);
  ok(dl.suggestedFilename().startsWith('상담_김철수_') && dl.suggestedFilename().endsWith('.xlsx'), '파일 이름: ' + dl.suggestedFilename());

  console.log('[엑셀 — 목록]');
  await page.click('#btnRecs');
  [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExportAll')]);
  const f2 = path.join(OUT, 'all.xlsx'); await dl.saveAs(f2);
  ok(dl.suggestedFilename().startsWith('상담목록_'), '목록 파일 이름: ' + dl.suggestedFilename());

  console.log('[백업 내보내기 / 삭제 / 가져오기]');
  [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackup')]);
  const f3 = path.join(OUT, 'backup.json'); await dl.saveAs(f3);
  const bk = JSON.parse(fs.readFileSync(f3, 'utf8'));
  ok(bk.app === 'irc-consult-checklist' && bk.records.length === 2, '백업 파일에 기록 2건');
  await page.locator('#recSearch').fill('');
  await page.locator('.rec button[data-rdel]').first().click();
  ok(await page.evaluate(() => readRecs().length) === 1, '삭제 → 1건');
  await page.setInputFiles('#importFile', f3);
  await page.waitForFunction(() => readRecs().length === 2);
  ok(await page.evaluate(() => readRecs().length) === 2, '백업 가져오기 → 2건 복구');
  await page.setInputFiles('#importFile', f3);
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => readRecs().length) === 2, '같은 백업 다시 가져와도 중복 없음');
  await page.evaluate(() => closeModal());

  console.log('[기준값 설정]');
  const before = await page.evaluate(() => plan().ccrsMonthly);
  await page.click('#badgeCfg');
  await page.locator('[data-cfg="ccrs.reductionPct"]').fill('60');
  await page.locator('[data-cfg="ccrs.years"]').fill('10');
  await page.locator('[data-cfg="living.1"]').fill('1600000');
  await page.click('#btnCfgSave');
  const after = await page.evaluate(() => ({ m: plan().ccrsMonthly, liv: plan().livingWon }));
  ok(Math.abs(before - 6000 * 0.5 / 96) < 0.01 && Math.abs(after.m - 6000 * 0.4 / 120) < 0.01, `감면 60%·10년 반영 (월 ${before.toFixed(2)} → ${after.m.toFixed(2)}만)`);
  ok(after.liv === 1600000, '1인 생계비 변경 반영');
  await page.reload();
  ok(await page.evaluate(() => CFG.ccrs.reductionPct === 60 && CFG.living[1] === 1600000), '새로고침 후에도 기준값 유지');
  await page.click('#badgeCfg');
  await page.locator('[data-cfg="living.3"]').fill('100');
  await page.click('#btnCfgSave');
  ok(await page.evaluate(() => CFG.living[3]) !== 100, '잘못된 값(3인 < 2인)은 저장 거부');
  await page.click('#btnCfgReset');
  ok(await page.evaluate(() => CFG.ccrs.reductionPct === 50 && CFG.living[1] === 1538543), '기본값으로 되돌리기');
  await page.evaluate(() => closeModal());

  console.log('[개인정보: 외부 통신 차단]');
  const blocked = await page.evaluate(async () => { try { await fetch('https://example.com'); return false; } catch (e) { return true; } });
  ok(blocked, '페이지에서 외부 서버로 요청 불가 (CSP)');

  ok(errors.length === 0, '스크립트 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}  (파일: ${OUT})`);
  process.exit(fail ? 1 : 0);
})();
