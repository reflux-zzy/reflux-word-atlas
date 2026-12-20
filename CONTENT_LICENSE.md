# 内容授权 / Content license

## 本分支与外部资源 / Fork and external resources

Reflux 基于 [designfuchen/word-atlas](https://github.com/designfuchen/word-atlas) 二次开发，保留原项目署名与以下授权声明。新增代码按 MIT 发布。Ethan 课程原声／字幕、朗文词典与个人学习数据不包含在公开发布包中，也不由这里的 CC BY 4.0 声明重新授权；自行导入的材料保留各自权利。

## NGSL 1.2 高频词表 / New General Service List

[New General Service List 1.2](https://www.newgeneralservicelist.com/new-general-service-list) 由 Charles Browne、Brent Culligan、Joseph Phillips 编制。本项目将词表整理为本地图鉴匹配索引、词频与词性字段及词形映射，经过筛选及格式转换。随附的 `src/data/ngsl-index.json` 和 `src/data/ngsl-forms.json` 按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供。再分发时请保留署名和许可链接，注明修改，并以相同或兼容许可共享改编数据。

The NGSL 1.2 data by Charles Browne, Brent Culligan and Joseph Phillips was filtered and reformatted for atlas matching, ranks, part-of-speech labels and word forms. The two NGSL data files above are distributed under CC BY-SA 4.0. The code and other datasets retain their respective licenses below.

## 英语词形数据 / English inflections

`src/data/english-inflections.json` is a generated subset of the English
inflection lookup in [LemmInflect 0.2.3](https://pypi.org/project/lemminflect/0.2.3/)
by Brad Jascob, released on October 2, 2022 ([MIT notice](docs/licenses/lemminflect.txt)).
LemmInflect credits the [NLM SPECIALIST Lexicon](https://lhncbc.nlm.nih.gov/LSG/Projects/lexicon/current/)
as its underlying source. The upstream package does not identify the exact NLM
release. The generator selects Word Atlas headwords and a subset of Penn Treebank
tags, uses the upstream dictionary's past-participle lookup, and omits unchanged
plural and other-present forms. See the [SPECIALIST NLP Tools terms](https://lhncbc.nlm.nih.gov/LSG/Projects/lexicon/current/web/termsAndConditions.html).

## 代码 / Code

源代码与界面设计采用 [MIT License](LICENSE)。依赖包保留各自授权；Fraunces 字体为 SIL Open Font License 1.1。

Source code and UI design are under the [MIT License](LICENSE). Dependencies keep their own licenses; the Fraunces typeface is under the SIL Open Font License 1.1.

## 词库内容、插画与录音 / Dataset, illustrations and recordings

以下内容以 **[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)** 提供，在项目维护者能够授予的权利范围内：

- `data/` 下的词库文件，以及 `public/atlas/index.json`、`public/atlas/entries/` 中的释义、英文释义、例句、译文、搭配、词族、近反义词、提示、分级与分类；
- `public/atlas/img/`、`public/atlas/thumb/`、`public/brand/` 中的插画；
- `public/atlas/audio/` 中的发音与例句录音。

The material above is offered under CC BY 4.0, to the extent of the rights the maintainers can grant.

**署名 / Attribution:** `Word Atlas contributors — CC BY 4.0`，并附授权链接，说明是否做过修改。

### 说明 / Notes

- 单个英文单词与通用词表本身不主张专有权。This project claims no exclusive rights over English words or the bare headword list.
- 内容由 AI 模型按项目规范生成（文本：大语言模型；插画：图像模型；录音：ElevenLabs 合成语音），经过自动校验，未逐条人工审校，按现状提供，不作准确性担保。Content was generated with AI models under the project's specifications, checked automatically, not proofread entry by entry, and is provided as-is without warranty.
- 录音授权只涉及这些完成的音频文件，不包含底层声音模型、声音身份或任何人的肖像、人格权，也不表示声音提供方为本项目背书。英音声音为 ElevenLabs “Alice”，美音为 “Sarah”。The recording license covers the finished audio files only, not the underlying voice models or voice identities, and implies no endorsement. Voices: ElevenLabs "Alice" (UK) and "Sarah" (US).
- 不是官方雅思（IELTS）词表，与雅思考试主办方无关。Not an official IELTS list and not affiliated with the IELTS partners.
