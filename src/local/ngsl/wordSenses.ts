const mainPartsOfSpeech = new Set(["v.", "n.", "adj.", "adv."]);

export function matchesPos(pos: string, filter: string) {
  return filter === "other" ? !!pos && !mainPartsOfSpeech.has(pos) : pos === filter;
}
