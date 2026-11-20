import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

function collect(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory()
      ? collect(file)
      : /\.test\.tsx?$/.test(entry.name)
        ? [file]
        : [];
  });
}
const tests = ["src", "scripts"].flatMap(collect).sort();
const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", ...tests],
  { stdio: "inherit" },
);
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
