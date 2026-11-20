import { useMemo, useRef, useState } from "react";
import { cellKey, crossword, guessMarks, type PuzzleWord } from "./ethanPuzzles";

export function EthanWordGame({ mode, words }: { mode: "wordle" | "crossword"; words: PuzzleWord[] }) {
  const [round, setRound] = useState(0);
  const order = [...words.slice(round), ...words.slice(0, round)];
  return (
    <div className="ethan-word-game">
      <h3>{mode === "wordle" ? "生词猜词" : "生词填字"}</h3>
      {mode === "wordle"
        ? <WordGuess key={round} word={order[0]} />
        : <Crossword key={round} words={order.slice(0, 25)} />}
      {words.length > 1 && <button className="btn btn-ghost" type="button"
        onClick={() => setRound((value) => (value + 1) % words.length)}>
        {mode === "wordle" ? "换一个词" : "换一组词"}
      </button>}
    </div>
  );
}

function WordGuess({ word }: { word?: PuzzleWord }) {
  const [answer, setAnswer] = useState("");
  const [guesses, setGuesses] = useState<string[]>([]);
  if (!word) return <p>先加入一个英文单词。</p>;
  const win = guesses.includes(word.answer);
  const finished = win || guesses.length === 6;
  return (
    <>
      <p lang="en">{word.clue}</p>
      <p className="ngsl-count">{word.answer.length} 个字母 · {6 - guesses.length} 次机会</p>
      <ol className="ethan-guess-rows">
        {guesses.map((guess, row) => <li key={row}>{guessMarks(word.answer, guess).map((mark, index) =>
          <span key={index} data-mark={mark} aria-label={guess[index] + "，" +
            (mark === "exact" ? "位置正确" : mark === "present" ? "位置不同" : "未命中")}>{guess[index]}</span>)}</li>)}
      </ol>
      {finished ? <p role="status">{win ? "猜对了" : "答案是"} <strong lang="en">{word.answer}</strong></p> :
        <form className="scene-listening-actions" onSubmit={(event) => {
          event.preventDefault();
          if (answer.length !== word.answer.length) return;
          setGuesses([...guesses, answer]);
          setAnswer("");
        }}>
          <input className="ethan-spell-input" aria-label="猜一个词" autoCapitalize="off" autoComplete="off" spellCheck={false}
            maxLength={word.answer.length} value={answer} onChange={(event) => setAnswer(event.target.value.toLowerCase().replace(/[^a-z]/g, ""))} />
          <button className="btn btn-primary" type="submit" disabled={answer.length !== word.answer.length}>提交猜词</button>
        </form>}
    </>
  );
}

function Crossword({ words }: { words: PuzzleWord[] }) {
  const { cells, placed } = useMemo(() => crossword(words), [words]);
  const [filled, setFilled] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [direction, setDirection] = useState<"across" | "down">("across");
  const [focused, setFocused] = useState<{ x: number; y: number }>();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const byPosition = useMemo(() => new Map(cells.map((cell) => [cellKey(cell.x, cell.y), cell])), [cells]);
  if (placed.length < 2) return <p>至少需要两个有相同字母的生词才能组成交叉填字。</p>;
  const minX = Math.min(...cells.map(({ x }) => x));
  const minY = Math.min(...cells.map(({ y }) => y));
  const columns = Math.max(...cells.map(({ x }) => x)) - minX + 1;
  const starts = [...new Set(placed.map(({ x, y }) => cellKey(x, y)))];
  const numbers = new Map(starts.map((key, index) => [key, index + 1]));
  const allFilled = cells.every(({ x, y }) => !!filled[cellKey(x, y)]);
  const correct = cells.every(({ x, y, letter }) => filled[cellKey(x, y)] === letter);
  const currentWord = focused && placed.find(({ x, y, axis, answer }) =>
    axis === direction && (axis === "across"
      ? focused.y === y && focused.x >= x && focused.x < x + answer.length
      : focused.x === x && focused.y >= y && focused.y < y + answer.length),
  );
  const focusCell = (x: number, y: number) => inputs.current.get(cellKey(x, y))?.focus();
  return (
    <>
      <div className="ethan-crossword-scroll">
        <div className="ethan-crossword" style={{ gridTemplateColumns: `repeat(${columns}, 32px)` }}>
          {cells.map(({ x, y, letter, across, down }) => {
            const key = cellKey(x, y);
            const fillCell = (raw: string, composing = false) => {
              const value = raw.toLowerCase().replace(/[^a-z]/g, "").slice(-1);
              setChecked(false);
              setFilled((previous) => ({ ...previous, [key]: value }));
              if (!value || composing) return;
              const axis = (direction === "across" ? across : down) ? direction : across ? "across" : "down";
              const nextX = x + (axis === "across" ? 1 : 0);
              const nextY = y + (axis === "down" ? 1 : 0);
              if (byPosition.get(cellKey(nextX, nextY))?.[axis]) focusCell(nextX, nextY);
            };
            return <label key={key} style={{ gridColumn: x - minX + 1, gridRow: y - minY + 1 }}>
              {numbers.has(key) && <small>{numbers.get(key)}</small>}
              <input ref={(node) => { if (node) inputs.current.set(key, node); else inputs.current.delete(key); }}
                aria-label={`第 ${y - minY + 1} 行，第 ${x - minX + 1} 列`} maxLength={1}
                data-mark={checked ? filled[key] === letter ? "exact" : "absent" : undefined}
                autoCapitalize="off" autoComplete="off" spellCheck={false} value={filled[key] ?? ""}
                onFocus={(event) => {
                  event.currentTarget.select();
                  setFocused({ x, y });
                  setDirection((axis) => (axis === "across" ? across : down) ? axis : across ? "across" : "down");
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
                  if (/^[a-z]$/i.test(event.key)) {
                    event.preventDefault();
                    if (!event.repeat) fillCell(event.key);
                    return;
                  }
                  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
                  const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
                  if (!horizontal && !vertical) return;
                  event.preventDefault();
                  setDirection(horizontal ? "across" : "down");
                  const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
                  const destinations = cells.filter((cell) => horizontal
                    ? cell.y === y && (cell.x - x) * step > 0
                    : cell.x === x && (cell.y - y) * step > 0);
                  destinations.sort((a, b) => step * (horizontal ? a.x - b.x : a.y - b.y));
                  const destination = destinations[0];
                  if (destination) focusCell(destination.x, destination.y);
                }}
                onChange={(event) => fillCell(event.target.value, (event.nativeEvent as InputEvent).isComposing)} />
            </label>;
          })}
        </div>
      </div>
      <p className="ngsl-count">方向键移动 · 输入字母后自动前进 · 点题目可跳到起点</p>
      <ol className="ethan-crossword-clues">
        {placed.map((word) => <li key={word.answer}>
          <button className="ethan-crossword-clue" type="button" aria-pressed={currentWord === word}
            onClick={() => {
              setDirection(word.axis);
              focusCell(word.x, word.y);
            }}>
            {numbers.get(cellKey(word.x, word.y))} {word.axis === "across" ? "横" : "竖"} · {word.answer.length} 字母 · <span lang="en">{word.clue}</span>
          </button>
        </li>)}
      </ol>
      <button className="btn btn-primary" type="button" disabled={!allFilled} onClick={() => setChecked(true)}>检查填字</button>
      {checked && <p role="status">{correct ? "全部填对了" : "标出的格子还需要再改一下"}</p>}
    </>
  );
}