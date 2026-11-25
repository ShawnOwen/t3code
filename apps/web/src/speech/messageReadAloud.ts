import { messageSpeechChunks } from "./messageSpeechText";

type ReadAloudFailure = "no-text" | "no-voice" | "playback";
type SpeechSession = {
  threadKey: string;
  messageId: string;
  utterance?: SpeechSynthesisUtterance;
  stopWaitingForVoices?: () => void;
};

let activeSpeech: SpeechSession | null = null;
const listeners = new Set<() => void>();

function setActiveSpeech(speech: SpeechSession | null) {
  activeSpeech = speech;
  for (const listener of listeners) listener();
}

export function subscribeToMessageReadAloud(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isReadingMessage(threadKey: string, messageId: string) {
  return activeSpeech?.threadKey === threadKey && activeSpeech.messageId === messageId;
}

export function supportsMessageReadAloud() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function stopMessageReadAloud(threadKey?: string) {
  const speech = activeSpeech;
  if (!speech || (threadKey !== undefined && speech.threadKey !== threadKey)) return;
  setActiveSpeech(null);
  speech.stopWaitingForVoices?.();
  if (speech.utterance) window.speechSynthesis.cancel();
}

export function toggleMessageReadAloud(
  threadKey: string,
  messageId: string,
  text: string,
  onFailure: (failure: ReadAloudFailure) => void,
) {
  if (!supportsMessageReadAloud()) return;
  if (isReadingMessage(threadKey, messageId)) {
    stopMessageReadAloud(threadKey);
    return;
  }

  const chunks = messageSpeechChunks(text);
  if (chunks.length === 0) {
    onFailure("no-text");
    return;
  }
  stopMessageReadAloud();
  const synthesis = window.speechSynthesis;
  const speech: SpeechSession = { threadKey, messageId };
  setActiveSpeech(speech);

  function fail(failure: ReadAloudFailure) {
    if (activeSpeech !== speech) return;
    stopMessageReadAloud(threadKey);
    onFailure(failure);
  }

  function speakChunk(voice: SpeechSynthesisVoice, index: number) {
    const chunk = chunks[index];
    if (!chunk) {
      setActiveSpeech(null);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunk);
    speech.utterance = utterance;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onend = () => {
      if (activeSpeech === speech && speech.utterance === utterance) speakChunk(voice, index + 1);
    };
    utterance.onerror = () => {
      if (speech.utterance === utterance) fail("playback");
    };
    synthesis.speak(utterance);
  }

  function startWithLocalVoice() {
    if (activeSpeech !== speech) return false;
    const local = synthesis.getVoices().filter((voice) => voice.localService);
    const language = (document.documentElement.lang || navigator.language).toLowerCase();
    const primaryLanguage = language.split("-")[0];
    const voice =
      local.find((candidate) => candidate.default && candidate.lang.toLowerCase() === language) ??
      local.find((candidate) => candidate.lang.toLowerCase() === language) ??
      local.find((candidate) => candidate.lang.toLowerCase().split("-")[0] === primaryLanguage) ??
      local.find((candidate) => candidate.default) ??
      local[0];
    if (!voice) return false;
    speech.stopWaitingForVoices?.();
    if (synthesis.paused) synthesis.resume();
    speakChunk(voice, 0);
    return true;
  }

  if (startWithLocalVoice()) return;
  // Some engines populate their voice list asynchronously after first use.
  const onVoicesChanged = () => startWithLocalVoice();
  const timer = window.setTimeout(() => fail("no-voice"), 1500);
  speech.stopWaitingForVoices = () => {
    window.clearTimeout(timer);
    synthesis.removeEventListener("voiceschanged", onVoicesChanged);
    delete speech.stopWaitingForVoices;
  };
  synthesis.addEventListener("voiceschanged", onVoicesChanged);
}
