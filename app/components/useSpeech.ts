import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const VOICE_LANGUAGE = "en-IN";

/** Browser speech in and out. Both flags stay false where the browser has no support. */
export function useSpeech(onHeard: (text: string) => void) {
  const recognition = useRef<Recognition | null>(null);
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    const w = window as RecognitionWindow;
    setCanListen(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    setCanSpeak("speechSynthesis" in window);
    return () => {
      recognition.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  function toggleListening() {
    if (listening) return recognition.current?.stop();
    const w = window as RecognitionWindow;
    const Constructor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Constructor) return;
    const next = new Constructor();
    next.lang = VOICE_LANGUAGE;
    next.onresult = (event) => onHeard(event.results[0]?.[0]?.transcript ?? "");
    next.onend = () => setListening(false);
    recognition.current = next;
    setListening(true);
    next.start();
  }

  function speak(text: string) {
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = VOICE_LANGUAGE;
    window.speechSynthesis.speak(speech);
  }

  return { canListen, canSpeak, listening, toggleListening, speak };
}
