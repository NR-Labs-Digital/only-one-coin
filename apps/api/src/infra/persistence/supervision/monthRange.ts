/** `YYYY-MM` → `[its first day, the next month's first day)` — a calendar-day range for a `date` column. */
export function monthRange(month: string): [string, string] {
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year! + 1}-01` : `${year}-${String(m! + 1).padStart(2, "0")}`;
  return [`${month}-01`, `${next}-01`];
}
