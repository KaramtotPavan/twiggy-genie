import { getIstClock, getMealPeriodInfo } from "./contextService";

/**
 * Return IST time slot and culinary context for a given city and timestamp.
 */
export async function diningContext(city: string, now = new Date()) {
  const clock = getIstClock(now);
  const info = getMealPeriodInfo(clock.hourIst);
  return {
    city,
    slot: info.mealPeriod,
    localTimeIst: clock.localTimeIst,
    tags: info.tags,
    summary: info.summary,
  };
}
