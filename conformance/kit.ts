/**
 * Runs the kit's own export.py on the fixture and writes what it printed to conformance/expected.json: the
 * document the port must equal (docs/DECISIONS.md D4). The one step that needs Python and the kit.
 *
 *   KIT=<a checkout of agent-seat-blueprints at the pinned tag> bun conformance/kit.ts
 *
 * Python comes from uv (`uv python find 3.12`, or $PYTHON); the kit's fake gh serves the fixture's issues. Two keys
 * only the machine running the kit can know are taken out (desk.mover, desk.read); everything else is kept as printed.
 * The kit's version goes beside it, in expected.kit, so a moved pin with an old expectation fails the test.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NOW, writeFixture } from "./fixture";

const kit = process.env["KIT"];
if (!kit) {
  console.error("conformance/kit.ts: set KIT to a checkout of agent-seat-blueprints at the tag .claude/settings.json pins");
  process.exit(3);
}
// uv's own Python first: a system 3.12.3 (Ubuntu's) has CPython's inlined-comprehension bug, and the kit's stats.py
// dies there with UnboundLocalError on `kind` (2026-12-14); `uv python install 3.12` fetches a fixed one.
const python =
  process.env["PYTHON"] ||
  (() => {
    try {
      return execFileSync("uv", ["python", "find", "--managed-python", "3.12"], { encoding: "utf8" }).trim();
    } catch {
      return execFileSync("uv", ["python", "find", "3.12"], { encoding: "utf8" }).trim();
    }
  })();
const version = (JSON.parse(readFileSync(join(kit, ".claude-plugin", "plugin.json"), "utf8")) as { version: string }).version;

const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-conformance-"));
try {
  const { desk, gh } = writeFixture(tmp);
  // the kit's fake gh is a Python script: run it with this Python, never whatever python3 is on the PATH
  const fake = join(tmp, "gh-run");
  writeFileSync(fake, `#!/bin/sh\nexec "${python}" "${join(kit, "tests", "fake-gh")}" "$@"\n`);
  chmodSync(fake, 0o755);
  const run = spawnSync(python, [join(kit, "classes", "desk", "export.py"), desk, "--now", NOW], {
    encoding: "utf8",
    env: { ...process.env, FAKE_GH: gh, FORGE_GH: fake, XDG_STATE_HOME: join(tmp, "state"), TZ: "UTC" },
  });
  if (run.status !== 0 && run.status !== 1) {
    console.error(`export.py exited ${run.status}:\n${run.stdout}\n${run.stderr}`);
    process.exit(1);
  }
  const doc = JSON.parse(run.stdout) as { desk: Record<string, unknown> };
  delete doc.desk["mover"];
  delete doc.desk["read"];
  const here = new URL(".", import.meta.url).pathname;
  writeFileSync(join(here, "expected.json"), JSON.stringify({ status: run.status, doc }, null, 2) + "\n");
  writeFileSync(join(here, "expected.kit"), `v${version}\n`);
  console.log(`expected.json written from the kit v${version} (export.py exited ${run.status})`);
  if (run.stderr.trim()) console.log(`its stderr:\n${run.stderr.trim()}`);

  // the desk's stats as JSON, on the same fixture at the same --now (classes/desk/stats.py --json)
  const stats = spawnSync(python, [join(kit, "classes", "desk", "stats.py"), desk, "--now", NOW, "--json"], {
    encoding: "utf8",
    env: { ...process.env, FAKE_GH: gh, FORGE_GH: fake, XDG_STATE_HOME: join(tmp, "state-stats"), TZ: "UTC" },
  });
  if (stats.status !== 0 && stats.status !== 3) {
    console.error(`stats.py exited ${stats.status}:\n${stats.stdout}\n${stats.stderr}`);
    process.exit(1);
  }
  writeFileSync(
    join(here, "expected-stats.json"),
    JSON.stringify({ status: stats.status, doc: JSON.parse(stats.stdout) }, null, 2) + "\n",
  );
  console.log(`expected-stats.json written (stats.py exited ${stats.status})`);
  if (stats.stderr.trim()) console.log(`its stderr:\n${stats.stderr.trim()}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
