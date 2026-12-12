type QualityKey =
  | "brilliant" | "best" | "excellent" | "good"
  | "book" | "inaccuracy" | "mistake" | "blunder";

export const NEUTRAL_BADGE_LABEL = "غير مصنّفة";
export const NEUTRAL_UNAVAILABLE = "لا يتوفر تصنيف موثوق لهذه النقلة.";

export const QUALITY_COMMENTARY: Partial<Record<QualityKey, string>> = {
  best:       "أفضل نقلة.",
  excellent:  "نقلة ممتازة.",
  good:       "نقلة جيدة.",
  inaccuracy: "نقلة غير دقيقة.",
  mistake:    "نقلة خاطئة.",
  blunder:    "خطأ فادح.",
};

export function resolveCoachText(
  explanationAr: string,
  quality: QualityKey | null,
): string {
  if (explanationAr) return explanationAr;
  if (quality && quality in QUALITY_COMMENTARY) return QUALITY_COMMENTARY[quality]!;
  if (quality === null) return NEUTRAL_UNAVAILABLE;
  return "";
}
