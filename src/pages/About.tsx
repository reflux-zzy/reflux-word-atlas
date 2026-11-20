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
          <p className="eyebrow">Reflux · 基于词光的场景听写版</p>
          <h1 className="display">在语境里，找到真正要学的词。</h1>
          <p className="lede">
            基于原版词光的 {atlas.count.toLocaleString()} 个词条、插图和发音，用场景听写快速筛出不熟悉的词，再通过词卡、例句和每日复习继续学习。会的词记下来，需要学的词留下来。
          </p>
          <p className="lede">保留原项目的图鉴与 FSRS 学习能力，增加课程导入、嵌套查词、阅读和私人进度同步。代码采用 MIT，上游开放词库采用 CC BY 4.0；第三方课程与词典不包含在公开包中。</p>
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
          <h2 id="local-features">这个版本新增了什么</h2>
          <ul className="feature-list">
            <li><b>用听写筛出生词。</b>原声逐句播放，拼对自动进入下一词；偷瞄、查尚未拼出的词和确认的错误可进入学习中。NGSL、场景、图鉴与每日学习共享单词状态。</li>
            <li><b>从一句话继续查下去。</b>双击英文单词打开词卡，释义与例句还能嵌套查词；没有词卡时可用自行配置的本地词典。图片支持放大，词形带语法标签。</li>
            <li><b>带着重点阅读。</b>调整字号，标出学习中单词与未独立拼对的句子，跟随当前播放句；收藏喜欢的句子，再从收藏回到原文。</li>
            <li><b>导入自己的课程。</b>多段音频搭配同名 SRT／JSON 字幕生成课程；保留原字幕边界，也可选择有长度限制的相邻字幕合并。词卡能检索这些音频里的真实语境。</li>
            <li><b>看得见练习成果。</b>查看已完成句子、练习时间、独立完成和提示情况；整句复习复用听写，单词继续按 FSRS 巩固。</li>
            <li><b>换电脑接着学。</b>对当前浏览器启用私人 GitHub 进度仓库，自动拉取、合并、上传并应用。个人进度和课程资源与公开源码分开。</li>
          </ul>
          <a className="link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">阅读本版 README · 安装与使用 <ArrowUpRight size={14} /></a>
        </section>
        <section className="panel">
          <h3 className="eyebrow">为什么记得住</h3>
          <ul className="feature-list">
            <li>
              <b>先看见。</b>用词卡中的插图和例句建立联系，再回到真实语境中理解。
            </li>
            <li>
              <b>再想起。</b>选义、看图补句、听音辨词、拼写，从认得走到会写。
            </li>
            <li>
              <b>间隔复习。</b>FSRS 根据作答记录估计记忆状态，安排后续复习。
            </li>
            <li>
              <b>分数诚实。</b>只算第一次作答。答错的词会换个题型再见一面，但不会抬高正确率。
            </li>
            <li>
              <b>进度由你管理。</b>默认保存在浏览器，可导出备份，也可自行启用私人 GitHub 仓库同步；音频和词典不会随进度上传。
            </li>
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
            <div><dt>双击单词</dt><dd>英文释义、例句与课程中继续查词</dd></div>
          </dl>
          <h3 className="eyebrow about-shortcut-heading">场景听写</h3>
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
            释义、例句、搭配和提示由大语言模型按统一的词典规范重新撰写；插画由图像模型按统一画风逐词绘制；发音和朗读由 ElevenLabs 合成（英音 Alice，美音 Sarah）。所有内容都经过结构和一致性的自动校验，但没有逐条人工审校。看到错的地方，欢迎在 GitHub 提 Issue，或者直接改数据提 PR。
          </p>
          <p className="muted">词光不是官方雅思词表，也不承诺提分。它只想把背单词这件事，做得好看一点、扎实一点。</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">给开发者</h3>
          <p className="muted">
            <code>data/word-atlas.json</code> 和 <code>.csv</code> 是完整词库；<code>public/atlas</code> 里是网页用的分块数据、插画和音频。拿去做 Anki 牌组、背词小程序、浏览器插件，或者 AI 应用的评测集，署名即可。
          </p>
          <a className="link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
            阅读本版 README <ArrowUpRight size={14} />
          </a>
          <p className="muted">本地课程、词典和私人进度需要在自己的电脑上配置。公开仓库不附带 Ethan 原声、字幕、朗文词典或任何人的学习记录。</p>
        </section>
      </div>
      <p className="colophon">
        <Heart size={14} /> 做给每一个在背单词的人。
      </p>
    </div>
  );
}
