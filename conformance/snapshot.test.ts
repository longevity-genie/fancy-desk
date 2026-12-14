/**
 * The saved read (src/lib/snapshot.ts, D8) on the fixture: recorded from the plain source, kept, loaded and answered
 * again, it gives the very document the plain source gives; a record that lacks a read says unknown, never empty.
 */

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedReads } from "../src/lib/desk";
import { parseWhen } from "../src/lib/kit/deskfile";
import { buildExport } from "../src/lib/kit/export";
import { emptySnapshot, loadSnapshot, recording, replaying, saveSnapshot } from "../src/lib/snapshot";
import { NOW, writeFixture } from "./fixture";
import { fsSource } from "./source";

const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-snapshot-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const { desk, gh } = writeFixture(tmp);
const DESK = "o/desk";
const now = parseWhen(NOW);

const strip = (doc: Record<string, unknown>) => {
  const d = structuredClone(doc) as { desk?: Record<string, unknown> };
  delete d.desk?.["mover"];
  delete d.desk?.["read"];
  return d;
};
const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const plain = await buildExport(fsSource(desk, gh), now);
const snap = emptySnapshot(DESK, new Date(now));
const shared = sharedReads(recording(fsSource(desk, gh), DESK, snap), DESK);
shared.prefetch();
const recorded = await buildExport(shared.source, now);

describe("the saved read", () => {
  test("recording changes nothing of what is read", () => {
    expect(strip(recorded.doc)).toEqual(strip(plain.doc));
  });
  test("kept, loaded and answered again, it gives the same document", async () => {
    const store = memory();
    expect(saveSnapshot(store, snap)).toBeNull();
    const back = loadSnapshot(store, DESK);
    expect(back).not.toBeNull();
    const again = await buildExport(sharedReads(replaying(back!), DESK).source, now);
    expect((again.doc as { questions: unknown[] }).questions.length).toBeGreaterThan(0);
    expect(strip(again.doc)).toEqual(strip(plain.doc));
    expect(again.status).toBe(plain.status);
  });
  test("a record without the closed issues makes the reading unknown, not empty", async () => {
    const cut = structuredClone(snap);
    delete cut.issues.CLOSED;
    const r = await buildExport(replaying(cut), now);
    expect(String((r.doc as { unknown?: string }).unknown)).toContain("not in the saved read");
  });
  test("another desk's record, a broken one and none are null; the broken one is dropped", () => {
    const store = memory();
    saveSnapshot(store, snap);
    expect(loadSnapshot(store, "o/other")).toBeNull();
    store.m.set("fancy-desk:last-read:o/desk", "{not json");
    expect(loadSnapshot(store, DESK)).toBeNull();
    expect(store.m.has("fancy-desk:last-read:o/desk")).toBe(false);
  });
  test("a refused save says why and leaves no half record", () => {
    const store = memory();
    store.m.set("fancy-desk:last-read:o/desk", "old");
    const full = { ...store, setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(saveSnapshot(full, snap)).toContain("QuotaExceededError");
    expect(store.m.has("fancy-desk:last-read:o/desk")).toBe(false);
  });
});
