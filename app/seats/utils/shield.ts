const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const KST_OFFSET_MS = 9 * HOUR_MS;

/** Daily 09:00-18:00 KST, including weekends, identical to the DB function. */
export function getBusinessHoursDiff(
  updatedAt: string | Date | null | undefined,
  endAt: string | Date = new Date(),
): number {
  if (!updatedAt) return 0;
  const start = new Date(updatedAt).getTime() + KST_OFFSET_MS;
  const end = new Date(endAt).getTime() + KST_OFFSET_MS;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return 0;
  const startDay = Math.floor(start / DAY_MS);
  const endDay = Math.floor(end / DAY_MS);
  const hoursWithinDay = (time: number, day: number) =>
    Math.min(9, Math.max(0, (time - day * DAY_MS) / HOUR_MS - 9));
  return Math.max(0, (endDay - startDay) * 9
    + hoursWithinDay(end, endDay) - hoursWithinDay(start, startDay));
}

/** Includes the occupied-seat base increment of 500. Empty seats subtract it. */
export function getSeatBidTier(updatedAt: string | Date | null | undefined) {
  const diffHours = getBusinessHoursDiff(updatedAt);
  if (diffHours < 1) return { tier: 1, priceChange: 500, label: "1시간 이내", diffHours };
  if (diffHours < 2) return { tier: 2, priceChange: 1000, label: "1시간 경과", diffHours };
  if (diffHours < 3) return { tier: 3, priceChange: 1500, label: "2시간 경과", diffHours };
  return { tier: 4, priceChange: 2000, label: "3시간 이상 경과", diffHours };
}
