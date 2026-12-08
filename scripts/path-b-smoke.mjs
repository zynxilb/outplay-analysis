// scripts/path-b-smoke.mjs
import { chromium } from "playwright";
import fs from "node:fs";

const OUT = "/content/path-b-smoke";
fs.mkdirSync(OUT, { recursive: true });

const BLUNDER_PGN = `[Event "Fool's mate"]
[White "Test"]
[Black "Test"]

1.f3 e5 2.g4 Qh4# 0-1`;

async function smoke(name, baseUrl) {
  console.log(`\n════ ${name} — ${baseUrl} ════`);
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(120000);

  const result = {
    url: baseUrl,
    hasFilePicker: false,
    hasDragDropText: false,
    hasQualityBreakdown: false,
    hasRetryButton: false,
    review: false,
    plies: 0,
    explanations: [],
  };

  try {
    await page.goto(`${baseUrl}/import`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("textarea", { timeout: 20000 });
    await page.waitForTimeout(2500);

    const bodyText = await page.evaluate(() => document.body.innerText);
    result.hasFilePicker = bodyText.includes("رفع ملف PGN");
    result.hasDragDropText = bodyText.includes("اسحب");
    result.hasRetryButton = bodyText.includes("تدريب") || (bodyText.includes("حاول مرة أخرى") && bodyText.includes("النقلة الحالية"));
    const fileInputCount = await page.locator('input[type="file"]').count();
    console.log(`  File picker text:    ${result.hasFilePicker}`);
    console.log(`  Drag-drop text:      ${result.hasDragDropText}`);
    console.log(`  File input elements: ${fileInputCount}`);
    console.log(`  Retry button:        ${result.hasRetryButton}`);

    await page.locator("textarea").fill(BLUNDER_PGN);
    await page.waitForTimeout(300);
    await page.locator('button:has-text("ابدأ التحليل")').click({ force: true });

    let reached = false;
    for (let i = 0; i < 90; i++) {
      await page.waitForTimeout(1000);
      const body = await page.evaluate(() => document.body.innerText.slice(0, 300));
      if (body.includes("مراجعة المباراة")) { reached = true; break; }
      if (body.includes("لم يتم العثور") || body.includes("تعذر تشغيل")) break;
    }
    result.review = reached;

    if (reached) {
      const moves = await page.evaluate(() => {
        return Array.from(document.querySelectorAll("[data-ply]")).map(el => ({
          ply: parseInt(el.getAttribute("data-ply")),
          quality: el.getAttribute("data-quality"),
          san: el.getAttribute("data-san"),
        }));
      });
      const uniq = Array.from(new Map(moves.map(m => [m.ply, m])).values())
        .sort((a, b) => a.ply - b.ply);
      result.plies = uniq.length;

      const afterText = await page.evaluate(() => document.body.innerText);
      result.hasQualityBreakdown = afterText.includes("ملخص الجودة");
      console.log(`  QualityBreakdown:    ${result.hasQualityBreakdown}`);

      for (const m of uniq) {
        try {
          const btn = page.locator(`[data-ply="${m.ply}"]`).first();
          if (await btn.count() === 0) continue;
          await btn.click({ force: true });
          await page.waitForTimeout(400);
          const text = await page.evaluate(() => document.body.innerText);
          const templates = [
            { name: "MATE_DELIVERED", re: /كش مات!/ },
            { name: "ALLOWED_OPPONENT_MATE", re: /بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات/ },
            { name: "LOST_BEST_MOVE", re: /كان (الأفضل أن تلعب|.{1,10} أدق من نقلتك|.{1,10} أفضل بكثير)/ },
          ];
          for (const t of templates) {
            if (t.re.test(text)) {
              result.explanations.push({ ply: m.ply, san: m.san, template: t.name });
              break;
            }
          }
        } catch {}
      }
    }
    await page.screenshot({ path: `${OUT}/${name}.png` });
  } catch (e) {
    console.log(`  FATAL: ${e.message.split("\n")[0]}`);
  }

  fs.writeFileSync(`${OUT}/${name}-result.json`, JSON.stringify(result, null, 2));
  await browser.close();
  return result;
}

(async () => {
  const results = {};
  for (const [name, url] of [
    ["vercel", "https://outplay-analysis.vercel.app"],
    ["pxxlspace", "https://outplay-analysis.pxxlspace.cv"],
  ]) {
    results[name] = await smoke(name, url);
  }
  fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(results, null, 2));

  console.log("\n════ SUMMARY ════");
  for (const [name, r] of Object.entries(results)) {
    console.log(`\n${name}:`);
    console.log(`  C fileUpload:    ${r.hasFilePicker} (${r.hasDragDropText} drag)`);
    console.log(`  D qualityBreak:  ${r.hasQualityBreakdown}`);
    console.log(`  E no retry:      ${!r.hasRetryButton}`);
    console.log(`  review:          ${r.review}`);
    console.log(`  plies:           ${r.plies}`);
    console.log(`  explanations:    ${r.explanations.length}`);
    for (const ex of r.explanations) {
      console.log(`    ply ${ex.ply}. ${ex.san} → ${ex.template}`);
    }
  }
})().catch(e => { console.error("FATAL:", e); process.exit(1); });
