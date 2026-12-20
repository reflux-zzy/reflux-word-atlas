import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isReadingPreviewId, materialTypes, safeLookupTerm, termKey, type PreviewAudioTrack, type PreviewOccurrence, type ReadingPreview } from "../src/features/reading/readingPreview";
import { isAudioLibraryId } from "../src/features/courses/audioLibrary";
import { libraryCollections } from "./audioLibrary";
import { lookupDictionary } from "./dictionary";

const text = (value: unknown, field: string, max = 200, optional = false) => {
  if (value === undefined && optional) return undefined;
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(`检查字段 ${field}`);
  return value.trim();
};

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`检查对象 ${field}`);
  return value as Record<string, unknown>;
}

async function main() {
  if (process.argv.length !== 3) throw new Error("用法：pnpm reading:import <清单.json>");
  const input = object(JSON.parse((await readFile(process.argv[2], "utf8")).replace(/^\uFEFF/, "")), "清单");
  const id = text(input.id, "id", 100)!;
  if (!isReadingPreviewId(id)) throw new Error("id 须使用小写字母、数字和连字符");
  if (typeof input.type !== "string" || !Object.hasOwn(materialTypes, input.type)) throw new Error("检查材料类型 type");
  const source = object(input.source, "source");
  const url = text(source.url, "source.url", 2048, true);
  if (url && !["http:", "https:"].includes(new URL(url).protocol)) throw new Error("source.url 须为网页地址");
  if (!Array.isArray(input.words) || input.words.length < 1 || input.words.length > 30) throw new Error("每份清单须有 1–30 个词或短语");
  const rawParagraphs = input.paragraphs;
  if (rawParagraphs !== undefined && (!Array.isArray(rawParagraphs) || rawParagraphs.length < 1 || rawParagraphs.length > 5000)) {
    throw new Error("paragraphs 须包含 1–5000 段正文");
  }
  const localRoot = path.resolve(".local");
  const paragraphs = rawParagraphs?.map((paragraph, index) => text(paragraph, `paragraphs[${index}]`, 16000)!);
  let audio: PreviewAudioTrack | undefined;
  if (input.audio !== undefined) {
    const { collection, track, ranges } = object(input.audio, "audio");
    if (!isAudioLibraryId(collection) || !isAudioLibraryId(track) ||
        !paragraphs || !Array.isArray(ranges) || ranges.length !== paragraphs.length) {
      throw new Error("audio 须提供本地音频库的 collection、track 和逐段时间范围");
    }
    const available = libraryCollections(localRoot).find((item) => item.id === collection);
    if (!available?.tracks.some((item) => item.id === track)) {
      throw new Error(`找不到本地音轨 ${collection}/${track}。请检查 ID，或移除 audio 后按纯文本导入。`);
    }
    audio = { collection, track, ranges: ranges.map((range, index) => {
      if (range === null) return null;
      const { start, end } = object(range, `audio.ranges[${index}]`);
      if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) ||
          !Number.isFinite(end) || start < 0 || end <= start) throw new Error(`无效音频区间：第 ${index + 1} 段`);
      return { start, end };
    }) };
  }
  function readOccurrence(value: unknown, label: string): PreviewOccurrence {
    const { paragraph, sentence: rawSentence, audioRange } = object(value, label + ".occurrence");
    const sentence = text(rawSentence, label + ".occurrence.sentence", 4000)!;
    if (typeof paragraph !== "number" || !Number.isInteger(paragraph) || !paragraphs?.[paragraph]?.includes(sentence)) {
      throw new Error("原句与正文段落不匹配：" + label);
    }
    const occurrence: PreviewOccurrence = { paragraph, sentence };
    if (audioRange !== undefined) {
      const { start, end } = object(audioRange, label + ".occurrence.audioRange");
      const bounds = audio?.ranges[paragraph];
      if (!bounds || typeof start !== "number" || typeof end !== "number" ||
          !Number.isFinite(start) || !Number.isFinite(end) || start < bounds.start || end > bounds.end || end <= start) {
        throw new Error("原句音轨区间须位于所属段落内：" + label);
      }
      occurrence.audioRange = { start, end };
    }
    return occurrence;
  }
  const rawPassages = input.passages;
  if (rawPassages !== undefined && !Array.isArray(rawPassages)) throw new Error("passages 须为好句列表");
  const passages = rawPassages?.map((item, index) => {
    const label = "passages[" + index + "]";
    const passage = object(item, label);
    return { occurrence: readOccurrence(passage.occurrence, label),
      explanation: text(passage.explanation, label + ".explanation", 1600)!,
      translation: text(passage.translation, label + ".translation", 800, true) };
  }).sort((a, b) => {
    const first = a.occurrence, second = b.occurrence;
    const paragraph = paragraphs?.[first.paragraph];
    return first.paragraph - second.paragraph || (paragraph?.indexOf(first.sentence) ?? 0) - (paragraph?.indexOf(second.sentence) ?? 0);
  });
  const seen = new Set<string>();
  const preview: ReadingPreview = {
    id,
    type: input.type as ReadingPreview["type"],
    work: text(input.work, "work")!,
    unit: text(input.unit, "unit")!,
    intro: text(input.intro, "intro", 500, true),
    source: { label: text(source.label, "source.label")!, url, coverage: text(source.coverage, "source.coverage")! },
    paragraphs,
    passages,
    audio,
    words: input.words.map((item, index) => {
      const word = object(item, `words[${index}]`);
      const term = text(word.term, "term", 80)!;
      const key = termKey(term);
      if (!safeLookupTerm.test(term) || seen.has(key)) throw new Error(`无效或重复词条：${term}`);
      seen.add(key);
      return {
        term,
        meaning: text(word.meaning, "meaning")!,
        hint: text(word.hint, "hint", 300, true),
        location: text(word.location, "location", 200, true),
        dictionary: text(word.dictionary, "dictionary", 100, true),
        occurrence: word.occurrence === undefined ? undefined : readOccurrence(word.occurrence, term),
      };
    }),
  };
  const folder = path.join(localRoot, "reading-previews");
  const atlas = JSON.parse(await readFile("public/atlas/index.json", "utf8")) as { words: [string, string][] };
  const known = new Set(atlas.words.map(([, term]) => termKey(term)));
  const unresolved: string[] = [];
  let reused = 0;
  let sourced = 0;
  for (const word of preview.words) {
    const key = termKey(word.term);
    if (known.has(key)) {
      reused++;
      continue;
    }
    for (const provider of ["longman", "webster"]) {
      try {
        const result = await lookupDictionary(key, provider);
        if (!result) continue;
        const entry = JSON.parse(result.output) as { ipa?: string; usIpa?: string };
        word.ipa = (entry.ipa || entry.usIpa)?.trim() || undefined;
        word.dictionary = result.provider === "longman" ? "本地朗文" : "韦氏词典";
        break;
      } catch {
        // Other configured dictionaries can still supply the word.
      }
    }
    if (word.dictionary) sourced++;
    else unresolved.push(word.term);
  }
  await mkdir(folder, { recursive: true });
  const target = path.join(folder, `${id}.json`);
  const pending = path.join(folder, `.${randomUUID()}.tmp`);
  try {
    await writeFile(pending, JSON.stringify(preview, null, 2) + "\n", { flag: "wx" });
    await rename(pending, target);
  } finally {
    await rm(pending, { force: true });
  }
  console.log(`${preview.work} · ${preview.unit}：已保存 ${preview.words.length} 项（${id}）。开放图鉴 ${reused}，词典简卡 ${sourced}，语境简卡 ${unresolved.length}。`);
  if (passages?.length) console.log("好句赏析 " + passages.length + " 条。");
  if (unresolved.length) console.log(`词典未确认：${unresolved.join("、")}`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
