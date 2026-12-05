import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Next 16 needs Node >= 20.9, but the Booktol host's system Node is 18. puzzles-web is pinned to one exact nvm binary
// in two places (deploy.sh builds with it, puzzles-web.service runs with it). These tests keep them in step and
// exercise the server-side Node check locally, without touching any server.

const root = path.resolve(import.meta.dirname, "..");
const deploySh = readFileSync(path.join(root, "deploy/puzzles/deploy.sh"), "utf8");
const unit = readFileSync(path.join(root, "deploy/puzzles/puzzles-web.service"), "utf8");
const nodeBin = deploySh.match(/^NODE_BIN=(\S+)$/m)?.[1] ?? "";

/** The remote check script, exactly as deploy.sh defines it. */
function checkScript(): string {
  const lines = deploySh.split("\n");
  const start = lines.findIndex((l) => l.startsWith("NODE_BIN="));
  const end = lines.findIndex((l) => l.startsWith('if [[ "${1:-}" == "--check-node" ]]'));
  const block = lines.slice(start, end).join("\n");
  return execFileSync("bash", ["-c", `${block}\nprintf %s "$check_node_script"`], { encoding: "utf8" });
}

function runCheck(bin: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "node-check-"));
  const file = path.join(dir, "check.sh");
  writeFileSync(file, checkScript());
  return spawnSync("bash", [file, bin], { encoding: "utf8" });
}

describe("puzzles-web Node pin", () => {
  it("deploy.sh pins an exact Node >= 20.9 binary", () => {
    expect(nodeBin).toMatch(/^\/home\/ubuntu\/\.nvm\/versions\/node\/v\d+\.\d+\.\d+\/bin\/node$/);
    const [maj, min] = nodeBin.match(/v(\d+)\.(\d+)\./)!.slice(1).map(Number);
    expect(maj > 20 || (maj === 20 && min >= 9)).toBe(true);
  });

  it("the systemd unit starts next with that same binary, not /usr/bin/npm or the system node", () => {
    const exec = unit.match(/^ExecStart=(.*)$/m)?.[1] ?? "";
    expect(exec.startsWith(`${nodeBin} /var/www/puzzles-web/current/node_modules/.bin/next start `)).toBe(true);
    expect(exec).toContain("--port 3090");
    expect(exec).toContain("--hostname 127.0.0.1");
    expect(exec).not.toMatch(/\/usr\/bin\/(npm|node)/);
  });

  it("the server build runs with the pinned Node first on PATH and refuses any other", () => {
    expect(deploySh).toContain('export PATH="$NODE_DIR:$PATH"');
    expect(deploySh).toContain('[[ "$(command -v node)" == "$NODE_DIR/node" ]]');
  });

  it("the deploy refuses a unit that drifted from the pin before it uploads anything", () => {
    expect(deploySh).toContain('grep -q "^ExecStart=$NODE_BIN " deploy/puzzles/puzzles-web.service');
  });
});

describe("server Node check (run locally)", () => {
  it("fails clearly, and changes nothing, when the pinned Node is missing", () => {
    const r = runCheck("/nonexistent/.nvm/versions/node/v20.20.2/bin/node");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("pinned Node not found");
    expect(r.stderr).toContain("Nothing was changed");
  });

  it("rejects a Node older than 20.9 (the 18.19.1 case that stopped the first go-live)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fake-node-"));
    const fake = path.join(dir, "node");
    writeFileSync(fake, '#!/bin/sh\nif [ "$1" = "--version" ]; then echo v18.19.1; exit 0; fi\necho "ERROR: Node >= 20.9 needed for Next 16, found 18.19.1" >&2\nexit 1\n');
    chmodSync(fake, 0o755);
    const r = runCheck(fake);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Node >= 20.9 needed");
  });

  const [major, minor] = process.versions.node.split(".").map(Number);
  const npmBeside = existsSync(path.join(path.dirname(process.execPath), "npm"));
  it.skipIf(!(major > 20 || (major === 20 && minor >= 9)) || !npmBeside)("accepts a real Node >= 20.9 that has npm beside it", () => {
    const r = runCheck(process.execPath);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Node check OK.");
  });
});
