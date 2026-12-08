/** One request from an access log (Apache/nginx "combined" format), parsed (pure). */
export interface LogEntry {
  ip: string;
  time: Date;
  method: string;
  /** Path without query string or fragment: queries can carry personal data. */
  path: string;
  status: number;
  referrer: string | null;
  userAgent: string;
}

// 203.0.113.9 - - [01/Dec/2026:10:15:32 +0000] "GET /pricing?x=1 HTTP/1.1" 200 5120 "https://chatgpt.com/" "Mozilla/5.0 ..."
const COMBINED = /^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)(?: \S+)?" (\d{3}) \S+ "([^"]*)" "([^"]*)"/;
const MONTHS: Record<string, number> = Object.fromEntries(
  "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").map((month, index) => [month, index]),
);

/** "01/Dec/2026:10:15:32 +0530" → Date (UTC). */
export function parseLogTime(value: string): Date | null {
  const m = /^(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(value);
  const month = m ? MONTHS[m[2]!] : undefined;
  if (!m || month === undefined) return null;
  const offsetMinutes = (m[7] === "-" ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  const utc = Date.UTC(Number(m[3]), month, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6]));
  return new Date(utc - offsetMinutes * 60_000);
}

export function parseLogLine(line: string): LogEntry | null {
  const m = COMBINED.exec(line);
  if (!m) return null;
  const time = parseLogTime(m[2]!);
  if (!time) return null;
  let path = m[4]!;
  try {
    // Absolute-form request targets ("GET http://host/path") keep only the path.
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    return null;
  }
  path = path.split(/[?#]/)[0] || "/";
  return {
    ip: m[1]!,
    time,
    method: m[3]!,
    path: path.slice(0, 500),
    status: Number(m[5]),
    referrer: m[6] && m[6] !== "-" ? m[6] : null,
    userAgent: m[7]!,
  };
}
