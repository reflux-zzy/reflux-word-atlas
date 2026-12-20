import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { mergeProgressBackups, parseProgressBackup, type ProgressBackup } from "../../src/store/mergeBackup";

export const DEFAULT_PROGRESS_REPO = "";
const stable = (v: unknown) => JSON.stringify(v, (_, x) => x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x);
const fingerprint = (b: ProgressBackup) => stable({ progress: { ...b.progress, session: null }, settings: b.settings });
const empty = (b: ProgressBackup) => {
  const p = b.progress;
  return !Object.keys(p.cards).length && !p.ngslKnown.length && !p.contextKnown.length && !Object.keys(p.ethanCards).length &&
    !p.bookmarks.length && !Object.values(p.courseBookmarks).some((v) => v.length) && !p.typing.length && !Object.keys(p.days).length;
};
interface Client { repository: string; enabled: boolean; lastSync?: string; lastAppliedAt?: number }
export interface SyncResult { receipt: string; backup: ProgressBackup; commit: string; uploaded: boolean; createdAt: number }
interface Options {
  root: string;
  remoteFor?: (repository: string) => string;
  verifyPrivate?: (repository: string) => Promise<void>;
  gitEnv?: NodeJS.ProcessEnv;
}

// Never infer visibility from an unauthenticated 404. Do not send CLI output to the page.
async function repositoryMetadata(repository: string): Promise<unknown> {
  const binary = process.env.ATLAS_GH_PATH || "gh";
  const { stdout } = await promisify(execFile)(binary, [
    "api", "--hostname", "github.com", "repos/" + repository,
    "--jq", "{full_name,visibility,private}",
  ], { windowsHide: true, timeout: 12000, maxBuffer: 65536,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" } });
  return JSON.parse(stdout);
}

export async function verifyPrivate(repository: string, lookup = repositoryMetadata) {
  let info: unknown;
  try {
    info = await lookup(repository);
  } catch {
    throw new Error("无法确认仓库为私有，已停止同步。请检查网络、GitHub CLI 登录状态和仓库权限。");
  }
  const data = info as { full_name?: unknown; visibility?: unknown; private?: unknown } | null;
  if (typeof data?.full_name !== "string" || data.full_name.toLowerCase() !== repository.toLowerCase() ||
      data.visibility !== "private" || data.private !== true) {
    throw new Error("目标仓库不匹配或未确认为私有，已停止同步。请核对仓库名与可见性。");
  }
}
function git(repo: string, args: string[], input?: string, extraEnv?: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn("git", ["-c", `safe.directory=${repo}`, "-C", repo, ...args], {
      windowsHide: true, shell: false,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never",
        GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=12",
        GIT_AUTHOR_NAME: "Word Atlas Sync", GIT_AUTHOR_EMAIL: "word-atlas@localhost",
        GIT_COMMITTER_NAME: "Word Atlas Sync", GIT_COMMITTER_EMAIL: "word-atlas@localhost", ...extraEnv },
    });
    const chunks: Buffer[] = []; let size = 0;
    const timeout = setTimeout(() => { proc.kill(); reject(new Error("GitHub 连接超时，请检查网络和本机 Git SSH 授权。")); }, 30000);
    proc.stdout.on("data", (part: Buffer) => { size += part.length; if (size > 32 * 1024 * 1024) proc.kill(); else chunks.push(part); });
    // Do not expose credential-helper output to the browser.
    proc.stderr.resume();
    proc.on("error", () => { clearTimeout(timeout); reject(new Error("无法启动 Git，请确认这台电脑已安装 Git。")); });
    proc.on("close", (code) => { clearTimeout(timeout); code === 0 ? resolve(Buffer.concat(chunks).toString("utf8").trim()) : reject(new Error("Git 操作失败，请检查网络、本机 GitHub SSH 授权和仓库权限。")); });
    proc.stdin.on("error", () => {});
    proc.stdin.end(input);
  });
}
async function readJson(file: string): Promise<unknown | undefined> {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
}
async function atomicJson(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  await fs.rename(temporary, file);
}
async function trimRecovery(directory: string, limit: number) {
  const files = (await fs.readdir(directory)).filter((name) => /^[a-f0-9-]{36}(?:-local|-remote-\d+)?\.json$/.test(name));
  const ordered = await Promise.all(files.map(async (name) => ({ name, at: (await fs.stat(path.join(directory, name))).mtimeMs })));
  ordered.sort((a, b) => b.at - a.at);
  await Promise.all(ordered.slice(limit).map(({ name }) => fs.unlink(path.join(directory, name))));
}
const asBackup = (value: unknown) => parseProgressBackup(JSON.stringify(value));

export function createProgressSyncService(options: Options) {
  const root = path.resolve(options.root);
  const remoteFor = options.remoteFor ?? ((repository) => `git@github.com:${repository}.git`);
  const checkPrivate = options.verifyPrivate ?? verifyPrivate;
  let tail = Promise.resolve();
  const locked = <T,>(fn: () => Promise<T>): Promise<T> => {
    const result = tail.then(async () => {
      await fs.mkdir(root, { recursive: true });
      const lock = path.join(root, "operation.lock");
      let handle;
      try { handle = await fs.open(lock, "wx"); }
      catch {
        const previous = await readJson(lock) as { pid?: number } | undefined;
        if (!previous?.pid) throw new Error("同步锁需要检查，请重新启动本机词光服务。");
        try { process.kill(previous.pid, 0); throw new Error("另一个词光服务正在同步，请稍后重试。"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
        await fs.unlink(lock); handle = await fs.open(lock, "wx");
      }
      try { await handle.writeFile(JSON.stringify({ pid: process.pid })); return await fn(); }
      finally { await handle.close(); await fs.unlink(lock); }
    });
    tail = result.then(() => {}, () => {}); return result;
  };
  const clientRoot = (token: string) => {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("此浏览器尚未启用同步。");
    return path.join(root, "clients", createHash("sha256").update(token).digest("hex"));
  };
  const getClient = async (token: string) => {
    const directory = clientRoot(token);
    const client = await readJson(path.join(directory, "client.json")) as Client | undefined;
    if (!client) throw new Error("此浏览器的同步授权已失效，请重新启用。");
    return { directory, client };
  };
  const validateRepo = (repository: string) => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(repository) || repository.endsWith(".git")) throw new Error("请输入 GitHub 私人仓库名，格式为 用户名/仓库名。");
  };
  const sync = async (token: string, input: unknown): Promise<SyncResult> => locked(async () => {
    const { directory, client } = await getClient(token);
    if (!client.enabled) throw new Error("此浏览器已关闭同步。");
    validateRepo(client.repository);
    const local = asBackup(input);
    if (local.progress.datasetId !== "word-atlas-open") throw new Error("目前仅同步开放词库进度，私人词库不会上传。");
    const receipt = randomUUID();
    await atomicJson(path.join(directory, "recovery", `${receipt}-local.json`), local);
    const baselineRaw = await readJson(path.join(directory, "baseline.json"));
    const baseline = baselineRaw ? asBackup(baselineRaw) : undefined;
    const pendingRaw = await readJson(path.join(directory, "outbox.json"));
    const pending = pendingRaw as { backup?: unknown } | undefined;
    let working = pending ? mergeProgressBackups(local, asBackup(pending.backup ?? pending), baseline) : local;
    const repo = path.join(root, "repositories", client.repository.replace("/", "--"));
    await fs.mkdir(repo, { recursive: true });
    const run = (args: string[], input?: string, env?: NodeJS.ProcessEnv) => git(repo, args, input, { ...options.gitEnv, ...env });
    const remote = remoteFor(client.repository);
    if (!await readJson(path.join(repo, "atlas-repository.json"))) {
      await run(["init", "--bare", "."]);
      const configured = await run(["config", "--get", "remote.origin.url"]).catch(() => undefined);
      if (configured && configured !== remote) throw new Error("同步缓存的远端不匹配，已停止。");
      if (!configured) await run(["remote", "add", "origin", remote]);
      await atomicJson(path.join(repo, "atlas-repository.json"), { repository: client.repository });
    }
    if (await run(["remote", "get-url", "origin"]) !== remote) throw new Error("同步目录的远端不匹配，已停止。");
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      await checkPrivate(client.repository);
      await run(["fetch", "--quiet", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
      const head = await run(["rev-parse", "refs/remotes/origin/main"]);
      const files = await run(["ls-tree", "-r", "--name-only", head, "--", "progress/latest.json"]);
      const remoteBackup = files ? parseProgressBackup(await run(["show", `${head}:progress/latest.json`])) : undefined;
      if (remoteBackup) await atomicJson(path.join(directory, "recovery", `${receipt}-remote-${attempt}.json`), remoteBackup);
      const merged = !remoteBackup ? working : empty(working) ? remoteBackup : empty(remoteBackup) ? working : mergeProgressBackups(working, remoteBackup, baseline);
      parseProgressBackup(JSON.stringify(merged));
      await atomicJson(path.join(directory, "outbox.json"), { receipt, backup: merged });
      let commit = head, uploaded = false;
      if (!remoteBackup || fingerprint(merged) !== fingerprint(remoteBackup)) {
        const index = path.join(repo, `${receipt}-${attempt}.index`);
        const env = { GIT_INDEX_FILE: index };
        try {
          const text = JSON.stringify({ ...merged, exported: new Date().toISOString() });
          if (Buffer.byteLength(text) > 30 * 1024 * 1024) throw new Error("学习记录超过 30 MiB，暂时无法自动同步。");
          await run(["read-tree", head], undefined, env);
          const blob = await run(["hash-object", "-w", "--stdin"], text);
          await run(["update-index", "--add", "--cacheinfo", `100644,${blob},progress/latest.json`], undefined, env);
          const tree = await run(["write-tree"], undefined, env);
          commit = await run(["commit-tree", tree, "-p", head, "-m", "Sync Word Atlas learning progress"]);
          if (await run(["remote", "get-url", "--push", "--all", "origin"]) !== remote)
            throw new Error("同步推送地址不匹配，已停止上传。");
          await checkPrivate(client.repository);
          // No force push: a competing upload causes fetch + remerge on the next attempt.
          try {
            await run(["push", "--quiet", "origin", `${commit}:refs/heads/main`]);
          } catch (error) {
            lastError = error; working = merged;
            if (attempt < 2) continue;
            throw error;
          }
          uploaded = true;
        } finally { await fs.unlink(index).catch(() => {}); }
      }
      const result = { receipt, backup: merged, commit, uploaded, createdAt: Date.now() };
      await atomicJson(path.join(directory, "receipts", `${receipt}.json`), result);
      return result;
    }
    throw lastError;
  });
  return {
    async status(token?: string) {
      if (!token) return { available: true, enabled: false, defaultRepository: DEFAULT_PROGRESS_REPO };
      const { client } = await getClient(token);
      return { available: true, ...client, defaultRepository: DEFAULT_PROGRESS_REPO };
    },
    async enable(repository: string) {
      validateRepo(repository);
      await checkPrivate(repository);
      const token = randomBytes(32).toString("hex");
      await atomicJson(path.join(clientRoot(token), "client.json"), { repository, enabled: true } satisfies Client);
      return { token, repository };
    },
    sync,
    async acknowledge(token: string, receipt: string) { return locked(async () => {
      const { directory, client } = await getClient(token);
      if (!client.enabled || !/^[a-f0-9-]{36}$/.test(receipt)) throw new Error("同步确认无效。");
      const record = await readJson(path.join(directory, "receipts", `${receipt}.json`)) as SyncResult | undefined;
      if (!record) throw new Error("找不到待确认的同步结果，请重新同步。");
      if (record.createdAt >= (client.lastAppliedAt ?? 0)) {
        await atomicJson(path.join(directory, "baseline.json"), asBackup(record.backup));
        await atomicJson(path.join(directory, "client.json"), { ...client, lastSync: new Date().toISOString(), lastAppliedAt: record.createdAt });
      }
      const outbox = await readJson(path.join(directory, "outbox.json")) as { receipt?: string } | undefined;
      if (outbox?.receipt === receipt) await fs.unlink(path.join(directory, "outbox.json")).catch(() => {});
      await trimRecovery(path.join(directory, "recovery"), 60).catch(() => {});
      await trimRecovery(path.join(directory, "receipts"), 20).catch(() => {});
      return { ok: true, lastSync: new Date().toISOString() };
    }); },
    async disable(token: string) { return locked(async () => {
      const { directory, client } = await getClient(token);
      await atomicJson(path.join(directory, "client.json"), { ...client, enabled: false });
      return { ok: true };
    }); },
  };
}
