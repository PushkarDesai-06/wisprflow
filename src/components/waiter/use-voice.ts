"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CommandResult } from "@/lib/types";
import { micDiagnostics, releaseMic, startCapture, stopCapture, vibrate, warmMic } from "@/voice/mic";
import { SttClient, type SttEvent } from "@/voice/stt-client";

export type VoicePhase = "idle" | "listening" | "finishing" | "processing";

type Options = {
  orderId: number | null;
  enabled: boolean;
  onResult: (result: CommandResult, meta: { transcript: string; source: string; sttMs: number; totalMs: number }) => void;
  onError: (message: string) => void;
  onStatus?: (message: string) => void;
};

const LATCH_THRESHOLD_MS = 250;
const MAX_LISTEN_MS = 25000;
const PROCESSING_TIMEOUT_MS = 20000;

export function useVoice({ orderId, enabled, onResult, onError, onStatus }: Options) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [partial, setPartial] = useState("");
  const [heard, setHeard] = useState<{ text: string; source: string } | null>(null);
  const [latched, setLatched] = useState(false);
  const [socketOpen, setSocketOpen] = useState(false);
  const levelRef = useRef<HTMLSpanElement | null>(null);
  const client = useRef<SttClient | null>(null);
  const session = useRef<string | null>(null);
  const pressedAt = useRef(0);
  const frameCount = useRef(0);
  const phaseRef = useRef<VoicePhase>("idle");
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSource = useRef("stream");
  const callbacks = useRef({ onResult, onError, onStatus });
  callbacks.current = { onResult, onError, onStatus };

  const setPhaseBoth = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const reset = useCallback(() => {
    if (maxTimer.current) clearTimeout(maxTimer.current);
    if (processingTimer.current) clearTimeout(processingTimer.current);
    session.current = null;
    setLatched(false);
    setPhaseBoth("idle");
    if (levelRef.current) levelRef.current.style.transform = "scale(1)";
  }, [setPhaseBoth]);

  useEffect(() => {
    if (!enabled) return;
    const instance = new SttClient();
    client.current = instance;
    const off = instance.on((event: SttEvent) => {
      if (event.type === "socket") {
        setSocketOpen(event.open);
        return;
      }
      if (event.type === "hello") return;
      if ("sessionId" in event && event.sessionId && event.sessionId !== session.current) return;
      switch (event.type) {
        case "partial":
          setPartial(event.text);
          break;
        case "final":
          lastSource.current = event.source;
          setHeard({ text: event.text, source: event.source });
          setPartial("");
          break;
        case "status":
          callbacks.current.onStatus?.(event.message);
          break;
        case "result":
          instance.finish(event.sessionId);
          reset();
          callbacks.current.onResult(event.result, {
            transcript: event.result.transcript,
            source: lastSource.current,
            sttMs: event.sttMs,
            totalMs: event.totalMs,
          });
          break;
        case "error":
          if (event.sessionId) instance.finish(event.sessionId);
          reset();
          setPartial("");
          vibrate("attention");
          callbacks.current.onError(event.message);
          break;
      }
    });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        instance.cancel();
        reset();
        releaseMic();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVisibility);
      instance.dispose();
      client.current = null;
    };
  }, [enabled, reset]);

  useEffect(() => () => releaseMic(), []);

  const finish = useCallback(async () => {
    if (phaseRef.current !== "listening") return;
    if (maxTimer.current) clearTimeout(maxTimer.current);
    setPhaseBoth("finishing");
    await stopCapture(400);
    client.current?.diag({ ...micDiagnostics(), frames: frameCount.current, heldMs: Math.round(performance.now() - pressedAt.current) });
    client.current?.stop();
    setPhaseBoth("processing");
    processingTimer.current = setTimeout(() => {
      if (phaseRef.current === "processing") {
        client.current?.cancel();
        reset();
        callbacks.current.onError("Speech service is not responding. Type the order or try again.");
      }
    }, PROCESSING_TIMEOUT_MS);
  }, [reset, setPhaseBoth]);

  const press = useCallback(async () => {
    if (!enabled || !orderId || !client.current) return;
    if (phaseRef.current === "listening") {
      if (latched) void finish();
      return;
    }
    if (phaseRef.current !== "idle") return;
    pressedAt.current = performance.now();
    vibrate("tick");
    setPartial("");
    setHeard(null);
    setPhaseBoth("listening");
    session.current = client.current.start(orderId);
    frameCount.current = 0;
    const handleFrame = (pcm: ArrayBuffer, level: number) => {
      client.current?.audio(pcm);
      frameCount.current += 1;
      if (levelRef.current && frameCount.current % 2 === 0) levelRef.current.style.transform = `scale(${1 + Math.min(0.6, level * 6)})`;
    };
    try {
      await warmMic();
      if (!isCapturePhase(phaseRef.current)) return;
      startCapture(handleFrame);
    } catch (error) {
      client.current.cancel();
      reset();
      vibrate("error");
      const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
      const detail = error instanceof Error ? ` (${error.name}: ${error.message})` : "";
      callbacks.current.onError(denied ? "Microphone access is blocked. Allow the mic or type the order." : `Could not start the microphone${detail}. Type the order instead.`);
      return;
    }
    maxTimer.current = setTimeout(() => void finish(), MAX_LISTEN_MS);
  }, [enabled, orderId, latched, finish, reset, setPhaseBoth]);

  const release = useCallback(() => {
    if (phaseRef.current !== "listening") return;
    const held = performance.now() - pressedAt.current;
    if (held < LATCH_THRESHOLD_MS && !latched) {
      setLatched(true);
      return;
    }
    void finish();
  }, [latched, finish]);

  const cancel = useCallback(() => {
    if (phaseRef.current === "idle") return;
    void stopCapture(0);
    client.current?.cancel();
    reset();
    setPartial("");
  }, [reset]);

  return { phase, partial, heard, latched, socketOpen, levelRef, press, release, cancel };
}

function isCapturePhase(phase: VoicePhase) {
  return phase === "listening" || phase === "finishing";
}
