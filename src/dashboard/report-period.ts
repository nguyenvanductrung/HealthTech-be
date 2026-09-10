// NutriWise's initial market uses Vietnam time (UTC+7, no daylight saving).
export const REPORT_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 86_400_000;
const OFFSET_MS = 7 * 60 * 60 * 1000;

export function vietnamDate(value: Date | string): string {
  return new Date(new Date(value).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function weeklyPeriod(now = new Date()) {
  const endDate = vietnamDate(now);
  const midnight = Date.parse(`${endDate}T00:00:00Z`);
  const startDate = new Date(midnight - 6 * DAY_MS).toISOString().slice(0, 10);
  const nextDate = new Date(midnight + DAY_MS).toISOString().slice(0, 10);
  return {
    startDate, endDate, nextDate,
    start: new Date(`${startDate}T00:00:00+07:00`),
    endExclusive: new Date(`${nextDate}T00:00:00+07:00`),
  };
}

// SQL DATE is usually returned as a string; do not shift a calendar date as a timestamp.
export function mealDate(value: Date | string): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}
