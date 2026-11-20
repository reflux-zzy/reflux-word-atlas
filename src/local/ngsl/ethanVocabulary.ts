export interface Vocabulary {
  id: string;
  text: string;
  meaning: string;
  headword?: string;
}

export interface Passage {
  title: string;
  breaks: number[];
  vocabulary: Vocabulary[];
}

// Cue indexes refer to the locally imported episode 01 transcript.
// Reuse an id only when a later passage teaches the same sense.
export const passages: Passage[] = [
  {
    title: "关掉闹钟",
    breaks: [0, 8, 22, 39],
    vocabulary: [
      { id: "alarm-wake-up", text: "alarm", meaning: "a sound that wakes you up", headword: "alarm" },
      { id: "reach-out-extend-hand", text: "reach out", meaning: "to move your hand toward something" },
      { id: "nightstand", text: "nightstand", meaning: "a small table beside the bed" },
      { id: "fumble-around-search", text: "fumble around", meaning: "to feel for something with your hands when you cannot find it easily", headword: "fumble" },
      { id: "swipe-the-screen", text: "swipe the screen", meaning: "to slide your finger across the screen", headword: "swipe" },
      { id: "thumb", text: "thumb", meaning: "the short, thick finger at the side of your hand", headword: "thumb" },
      { id: "screen-display", text: "screen", meaning: "the flat part of a phone where pictures and text appear", headword: "screen" },
      { id: "squint-eyes", text: "squint", meaning: "to partly close your eyes, for example in bright light", headword: "squint" },
      { id: "turn-off-device", text: "turn off", meaning: "to make a device stop working" },
    ],
  },
  {
    title: "从被窝里起来",
    breaks: [39, 50, 63, 85],
    vocabulary: [
      { id: "pillow", text: "pillow", meaning: "a soft thing you rest your head on in bed", headword: "pillow" },
      { id: "duvet", text: "duvet", meaning: "a thick, soft cover you sleep under", headword: "duvet" },
      { id: "snooze-sleep-briefly", text: "snoozing", meaning: "sleeping for a little longer", headword: "snooze" },
      { id: "get-up-out-of-bed", text: "get up", meaning: "to get out of bed" },
      { id: "slippers", text: "slippers", meaning: "soft shoes you wear indoors", headword: "slipper" },
      { id: "stretch-body", text: "stretch", meaning: "to extend your arms, legs, or back", headword: "stretch" },
    ],
  },
  {
    title: "拉开窗帘",
    breaks: [85, 92, 101],
    vocabulary: [
      { id: "dim-low-light", text: "dim", meaning: "with very little light", headword: "dim" },
      { id: "blackout-curtain", text: "blackout curtain", meaning: "a curtain that blocks light" },
      { id: "overcast", text: "overcast", meaning: "with the sky covered in clouds", headword: "overcast" },
      { id: "laundry-clothes", text: "laundry", meaning: "clothes that need washing or have just been washed", headword: "laundry" },
      { id: "balcony", text: "balcony", meaning: "a platform outside an upper floor", headword: "balcony" },
    ],
  },
  {
    title: "整理床铺和房间",
    breaks: [101, 108, 119, 133],
    vocabulary: [
      { id: "wrinkled-fabric", text: "wrinkled", meaning: "with small folds instead of being smooth", headword: "wrinkled" },
      { id: "sense-of-accomplishment", text: "a sense of accomplishment", meaning: "the good feeling you get after finishing something" },
      { id: "fluff-up-soften", text: "fluff them up", meaning: "to shake or hit the pillows so they become soft and full again" },
      { id: "headboard", text: "headboard", meaning: "the board behind your head at the end of a bed", headword: "headboard" },
      { id: "closet-clothes", text: "closet", meaning: "a small space or cupboard for storing clothes", headword: "closet" },
    ],
  },
  {
    title: "喝水，走出卧室",
    breaks: [133, 141, 150],
    vocabulary: [
      { id: "charging-cable", text: "charging cable", meaning: "a wire used to charge a device" },
      { id: "dangle-hang", text: "dangling", meaning: "hanging loosely", headword: "dangle" },
      { id: "room-temperature", text: "room temperature", meaning: "the usual temperature inside a room" },
      { id: "in-one-go", text: "in one go", meaning: "all at once, without stopping" },
      { id: "pajamas", text: "pajamas", meaning: "clothes you wear to sleep", headword: "pajamas" },
      { id: "hallway", text: "hallway", meaning: "a passage connecting rooms", headword: "hallway" },
    ],
  },
  {
    title: "原声词汇回顾",
    breaks: [150, 158, 168, 177, 184, 202],
    vocabulary: [
      { id: "alarm-wake-up", text: "alarm", meaning: "a sound that wakes you up", headword: "alarm" },
      { id: "bedside-table", text: "bedside table", meaning: "a small table beside the bed" },
      { id: "squint-eyes", text: "squint", meaning: "to partly close your eyes, for example in bright light", headword: "squint" },
      { id: "groggy-sleepy", text: "groggy", meaning: "still sleepy and slow to think or move", headword: "groggy" },
      { id: "draw-the-curtains", text: "draw the curtains", meaning: "to pull the curtains open or closed" },
      { id: "fluff-up-soften", text: "fluff up", meaning: "to make something soft and full of air again" },
      { id: "make-the-bed", text: "made your bed", meaning: "arranged the sheets and covers neatly after getting up" },
    ],
  },
];

const cueSeparators = new Map<number, string>([
  [0, ","], [6, ","], [12, ""], [25, ""], [27, ","], [40, ","], [44, ","],
  [51, ""], [52, ""], [57, ","], [58, "—"], [59, "—"], [75, ","], [76, ""],
  [83, ","], [87, ","], [90, ","], [97, ","], [110, "—"], [113, ","],
  [125, ","], [127, ","], [128, ","], [130, ","], [131, ""], [141, "—"],
  [143, ","], [144, ","], [147, ","], [148, ","], [152, ","], [154, " —"],
  [158, ":"], [159, ""], [163, ":"], [168, ":"], [172, ":"], [174, ","],
  [177, ":"], [178, ","], [181, ""], [182, ","], [184, ","], [185, ","],
  [187, ","], [188, ","], [191, ""], [195, ","], [197, ","], [198, ","],
]);

export function readingCue({ en }: { en: string }, index: number) {
  const text = en.trim().replace(/\s+([.!?])/g, "$1");
  const separator = cueSeparators.get(index);
  return text + (separator ?? (/[.!?;:]$/.test(text) ? "" : "."));
}

export function readingText(cues: { en: string }[], start: number) {
  return cues.map((cue, offset) => readingCue(cue, start + offset)).join(" ");
}
export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface EthanCard extends Vocabulary {
  sentence: string;
  prompt: string;
}

export function episodeCards(cues: { en: string }[]) {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const cards = new Map<string, EthanCard>();
  for (const passage of passages) {
    const paragraphs = passage.breaks.slice(0, -1).map((start, index) =>
      readingText(cues.slice(start, passage.breaks[index + 1]), start),
    );
    const sentences = paragraphs.flatMap((paragraph) =>
      Array.from(segmenter.segment(paragraph), ({ segment }) => segment.trim()),
    );
    for (const item of passage.vocabulary) {
      if (cards.has(item.id)) continue;
      const pattern = new RegExp("\\b" + escapeRegex(item.text) + "\\b", "gi");
      const sentence = sentences.find((line) => line.search(pattern) !== -1);
      if (sentence) cards.set(item.id, { ...item, sentence, prompt: sentence.replace(pattern, "___") });
    }
  }
  return cards;
}
