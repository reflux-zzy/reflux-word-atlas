import type { CourseCue } from "../../src/features/courses/model";
export type ImportCue = CourseCue;
export function parseImportSubtitles(
  text: string,
  format: string,
): ImportCue[] {
  let lines: ImportCue[];
  text = text.replace(/^\uFEFF/, "");
  if (format === "json") {
    const value = JSON.parse(text);
    lines = Array.isArray(value) ? value : value.lines;
  } else if (format === "srt") {
    const time = (s: string) => {
      const parts = s.replace(",", ".").split(":").map(Number);
      if (parts[1] >= 60 || parts[2] >= 60)
        throw new Error("SRT 分钟和秒数必须小于 60");
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    };
    lines = text
      .replace(/\r/g, "")
      .trim()
      .split(/\n\s*\n/)
      .map((block) => {
        const rows = block.split("\n");
        const timing = rows.findIndex((row) => row.includes("-->"));
        const match =
          /^(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})/.exec(
            rows[timing] ?? "",
          );
        if (!match) throw new Error("SRT 时间轴格式不正确");
        const content = rows
          .slice(timing + 1)
          .map((row) => row.replace(/<[^>]*>/g, "").trim())
          .filter(Boolean);
        return {
          start: time(match[1]),
          end: time(match[2]),
          en: content.filter((row) => !/[\u3400-\u9fff]/.test(row)).join(" "),
          zh: content.filter((row) => /[\u3400-\u9fff]/.test(row)).join(" "),
        };
      });
  } else throw new Error("字幕只支持 SRT 或 JSON");
  if (!Array.isArray(lines) || !lines.length || lines.length > 20000)
    throw new Error("每段音轨需要 1–20000 条字幕");
  let previous = -1;
  const ids = new Set<string>();
  return lines.map((line) => {
    if (
      !line ||
      !Number.isFinite(line.start) ||
      !Number.isFinite(line.end) ||
      line.start < 0 ||
      line.end <= line.start ||
      line.end > 86400 ||
      line.start < previous ||
      typeof line.en !== "string" ||
      !/[a-z]/i.test(line.en) ||
      line.en.length > 10000
    ) {
      throw new Error("字幕需要按时间顺序排列，包含英文及有效的起止秒数");
    }
    if (
      line.id !== undefined &&
      (typeof line.id !== "string" ||
        !/^[a-z0-9:_-]{1,160}$/i.test(line.id) ||
        ids.has(line.id))
    )
      throw new Error("字幕 ID 无效或重复");
    if (line.id) ids.add(line.id);
    previous = line.start;
    return {
      ...(line.id ? { id: line.id } : {}),
      start: line.start,
      end: line.end,
      en: line.en.trim(),
      zh: typeof line.zh === "string" ? line.zh.trim() : "",
    };
  });
}
