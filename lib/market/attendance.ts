import { addDaysToDateString, todayJstString } from "@/lib/time/jstDate";

export type AttendanceStatus = "confirmed" | "unconfirmed" | "closed";

export type AttendanceOccurrence = {
  marketId: string;
  marketName: string;
  marketSlug: string;
  date: string;
  marketStatus: string;
};

export type PublicAttendance = Pick<AttendanceOccurrence, "marketName" | "date"> & {
  status: AttendanceStatus;
  marketClosed: boolean;
};

export function isAttendanceWindow(date: string, now: Date): boolean {
  const today = todayJstString(now);
  return date === today || date === addDaysToDateString(today, 1);
}

export function isOpenAttendanceMarket(status: string): boolean {
  return status === "open" || status === "special";
}

export function resolveAttendance(
  occurrence: AttendanceOccurrence,
  closedDates: readonly string[],
  response: boolean | null,
): PublicAttendance {
  const marketClosed = occurrence.marketStatus === "cancelled" || occurrence.marketStatus === "closed";
  const shopClosed = occurrence.marketSlug === "nichiyo" && closedDates.includes(occurrence.date);
  const status = marketClosed || shopClosed || response === false ? "closed"
    : response === true && isOpenAttendanceMarket(occurrence.marketStatus) ? "confirmed" : "unconfirmed";
  return { marketName: occurrence.marketName, date: occurrence.date, status, marketClosed };
}
