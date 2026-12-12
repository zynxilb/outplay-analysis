import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  resolveCoachText,
  NEUTRAL_UNAVAILABLE,
  NEUTRAL_BADGE_LABEL,
} from "../../components/analyze/pro/quality-commentary.ts";

const here = dirname(fileURLToPath(import.meta.url));
const avPath = join(here, "..", "..", "components/analyze/pro/AnalysisViewPro.tsx");

test("best → أفضل نقلة.", () => assert.equal(resolveCoachText("", "best"), "أفضل نقلة."));
test("excellent → نقلة ممتازة.", () => assert.equal(resolveCoachText("", "excellent"), "نقلة ممتازة."));
test("good → نقلة جيدة.", () => assert.equal(resolveCoachText("", "good"), "نقلة جيدة."));
test("inaccuracy → نقلة غير دقيقة.", () => assert.equal(resolveCoachText("", "inaccuracy"), "نقلة غير دقيقة."));
test("mistake → نقلة خاطئة.", () => assert.equal(resolveCoachText("", "mistake"), "نقلة خاطئة."));
test("blunder → خطأ فادح.", () => assert.equal(resolveCoachText("", "blunder"), "خطأ فادح."));
test("brilliant → empty", () => assert.equal(resolveCoachText("", "brilliant"), ""));
test("book → empty", () => assert.equal(resolveCoachText("", "book"), ""));
test("MATE_DELIVERED overrides", () => {
  const c = "كش مات! Qh7# أنهت المباراة.";
  assert.equal(resolveCoachText(c, "best"), c);
});
test("MISSED_MATE overrides", () => {
  const c = "كان المات متاحاً بـ Qh7#، لكنك لعبت Qh5.";
  assert.equal(resolveCoachText(c, "inaccuracy"), c);
});
test("ALLOWED_OPPONENT_MATE overrides", () => {
  const c = "بعد نقلتك، أظهر التحليل أن الخصم يستطيع فرض المات.";
  assert.equal(resolveCoachText(c, "blunder"), c);
});
test("LOST_BEST_MOVE overrides", () => {
  const c = "كان الأفضل أن تلعب Nf3.";
  assert.equal(resolveCoachText(c, "mistake"), c);
});
test("null → NEUTRAL_UNAVAILABLE", () => assert.equal(resolveCoachText("", null), NEUTRAL_UNAVAILABLE));
test("misleading strings never appear in resolver output", () => {
  for (const q of ["best","excellent","good","inaccuracy","mistake","blunder","brilliant","book",null]) {
    const r = resolveCoachText("", q);
    assert.ok(!r.includes("لا يوجد شرح متاح"));
    assert.ok(!r.includes("لم تُحلل هذه النقلة — لا يمكن"));
  }
});
test("badge label differs from coach text", () => assert.notEqual(NEUTRAL_BADGE_LABEL, NEUTRAL_UNAVAILABLE));
test("badge label is غير مصنّفة", () => {
  assert.equal(NEUTRAL_BADGE_LABEL, "غير مصنّفة");
  assert.ok(!NEUTRAL_BADGE_LABEL.includes("لم تُحلل"));
});
test("AnalysisViewPro has no misleading quality-null strings", () => {
  const src = readFileSync(avPath, "utf8");
  assert.ok(!src.includes("لم تُحلل هذه النقلة"));
  assert.ok(!src.includes("لا يوجد شرح متاح لهذه النقلة"));
});
test("message position uses {NEUTRAL_BADGE_LABEL} inside guillemets", () => {
  const src = readFileSync(avPath, "utf8");
  assert.ok(src.includes("«{NEUTRAL_BADGE_LABEL}»"));
  assert.ok(!src.includes("كـ NEUTRAL_BADGE_LABEL"));
});
test("six title/aria-label positions use NEUTRAL_BADGE_LABEL", () => {
  const src = readFileSync(avPath, "utf8");
  const m = src.match(/: NEUTRAL_BADGE_LABEL\}/g) || [];
  assert.equal(m.length, 6);
});
