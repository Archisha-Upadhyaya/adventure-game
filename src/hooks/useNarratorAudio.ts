"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Plays narration as real AI-generated audio.
 *
 * Each line is sent to /api/tts (visible in the Network tab), which returns WAV
 * audio from Gemini TTS. We play it through an <audio> element. While anything is
 * being fetched or played, `narrating` is true so the game can block new moves
 * until the narrator has finished speaking.
 *
 * If the TTS request fails (e.g. offline), we fall back to the browser's built-in
 * speech synthesis so the player still hears something.
 */
export function useNarratorAudio() {
  const [enabled, setEnabled] = useState(true);
  const [narrating, setNarrating] = useState(false);

  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const enabledRef = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unlockedRef = useRef(false);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Browsers block audio until the user interacts. Unlock on first gesture.
  useEffect(() => {
    const unlock = () => {
      unlockedRef.current = true;
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const stopAll = useCallback(() => {
    queueRef.current = [];
    busyRef.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* no-op */
    }
    setNarrating(false);
  }, []);

  const speakFallback = useCallback((text: string): Promise<void> => {
    return new Promise((resolve) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.95;
        u.pitch = 0.9;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        window.speechSynthesis.speak(u);
      } catch {
        resolve();
      }
    });
  }, []);

  const playOne = useCallback(
    async (text: string): Promise<void> => {
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (!res.ok) throw new Error("tts failed");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        await new Promise<void>((resolve) => {
          const audio = new Audio(url);
          audioRef.current = audio;
          const done = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          audio.onended = done;
          audio.onerror = done;
          audio.play().catch(() => {
            // Autoplay blocked — fall back to speech synthesis.
            URL.revokeObjectURL(url);
            speakFallback(text).then(resolve);
          });
        });
      } catch {
        await speakFallback(text);
      }
    },
    [speakFallback]
  );

  const processQueue = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setNarrating(true);
    while (queueRef.current.length > 0 && enabledRef.current) {
      const text = queueRef.current.shift()!;
      await playOne(text);
    }
    busyRef.current = false;
    setNarrating(false);
  }, [playOne]);

  const speak = useCallback(
    (text: string) => {
      if (!enabledRef.current || !text?.trim()) return;
      queueRef.current.push(text.trim());
      void processQueue();
    },
    [processQueue]
  );

  return { speak, enabled, setEnabled, narrating, stopAll };
}
