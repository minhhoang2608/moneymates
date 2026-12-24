import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "../PressableScale";
import { vi } from "@/i18n/vi";
import { brand } from "@/theme/tokens";
import { checkSpeech, getSpeechRecognizer, VOICE_LANG, type SpeechErrorKind } from "@/voice/speech";

type Props = {
  /** Called with each transcript; the parent puts it in the input. Nothing is sent from here. */
  onText: (text: string) => void;
  /** Called when speech cannot run (no service, no network, no permission, nothing heard). */
  onError?: (kind: SpeechErrorKind) => void;
  /** Live state for the listening sheet the parent shows over the composer; null when not listening. */
  onListen?: (state: { text: string; level: number | null } | null) => void;
};

/** Mic button. Speech only fills the input as editable text; "Gửi" is the only thing that runs it. */
export function MateVoiceInput({ onText, onError, onListen }: Props) {
  const [listening, setListening] = useState(false);
  const live = useRef(false);
  useEffect(
    () => () => {
      if (live.current) getSpeechRecognizer().stop();
    },
    [],
  );

  const toggle = async () => {
    const rec = getSpeechRecognizer();
    if (live.current) {
      rec.stop();
      return;
    }
    if (!(await checkSpeech(rec))) {
      onError?.("unavailable");
      return;
    }
    if (!(await rec.requestPermission())) {
      onError?.("permission");
      return;
    }
    live.current = true;
    setListening(true);
    let current = "";
    onListen?.({ text: "", level: null });
    const done = () => {
      live.current = false;
      setListening(false);
      onListen?.(null);
    };
    rec.start(VOICE_LANG, {
      onText: (t) => {
        current = t;
        onText(t);
        if (live.current) onListen?.({ text: t, level: null });
      },
      onVolume: (l) => {
        if (live.current) onListen?.({ text: current, level: l });
      },
      onEnd: done,
      onError: (kind) => {
        done();
        onError?.(kind);
      },
    });
  };

  return (
    <PressableScale
      testID="mate-mic"
      accessibilityRole="button"
      accessibilityLabel={listening ? vi.mate.micStop : vi.mate.mic}
      accessibilityState={{ selected: listening }}
      onPress={() => void toggle()}
      style={[styles.btn, listening && { backgroundColor: brand.mateFace }]}
    >
      {listening ? null : <GradientFill id="mateMic" />}
      <Svg
        width={22}
        height={22}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        strokeLinecap="round"
      >
        <Rect x="9" y="3" width="6" height="11" rx="3" />
        <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </Svg>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: { width: 48, height: 48, borderRadius: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
