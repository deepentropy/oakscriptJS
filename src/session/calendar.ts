/**
 * Trading calendar: the session periods of each trading day of a symbol, from the symbol session
 * information (issue #100).
 *
 * Session format (symbol session information, also PineScript session strings):
 * - periods "HHMM-HHMM", several separated by commas; "24x7" is the whole day, every day
 * - a period whose end is not after its start ("1700-1600", "1700-1700") starts the day before the
 *   trading day: the session that opens Sunday 17:00 is Monday's
 * - "HHMMF<n>" moves a time <n> days before the trading day ("1700F2-1200F1"); "F" alone is one day ("1700F-1900":
 *   17:00 of the day before to 19:00)
 * - several sections joined by "|", each with its own days ("1900-1900:3456|1700F-1900:2": Monday opens on Sunday
 *   17:00, the other days at 19:00 of the day before)
 * - optional days after ":" (1 = Sunday ... 7 = Saturday); without days a symbol session trades Monday to
 *   Friday ("24x7": every day), and a PineScript session string follows PineScript's rules (one period:
 *   every day; several periods: Monday to Friday)
 * - "#YYYYMMDD/<session>" changes the session from that date ("0900-1746#20251201/0800-2200")
 * - corrections ("session-correction"): "<session>:<dates>;dayoff:<dates>" replace the session of these
 *   dates (early closes, days off); holidays ("session_holidays") are dates without session
 */

import { civilFromDays, zoneOffset, zonedToUnix } from '../time/timezone.js';
import { parseSessionString } from '../time/session.js';

/** Session information of a symbol (hours, corrections, holidays). */
export interface SessionSpec {
  /** Session hours: "0930-1600", "1700-1600", "24x7", "0400-2000" ... */
  session: string;
  /** Exceptions by date (symbol info "session-correction"): "0930-1300:20251128,20251224;dayoff:20250109" */
  corrections?: string;
  /** Exchange holidays as "YYYYMMDD" (symbol info "session_holidays"), comma-separated or as an array */
  holidays?: string | string[];
  /**
   * Minutes after midnight (in the time zone) where the intraday bars of every size start their grid, for a source
   * whose bars ignore the session opens (a broker terminal: 5-minute bars at 01:00, 01:05... when trading opens at
   * 01:01). Unset: intraday periods start at each session period start.
   */
  barOrigin?: number | null;
}

/** Date as YYYYMMDD. */
export type DateNum = number;

interface Period {
  /** Minutes after midnight */
  start: number;
  end: number;
  /** Days before the trading day */
  startOffset: number;
  endOffset: number;
}

interface Version {
  from: DateNum;
  periods: Period[];
  /** Index 1 (Sunday) to 7 (Saturday) */
  days: boolean[];
  /** PineScript session strings: the periods of each weekday (index 1 to 7), from the "|" sections */
  byDay?: Period[][];
}

export const toDateNum = (y: number, m: number, d: number): DateNum => y * 10000 + m * 100 + d;
const utcOf = (date: DateNum): number => Date.UTC(Math.floor(date / 10000), Math.floor(date / 100) % 100 - 1, date % 100);

const MS_PER_DAY = 86_400_000;
/** Days of a valid `Date` on each side of 01/01/1970 (8.64e15 ms) */
const MAX_DAY = 100_000_000;

/**
 * Days since 01/01/1970 of a date, as `utcOf(date) / 1 day` but without a `Date`: the calendar functions step
 * through days on every bar. Years before 100 and months outside 1-12 keep the `Date.UTC` reading (years 0-99 are
 * 1900-1999 there). NaN outside the `Date` range.
 */
function dayOf(date: DateNum): number {
  let y = Math.floor(date / 10000);
  const m = Math.floor(date / 100) % 100;
  if (!(y >= 100 && m >= 1 && m <= 12)) return utcOf(date) / MS_PER_DAY;
  // proleptic Gregorian day count, years starting in March (the leap day last)
  if (m <= 2) y--;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + (date % 100) - 1;
  const day = era * 146_097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear - 719_468;
  return Math.abs(day) <= MAX_DAY ? day : NaN;
}

/** Date of a day since 01/01/1970 (the inverse of `dayOf`); NaN outside the `Date` range. */
function dateOf(day: number): DateNum {
  if (!(Math.abs(day) <= MAX_DAY)) return NaN;
  const { year, month, day: d } = civilFromDays(day);
  return toDateNum(year, month, d);
}

/** The date `n` (whole) days after `date`. */
export const addDays = (date: DateNum, n: number): DateNum => dateOf(dayOf(date) + n);
/** 1 = Sunday ... 7 = Saturday (01/01/1970 is a Thursday) */
export const weekdayOf = (date: DateNum): number => ((((dayOf(date) + 4) % 7) + 7) % 7) + 1;
/** 00:00 UTC of the date, in ms (PineScript `time_tradingday`). */
export const dateUtcMs = utcOf;

function parseTime(token: string, spec: string): { minutes: number; offset?: number } {
  const m = /^(\d{2})(\d{2})(?:F(\d*))?$/.exec(token.trim());
  if (!m) throw new SyntaxError(`Invalid session "${spec}"`);
  // "F" without a number is one day before the trading day
  return { minutes: Number(m[1]) * 60 + Number(m[2]), offset: m[3] === undefined ? undefined : Number(m[3] || 1) };
}

function parsePeriods(text: string, spec: string): Period[] {
  if (text.trim() === '24x7') return [{ start: 0, end: 1440, startOffset: 0, endOffset: 0 }];
  return text.split(',').map((p) => {
    const [a = '', b = ''] = p.split('-');
    const s = parseTime(a, spec);
    const e = parseTime(b, spec);
    if (s.minutes === 0 && e.minutes === 0 && s.offset === undefined && e.offset === undefined) {
      return { start: 0, end: 1440, startOffset: 0, endOffset: 0 };
    }
    return {
      start: s.minutes,
      end: e.minutes,
      startOffset: s.offset ?? (e.minutes <= s.minutes ? 1 : 0),
      endOffset: e.offset ?? 0,
    };
  });
}

/** A PineScript session string as periods per weekday (rules in time/session.ts). */
function scriptVersion(text: string, from: DateNum): Version {
  const ranges = parseSessionString(text);
  if (ranges === null) throw new SyntaxError(`Session "${text}" is the symbol session`);
  const byDay: Period[][] = Array.from({ length: 8 }, () => []);
  for (const { start, end, days, startDays } of ranges) {
    // a run that ends at 0000 ends at 24:00 of the day it starts and belongs to that day (#173)
    const period: Period =
      start === 0 && end === 0
        ? { start: 0, end: 1440, startOffset: 0, endOffset: 0 }
        : startDays !== undefined
          ? { start, end, startOffset: startDays, endOffset: 0 }
          : end === 0
            ? { start, end: 1440, startOffset: 0, endOffset: 0 }
            : { start, end, startOffset: end <= start ? 1 : 0, endOffset: 0 };
    for (const d of days) byDay[d]!.push(period);
  }
  return { from, periods: [], days: byDay.map((p) => p.length > 0), byDay };
}

function parseVersion(text: string, from: DateNum, spec: string, rule: 'symbol' | 'script'): Version {
  if (rule === 'script') return scriptVersion(text, from);
  if (text.includes('|')) {
    // sections with their own days
    const byDay: Period[][] = Array.from({ length: 8 }, () => []);
    for (const section of text.split('|').filter((part) => part.trim())) {
      const one = parseVersion(section, from, spec, rule);
      one.days.forEach((on, d) => {
        if (on) byDay[d] = one.periods;
      });
    }
    return { from, periods: [], days: byDay.map((p) => p.length > 0), byDay };
  }
  const [periodText = '', dayText] = text.trim().split(':');
  const periods = parsePeriods(periodText, spec);
  const allDays = periodText.trim() === '24x7';
  const digits = dayText ?? (allDays ? '1234567' : '23456');
  if (!/^[1-7]+$/.test(digits)) throw new SyntaxError(`Invalid session days in "${spec}"`);
  const days = new Array<boolean>(8).fill(false);
  for (const d of digits) days[Number(d)] = true;
  return { from, periods, days };
}

/** Trading day and period of a time (see `TradingCalendar.locate`). */
interface Located {
  date: DateNum;
  index: number;
  inside: boolean;
}

/** Session periods of every trading day of a symbol, as UNIX times (ms). */
export class TradingCalendar {
  private readonly versions: Version[];
  private readonly corrections = new Map<DateNum, Period[] | null>();
  private readonly holidays: Set<DateNum>;
  private readonly cache = new Map<DateNum, Array<[number, number]>>();
  /** The date and periods of each day since 01/01/1970 that `search` looked at */
  private readonly days = new Map<number, { date: DateNum; periods: Array<[number, number]> }>();
  private readonly scriptRule: boolean;
  /** The last time located and its result: the functions of one bar locate the same time several times */
  private lastTime = NaN;
  private lastAt: Located | null = null;
  /** Minutes after midnight of the intraday bar grid (`SessionSpec.barOrigin`), null when bars start at the periods */
  readonly barOrigin: number | null;

  /**
   * @param timezone - Time zone of the session hours (the exchange time zone)
   * @param spec - Session information (hours, corrections, holidays)
   * @param rule - Days without ":days": 'symbol' (Monday to Friday) or 'script' (session strings given to a script function)
   * @param dayPlacement - PineScript session strings read for `time("D", session)`: the wall times of a clock-change
   *   day are placed as the JVM does (see `periods`); without it, as `time.inSession` places them
   */
  constructor(
    readonly timezone: string,
    spec: SessionSpec,
    rule: 'symbol' | 'script' = 'symbol',
    dayPlacement = false
  ) {
    this.scriptRule = rule === 'script' && dayPlacement;
    this.barOrigin = spec.barOrigin ?? null;
    const [first = '', ...changes] = spec.session.split('#');
    this.versions = [parseVersion(first, 0, spec.session, rule)];
    for (const change of changes) {
      const m = /^(\d{8})\/(.+)$/.exec(change.trim());
      if (!m) throw new SyntaxError(`Invalid session change in "${spec.session}"`);
      this.versions.push(parseVersion(m[2]!, Number(m[1]), spec.session, rule));
    }
    for (const part of (spec.corrections ?? '').split(';').filter((p) => p.trim())) {
      const i = part.lastIndexOf(':');
      const text = part.slice(0, i).trim();
      const periods = text === 'dayoff' ? null : parsePeriods(text, part);
      for (const date of part.slice(i + 1).split(',')) this.corrections.set(Number(date), periods);
    }
    const holidays = Array.isArray(spec.holidays) ? spec.holidays : (spec.holidays ?? '').split(',');
    this.holidays = new Set(holidays.filter((h) => h.trim()).map(Number));
  }

  /** Session periods [start, end) of the trading day `date`; empty when the day has no session. */
  periods(date: DateNum): Array<[number, number]> {
    let out = this.cache.get(date);
    if (out) return out;
    let periods: Period[] = [];
    const correction = this.corrections.get(date);
    if (correction !== undefined) {
      periods = correction ?? [];
    } else if (!this.holidays.has(date)) {
      const version = this.versionOf(date);
      if (version.byDay) periods = version.byDay[weekdayOf(date)]!;
      else if (version.days[weekdayOf(date)]) periods = version.periods;
    }
    const y = Math.floor(date / 10000);
    const m = Math.floor(date / 100) % 100;
    const d = date % 100;
    const at = (dd: number, minutes: number, earlier = false): number =>
      zonedToUnix(this.timezone, y, m, dd, Math.floor(minutes / 60), minutes % 60, 0, earlier);
    // for "D", PineScript session strings place the wall times of a clock-change day as the JVM does: a skipped time moves
    // past the gap, a repeated time is its first pass, and the end is the minute before it plus one minute ("0000-0300"
    // on a 02:00 -> 03:00 night ends at 03:00 of the old offset, "0000-0400" at 04:00 of the new one) (#173)
    out = periods.map((p) =>
      this.scriptRule
        ? [at(d - p.startOffset, p.start, true), at(d - p.endOffset, p.end - 1, true) + 60_000]
        : [at(d - p.startOffset, p.start), at(d - p.endOffset, p.end)]
    );
    // for "D", the runs of a PineScript session string on one day are one period, from the earliest start to the
    // latest end: the time between two runs is inside the day (#182)
    if (this.scriptRule && out.length > 1) out = [[Math.min(...out.map((p) => p[0])), Math.max(...out.map((p) => p[1]))]];
    this.cache.set(date, out);
    return out;
  }

  /** The session version in force on `date` (the last one that starts on or before it). */
  private versionOf(date: DateNum): Version {
    let k = this.versions.length - 1;
    while (k >= 0 && !(this.versions[k]!.from <= date)) k--;
    return this.versions[k]!;
  }

  /** Start of the `ms` bar of the clock grid (`barOrigin`) that holds `time`; each local day restarts the grid. */
  gridStart(time: number, ms: number): number {
    const origin = this.barOrigin ?? 0;
    const local = Math.floor((time + zoneOffset(time, this.timezone)) / MS_PER_DAY);
    const anchorOf = (day: number): number => {
      const { year, month, day: d } = civilFromDays(day);
      return zonedToUnix(this.timezone, year, month, d, Math.floor(origin / 60), origin % 60);
    };
    let anchor = anchorOf(local);
    if (anchor > time) anchor = anchorOf(local - 1);
    return anchor + Math.floor((time - anchor) / ms) * ms;
  }

  isTradingDay(date: DateNum): boolean {
    return this.periods(date).length > 0;
  }

  /**
   * True for a bar that opens after the session of its day was cut by a correction (an early close) but inside the
   * usual hours of that day: PineScript has no period for such a bar (`time("D")` is na on it).
   */
  afterEarlyClose(time: number): boolean {
    const at = this.locate(time);
    if (!at || at.inside || !this.corrections.get(at.date)) return false;
    const version = this.versionOf(at.date);
    const usual = version.byDay ? version.byDay[weekdayOf(at.date)]! : version.days[weekdayOf(at.date)] ? version.periods : [];
    const y = Math.floor(at.date / 10000);
    const m = Math.floor(at.date / 100) % 100;
    const d = at.date % 100;
    return usual.some(
      (p) =>
        zonedToUnix(this.timezone, y, m, d - p.startOffset, Math.floor(p.start / 60), p.start % 60) <= time &&
        time < zonedToUnix(this.timezone, y, m, d - p.endOffset, Math.floor(p.end / 60), p.end % 60)
    );
  }

  /**
   * Trading day and period of a time: the period that contains it, else the last period that started
   * before it. Null when no trading day is found near the time.
   */
  locate(time: number): Located | null {
    if (time !== this.lastTime) {
      this.lastAt = this.search(time);
      this.lastTime = time;
    }
    const at = this.lastAt;
    return at && { date: at.date, index: at.index, inside: at.inside };
  }

  private search(time: number): Located | null {
    // the local date of the time, as `Date` reads the wall clock (whole ms, NaN outside its range)
    const wall = time + zoneOffset(time, this.timezone);
    const local = dayOf(dateOf(Math.abs(wall) <= MAX_DAY * MS_PER_DAY ? Math.floor(Math.trunc(wall) / MS_PER_DAY) : NaN));
    for (let k = 0; k <= 5; k++) {
      const { date, periods } = this.dayAt(local + k);
      const index = periods.findIndex(([s, e]) => s <= time && time < e);
      if (index !== -1) return { date, index, inside: true };
    }
    for (let k = 5; k >= -7; k--) {
      const { date, periods } = this.dayAt(local + k);
      let index = periods.length - 1;
      while (index >= 0 && !(periods[index]![0] <= time)) index--;
      if (index !== -1) return { date, index, inside: false };
    }
    return null;
  }

  private dayAt(day: number): { date: DateNum; periods: Array<[number, number]> } {
    let at = this.days.get(day);
    if (!at) {
      const date = dateOf(day);
      at = { date, periods: this.periods(date) };
      this.days.set(day, at);
    }
    return at;
  }

  /** First trading day in [from, to] (dates), or null. */
  firstTradingDay(from: DateNum, to: DateNum): DateNum | null {
    for (let date = from; date <= to; date = addDays(date, 1)) if (this.isTradingDay(date)) return date;
    return null;
  }

  /** Last trading day in [from, to] (dates), or null. */
  lastTradingDay(from: DateNum, to: DateNum): DateNum | null {
    for (let date = to; date >= from; date = addDays(date, -1)) if (this.isTradingDay(date)) return date;
    return null;
  }
}

/** Monday of the week of `date` (weeks run Monday to Sunday). */
export const weekStart = (date: DateNum): DateNum => addDays(date, -((weekdayOf(date) + 5) % 7));
/** First day of the month of `date`. */
export const monthStart = (date: DateNum): DateNum => Math.floor(date / 100) * 100 + 1;
/** Last day of the month of `date`. */
export const monthEnd = (date: DateNum): DateNum => addDays(monthStart(addDays(monthStart(date), 32)), -1);
