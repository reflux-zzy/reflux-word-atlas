import assert from "node:assert/strict";
import { test } from "node:test";
import { parseImportSubtitles } from "./importAudio";

test("SRT accepts English with optional Chinese and preserves timestamps", () => {
  const result = parseImportSubtitles("\uFEFF1\r\n00:00:01,250 --> 00:00:02,500\r\nHello there.\r\n你好。\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nGoodbye.", "srt");
  assert.deepEqual(result, [{ start: 1.25, end: 2.5, en: "Hello there.", zh: "你好。" }, { start: 3, end: 4, en: "Goodbye.", zh: "" }]);
});
test("JSON imports normalize data and reject missing English or invalid timelines", () => {
  assert.deepEqual(parseImportSubtitles(JSON.stringify({ lines: [{ start: 0, end: 1, en: " Hi. " }] }), "json"), [{ start: 0, end: 1, en: "Hi.", zh: "" }]);
  assert.throws(() => parseImportSubtitles("[]", "json"));
  assert.throws(() => parseImportSubtitles('[{"start":0,"end":1,"en":"你好"}]', "json"));
  assert.throws(() => parseImportSubtitles('[{"start":2,"end":1,"en":"Hi"}]', "json"));
  assert.throws(() => parseImportSubtitles('[{"start":2,"end":3,"en":"Hi"},{"start":0,"end":1,"en":"Bye"}]', "json"));
  assert.throws(() => parseImportSubtitles("1\n00:00:99,000 --> 00:02:00,000\nHi.", "srt"));
});
