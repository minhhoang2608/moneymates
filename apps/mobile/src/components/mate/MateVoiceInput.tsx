import { useEffect, useRef, useState } from "react";

import { getSpeechRecognizer, VOICE_LANG } from "@/voice/speech";

/**
 * Speech to text for the Mate input. Partial results replace the draft; stopping leaves it editable.
 * Nothing is sent from here: only "Gửi" runs a sentence.
 */
export function useMateVoice(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const listeningRef = useRef(false);
  const stop = () => {
    listeningRef.current = false;
    getSpeechRecognizer().stop();
    setListening(false);
  };
  const start = async () => {
    const rec = getSpeechRecognizer();
    if (!(await rec.requestPermission())) return;
    listeningRef.current = true;
    setListening(true);
    const end = () => {
      listeningRef.current = false;
      setListening(false);
    };
    rec.start(VOICE_LANG, { onText: (t) => onTextRef.current(t), onEnd: end, onError: end });
  };
  const toggle = () => (listening ? stop() : void start());

  useEffect(
    () => () => {
      if (listeningRef.current) getSpeechRecognizer().stop();
    },
    [],
  );
  return { listening, toggle, stop };
}
