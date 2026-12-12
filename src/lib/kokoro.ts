const endpoint = "http://127.0.0.1:5197/v1/";
export const localReader = () =>
  typeof location !== "undefined" && ["http://127.0.0.1:5188", "http://localhost:5188"].includes(location.origin);
export const preferences = () => ({
  voice: localStorage.getItem("word-atlas:tts-voice") || "af_heart",
  speed: Number(localStorage.getItem("word-atlas:tts-speed")) || 1,
});
export type VoiceInfo = { voices: string[]; bytes: number; loaded: boolean };
export async function voiceInfo(): Promise<VoiceInfo> {
  const result = await fetch(endpoint + "voices", { signal: AbortSignal.timeout(3000) });
  if (!result.ok) throw new Error("offline");
  return result.json();
}
export async function synthesize(text: string, signal?: AbortSignal, options = preferences()) {
  const response = await fetch(endpoint + "speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...options, text }),
    signal,
  });
  if (!response.ok) throw new Error("speech unavailable");
  return response.blob();
}
