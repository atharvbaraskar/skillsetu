// Slot rules (PRODUCT_BLUEPRINT §7.3): one-hour windows from 08:00 to 20:00 IST for
// the next 7 days, the earliest 2 hours from now. A professional is free for a window
// when it lies inside their weekly hours, outside their time off, clear of their open
// jobs, and they are under their daily cap that day. Pure functions; the caller loads
// the data and passes the clock, so tests can use a fake one.

export const IST_OFFSET_MIN = 330;
export const WINDOW_MIN = 60;
export const FIRST_WINDOW_HOUR = 8;
export const LAST_WINDOW_HOUR = 19; // last window starts 19:00 and ends 20:00
export const LEAD_MIN = 120;
export const DAYS_AHEAD = 7;

export type WeeklyHours = { day: number; start: number; end: number }[];
export type Span = { start: number; end: number }; // epoch ms, end exclusive

/** IST calendar parts of an instant: weekday (0 = Sunday), minutes from midnight, and a day key. */
export function ist(ms: number) {
  const d = new Date(ms + IST_OFFSET_MIN * 60000);
  return { day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), key: d.toISOString().slice(0, 10) };
}

/** Epoch ms of an IST wall-clock time on the IST day containing `ms`, plus `addDays`. */
function istAt(ms: number, addDays: number, hour: number) {
  const d = new Date(ms + IST_OFFSET_MIN * 60000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + addDays, hour, 0) - IST_OFFSET_MIN * 60000;
}

/** Every bookable window start from now: IST hours 08..19, next 7 days, at least 2 h ahead. */
export function windowStarts(now: number, days = DAYS_AHEAD) {
  const out: number[] = [];
  for (let d = 0; d < days; d++)
    for (let h = FIRST_WINDOW_HOUR; h <= LAST_WINDOW_HOUR; h++) {
      const start = istAt(now, d, h);
      if (start >= now + LEAD_MIN * 60000) out.push(start);
    }
  return out;
}

export function isWindowStart(ms: number, now: number) {
  return windowStarts(now).includes(ms);
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

export interface ProAvailability {
  hours: WeeklyHours;
  timeOff: Span[];
  busy: Span[]; // open jobs (Requested, Accepted, InProgress), one hour each
  jobsByDay: Map<string, number>; // IST day key -> jobs that day (open or done)
  cap: number;
}

/** Whether the professional can take the one-hour window starting at `start`. */
export function freeAt(p: ProAvailability, start: number) {
  const w = { start, end: start + WINDOW_MIN * 60000 };
  const { day, minutes, key } = ist(start);
  if (!p.hours.some((h) => h.day === day && h.start <= minutes && minutes + WINDOW_MIN <= h.end)) return false;
  if (p.timeOff.some((t) => overlaps(t, w))) return false;
  if (p.busy.some((b) => overlaps(b, w))) return false;
  return (p.jobsByDay.get(key) ?? 0) < p.cap;
}

/** "As soon as possible" needs the professional online, not on time off now, and under today's cap. */
export function canTakeNow(p: ProAvailability & { online: boolean }, now: number) {
  if (!p.online) return false;
  if (p.timeOff.some((t) => t.start <= now && now < t.end)) return false;
  return (p.jobsByDay.get(ist(now).key) ?? 0) < p.cap;
}
