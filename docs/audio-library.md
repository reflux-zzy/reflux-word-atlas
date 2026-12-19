# 本地音频语境库

词卡的「真实语境」入口会检索本机导入的课程，按资源集合顺序、集合内音轨顺序、句子顺序展示。
若安装了旧版 Ethan 素材，兼容适配器会将其排在最前；本仓库不提供这些素材，也不声明其分发授权。检索包含单词本身和离线词形表中的常见变化，不会匹配到其他单词内部。
「听前后文」播放前一句、本句、后一句的连续音频；没有相邻句时在音轨边界截断。
没有课程原声时，可在支持朗读的入口使用本地语音。中文默认隐藏，按 `·` 或反引号切换。

## 存放位置

导入资源存放在项目的 `.local/` 下，打包时排除。以下 Ethan 目录仅用于解释旧版兼容结构，不代表安装时附带课程：

```text
.local/audio-library/
  ethan/
    catalog.json
    wordmap.json
    ngsl-coverage.csv
    episodes/
      001/
        lesson.json
        audio.mp3
      002/
        lesson.json
        audio.mp3
  catalog.json          # 可选：其他导入集合的清单
  my-course/
    001/
      lesson.json
      audio.mp3
```

旧版 `.local/ethan-episode-N/` 和三个 `ethan-` 元数据文件仍可读取，新目录优先。
集数 ID 和原有本地 URL 保持不变，因此不需要迁移浏览器里的学习进度。

迁移旧资源（需要 Python 3.11+）：

```bash
python scripts/migrate_ethan_library.py --apply
```

脚本复制后逐文件比较 SHA-256，保留原副本。确认应用读取和播放正常后，可以清理经过校验的旧副本：

```bash
python scripts/migrate_ethan_library.py --cleanup
```

## 接入其他集合

「材料 → 课程」提供「＋ 导入音频」入口。输入课程名，一次选择音频和同名字幕，例如 `01.mp3` + `01.srt`、`02.mp3` + `02.json`。
支持 MP3、WAV、M4A、OGG，字幕支持 UTF-8 SRT 或下文 JSON 格式。SRT 每个时间块写英文，下一行可选中文。
按文件名的数字顺序导入，每次 1–50 段，单段最多 200 MiB、合计最多 1 GiB。
全部文件验证并上传成功后才会登记到清单，新增独立课程标签，可直接使用听写、词卡和复习。
「合并相邻字幕」默认关闭，每条字幕就是一道题。可选开启后，仅合并间隔不超过 0.6 秒的相邻字幕，最多 4 条、25 词、15 秒，遇句末标点停止；该设置写入每段课程的 `mergeSubtitles` 字段。
Ethan 固定按原始字幕逐条练习，不启用合并。旧版按合并句编号的浏览器记录会按音频时间范围迁移，并在 `word-atlas:subtitle-layout-backup:<集数>` 中保留原记录。
导入资源存放在 `.local/audio-library/import-<唯一编号>/`，原文件不变。
每段音轨有独立稳定的学习编号，课程之间的句子位置和复习记录不会串在一起。
新导入会为每条字幕保存稳定 `id`，合并题目保留原字幕 ID 列表。JSON 中已有的字幕 ID 会保留；以后调整时间轴时请一起保留 ID。
历史素材没有 ID 时会按时间范围生成兼容身份。标题修改、字幕换序和段落重分组不再直接依赖显示的「第几句」作为进度身份。
目前不提供自动转录、翻译、ZIP 导入和删除课程界面。音频必须配有时间轴文字，只有音频文件无法定位单词和截取前后文。

也可手动按下述目录和清单接入。
可在 `.local/audio-library/catalog.json` 中登记集合：

```json
{
  "collections": [
    {
      "id": "my-course",
      "title": "我的课程",
      "order": 1,
      "tracks": [
        {
          "id": "001",
          "title": "第一课",
          "order": 1,
          "lesson": "my-course/001/lesson.json",
          "audio": "my-course/001/audio.mp3"
        }
      ]
    }
  ]
}
```

文件路径相对于 `.local/audio-library/`，不能指向目录外。ID 使用英文字母、数字、连字符或下划线。
`lesson.json` 使用秒为单位的时间戳，按播放顺序排列：

```json
{
  "lines": [
    { "start": 0.2, "end": 2.4, "en": "We meet on Thursday.", "zh": "我们周四见。" },
    { "start": 2.6, "end": 5.1, "en": "See you then.", "zh": "到时见。" }
  ]
}
```

默认完整保留每条字幕的文本和时间，不按标点再次拆分，也不拼接相邻字幕。过长或过粗的原始时间轴会影响片段精度。每次查询会读取当前清单，修改字幕后自动失效对应缓存。
资源通过仅限本机的 Vite 服务读取，纯静态部署不包含这个服务。
