/** Align the two spellings so a missing letter doesn't shift every later match. */
export function spellingDiff(value: string, target: string) {
  const letters = (s: string) => Array.from(s.trim().replace(/\s+/g, " ").replaceAll("’", "'").toLowerCase());
  const a = letters(value), b = letters(target);
  const cost = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => i + j));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1,
        cost[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
    }
  }
  const pairs: { typed: string; expected: string }[] = [];
  let i = a.length, j = b.length;
  while (i || j) {
    if (i && j && cost[i][j] === cost[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1])) {
      pairs.push({ typed: a[--i], expected: b[--j] });
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) {
      pairs.push({ typed: a[--i], expected: "" });
    } else {
      pairs.push({ typed: "", expected: b[--j] });
    }
  }
  return pairs.reverse();
}
