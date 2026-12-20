// Run after the production build. All requests are served from dist, including audio.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(process.argv[2] || "dist");
assert(
  fs.existsSync(path.join(root, "index.html")),
  "Build the application first",
);
const url = "http://127.0.0.1:52187/";
const key = "word-atlas:v2:word-atlas-open";
const browser = await chromium.launch({
  channel:
    process.env.ATLAS_BROWSER ||
    (process.platform === "win32" ? "chrome" : undefined),
  args: ["--mute-audio", "--enable-unsafe-swiftshader"],
});
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const file = path.resolve(
      root,
      "." + decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname),
    );
    if (
      u.origin + "/" !== url ||
      !file.startsWith(root + path.sep) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    )
      return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ path: file });
  });
  await context.addInitScript((key) => {
    if (location.protocol !== "http:") return;
    if (!localStorage.getItem(key)) {
      localStorage.setItem(
        "word-atlas:settings",
        JSON.stringify({
          onboarded: true,
          dataset: "open",
          autoplay: false,
          sfx: false,
        }),
      );
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          datasetId: "word-atlas-open",
          bookmarks: ["colour"],
        }),
      );
    }
    window.gpu = {};
    for (const kind of ["Buffer", "Program", "Shader", "VertexArray"]) {
      const live = new Set();
      window.gpu[kind] = live;
      for (const action of ["create", "delete"]) {
        const proto = WebGL2RenderingContext.prototype,
          name = action + kind,
          original = proto[name];
        proto[name] = function (...args) {
          const result = original.apply(this, args);
          if (action === "delete") live.delete(args[0]);
          else if (result) live.add(result);
          return result;
        };
      }
    }
  }, key);
  const p = await context.newPage(),
    errors = [];
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (text) => p.getByText(text, { exact: true }).first().click();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const press = (key) => p.keyboard.press(key);
  await p.goto(url + "#/atlas");
  const q = p.getByPlaceholder("搜索单词或中文释义");
  await q.fill("资料库");
  await p.getByText("library", { exact: true }).first().waitFor();
  await q.fill("enviroment");
  await p.getByText("environment", { exact: true }).first().waitFor();
  await q.fill("");
  for (let i = 0; i < 2; i++) {
    await button("星图视图").click();
    await p.waitForFunction(() => window.gpu.Buffer.size > 0);
    await button("列表视图").click();
    await p.waitForFunction(() =>
      Object.values(window.gpu).every((set) => set.size === 0),
    );
  }
  console.log("PASS search and WebGL teardown");
  await p.goto(url + "#/practice");
  await click("收藏");
  await click("开始一轮");
  const field = p.getByLabel("在这里输入");
  await field.fill("color");
  await p.getByText(/准确率 100%/).waitFor();
  await click("再来一轮");
  await field.fill("abcdefghi");
  assert.equal(await field.inputValue(), "abcdef");
  await press("Control+Backspace");
  assert.equal(await field.inputValue(), "");
  await field.fill("col");
  await press("Escape");
  assert.equal(await field.inputValue(), "");
  await press("Alt+r");
  await p.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some((r) => r.name.includes("/audio/")),
  );
  await press("Control+Enter");
  await p.getByText(/跳过 1 项/).waitFor();
  assert(!(await p.locator("body").innerText()).includes("准确率 100%"));
  console.log("PASS variants, editing, replay, skip scoring");
  await p.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key)).typing?.length === 2,
    key,
  );
  await p.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    data.session = {
      id: "test",
      started: Date.now(),
      steps: [{ id: "colour", kind: "spell" }],
      index: 0,
      graded: {},
      newIds: ["colour"],
      reviewIds: [],
    };
    localStorage.setItem(key, JSON.stringify(data));
  }, key);
  await p.goto("about:blank");
  await p.goto(url + "#/learn");
  const spell = p.locator(".spell-input");
  await spell.fill("color");
  await button("朗读 听发音").click();
  assert(await spell.evaluate((el) => document.activeElement === el));
  await press("Enter");
  await p.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key)).session?.pending?.correct,
    key,
  );
  await p.reload();
  await p.locator(".spell-result").waitFor();
  // Exercise both modes with a synthetic word. No dictionary server is contacted.
  await p.goto(url + "#/atlas");
  await p.getByPlaceholder("搜索单词或中文释义").waitFor();
  await p.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    const id = "personal:test";
    const word = { term: "sample", meaning: "测试释义" };
    data.personal = { [id]: word };
    data.session = {
      id: "test-cards", started: Date.now(), index: 0, graded: {},
      newIds: [id], reviewIds: [],
      steps: [
        { id, kind: "reading-card", word },
        { id, kind: "reading-card", word, assess: true },
      ],
    };
    localStorage.setItem(key, JSON.stringify(data));
  }, key);
  await p.goto("about:blank");
  await p.goto(url + "#/learn");
  await button("本地词典").waitFor();
  await button("继续").click();
  await button("查看释义").waitFor();
  assert.equal(await p.getByText("测试释义").count(), 0);
  assert.equal(await button("在欧路查词").count(), 0);
  await button("查看释义").click();
  await p.getByText("测试释义").waitFor();
  await button("在欧路查词").waitFor();
  console.log("PASS reading card and personal answer visibility");
  assert.deepEqual(errors, []);
  console.log("PASS pronunciation focus, grading and reload");
} finally {
  await browser.close();
}
