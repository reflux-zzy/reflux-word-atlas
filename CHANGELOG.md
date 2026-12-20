# 词光 Reflux · 功能与演进记录

[图文入门](README.md) · [听写与错句](#听写与错句) · [单词与记忆](#单词与记忆) · [阅读与查词](#阅读与查词) · [提交索引](#提交索引)

原版的插图词卡、发音和间隔复习依然可以单独使用。Reflux 增加了另一条路。假设你在一段录音里听到了 *basket*，知道怎么拼，却没听懂它在句中的意思。你可以提前把它选为生词，听写时照常拼完，复习时再回到那句录音。**同一个词保留一份学习进度，遇见它的地方可以有很多个。**

## 2026-12-20 · 学习体验期稳定版

- 同步 Word Atlas contributors 的 11 条词库修订与 17 组日历插图（[CC BY 4.0](CONTENT_LICENSE.md)）。保留进度 ID。headphones 词头和 Mr 例句暂用语音回退。
- 图鉴和全局搜索支持更多中文义项与英文拼写容错。原有 7,298 个词条的 ID 与顺序保持不变。
- 每日和语境拼写接受常见英美变体，发音后可继续输入。课程听写保留原文对照。
- 独立练习从所选范围随机抽题，跳过不算答对。Ctrl 或 Alt 加 Backspace 删词，Esc 清空，Alt+R 重听，Ctrl+Enter 跳过。
- 保存失败会在后续保存时重试，其他标签页的更新不会直接覆盖未保存的编辑。导入前检查备份内部版本。
- 首次选择性同步上游至 `a921543`，整理词卡、学习状态与课程模块，补充隔离浏览器回归测试。

## 从一段材料开始

| 手头有什么 | 可以怎么学 | 需要提前准备什么 |
| --- | --- | --- |
| 只有几分钟 | 在「词光场景」先听对话，展开原文，分角色逐句听，再学这段里的词 | 内置做早餐、餐厅点餐、公共交通、机场出行和购物结账五个场景，附离线音频 |
| 一套带字幕的录音 | 导入多集课程，按段预习、听写、分段阅读、重练错句 | 自备 MP3、WAV、M4A 或 OGG 及对应的 UTF-8 SRT 或 JSON 字幕，中文可选 |
| 一章读物 | 导入章节，快速筛词，读正文，回看好句 | 快速提词在本地完成。深度预习和赏析需要另行准备相应的章节数据 |
| 暂时没有材料 | 从图鉴主题或 NGSL 高频词入手，先标出认识的词，再按今日余量学新词 | 可直接使用词库，个人词和短语也能手动添加 |

**字幕切得太碎怎么办？** 默认沿用字幕边界。导入时可选合并相邻片段，每组合并最多 4 条、25 个词、15 秒，间隔超过 0.6 秒或遇到句末标点就断开。保留原字幕标识，方便重新分组时对应旧进度。一次可导入 1–50 条音轨，单条上限 200 MiB，合计上限 1 GiB。导入器不做语音转写或自动翻译。

**上次停在半段，今天从哪预习？** 打开课程里的预习，从保存的听写位置看到本段末尾，跳过已完成的句子和旧批次已预习的内容。可以看词形和出现次数，隐藏已认识的词，批量勾选生词，点错「认识」还能撤销。课程预习和阅读预习共用这些操作。

**已经用 Skill 做过精读呢？** 课程能复用匹配当前音轨的章节。材料更新后检查匹配状态，避免拿旧内容套新字幕。缺少赏析时可复制提示词，在外部补好后刷新。只想开始听写时，快速预习无需调用模型。

## 听写与错句

- **尽量不离开键盘。** Tab 重听，按住反引号短暂看答案，松开继续拼。可以只查当前词，也可以确认整句已认识。拼对后前进，Esc 离开输入区。上一句、已完成句子和译文都能回看，历史区会跟到最近完成的位置。
- **少打一个字母和反复猜答案分开处理。** 可选的「删改识别」关注同一位置反复删掉的不同错误答案。要有两次不同、长度至少达到目标词长度的错误尝试才触发。正常输入前缀、普通退格和输入法组字不会单独触发。最后修正了，也会保留这次需要帮助的信号。
- **看清一段练得怎么样。** 练习中能看本段剩余句数。普通听写和句子复习共用成果页，分段展示耗时、独立完成和使用提示的情况，也能看累计进度。按 Enter 继续。答题音效与删改识别可分别开关。

### 今天练完一批，明天还要从头拼吗？

| 模式 | 下次打开时 | 适合什么时候用 |
| --- | --- | --- |
| 快速巩固 | 优先上次没过的句子，再接着练还没做的句子。同一批每句过一遍 | 想先过完整套材料，集中解决难句 |
| 间隔复习 | 按到期情况安排，在三个不同练习日连续独立通过后停止自动安排 | 想检查隔几天还能不能独立听出来 |

比如一批练了 33 句，其中 4 句没过，快速巩固会优先给这 4 句。当天补对可以清掉待补练状态，同一天反复练只算一个练习日。间隔复习中，答错、用了提示或重听达到五次会重置连续通过次数。管理页能按状态筛选，查看进度点、单独重练和回看已掌握的句子。窄屏上会收起次要操作，给英文原句留出空间。手动移出后会阻止自动加回，也可以撤销。

想换个练法，还可以用课程生词玩六次机会的猜词，或把有共同字母的词放进交叉填字。填字时可点线索、用方向键移动、检查错字母。

## 单词与记忆

### 一个词从预习到复习

1. **选词。** 预习主动选了 *basket*，听写拼对仍保留生词身份。对于尚未进入学习、符合条件的词，独立拼对可以标为「语境已会」，避开后续新词推荐，也不占今天正式学习的新词数。
2. **收录。** 图鉴有对应词条时关联原词。图鉴外的词可以查本地词典，勾选并补齐释义后建立个人词条。只保存了来源的词仍能回听。历史生词可以逐项确认补入，不会补造以前的答题分数。
3. **安排。** 个人词与图鉴词共享每日计划和 FSRS 间隔调度。课程生词本可以只看本集、某段或整个课程，按原文顺序、字母或字幕出现频率排列，切换列表和卡片，筛选后全选或清空。通过一轮仍保留在生词本里。
4. **回来继续。** 本集、整门课的生词复习分别保存进度。中途去练课程或阅读词汇，再回来能继续未完成的日常练习。个人词可以改释义、暂停、恢复，或标为认识后撤销。

### 到期时会出什么题？

- **个人词卡**可用四档自评。按设置和可用资源，复习时还能遇到看释义拼写和听音四选一。中文近义词太多时可以主动听发音，这次会记为用了提示。听音播放失败时可换题。
- **原文语境拼写**会在有合适原句的到期词里穿插出现。「今日」还可单独练最多 10 个符合条件的词。恢复练习时保留题目。自动朗读、拼对音效和每日拼写共用，提交后保留字母格，逐字标出错写、漏写与多写。
- **只想跳过某个填空**，点「太简单，不再考」。这只排除该词的语境填空，其他题型仍可出现。在「今日 → 语境填空已排除」可恢复。
- **想听完整个例句**，在「我的」开启听完例句再继续。答题反馈按单词、例句的顺序播放，快捷键也会等到播完。播放失败时可以继续。

### 练习和图鉴里也能看到变化

「练习」里的单词模式可以点「偷瞄答案」或用快捷键切换显示，换词后重新隐藏。点练习区就能回到输入框。图鉴的卡片和列表都标出单词状态，星图也会把标为认识的图鉴词显示为已掌握。

### 词频和学习量怎么看？

NGSL 支持按名词、动词、形容词、副词等筛选，切换列表和网格，隐藏认识的词。筛完后看到的 # 仍是全表排名。配有相应课程数据时，还能对照课程与 NGSL 的覆盖范围，下载对照表。场景学习会提示本轮复习数、新词数和今日剩余额度，也可只练新词。

「今日」把阅读和收听、听写输出、正式单词学习分开。阅读按段落可见时间估算，停留至少两秒才计入并去重，收听按实际播放计时。这些活动不会额外给单词打分。结算里图鉴词和个人词都算，**看卡、首次作答、错后重练分别统计**。所以完成 66 步和学了 54 个不同的词可以同时成立。

## 阅读与查词

- **连贯阅读。** 可用上一章、下一章切换材料。课程分段阅读和章节正文共用字号、译文、学习标记、收藏与段落播放控件。可以从收藏跳回原文，在课程里辨认未独立完成的句子，播放时跟随高亮。章节预习可用英文或中文搜索，筛选时保留已勾选的词，读完再从好句赏析回看上下文。
- **查词时保留原句。** 在支持的正文、释义和例句里点单词，可以从一张词卡继续查下一个词。图鉴图片可放大，词形附语法标签。答题反馈中的图片也能点开词卡，连续播放的单词和例句可以中止。按配置切换本地朗文、韦氏或跳转欧路。朗文可看插图、按需显示中文，韦氏把义项、例句、词源和关联词分开展示。
- **「学习来源」和「在导入音频里听」有什么区别？** 前者回看你从哪里收录了这个词。后者在已安装课程中搜索它和相关词形，即使没收藏过那句话，也可以连着上一句和下一句听。
- **有原声先听原声。** 缺少原声时可用独立的 Kokoro 服务朗读词、例句或段落。在「我的」试听音色、调语速、看连接和缓存。整章生成需要主动启动，退出时停止排队，已生成的音频留在服务端复用。

## 进度同步

- 当前浏览器主动启用私人 GitHub 仓库同步，由本机服务拉取、合并、推送并应用。
- 新操作记录时间和事件编号，冲突无法可靠合并时暂停；保留恢复副本，不强推。
- 音频、原始字幕、词典、密钥和正在进行的练习 session 不随进度上传。
- 同步按浏览器启用，有改动时定期检查，也可以手动触发。旧服务遗漏「听完例句」设置时，不再因残留操作标识误报冲突。
- 学习来源可能带有原句片段，请使用私人仓库。换设备要另装材料和词典。手动导入会覆盖进度，操作前先备份。

## 发布与兼容

- 保留上游署名和许可证，原版说明链接到上游仓库。
- 公开打包排除本机数据、第三方课程资源、词典和凭据；扫描是辅助检查。
- 部分 Ethan 旧名称、来源适配和存储键为历史兼容保留，不代表本仓库提供该课程或拥有其分发授权。

## 提交索引

本次回溯截至 `b38ac44c1`。早期开发从上游 `0f1bae41f` 分出，公开版从 `cd2878224` 独立起步，首版已经包含早期成果。下面按各自的提交顺序列出原始标题，包含文档、修复和试验记录。两段历史合计 71 次提交，功能有重叠，早期提交可能无法在公开仓库检出。当前用法以上文为准。

<details>
<summary>早期开发 · 高频词、场景、听写试验与音频导入（26 次提交）</summary>

**2026-11-15**

- `d8b85e0de` Keep local word card display preferences
- `837ae783e` Keep Windows local launcher
- `4aa548510` Preserve current local preview startup
- `b2fd2177d` Add NGSL frequency learning and part-of-speech filters
- `b1d4e56eb` Add NGSL navigation and daily study quota
- `d695caab4` Screen known NGSL words and study new words directly
- `03da8b8b7` Add scene study and word card reference details
- `fa8fc00ef` Add dialogue-first scene lessons and extra new-word practice
- `0d1b3005b` Ship offline audio for scene lessons and add scene navigation
- `7b80e480c` Add local Ethan episode spelling pilot

**2026-11-16**

- `70b7f9669` Refine home topic navigation and practice reveal controls
- `7e91d1543` Add contextual word lookup and prefer the selected NGSL sense
- `1b01c2e3f` Expand local Ethan lessons, dictation, review games and NGSL study views
- `eb194051c` Record Ethan warm-up and local speech playback follow-ups
- `98edaa8c2` Add offline English speech fallback for missing audio
- `f913f0f1b` Restore Ethan spelling cues and word card pronunciation
- `f812df66b` Make Ethan spelling cues audible and speed up word playback

**2026-11-17**

- `c7995aa71` Mark independently spelled Ethan sentences as known
- `f139aefcb` Keep bracketed Longman translations hidden by default

**2026-11-18**

- `d68a4e983` Reuse Ethan dictation for sentence reviews
- `6a0b33e11` Show illustrations in local Longman entries
- `fdbec7bc2` Add project sponsorship configuration and assets

**2026-11-20**

- `22b73e524` Unify word progress and add dictation study summaries
- `2f14c0364` Add audio context library and refactor shared learning modules
- `801fc2357` Add reusable audio-course imports and preserve subtitle learning progress

**2026-11-21**

- `2e62a577e` Preserve local workspace before switching to Reflux repository

</details>

<details>
<summary>公开版本 · 统一词库、阅读、复习与使用反馈（45 次提交）</summary>

**2026-11-21**

- `cd2878224` Release Reflux Word Atlas with dictation and unified vocabulary learning
- `3da5160ec` Clarify public documentation and private resource boundaries
- `cde2a8780` Show remaining sentences in dictation segments

**2026-11-22**

- `780d9cbe3` Unify vocabulary learning, local dictionaries and course review tools
- `32f879eb4` Add sentence review mastery and unified practice summaries

**2026-11-24**

- `1eba162c7` Reduce automatic progress sync frequency

**2026-12-13**

- `a7c8fd994` Support local chapter imports and dictionary lookups
- `e106531c5` Document chapter preparation and incremental commit policy
- `ba80926ac` Share word scheduling and preserve daily progress across reading sessions
- `18a384365` Add on-demand Kokoro playback and local voice preferences
- `4c68b9a0d` Unify dictionary cards and single-click sentence lookup
- `61b02ae7b` Share reader controls and paragraph audio across materials
- `45ecbd6b4` Connect course vocabulary and dictation to shared mastery
- `744d6d3bc` Add chapter preview, reading review and sentence appreciation
- `99f489063` Add personal library cards and course word confirmation
- `d1f0d0919` Organize navigation and show daily input, output and study totals
- `b5b569f46` Record learning model and remaining product ideas
- `077655db2` Offer source-sentence spelling practice from today's scheduled words
- `dda006cf7` Mix source sentence cloze into scheduled reviews
- `6ef04de41` Connect course preview to the saved dictation position and vocabulary book
- `289271300` Record three priorities for Word Atlas after the learning trial
- `f41899fd9` Reuse matching Skill chapters alongside quick course previews
- `8c27a5988` Share preview controls and extract chapter vocabulary locally
- `e18394d6a` Move preview into course study modes and share quick vocabulary filtering
- `3758a819a` Share manual recognition and undo across course and reading previews
- `9732a050c` Document the feature freeze during the learning trial
- `9a96b54db` Report actual personal word enrollment after adding course review
- `3901d4a89` Record segment recall and error review for the learning trial
- `05c052c15` feat: 可选听完答题例句再继续，防止快捷键跳过
- `328f28169` refactor: 原文语境复习与每日拼写共用字母格
- `7ba5425e7` fix: 拼写后保留字母格，逐字标出错写、漏写与多写
- `3171a868c` fix: 阅读查词后按原句记录显示生词本收录状态
- `49e4a6c14` fix: 本集和课程生词本独立暂停和恢复，保留日常练习草稿
- `80576827d` feat: 生词本支持勾选词典生词并补全释义后加入个人复习
- `1ee5b8093` feat: 课前预习跟随听写段落，跳过已完成句和旧批次已预习内容
- `401f3ddee` feat: 个人词到期后按拼写设置穿插释义拼写，沿用个人记忆评分
- `52a92e449` feat: 个人词复习加入听音四选一，播放失败允许切换题型
- `1de6f8b28` fix: 忽略旧同步服务遗漏听完例句设置后残留的操作标识

**2026-12-15**

- `db699cec2` feat: Ethan 默认快速巩固，优先错句并保留间隔复习
- `20e86b089` 支持按词排除原文语境填空并从今日页恢复
- `e0a03c0af` 课程生词支持右上角勾选、一键全选和取消全选

**2026-12-20**

- `df91cf66c` feat: 拼写题复用朗读和正确音效，释义题支持主动听音提示
- `b391e5b7c` fix: 结算展示个人词并区分看卡、首练和重练步骤
- `029d158f9` docs: 用原创课程和四张截图串起词光预习、听写、阅读与复习
- `b38ac44c1` docs: 整合词光中英文主页、可选组件和更新历史

</details>
