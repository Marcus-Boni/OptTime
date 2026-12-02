import { formatInstantWithOffset, getAppTimeZone } from "@/lib/timezone";
import { parseLocalDate } from "@/lib/utils";

export function getTeamsNotificationWindow(now: Date): {
  date: string;
  evening: boolean;
  meeting: boolean;
} {
  const local = formatInstantWithOffset(now, getAppTimeZone());
  const date = local.slice(0, 10);
  const time = local.slice(11, 16);
  const weekday = parseLocalDate(date).getDay();
  const workday = weekday >= 1 && weekday <= 5;

  return {
    date,
    evening: workday && time >= "17:30" && time < "19:00",
    meeting: workday && time >= "08:00" && time < "21:00",
  };
}
