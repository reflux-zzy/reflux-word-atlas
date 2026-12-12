import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";

interface DictionaryConfig { provider: string; path: string }
type Lookup = (file: string, word: string) => Promise<string>;

const lookupScript = (script: string): Lookup => (file, word) => new Promise((resolve, reject) => {
    const bundled = path.join(homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe");
    const python = process.env.ATLAS_PYTHON || (fs.existsSync(bundled) ? bundled : "python");
    execFile(python, ["-B", path.resolve(script), word, file],
      { timeout: 3000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, output) => error ? reject(error) : resolve(output));
  });
const providers: Readonly<Record<string, Lookup>> = { longman: lookupScript("scripts/longman_lookup.py"), webster: lookupScript("scripts/webster_lookup.py") };

/** Paths stay server-side in ignored local configuration, never in frontend bundles. */
export function dictionaryConfig(root = path.resolve(".local")): DictionaryConfig {
  const config = path.join(root, "dictionary.json");
  if (fs.existsSync(config)) {
    const value = JSON.parse(fs.readFileSync(config, "utf8").replace(/^\uFEFF/, ""));
    if (typeof value.provider !== "string" || typeof value.path !== "string" || !value.path.trim()) {
      throw new Error("Invalid dictionary configuration");
    }
    return { provider: value.provider, path: path.resolve(root, value.path) };
  }
  // Preserve existing installations without moving or copying their dictionary.
  return { provider: "longman", path: fs.readFileSync(path.join(root, "longman-mdx.txt"), "utf8").replace(/^\uFEFF/, "").trim() };
}

export async function lookupDictionary(word: string, selected?: string) {
  let config: DictionaryConfig;
  try { config = dictionaryConfig(); } catch { config = { provider: "longman", path: "" }; }
  if (selected && selected !== config.provider) {
    const file = path.resolve(".local/dictionaries.json");
    const extra = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) : {};
    if (!Object.hasOwn(providers, selected) || typeof extra[selected] !== "string") return null;
    config = { provider: selected, path: path.resolve(".local", extra[selected]) };
  }
  const lookup = providers[config.provider];
  if (!lookup || !fs.existsSync(config.path)) return null;
  const output = await lookup(config.path, word);
  return output.trim() === "null" ? null : { provider: config.provider, output };
}

export async function serveDictionary(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const params = new URL(req.url ?? "", "http://localhost").searchParams;
  const word = params.get("word")?.trim() ?? "";
  if (!/^[a-z][a-z '\-’]{0,79}$/i.test(word)) { res.statusCode = 400; res.end("null"); return; }
  try {
    const result = await lookupDictionary(word, params.get("provider") ?? undefined);
    if (res.destroyed) return;
    res.statusCode = result ? 200 : 404;
    res.end(result?.output ?? "null");
  } catch {
    if (!res.destroyed) { res.statusCode = 503; res.end("null"); }
  }
}
