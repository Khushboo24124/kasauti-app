// Age on a date from an ISO date of birth. Under 18 cannot sell or pledge gold.
export function ageOn(dobIso: string, todayIso: string): number {
  const [y, m, d] = dobIso.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = todayIso.slice(0, 10).split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}
export const isAdult = (dobIso: string, todayIso: string) => ageOn(dobIso, todayIso) >= 18;
