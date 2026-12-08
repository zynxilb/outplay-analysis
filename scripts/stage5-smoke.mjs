// scripts/stage5-smoke.mjs
import { chromium } from "playwright";
import fs from "node:fs";

const OUT = "/content/stage5-smoke";
fs.mkdirSync(OUT, { recursive: true });

async function smoke(name, baseUrl) {
  console.log(`\n════ ${name} — ${baseUrl} ════`);
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(90000);

  const result = { url: baseUrl, review: false, plies: 0, explanations: 0, sample: [] };

  try {
    await page.goto(`${baseUrl}/import`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("textarea", { timeout: 20000 });
    await page.waitForTimeout(2500);

    await page.locator('button:has-text("جرّب مثال")').click({ force: true });
    await page.waitForTimeout(500);
    await page.locator('button:has-text("ابدأ التحليل")').click({ force: true });

    let reached = false;
    for (let i = 0; i < 90; i++) {
      await page.waitForTimeout(1000);
      const body = await page.evaluate(() => document.body.innerText.slice(0, 300));
      if (body.includes("مراجعة المباراة")) { reached = true; break; }
      if (body.includes("لم يتم العثور") || body.includes("تعذر")) break;
    }
    result.review = reached;
    console.log(`  Review reached: ${reached}`);

    if (reached) {
      // Extract every ply + its data-quality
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
      console.log(`  Plies: ${uniq.length}`);

      // Check for Arabic explanations — click each ply and read the coach card
      // Instead, just count plies that have a quality and capture a sample
      result.sample = uniq.filter(m => [19, 29, 33].includes(m.ply));
      for (const s of result.sample) {
        console.log(`  ply ${s.ply}: ${s.san} → ${s.quality}`);
      }
    }
  } catch (e) {
    console.log(`  FATAL: ${e.message.split("\n")[0]}`);
  }

  await page.screenshot({ path: `${OUT}/${name}.png` });
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(result, null, 2));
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
    console.log(`${name}: review=${r.review}, plies=${r.plies}`);
  }
})().catch(e => { console.error("FATAL:", e); process.exit(1); });
