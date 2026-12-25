// Costs of the Claude calls (Finanzen → API-Kosten): model names, money and months.
// The «Bei anderen» page that used the rest is gone (20.12.2026); tests in tests/social-outreach.test.mjs.

export const MODELS = [
  ["claude-sonnet-5-5", "Claude Sonnet 5.5 (empfohlen)"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (günstig)"],
  ["claude-opus-5-5", "Claude Opus 5.5 (teuer)"],
];
// «2.31 USD», «0.004 USD», «< 0.001 USD»
export function usd(n) {
  const v = Number(n) || 0;
  if (v === 0) return "0 USD";
  if (v < 0.001) return "< 0.001 USD";
  if (v < 0.01) return `${v.toFixed(3)} USD`;
  return `${v.toFixed(2)} USD`;
}

// month key «2026-10» of a date in Swiss time
export const monthKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit" }).format(new Date(d)).slice(0, 7);
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
export const monthName = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1] ?? key} ${key.slice(0, 4)}`;

// rows of outreach_cost_months → this month, last month, share of the budget, older months (newest first)
export function costSummary(rows, budget, now = new Date()) {
  const list = [...(rows ?? [])].map((r) => ({ month: r.month, calls: Number(r.calls) || 0, suggestions: Number(r.suggestions) || 0, usd: Number(r.usd) || 0 }))
    .sort((a, b) => b.month.localeCompare(a.month));
  const cur = monthKey(now);
  const [y, m] = cur.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const empty = (month) => ({ month, calls: 0, suggestions: 0, usd: 0 });
  const thisMonth = list.find((r) => r.month === cur) ?? empty(cur);
  const lastMonth = list.find((r) => r.month === prev) ?? empty(prev);
  const b = Number(budget) || 0;
  const share = b > 0 ? Math.min(1, thisMonth.usd / b) : thisMonth.usd > 0 ? 1 : 0;
  const year = list.filter((r) => r.month.startsWith(cur.slice(0, 4))).reduce((s, r) => s + r.usd, 0);
  return { thisMonth, lastMonth, budget: b, share, year, months: list.slice(0, 12) };
}
