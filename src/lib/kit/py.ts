/**
 * What the port needs of Python's own behaviour to print the same document as the kit's export.py: its
 * `str.splitlines`, `" ".join(s.split())`, `repr` of a string, `datetime.isoformat`, `timedelta.days`, its tuple
 * order, and `random.Random(seed).choice`. Times are milliseconds since the epoch, UTC; a date is a day number (days
 * since 1970-01-01).
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

export const DAY_MS = 86_400_000;

/** str.splitlines(): every line break Python knows, no trailing empty line. */
export function splitlines(text: string): string[] {
  if (text === "") return [];
  const parts = text.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (/(?:\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029])$/.test(text)) parts.pop();
  return parts;
}

/** " ".join(s.split()) */
export function squash(s: string): string {
  return s.split(/\s+/).filter((w) => w !== "").join(" ");
}

/** str.strip(chars): the characters given, from both ends; whitespace when none are. */
export function strip(s: string, chars?: string): string {
  if (chars === undefined) return s.trim();
  return rstrip(lstrip(s, chars), chars);
}
export function lstrip(s: string, chars: string): string {
  let i = 0;
  while (i < s.length && chars.includes(s[i]!)) i++;
  return s.slice(i);
}
export function rstrip(s: string, chars: string): string {
  let i = s.length;
  while (i > 0 && chars.includes(s[i - 1]!)) i--;
  return s.slice(0, i);
}

/** repr() of a str, as Python writes it. */
export function repr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "\\") out += "\\\\";
    else if (ch === q) out += "\\" + q;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (c < 0x20 || c === 0x7f) out += "\\x" + c.toString(16).padStart(2, "0");
    else out += ch;
  }
  return q + out + q;
}

/** Python's order of two values of one kind: numbers, or strings by code point. */
export function cmp(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
  const x = String(a);
  const y = String(b);
  if (x === y) return 0;
  const xs = Array.from(x);
  const ys = Array.from(y);
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const d = xs[i]!.codePointAt(0)! - ys[i]!.codePointAt(0)!;
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return xs.length < ys.length ? -1 : xs.length > ys.length ? 1 : 0;
}

/** Python's order of two tuples, element by element. */
export function cmpTuple(a: readonly (number | string)[], b: readonly (number | string)[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = cmp(a[i]!, b[i]!);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** sorted(items, key=…): stable, as Python's sort is. */
export function sortedBy<T>(items: readonly T[], key: (x: T) => readonly (number | string)[]): T[] {
  const keyed = items.map((x, i) => ({ x, k: key(x), i }));
  keyed.sort((p, q) => cmpTuple(p.k, q.k) || p.i - q.i);
  return keyed.map((p) => p.x);
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** datetime.isoformat() of a UTC time: `2026-10-03T12:00:00+00:00`, microseconds only when there are some. */
export function iso(t: number | null): string | null {
  if (t === null) return null;
  const d = new Date(t);
  const base =
    `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  const ms = d.getUTCMilliseconds();
  return base + (ms ? `.${pad(ms * 1000, 6)}` : "") + "+00:00";
}

/** date.isoformat() of a day number. */
export function isoDate(day: number | null): string | null {
  if (day === null) return null;
  const d = new Date(day * DAY_MS);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The UTC date of a time, as a day number (aware_datetime.date() of a UTC time). */
export function dayOf(t: number): number {
  return Math.floor(t / DAY_MS);
}

/** strftime of a UTC time, with the few codes the kit uses: %Y %m %d %H %M. */
export function strftime(t: number, fmt: string): string {
  const d = new Date(t);
  const codes: Record<string, string> = {
    Y: pad(d.getUTCFullYear(), 4),
    m: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    H: pad(d.getUTCHours()),
    M: pad(d.getUTCMinutes()),
  };
  return fmt.replace(/%([YmdHM])/g, (_, c: string) => codes[c]!);
}

/** timedelta.days of a span in milliseconds: floor, as Python's is for a negative span too. */
export function days(spanMs: number): number {
  return Math.floor(spanMs / DAY_MS);
}

export class PyValueError extends Error {
  /** the reason without the quoted input, for a reader outside the kit (deskfile._invalid) */
  display?: string;
  constructor(message: string, display?: string) {
    super(message);
    if (display !== undefined) this.display = display;
  }
}

/** date.fromisoformat: YYYY-MM-DD or YYYYMMDD. */
export function dateFromIso(s: string): number {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(s);
  if (m && (s.length === 10 ? s[4] === "-" && s[7] === "-" : s.length === 8)) {
    const day = civilDay(Number(m[1]), Number(m[2]), Number(m[3]));
    if (day !== null) return day;
    throw new PyValueError(dateOutOfRange(Number(m[2]), Number(m[3]), Number(m[1])));
  }
  throw new PyValueError(`Invalid isoformat string: ${repr(s)}`);
}

function dateOutOfRange(month: number, day: number, year: number): string {
  if (month < 1 || month > 12) return "month must be in 1..12";
  void year;
  void day;
  return "day is out of range for month";
}

function civilDay(y: number, mo: number, d: number): number | null {
  if (mo < 1 || mo > 12 || d < 1) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  // Date.UTC maps years 0..99 to 1900..1999
  if (y < 100) return null;
  return t / DAY_MS;
}

/**
 * datetime.fromisoformat (Python 3.11 and later) for the forms a desk holds: a date, or a date and a time
 * (`T` or a space between) with minutes, seconds and a fraction optional, and `Z` or `±HH:MM` as its zone. Returns
 * the time in milliseconds and whether a zone was given.
 */
export function datetimeFromIso(s: string): { t: number; zoned: boolean } {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d{1,6}))?)?)?(Z|[+-]\d{2}(?::?\d{2}(?::?\d{2})?)?)?)?$/.exec(
      s,
    );
  if (!m) throw new PyValueError(`Invalid isoformat string: ${repr(s)}`);
  const day = civilDay(Number(m[1]), Number(m[2]), Number(m[3]));
  if (day === null) throw new PyValueError(dateOutOfRange(Number(m[2]), Number(m[3]), Number(m[1])));
  const h = Number(m[4] ?? 0);
  const mi = Number(m[5] ?? 0);
  const se = Number(m[6] ?? 0);
  if (h > 23 || mi > 59 || se > 59) throw new PyValueError(`Invalid isoformat string: ${repr(s)}`);
  const frac = m[7] ? Math.floor(Number(m[7].padEnd(6, "0")) / 1000) : 0;
  let t = day * DAY_MS + ((h * 60 + mi) * 60 + se) * 1000 + frac;
  const z = m[8];
  if (z && z !== "Z") {
    const zm = /^([+-])(\d{2}):?(\d{2})?/.exec(z)!;
    const off = (Number(zm[2]) * 60 + Number(zm[3] ?? 0)) * 60_000;
    t -= zm[1] === "+" ? off : -off;
  }
  return { t, zoned: z !== undefined };
}

// --- random.Random(seed).choice, as CPython draws it --------------------------------------------------------------

class MersenneTwister {
  private mt = new Uint32Array(624);
  private mti = 625;

  constructor(key: number[]) {
    this.initByArray(key);
  }

  private initGenrand(s: number): void {
    this.mt[0] = s >>> 0;
    for (this.mti = 1; this.mti < 624; this.mti++) {
      const prev = this.mt[this.mti - 1]! ^ (this.mt[this.mti - 1]! >>> 30);
      this.mt[this.mti] = (Math.imul(1812433253, prev) + this.mti) >>> 0;
    }
  }

  private initByArray(key: number[]): void {
    this.initGenrand(19650218);
    let i = 1;
    let j = 0;
    const n = 624;
    for (let k = Math.max(n, key.length); k > 0; k--) {
      const prev = this.mt[i - 1]! ^ (this.mt[i - 1]! >>> 30);
      this.mt[i] = ((this.mt[i]! ^ Math.imul(prev, 1664525)) + key[j]! + j) >>> 0;
      i++;
      j++;
      if (i >= n) {
        this.mt[0] = this.mt[n - 1]!;
        i = 1;
      }
      if (j >= key.length) j = 0;
    }
    for (let k = n - 1; k > 0; k--) {
      const prev = this.mt[i - 1]! ^ (this.mt[i - 1]! >>> 30);
      this.mt[i] = ((this.mt[i]! ^ Math.imul(prev, 1566083941)) - i) >>> 0;
      i++;
      if (i >= n) {
        this.mt[0] = this.mt[n - 1]!;
        i = 1;
      }
    }
    this.mt[0] = 0x80000000;
    this.mti = 624;
  }

  uint32(): number {
    const mag01 = [0, 0x9908b0df];
    if (this.mti >= 624) {
      let kk = 0;
      for (; kk < 624 - 397; kk++) {
        const y = (this.mt[kk]! & 0x80000000) | (this.mt[kk + 1]! & 0x7fffffff);
        this.mt[kk] = this.mt[kk + 397]! ^ (y >>> 1) ^ mag01[y & 1]!;
      }
      for (; kk < 623; kk++) {
        const y = (this.mt[kk]! & 0x80000000) | (this.mt[kk + 1]! & 0x7fffffff);
        this.mt[kk] = this.mt[kk + (397 - 624)]! ^ (y >>> 1) ^ mag01[y & 1]!;
      }
      const y = (this.mt[623]! & 0x80000000) | (this.mt[0]! & 0x7fffffff);
      this.mt[623] = this.mt[396]! ^ (y >>> 1) ^ mag01[y & 1]!;
      this.mti = 0;
    }
    let y = this.mt[this.mti++]!;
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  getrandbits(k: number): number {
    return this.uint32() >>> (32 - k);
  }
}

/** random.Random(seed).choice(seq) for a str seed (seed version 2: the text and its SHA-512, as one big integer). */
export async function seededChoice<T>(seed: string, seq: readonly T[]): Promise<T> {
  const text = new TextEncoder().encode(seed);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-512", text));
  const big = new Uint8Array(text.length + digest.length);
  big.set(text);
  big.set(digest, text.length);
  // the integer's 32-bit words, least significant first, as CPython hands them to init_by_array
  const words: number[] = [];
  for (let end = big.length; end > 0; end -= 4) {
    let w = 0;
    for (let b = Math.max(0, end - 4); b < end; b++) w = (w * 256 + big[b]!) >>> 0;
    words.push(w);
  }
  while (words.length > 1 && words[words.length - 1] === 0) words.pop();
  const mt = new MersenneTwister(words);
  const n = seq.length;
  const k = n.toString(2).length;
  let r = mt.getrandbits(k);
  while (r >= n) r = mt.getrandbits(k);
  return seq[r]!;
}

/**
 * Python's math.fsum: Shewchuk's exact partials, rounded once, half to even, as CPython's math_fsum does. The kit adds
 * the "relative" formula's weighted standings with it from v0.1.362 (kit #1084), so no Python version moves a near-tie.
 * A non-finite input gives a plain sum, as fsum's own inf and nan rules do for the values the formula can hold.
 */
export function fsum(values: Iterable<number>): number {
  const partials: number[] = [];
  let plain = 0;
  for (let x of values) {
    plain += x;
    if (!Number.isFinite(x)) continue;
    let i = 0;
    for (let y of partials) {
      if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
      const hi = x + y;
      const lo = y - (hi - x);
      if (lo !== 0) partials[i++] = lo;
      x = hi;
    }
    partials.length = i;
    partials.push(x);
  }
  if (!Number.isFinite(plain)) return plain;
  let n = partials.length;
  if (n === 0) return 0;
  let hi = partials[--n]!;
  let lo = 0;
  while (n > 0) {
    const x = hi;
    const y = partials[--n]!;
    hi = x + y;
    lo = y - (hi - x);
    if (lo !== 0) break;
  }
  if (n > 0 && ((lo < 0 && partials[n - 1]! < 0) || (lo > 0 && partials[n - 1]! > 0))) {
    const y = lo * 2;
    const x = hi + y;
    if (y === x - hi) hi = x;
  }
  return hi;
}
