# Reflux Word Atlas · 词光

**Turn a sentence you heard into a future spelling exercise.** Reflux builds on the illustrated dictionary and spaced repetition in [Word Atlas](https://github.com/designfuchen/word-atlas). Bring your own recordings, timed subtitles and reading material. Words you struggle with can return in the sentences where you first encountered them.

[中文说明](README.md) · [Installation](#run-locally) · [Feature guide and history (中文)](CHANGELOG.md) · [Kokoro setup prompt (中文)](README.md#还需要装什么)

![A learner spelling “I left my basket by the river” one word at a time](docs/assets/reflux-dictation.png)

**No recording handy?** After [local setup](#run-locally), open 材料 → 词光场景 → 做早餐. Play the breakfast dialogue with 播放整段, then reveal the transcript with 显示原文. All five built-in dialogues work without a model or an external dictionary.

## Follow a word through a lesson

1. **Preview the next passage.** Open 材料 → 课程 and import matching files such as `01.mp3` and `01.srt`. See the [sample SRT](README.md#导入自己的课程). If the subtitles split a sentence into fragments, enable 合并相邻字幕 during import. Quick preview extracts words locally from the remaining lines in the current passage. Select *basket* to keep it in your study plan even if you spell it correctly a minute later.
2. **Listen and type.** Press Tab to replay. Hold the backtick key to peek. Words you needed help with retain their source. A successful independent attempt can keep an unfamiliar word out of the new-word queue.
3. **Read for meaning.** Switch to passage view, replay a line, look up a word or bookmark a sentence. Search the recordings for other examples of the same word and listen to the surrounding lines.
4. **Recall the word later.** A review might ask you to fill in “I left my ______ by the river.” The spelling feedback shows missing, extra and incorrect letters. The example below shows why *baskit* needs an *e*.

![Spelling feedback for basket](docs/assets/reflux-review.png)

**Words and sentences have separate schedules.** Personal vocabulary and atlas words share the daily FSRS plan. Personal reviews can include self-assessment, spelling from a definition, listening choices and contextual spelling. Pause a course vocabulary round and return to your daily draft.

For sentences, **快速巩固** puts missed lines first, then untouched ones. A clean pass removes a line from this queue. **间隔复习** keeps the spaced schedule and graduates a sentence after clean passes on three different practice days.

## Run locally

Use Node.js 22 or newer. From the repository root run:

```bash
npm ci
npm run build -- --configLoader runner
npm run preview -- --configLoader runner --host 127.0.0.1 --port 5188
```

Open [the local app](http://127.0.0.1:5188/). Keep the same browser profile and address. Windows users can run `start-local.cmd` after building and `stop-local.cmd` to stop. Static hosting omits local service features.

## Optional integrations

- **Courses** need [your own audio and timed subtitles](docs/audio-library.md). No model is required for quick preview or dictation.
- **Local speech** needs a compatible Kokoro service on port 5197. The model and server are separate downloads. **Local dictionaries** require Python and compatible, legally obtained MDX files. See [configuration and API examples](README.md#还需要装什么).
- **Reading** supports prepared chapters, vocabulary selection, bookmarks and sentence analysis. The optional AI workflow requires a compatible agent and model. You can import an existing chapter with `npm run reading:import -- .local/chapter.json`.
- **Sync** is opt-in. Use Git, GitHub SSH authentication and a [private progress repository](docs/progress-sync.md). Saved sources can include sentence excerpts. Transfer course files separately. Export a backup before clearing browser data.

The screenshots use fictional course data. Third-party courses and dictionary files are not distributed. Code is licensed under [MIT](LICENSE). Upstream content is credited to Word Atlas contributors under [CC BY 4.0](CONTENT_LICENSE.md). See [publication guidance](docs/publication.md) before redistributing.
