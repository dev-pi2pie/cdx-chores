import type { ParsedTemporal } from "../types";

function validDate(year: number, month: number, day: number) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= (days[month] ?? 0);
}

// UTC insertion dates from https://data.iana.org/time-zones/tzdb/leapseconds
// Refresh when another leap second is announced. Never consult the host zone.
const leapDates = new Set([
  "1972-06-30",
  "1972-12-31",
  "1973-12-31",
  "1974-12-31",
  "1975-12-31",
  "1976-12-31",
  "1977-12-31",
  "1978-12-31",
  "1979-12-31",
  "1981-06-30",
  "1982-06-30",
  "1983-06-30",
  "1985-06-30",
  "1987-12-31",
  "1989-12-31",
  "1990-12-31",
  "1992-06-30",
  "1993-06-30",
  "1994-06-30",
  "1995-12-31",
  "1997-06-30",
  "1998-12-31",
  "2005-12-31",
  "2008-12-31",
  "2012-06-30",
  "2015-06-30",
  "2016-12-31",
]);

const date = /^(\d{4})-(\d{2})-(\d{2})$/;
const time = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?([zZ]|[+-]\d{2}:\d{2})?$/;

export function temporal(raw: string): ParsedTemporal | undefined {
  const hasDate = raw[4] === "-";
  if (hasDate) {
    const parts = date.exec(raw.slice(0, 10));
    if (!parts || !validDate(Number(parts[1]), Number(parts[2]), Number(parts[3]))) return;
    if (raw.length === 10) return { kind: "local-date", raw };
    if (!/[Tt ]/.test(raw[10]!)) return;
  }
  const parts = time.exec(hasDate ? raw.slice(11) : raw);
  if (!parts) return;
  const hours = Number(parts[1]),
    minutes = Number(parts[2]),
    seconds = Number(parts[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 60) return;
  const offset = parts[4];
  // A local time has no offset from which to infer a UTC insertion instant.
  if (!offset) return { kind: hasDate ? "local-date-time" : "local-time", raw };
  if (!hasDate) return;
  let delta = 0;
  if (offset.length > 1) {
    const h = Number(offset.slice(1, 3)),
      m = Number(offset.slice(4));
    if (h > 23 || m > 59) return;
    delta = (h * 60 + m) * (offset.startsWith("-") ? -1 : 1);
  }
  if (seconds === 60) {
    const instant = new Date(raw.slice(0, 10) + "T00:00:00Z");
    instant.setUTCMinutes(hours * 60 + minutes - delta);
    if (
      instant.getUTCHours() !== 23 ||
      instant.getUTCMinutes() !== 59 ||
      !leapDates.has(instant.toISOString().slice(0, 10))
    )
      return;
  }
  return { kind: "offset-date-time", raw };
}
