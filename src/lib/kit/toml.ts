/**
 * The kit's TOML subset (its DECISIONS D5, deskfile.read_config): `[section]` headers and string, integer or boolean
 * values, read into {"section.sub": {key: value}}. Anything else is refused, never guessed; so is what tomllib would
 * refuse in text the subset admits (a key or a table defined twice, a key both a value and a table).
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import { PyValueError, repr, splitlines } from "./py";

export type Value = string | number | boolean;
export type Config = Record<string, Record<string, Value>>;

export function readConfig(text: string): Config {
  const out: Config = {};
  let sec: Record<string, Value> | null = null;
  let secName = "";
  const tables = new Set<string>();
  const lines = splitlines(text);
  for (let n = 1; n <= lines.length; n++) {
    const raw = lines[n - 1]!;
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let m = /^\[([A-Za-z0-9_.-]+)\]$/.exec(line);
    if (m) {
      secName = m[1]!;
      if (tables.has(secName)) throw new PyValueError(`Cannot declare (${secName}) twice (at line ${n})`);
      tables.add(secName);
      sec = out[secName] ??= {};
      continue;
    }
    m = /^([A-Za-z0-9_-]+)\s*=\s*("(?:[^"\\]|\\.)*"|-?\d+|true|false)\s*(?:#.*)?$/.exec(line);
    if (!m || sec === null) throw new PyValueError(`line ${n} is outside the subset: ${repr(raw)}`);
    const v = m[2]!;
    if (Object.hasOwn(sec, m[1]!) || tables.has(`${secName}.${m[1]}`)) {
      throw new PyValueError(`Cannot overwrite a value (at line ${n})`);
    }
    if (v.startsWith('"')) {
      try {
        sec[m[1]!] = JSON.parse(v) as string;
      } catch {
        throw new PyValueError(`line ${n} has an escape outside the subset: ${repr(raw)}`);
      }
    } else {
      sec[m[1]!] = v === "true" || v === "false" ? v === "true" : Number.parseInt(v, 10);
    }
  }
  for (const t of tables) {
    const dot = t.lastIndexOf(".");
    if (dot > 0 && Object.hasOwn(out[t.slice(0, dot)] ?? {}, t.slice(dot + 1))) {
      throw new PyValueError(`Cannot overwrite a value (at ${t})`);
    }
  }
  return out;
}

/** conf.get(section, {}).get(key) */
export function get(conf: Config, section: string, key: string): Value | undefined {
  return conf[section]?.[key];
}
