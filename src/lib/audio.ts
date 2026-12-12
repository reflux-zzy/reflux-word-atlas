import { trackPlayback } from "./activity";
import { localReader, synthesize } from "./kokoro";
import { duck } from "./sound";

type Playback = "recorded" | "device" | "unsupported" | "failed" | "stopped";
const START_TIMEOUT = 1500;
let current: AbortController | undefined;

export function stopAudio() {
  if (!current) return;
  const active = current;
  current = undefined;
  active.abort();
  duck(false);
}

/** Desktop playback prefers recordings, then local Kokoro. Strict recording-only calls remain silent. */
export async function play(
  url: string | null | undefined, text: string, accent: "uk" | "us" = "uk", rate = 1,
  onDevice?: () => void, signal?: AbortSignal, range?: { start: number; end: number }, allowDevice = true, manual = false, onPlaying?: () => void,
): Promise<Playback> {
  if (signal?.aborted) return "stopped";
  stopAudio();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  current = controller;
  duck(true);
  try {
    if (url) {
      const result = await playRecording(url, rate, controller.signal, onPlaying, range);
      if (result !== "failed") return result;
    }
    if (controller.signal.aborted) return "stopped";
    if ((manual || allowDevice) && localReader()) {
      try {
        const blob = await synthesize(text, controller.signal);
        if (controller.signal.aborted) return "stopped";
        const objectUrl = URL.createObjectURL(blob);
        try { return await playRecording(objectUrl, rate, controller.signal, onPlaying); }
        finally { URL.revokeObjectURL(objectUrl); }
      } catch { return controller.signal.aborted ? "stopped" : "failed"; }
    }
    if (!allowDevice) return "failed";
    const result = await playLocalVoice(text, accent, rate, controller.signal, onDevice);
    if (result === "unsupported" || result === "failed") {
      return await playWindowsVoice(text, accent, rate, controller.signal, onDevice);
    }
    return result;
  } finally {
    signal?.removeEventListener("abort", abort);
    if (current === controller) {
      current = undefined;
      duck(false);
    }
  }
}

function playRecording(url: string, rate: number, signal: AbortSignal, onStart?: () => void, range?: { start: number; end: number }): Promise<Playback> {
  return new Promise((resolve) => {
    const audio = new Audio(url);
    const endTracking = trackPlayback(audio);
    audio.playbackRate = rate;
    let settled = false;
    let timer: number;
    let rangeTimer: number | undefined;
    const clearTimer = () => window.clearTimeout(timer);
    const finish = (result: Playback) => {
      if (settled) return;
      settled = true;
      endTracking();
      clearTimer();
      window.clearInterval(rangeTimer);
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      audio.onwaiting = null;
      audio.onloadedmetadata = null;
      audio.ontimeupdate = null;
      signal.removeEventListener("abort", stop);
      if (result !== "recorded") {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      resolve(result);
    };
    const stop = () => finish("stopped");
    const fail = () => finish("failed");
    const watchStart = () => {
      clearTimer();
      timer = window.setTimeout(fail, START_TIMEOUT);
    };
    audio.onended = () => finish("recorded");
    audio.onerror = fail;
    audio.onplaying = () => {
      clearTimer();
      onStart?.();
      onStart = undefined;
    };
    audio.onwaiting = watchStart;
    if (range) {
      const stopAtBoundary = () => {
        if (audio.currentTime >= range.end) {
          audio.pause();
          finish("recorded");
        }
      };
      audio.onloadedmetadata = () => {
        if (range.start < 0 || range.end <= range.start || range.end > audio.duration + 0.25) { fail(); return; }
        audio.currentTime = range.start;
        rangeTimer = window.setInterval(stopAtBoundary, 20);
        void audio.play().catch(fail);
      };
      audio.ontimeupdate = stopAtBoundary;
    }
    signal.addEventListener("abort", stop, { once: true });
    watchStart();
    if (range) audio.load();
    else void audio.play().catch(fail);
  });
}

function localEnglishVoice(synth: SpeechSynthesis, lang: string) {
  const normalize = (value: string) => value.replace("_", "-").toLowerCase();
  const english = synth.getVoices().filter((voice) => voice.localService && /^en(?:-|$)/.test(normalize(voice.lang)));
  return english.find((voice) => normalize(voice.lang) === lang.toLowerCase()) ?? english[0];
}

function waitForVoices(synth: SpeechSynthesis, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener("voiceschanged", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = window.setTimeout(done, 500);
    synth.addEventListener("voiceschanged", done, { once: true });
    signal.addEventListener("abort", done, { once: true });
  });
}

async function playLocalVoice(
  text: string, accent: "uk" | "us", rate: number, signal: AbortSignal, onDevice?: () => void,
): Promise<Playback> {
  if (!text.trim() || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return "unsupported";
  const synth = window.speechSynthesis;
  const lang = accent === "uk" ? "en-GB" : "en-US";
  let voice = localEnglishVoice(synth, lang);
  if (!voice && synth.getVoices().length === 0) {
    await waitForVoices(synth, signal);
    voice = localEnglishVoice(synth, lang);
  }
  if (signal.aborted) return "stopped";
  if (!voice) return "unsupported";

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang.replace("_", "-");
    utterance.voice = voice;
    utterance.rate = rate * 0.95;
    const timer = window.setTimeout(() => {
      finish("failed");
      synth.cancel();
    }, START_TIMEOUT);
    const finish = (result: Playback) => {
      window.clearTimeout(timer);
      utterance.onstart = null;
      utterance.onend = null;
      utterance.onerror = null;
      signal.removeEventListener("abort", stop);
      resolve(result);
    };
    const stop = () => {
      finish("stopped");
      synth.cancel();
    };
    utterance.onstart = () => {
      window.clearTimeout(timer);
      onDevice?.();
    };
    utterance.onend = () => finish("device");
    utterance.onerror = () => finish("failed");
    signal.addEventListener("abort", stop, { once: true });
    try {
      synth.speak(utterance);
    } catch {
      finish("failed");
    }
  });
}

async function playWindowsVoice(
  text: string, accent: "uk" | "us", rate: number, signal: AbortSignal, onDevice?: () => void,
): Promise<Playback> {
  if (signal.aborted) return "stopped";
  if (!text.trim() || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return "unsupported";

  try {
    const response = await fetch(import.meta.env.BASE_URL + "local/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, accent }),
      signal,
    });
    if (!response.ok || response.headers.get("Content-Type") !== "audio/wav") return "unsupported";
    const wav = await response.blob();
    if (signal.aborted) return "stopped";
    const url = URL.createObjectURL(wav);
    try {
      const result = await playRecording(url, rate * 0.95, signal, onDevice);
      return result === "recorded" ? "device" : result;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return signal.aborted ? "stopped" : "failed";
  }
}
