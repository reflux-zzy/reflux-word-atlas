import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ReadingText } from "./ReadingText";
import { PreviewOriginalSentence } from "./PreviewOriginalSentence";

test("text-only reading keeps sentence focus and omits all playback buttons", () => {
  const html = renderToStaticMarkup(<ReadingText paragraphs={["A quiet morning."]} focus={0} sentence="quiet" />);
  assert.match(html, /<mark>quiet<\/mark>/);
  assert.doesNotMatch(html, /<button/);
  const example = renderToStaticMarkup(<PreviewOriginalSentence sentence="A quiet morning." accent="uk" />);
  assert.match(example, /A quiet morning/);
  assert.doesNotMatch(example, /<button/);
});

test("desktop reading offers explicit AI playback for a text-only paragraph", () => {
  Object.defineProperty(globalThis, "location", { configurable: true, value: {origin:"http://127.0.0.1:5188"} });
  try {
    const html = renderToStaticMarkup(<ReadingText paragraphs={["An afternoon. Two sentences.", "Another paragraph."]} />);
    assert.match(html, /<button/);
    assert.match(html, /AI/);
    assert.equal(html.match(/<button/g)?.length, 2);
    assert.equal(html.match(/reading-paragraph-speak/g)?.length, 2);
  } finally { Reflect.deleteProperty(globalThis, "location"); }
});

import { sentences } from "./SentenceText";
test("sentence playback preserves names and original spacing",()=>{
 const text="Mr. Clarke smiled.  Edward waited. Then he left.";
 assert.deepEqual(sentences(text),["Mr. Clarke smiled.  ","Edward waited. ","Then he left."]);
});
