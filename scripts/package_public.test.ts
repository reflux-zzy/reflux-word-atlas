import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";

const python = [process.env.ATLAS_PYTHON, "python3", "python", "py"].find((candidate) =>
  candidate && spawnSync(candidate, ["--version"], { encoding: "utf8", windowsHide: true }).status === 0);

test("public packaging excludes private data and sponsorship, preserves runtime files, and never clears an existing directory", { skip: !python }, () => {
  const result = spawnSync(python!, ["-m", "unittest", "discover", "-s", "scripts/packaging", "-p", "test_*.py"], {
    encoding: "utf8", windowsHide: true,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
