// scripts/live-smoke-explanation.mjs
import { chromium } from "playwright";
import fs from "node:fs";

const OUT = "/content/live-smoke-explanation";
fs.mkdirSync(OUT, { recursive: true });

// Fool's mate — white plays f3 then g4, black mates with Qh4#.
// Ply 1 (f3) should produce LOST_BEST_MOVE (weak opening move).
// Ply 3 (g4) should produce ALLOWED_OPPONENT_MATE (opened the mate).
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
    review: false,
    plies: 0,
    explanations: [],
    hasLostBest: false,
    hasAllowedMate: false,
    hasMateDelivered: false,
    raw_explanations: {},
  };

  try {
    await page.goto(`${baseUrl}/import`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("textarea", { timeout: 20000 });
    await page.waitForTimeout(2500);

    console.log("  Filling PGN...");
    await page.locator("textarea").fill(BLUNDER_PGN);
    await page.waitForTimeout(300);

    console.log("  Clicking analyze...");
    await page.locator('button:has-text("ابدأ التحليل")').click({ force: true });

    // Wait up to 90s
    let reached = false;
    for (let i = 0; i < 90; i++) {
      await page.waitForTimeout(1000);
      const body = await page.evaluate(() => document.body.innerText.slice(0, 300));
      if (body.includes("مراجعة المباراة")) { reached = true; break; }
      if (body.includes("لم يتم العثور") || body.includes("تعذر تشغيل")) break;
    }
    result.review = reached;
    console.log(`  Review reached: ${reached}`);

    if (reached) {
      // Get all plies with their quality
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
      console.log(`  Total plies: ${uniq.length}`);
      console.log(`  Plies: ${JSON.stringify(uniq)}`);

      // For each ply, click it and read the coach card text
      for (const m of uniq) {
        try {
          // Click the ply button
          const btn = page.locator(`[data-ply="${m.ply}"]`).first();
          if (await btn.count() === 0) continue;
          await btn.click({ force: true });
          await page.waitForTimeout(400);

          // Read the coach card text. The card is the first substantial
          // text block in the right panel. Use body text as fallback.
          const bodyText = await page.evaluate(() => document.body.innerText);

          // Try to find any of the known Arabic templates
          const templates = [
            { name: "MATE_DELIVERED", re: /كش مات!/ },
            { name: "MISSED_MATE", re: /كان المات متاحاً بـ/ },
            { name: "ALLOWED_OPPONENT_MATE", re: /بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات بدءًا من/ },
            { name: "LOST_BEST_MOVE", re: /كان (الأفضل أن تلعب|.{1,10} أدق من نقلتك|.{1,10} أفضل بكثير)/ },
          ];

          for (const t of templates) {
            const match = bodyText.match(t.re);
            if (match) {
              const idx = match.index ?? 0;
              const snippet = bodyText.slice(idx, idx + 200).split("\n")[0];
              result.explanations.push({
                ply: m.ply,
                san: m.san,
                quality: m.quality,
                template: t.name,
                text: snippet,
              });
              result.raw_explanations[m.ply] = { template: t.name, text: snippet };
              if (t.name === "LOST_BEST_MOVE") result.hasLostBest = true;
              if (t.name === "ALLOWED_OPPONENT_MATE") result.hasAllowedMate = true;
              if (t.name === "MATE_DELIVERED") result.hasMateDelivered = true;
              break;
            }
          }
        } catch (e) {
          console.log(`  (ply ${m.ply} inspection failed: ${e.message.split("\n")[0]})`);
        }
      }
    }

    await page.screenshot({ path: `${OUT}/${name}-final.png`, fullPage: false });
  } catch (e) {
    console.log(`  FATAL: ${e.message.split("\n")[0]}`);
    result.error = e.message;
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
    console.log(`  review:          ${r.review}`);
    console.log(`  plies:           ${r.plies}`);
    console.log(`  hasLostBest:     ${r.hasLostBest}`);
    console.log(`  hasAllowedMate:  ${r.hasAllowedMate}`);
    console.log(`  hasMateDelivered:${r.hasMateDelivered}`);
    console.log(`  explanations found: ${r.explanations.length}`);
    for (const ex of r.explanations) {
      console.log(`    ply ${ex.ply}. ${ex.san} [${ex.quality}] → ${ex.template}: ${ex.text.slice(0, 80)}`);
    }
  }
})().catch(e => { console.error("FATAL:", e); process.exit(1); });
