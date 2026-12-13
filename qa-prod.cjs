
const { chromium } = require('playwright');
const path = require('path');

const TARGETS = [
  { name: 'vercel',    url: 'https://outplay-analysis.vercel.app/import' },
  { name: 'pxxlspace', url: 'https://outplay-analysis.pxxlspace.cv/import' },
];

const WARNING = /تم تحميل المباراة الأولى فقط/;
const PARSER_ERR = /تعذّر قراءة المباراة/;

async function upload(page, file) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await page.waitForTimeout(400);
  const btn = page.locator('button', { hasText: 'ابدأ التحليل' });
  if (await btn.count() && await btn.isEnabled()) await btn.click();
}

async function waitFor(page, re, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(500);
    const txt = await page.evaluate(() => document.body.innerText);
    const plies = await page.evaluate(() => document.querySelectorAll('[data-san]').length);
    if (re.test(txt) || plies > 0) return { txt, plies };
  }
  return { txt: await page.evaluate(() => document.body.innerText), plies: 0 };
}

async function run(target) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const results = { target: target.name };

  try {
    // T1: multi-game → first game only + warning
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);
    await upload(page, '/content/fx_multi.pgn');
    const s1 = await waitFor(page, WARNING);
    results.multi = {
      plies: s1.plies,
      warning: WARNING.test(s1.txt),
      parserErr: PARSER_ERR.test(s1.txt),
      sample: s1.txt.slice(0, 220).replace(/\n+/g,' | '),
    };
    await page.screenshot({ path: `/content/qa-screenshots/${target.name}_multi.png` });

    // T2: single-game → no warning
    await page.goto(target.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await upload(page, '/content/fx_single.pgn');
    const s2 = await waitFor(page, /.*/);
    // wait extra 2s for banner to settle
    await page.waitForTimeout(2000);
    const t2 = await page.evaluate(() => document.body.innerText);
    const p2 = await page.evaluate(() => document.querySelectorAll('[data-san]').length);
    results.single = {
      plies: p2,
      warning: WARNING.test(t2),
      sample: t2.slice(0, 180).replace(/\n+/g,' | '),
    };
    await page.screenshot({ path: `/content/qa-screenshots/${target.name}_single.png` });

    // T3: bad first game → error, NOT silently replaced by second
    await page.goto(target.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await upload(page, '/content/fx_badfirst.pgn');
    const deadline = Date.now() + 30000;
    let sawErr = false, plies3 = 0, txt3 = '';
    while (Date.now() < deadline) {
      await page.waitForTimeout(500);
      txt3 = await page.evaluate(() => document.body.innerText);
      plies3 = await page.evaluate(() => document.querySelectorAll('[data-san]').length);
      if (PARSER_ERR.test(txt3)) { sawErr = true; break; }
      if (plies3 > 0) break;
    }
    results.badfirst = {
      plies: plies3,
      parserErr: sawErr,
      silentlyReplaced: plies3 > 0 && !sawErr,
      sample: txt3.slice(0, 200).replace(/\n+/g,' | '),
    };
    await page.screenshot({ path: `/content/qa-screenshots/${target.name}_badfirst.png` });

    results.ok =
      results.multi.warning === true &&
      results.multi.plies === 3 &&       // start + e4 + e5
      results.multi.parserErr === false &&
      results.single.warning === false &&
      results.single.plies === 5 &&      // start + 4 plies
      results.badfirst.parserErr === true &&
      results.badfirst.silentlyReplaced === false;
  } catch (e) {
    results.error = String(e).slice(0, 300);
    results.ok = false;
  } finally {
    await ctx.close(); await browser.close();
  }
  return results;
}

(async () => {
  const out = [];
  for (const t of TARGETS) {
    process.stdout.write('\n=== ' + t.name + ' ===\n');
    const r = await run(t);
    out.push(r);
    console.log(JSON.stringify(r, null, 2));
  }
  console.log('\n\n=== FINAL ===');
  for (const r of out) {
    console.log(`${r.target}: ${r.ok ? 'PASS' : 'FAIL'}`);
    if (!r.ok && !r.error) {
      if (!r.multi?.warning) console.log('  - multi: no warning');
      if (r.multi?.plies !== 3) console.log('  - multi plies:', r.multi?.plies, '(expected 3)');
      if (r.single?.warning) console.log('  - single: unexpected warning');
      if (r.single?.plies !== 5) console.log('  - single plies:', r.single?.plies, '(expected 5)');
      if (!r.badfirst?.parserErr) console.log('  - badfirst: no parser error');
      if (r.badfirst?.silentlyReplaced) console.log('  - badfirst: silently replaced!');
    }
    if (r.error) console.log('  error:', r.error);
  }
})();
