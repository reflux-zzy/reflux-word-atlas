import { ArrowUpRight, Database, Github, Heart } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { REPO_URL, UPSTREAM_REPO_URL } from "../config";

const BASE = import.meta.env.BASE_URL;

export function About() {
  const atlas = useAtlas();
  return (
    <div className="page about">
      <header className="about-hero">
        <img src={`${BASE}brand/og.webp`} alt="" />
        <div>
          <p className="eyebrow">Reflux Word Atlas · 词光</p>
          <h1 className="display">把听过的句子，变成复习题。</h1>
          <p className="lede">
            听写时拼对了 basket，却没听懂它在句子里的意思？预习时把它选为生词，拼对后它仍会留在生词本。等到复习时，你还有机会听着那句原声，把 basket 填回去。
          </p>
          <p className="lede">原版词光提供 {atlas.count.toLocaleString()} 个图鉴词条、插图、发音和 FSRS 间隔复习。Reflux 把你的录音、字幕和读物接进同一套学习进度。</p>
          <div className="about-actions">
            <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> 本版源码与说明
            </a>
            <a className="btn btn-ghost" href={UPSTREAM_REPO_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> 原版词光 · 致谢
            </a>
            <a className="btn btn-ghost" href={`${UPSTREAM_REPO_URL}/tree/main/data`} target="_blank" rel="noreferrer">
              <Database size={18} /> 下载词库 JSON / CSV
            </a>
          </div>
        </div>
      </header>

      <div className="about-grid">
        <section className="panel about-local-features" aria-labelledby="local-features">
          <h2 id="local-features">从一段材料开始</h2>
          <ul className="feature-list">
            <li><b>01　预习这一段</b>导入音频和对应的 SRT 或 JSON 字幕，或先听内置场景。课程从上次听写的位置提取本段词汇，跳过已完成的句子。快速预习在本地完成，也可加载准备好的精读材料。</li>
            <li><b>02　听写，找出卡住的地方</b>逐词拼写，随时重听、偷瞄或查词。练完一段看独立完成和提示情况。下次用快速巩固先练错句，再接着往下走，也可以按间隔复习。</li>
            <li><b>03　回到原文</b>在分段阅读或章节正文里点词查义、切换译文、收藏好句。从词卡检索导入的音频，连着前后两句听。缺少原声时，可选接入本地 Kokoro 朗读。</li>
            <li><b>04　让生词回到今天的复习里</b>图鉴外的词补齐释义后也能进入个人词库。到期时可以看释义拼写、听音辨词，或用原句填空。答错后，字母格会标出错写、漏写和多写。</li>
          </ul>
          <a className="link" href={REPO_URL + "/blob/main/CHANGELOG.md"} target="_blank" rel="noreferrer">查看功能细节与更新历史 <ArrowUpRight size={14} /></a>
        </section>
        <section className="panel">
          <h3 className="eyebrow">不同入口，进度怎么算？</h3>
          <ul className="feature-list">
            <li><b>一个词，一份记忆。</b>图鉴、NGSL、课程和阅读共享对应词条的学习状态。符合条件的词独立拼对后可标为「语境已会」，不占每日新词额度。</li>
            <li><b>随时换个练法。</b>本集和整门课的生词可以分别勾选复习。中途去练课程或阅读词汇，回来还能接着做未完成的日常练习。</li>
            <li><b>只看第一次答得怎样。</b>看卡、首次作答和重练分开统计。错后重练不会提高首次正确率，所以做题步数可能多于单词数。</li>
            <li><b>在「今日」看投入。</b>阅读和收听、听写输出、正式单词学习分别记录。FSRS 根据作答表现安排下次复习。</li>
          </ul>
        </section>

        <section className="panel">
          <h3 className="eyebrow">通用与词卡快捷键</h3>
          <dl className="keys">
            <div>
              <dt>
                <kbd>Ctrl / ⌘</kbd> <kbd>K</kbd> 或 <kbd>/</kbd>
              </dt>
              <dd>搜索单词；输入框中不响应单独的 /</dd>
            </div>
            <div>
              <dt>
                <kbd>1</kbd>–<kbd>4</kbd>
              </dt>
              <dd>选择答案</dd>
            </div>
            <div>
              <dt>
                <kbd>Enter</kbd>
              </dt>
              <dd>确认 / 继续</dd>
            </div>
            <div>
              <dt>
                <kbd>←</kbd> <kbd>→</kbd>
              </dt>
              <dd>词卡里切换上一个、下一个</dd>
            </div>
            <div>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>关闭弹窗</dd>
            </div>
            <div><dt><kbd>·</kbd> / <kbd>`</kbd></dt><dd>词卡与阅读区切换中文</dd></div>
            <div><dt>单击单词</dt><dd>英文释义、例句与课程中继续查词</dd></div>
          </dl>
          <h3 className="eyebrow about-shortcut-heading">课程听写</h3>
          <dl className="keys">
            <div><dt><kbd>Tab</kbd></dt><dd>在听写输入框中重听当前句</dd></div>
            <div><dt><kbd>·</kbd> / <kbd>`</kbd></dt><dd>在词格中按住偷瞄，松开隐藏</dd></div>
            <div><dt><kbd>Enter</kbd> / 空格</dt><dd>在词格中确认当前词；拼对会自动前进</dd></div>
            <div><dt><kbd>、</kbd> / <kbd>\</kbd></dt><dd>标记认识整句</dd></div>
            <div><dt><kbd>Esc</kbd></dt><dd>离开词格，继续操作页面其他按钮</dd></div>
          </dl>
          <p className="muted">快捷键按当前区域生效，弹窗与输入框有各自处理；页面上的快捷键提示为准。</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">内容从哪里来</h3>
          <p className="muted">
            原版图鉴的释义、例句、搭配和提示由大语言模型按统一的词典规范重新撰写；插画由图像模型按统一画风逐词绘制；发音和朗读由 ElevenLabs 合成（英音 Alice，美音 Sarah）。所有内容都经过结构和一致性的自动校验，但没有逐条人工审校。看到错的地方，欢迎在 GitHub 提 Issue，或者直接改数据提 PR。
          </p>
          <p className="muted">代码采用 MIT 许可，上游开放词库采用 CC BY 4.0 许可。第三方课程和词典需自行准备。</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">进度保存在这里</h3>
          <p className="muted">学习进度默认保存在当前浏览器，可导出备份。换电脑时，也可以自行启用私人 GitHub 仓库同步。来源记录可能含原句片段，课程音频、完整字幕和本地词典需要另行迁移。</p>
          <a className="link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
            阅读本版 README <ArrowUpRight size={14} />
          </a>

        </section>
      </div>
      <p className="colophon">
        <Heart size={14} /> 做给每一个在背单词的人。
      </p>
    </div>
  );
}
