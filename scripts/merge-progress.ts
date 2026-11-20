import fs from "node:fs/promises";
import path from "node:path";
import { mergeProgressBackups, parseProgressBackup, MergeConflict } from "../src/store/mergeBackup";

const args = process.argv.slice(2);
const usage = "npm run progress:merge -- --local <本机备份.json> --remote <另一份备份.json> [--base <共同基线.json>] (--out <新文件.json> | --check)";
async function main() {
  const values = new Map<string, string>();
  let check = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === "--help") { console.log(usage); return; }
    if (key === "--check") { if (check) throw new Error("重复 --check"); check = true; continue; }
    if (!["--local", "--remote", "--base", "--out"].includes(key) || values.has(key) || !args[i + 1] || args[i + 1].startsWith("--")) throw new Error(usage);
    values.set(key, args[++i]);
  }
  if (!values.has("--local") || !values.has("--remote") || (!check && !values.has("--out")) || (check && values.has("--out"))) throw new Error(usage);
  const read = async (file: string) => {
    if ((await fs.stat(file)).size > 30 * 1024 * 1024) throw new Error("单个备份超过 30 MiB。");
    return parseProgressBackup(await fs.readFile(file, "utf8"));
  };
  const [local, remote, base] = await Promise.all([read(values.get("--local")!), read(values.get("--remote")!), values.has("--base") ? read(values.get("--base")!) : undefined]);
  const result = mergeProgressBackups(local, remote, base);
  result.exported = new Date().toISOString();
  // Round-trip through the importer before creating any output file.
  const serialized = JSON.stringify(result, null, 1) + "\n";
  parseProgressBackup(serialized);
  if (Buffer.byteLength(serialized) > 30 * 1024 * 1024) throw new Error("合并结果超过应用的 30 MiB 导入限制。");
  if (!check) {
    const output = path.resolve(values.get("--out")!);
    const inputs = await Promise.all([values.get("--local")!, values.get("--remote")!, ...(values.has("--base") ? [values.get("--base")!] : [])].map((file) => fs.realpath(file)));
    if (inputs.some((file) => file.toLowerCase() === output.toLowerCase())) throw new Error("输出不能覆盖任何输入备份。");
    await fs.writeFile(output, serialized, { flag: "wx" });
  }
  console.log(JSON.stringify({ ok: true, checkOnly: check, output: check ? undefined : path.resolve(values.get("--out")!),
    words: Object.keys(result.progress.cards).length, manualKnown: result.progress.ngslKnown.length,
    contextKnown: result.progress.contextKnown.length, courseReviews: Object.keys(result.progress.ethanCards).length,
    notes: "不会上传 GitHub 或修改浏览器；合并成功后可在词光导入输出文件。" }, null, 2));
}
main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message, conflicts: error instanceof MergeConflict ? error.conflicts : undefined }, null, 2));
  process.exitCode = 1;
});
