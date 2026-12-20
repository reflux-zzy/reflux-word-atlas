export interface PuzzleWord {
  answer: string;
  clue: string;
}

export function guessMarks(answer: string, guess: string) {
  const left = [...answer];
  const marks = [...guess].map((letter, i) => {
    if (letter !== answer[i]) return "absent";
    left[i] = "";
    return "exact";
  });
  return marks.map((mark, index) => {
    if (mark === "exact") return mark;
    const found = left.indexOf(guess[index]);
    if (found < 0) return mark;
    left[found] = "";
    return "present";
  });
}

type Axis = "across" | "down";
interface PlacedWord extends PuzzleWord {
  x: number;
  y: number;
  axis: Axis;
}
type Cell = { x: number; y: number; letter: string; across?: boolean; down?: boolean };
export const cellKey = (x: number, y: number) => x + ":" + y;

function coordinates(word: PlacedWord, index: number) {
  return [word.x + (word.axis === "across" ? index : 0), word.y + (word.axis === "down" ? index : 0)] as const;
}

function fit(cells: Map<string, Cell>, word: PlacedWord) {
  const get = (x: number, y: number) => cells.get(cellKey(x, y));
  if (get(...coordinates(word, -1)) || get(...coordinates(word, word.answer.length))) return false;
  let intersections = 0;
  for (let i = 0; i < word.answer.length; i++) {
    const [x, y] = coordinates(word, i);
    const existing = get(x, y);
    if (existing) {
      if (existing[word.axis] || existing.letter !== word.answer[i]) return false;
      intersections++;
    } else if (word.axis === "across" ? get(x, y - 1) || get(x, y + 1) : get(x - 1, y) || get(x + 1, y)) {
      return false;
    }
  }
  return intersections > 0;
}

export function crossword(words: PuzzleWord[]) {
  const best = { placed: [] as PlacedWord[], cells: [] as Cell[] };
  for (const seed of words.slice(0, 12)) {
    const cells = new Map<string, Cell>();
    const placed: PlacedWord[] = [];
    const place = (word: PlacedWord) => {
      placed.push(word);
      [...word.answer].forEach((letter, i) => {
        const [x, y] = coordinates(word, i);
        const key = cellKey(x, y);
        cells.set(key, { ...(cells.get(key) ?? { x, y, letter }), [word.axis]: true });
      });
    };
    place({ ...seed, x: 0, y: 0, axis: "across" });
    for (const candidate of words) {
      if (candidate.answer === seed.answer) continue;
      let match: PlacedWord | undefined;
      for (const cell of cells.values()) {
        if (cell.across && cell.down) continue;
        const axis = cell.across ? "down" : "across";
        for (const [i, letter] of [...candidate.answer].entries()) {
          if (letter !== cell.letter) continue;
          const word: PlacedWord = { ...candidate, x: cell.x - (axis === "across" ? i : 0), y: cell.y - (axis === "down" ? i : 0), axis };
          if (fit(cells, word)) { match = word; break; }
        }
        if (match) break;
      }
      if (match) place(match);
      if (placed.length === 5) break;
    }
    if (placed.length > best.placed.length) {
      best.placed = placed;
      best.cells = [...cells.values()];
    }
    if (best.placed.length === 5) break;
  }
  return best;
}