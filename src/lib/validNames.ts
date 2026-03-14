// Whitelist nama penerima valid (case-insensitive)
export const VALID_NAMES_WHITELIST: string[] = [
  "Joseph Teguh Santoso",
  "Joseph Teguh",
  "JOSEPH TEGUH SANTOSO",
  "JOSEPH TEGUH SANTO",
  "Josep Teguh S",
  "JOSEPH TEGUH S",
  "Joseph T Santoso",
  "J TEGUH SANTOSO",
  "JOSEPH T SANTOSO",
  "Josep Teguh Santoso",
  "JOSEPH TEGUH",
  "Joseph Teguh Santo",
  "JOSEPH T S",
  "JOS TEGUH SANTOSO",
  "JOSEPT SANTOSO",
  "JOSEPH TEGUH SANT",
  "Jos Teguh Santoso",
  "J T SANTOSO",
  "JOSEPH T",
  "Josep T Santoso",
];

// Hitung similarity score antara dua string (Dice Coefficient berbasis bigram)
function digramSimilarity(a: string, b: string): number {
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const na = normalize(a);
  const nb = normalize(b);

  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return 0;

  const getBigrams = (s: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.substring(i, i + 2);
      map.set(bg, (map.get(bg) || 0) + 1);
    }
    return map;
  };

  const bigramsA = getBigrams(na);
  const bigramsB = getBigrams(nb);

  let intersectionCount = 0;
  for (const [bg, countA] of bigramsA) {
    const countB = bigramsB.get(bg) || 0;
    intersectionCount += Math.min(countA, countB);
  }

  const totalBigrams = (na.length - 1) + (nb.length - 1);
  return (2 * intersectionCount) / totalBigrams;
}

export type NameValidationStatus = "VALID" | "FUZZY_MATCH" | "INVALID";

export interface NameValidationResult {
  status: NameValidationStatus;
  score: number; // 0-100
  matchedWith?: string;
}

const REFERENCE_NAME = "Joseph Teguh Santoso";
const FUZZY_THRESHOLD = 0.75; // 75% similarity

export function validateRecipientName(name: string): NameValidationResult {
  if (!name || name.trim() === "") {
    return { status: "INVALID", score: 0 };
  }

  const normalizedInput = name.trim().toLowerCase();

  // Lapis 1: Whitelist match
  for (const valid of VALID_NAMES_WHITELIST) {
    if (normalizedInput === valid.toLowerCase()) {
      return { status: "VALID", score: 100, matchedWith: valid };
    }
  }

  // Juga cek jika whitelist name ada di input (partial untuk kasus bank tambahin info)
  for (const valid of VALID_NAMES_WHITELIST) {
    if (normalizedInput.includes(valid.toLowerCase()) || valid.toLowerCase().includes(normalizedInput)) {
      return { status: "VALID", score: 95, matchedWith: valid };
    }
  }

  // Lapis 2: Fuzzy matching terhadap nama referensi
  const score = digramSimilarity(name, REFERENCE_NAME);
  if (score >= FUZZY_THRESHOLD) {
    return {
      status: "FUZZY_MATCH",
      score: Math.round(score * 100),
      matchedWith: REFERENCE_NAME,
    };
  }

  return { status: "INVALID", score: Math.round(score * 100) };
}
