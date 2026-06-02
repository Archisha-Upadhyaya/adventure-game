"use client";

import { useState, useRef, useEffect, useCallback } from "react";

export function useVoiceNarrator() {
  const [enabled, setEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const queueRef = useRef<string[]>([]);
  const isSpeakingRef = useRef(false);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    function pickVoice() {
      const voices = speechSynthesis.getVoices();
      if (voices.length === 0) return;

      // Priority: Google EN > Microsoft EN > Samantha/Daniel > any EN
      const preferred = voices.find(
        (v) => v.name.includes("Google") && v.lang.startsWith("en")
      );
      const ms = voices.find(
        (v) => v.name.includes("Microsoft") && v.lang.startsWith("en")
      );
      const mac = voices.find(
        (v) =>
          (v.name.includes("Samantha") || v.name.includes("Daniel")) &&
          v.lang.startsWith("en")
      );
      const anyEn = voices.find((v) => v.lang.startsWith("en"));

      voiceRef.current = preferred || ms || mac || anyEn || voices[0] || null;
    }

    pickVoice();
    speechSynthesis.addEventListener("voiceschanged", pickVoice);
    return () => speechSynthesis.removeEventListener("voiceschanged", pickVoice);
  }, []);

  const processQueue = useCallback(() => {
    if (isSpeakingRef.current || queueRef.current.length === 0) return;

    const text = queueRef.current.shift()!;
    const utterance = new SpeechSynthesisUtterance(text);

    if (voiceRef.current) utterance.voice = voiceRef.current;
    utterance.rate = 1.0;
    utterance.pitch = 0.9;
    utterance.volume = 1.0;

    utterance.onstart = () => {
      isSpeakingRef.current = true;
      setSpeaking(true);
    };
    utterance.onend = () => {
      isSpeakingRef.current = false;
      setSpeaking(false);
      processQueue();
    };
    utterance.onerror = () => {
      isSpeakingRef.current = false;
      setSpeaking(false);
      processQueue();
    };

    speechSynthesis.speak(utterance);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!enabled || !text.trim()) return;
      queueRef.current.push(text);
      processQueue();
    },
    [enabled, processQueue]
  );

  // Stop speaking when disabled
  useEffect(() => {
    if (!enabled) {
      speechSynthesis.cancel();
      queueRef.current = [];
      isSpeakingRef.current = false;
      setSpeaking(false);
    }
  }, [enabled]);

  return { speak, enabled, setEnabled, speaking };
}
