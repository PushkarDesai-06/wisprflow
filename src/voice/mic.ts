type FrameHandler = (pcm: ArrayBuffer, level: number) => void;

let context: AudioContext | null = null;
let stream: MediaStream | null = null;
let source: MediaStreamAudioSourceNode | null = null;
let capture: AudioWorkletNode | null = null;
let warming: Promise<void> | null = null;
let onFrame: FrameHandler | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

const IDLE_RELEASE_MS = 2 * 60 * 1000;

export function micSupported() {
  return typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof AudioWorkletNode !== "undefined";
}

export function micUnavailableReason() {
  if (typeof window === "undefined") return null;
  if (!window.isSecureContext) return "Voice needs HTTPS";
  if (!micSupported()) return "Browser can't record";
  return null;
}

function scheduleIdleRelease() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(releaseMic, IDLE_RELEASE_MS);
}

export function micIsLive() {
  return stream?.getAudioTracks()[0]?.readyState === "live" && Boolean(capture);
}

export function warmMic() {
  if (micIsLive() && context?.state === "running") {
    scheduleIdleRelease();
    return Promise.resolve();
  }
  warming ??= (async () => {
    try {
      if (!context || context.state === "closed") context = new AudioContext({ latencyHint: "interactive" });
      if (context.state === "suspended") await context.resume();
      if (!stream || stream.getAudioTracks()[0]?.readyState !== "live") {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true },
        });
      }
      if (!capture) {
        await context.audioWorklet.addModule("/pcm-capture.worklet.js");
        capture = new AudioWorkletNode(context, "pcm-capture");
        capture.port.onmessage = (event) => {
          if (event.data?.type === "frame") onFrame?.(event.data.pcm, event.data.level ?? 0);
        };
        const mute = context.createGain();
        mute.gain.value = 0;
        capture.connect(mute).connect(context.destination);
      }
      source?.disconnect();
      source = context.createMediaStreamSource(stream);
      source.connect(capture);
      scheduleIdleRelease();
    } finally {
      warming = null;
    }
  })();
  return warming;
}

export function micDiagnostics() {
  const track = stream?.getAudioTracks()[0];
  return {
    context: context?.state ?? "none",
    sampleRate: context?.sampleRate ?? 0,
    track: track?.readyState ?? "none",
    muted: track?.muted ?? null,
    enabled: track?.enabled ?? null,
    label: track?.label ?? "",
    worklet: Boolean(capture),
    userAgent: navigator.userAgent,
  };
}

export function startCapture(handler: FrameHandler) {
  onFrame = handler;
  capture?.port.postMessage({ capturing: true });
  scheduleIdleRelease();
}

export function stopCapture(tailMs = 400) {
  return new Promise<void>((resolve) => {
    setTimeout(() => {
      capture?.port.postMessage({ capturing: false });
      setTimeout(() => {
        onFrame = null;
        resolve();
      }, 30);
    }, tailMs);
  });
}

export function releaseMic() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  capture?.port.postMessage({ capturing: false });
  source?.disconnect();
  source = null;
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = null;
}

export function vibrate(pattern: "tick" | "success" | "attention" | "error") {
  const patterns = { tick: [12], success: [35], attention: [70, 60, 70], error: [150, 80, 150] };
  try {
    navigator.vibrate?.(patterns[pattern]);
  } catch {
    // vibration unsupported
  }
}
