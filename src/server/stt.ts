import WebSocket from "ws";
import { config } from "./config";

export type StreamCallbacks = {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: Error) => void;
};

export interface SttStream {
  sendAudio(pcm: Buffer): void;
  finish(): void;
  abort(): void;
}

export interface SttProvider {
  name: string;
  openStream(keyterms: string[], callbacks: StreamCallbacks): Promise<SttStream>;
  transcribeBatch(pcm: Buffer, keyterms: string[]): Promise<string>;
  warm(): void;
}

const SAMPLE_RATE = 16000;
const CHUNK_BYTES = 3200;

export function pcmToWav(pcm: Buffer, sampleRate = SAMPLE_RATE) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

type SarvamMessage = {
  event?: string;
  text?: string;
  code?: string;
  message?: string;
  is_fatal?: boolean;
};

class SarvamConnection {
  ws: WebSocket;
  openedAt = Date.now();
  ready: Promise<void>;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private listener: ((message: SarvamMessage) => void) | null = null;
  private closeListener: ((reason: string) => void) | null = null;
  closed = false;

  constructor(url: string, apiKey: string) {
    this.ws = new WebSocket(url, { headers: { "Api-Subscription-Key": apiKey } });
    this.ready = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Sarvam socket connect timeout")), 6000);
      this.ws.once("open", () => {
        clearTimeout(timeout);
        resolve();
      });
      this.ws.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
    this.ready.catch(() => undefined);
    this.ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString()) as SarvamMessage;
        this.listener?.(message);
      } catch {
        // ignore non JSON frames
      }
    });
    this.ws.on("close", (code, reason) => {
      this.closed = true;
      this.stopPing();
      this.closeListener?.(`closed ${code} ${reason.toString()}`);
    });
    this.ws.on("error", () => undefined);
    this.pingTimer = setInterval(() => this.send({ event: "ping" }), 20000);
  }

  attach(listener: (message: SarvamMessage) => void, onClose: (reason: string) => void) {
    this.listener = listener;
    this.closeListener = onClose;
  }

  send(payload: object) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  close(graceful = false) {
    this.stopPing();
    if (this.closed) return;
    try {
      if (graceful && this.ws.readyState === WebSocket.OPEN) {
        this.send({ event: "end" });
        setTimeout(() => this.ws.terminate(), 3000);
      } else this.ws.terminate();
    } catch {
      // already closed
    }
  }
}

export class SarvamStt implements SttProvider {
  name = "sarvam";
  private spare: SarvamConnection | null = null;
  private recycleTimer: ReturnType<typeof setInterval> | null = null;
  private defaultKeyterms: string[] = [];

  constructor(private apiKey: string) {}

  setDefaultKeyterms(keyterms: string[]) {
    this.defaultKeyterms = keyterms.slice(0, 30);
  }

  private url(keyterms: string[]) {
    const params = new URLSearchParams({
      language_code: process.env.SARVAM_STT_LANGUAGE || "auto",
      model: config.sttModel,
      mode: config.sttMode,
      stream_type: "fast",
      endpointing: "manual",
      encoding: "linear16",
      sample_rate: String(SAMPLE_RATE),
    });
    if (keyterms.length) params.set("keyterms", JSON.stringify(keyterms.slice(0, 30)));
    return `wss://api.sarvam.ai/speech-to-text-realtime/ws?${params.toString()}`;
  }

  warm() {
    if (this.spare && !this.spare.closed && Date.now() - this.spare.openedAt < 4 * 60 * 1000) return;
    this.spare?.close();
    const connection = new SarvamConnection(this.url(this.defaultKeyterms), this.apiKey);
    connection.attach(
      () => undefined,
      () => {
        if (this.spare === connection) this.spare = null;
      },
    );
    connection.ready.catch((error) => {
      console.warn("[stt] spare socket failed:", error instanceof Error ? error.message : error);
      if (this.spare === connection) this.spare = null;
    });
    this.spare = connection;
    if (!this.recycleTimer) {
      this.recycleTimer = setInterval(() => this.warm(), 30000);
      this.recycleTimer.unref?.();
    }
  }

  private takeConnection(keyterms: string[]) {
    const spare = this.spare;
    this.spare = null;
    if (spare && !spare.closed) {
      setTimeout(() => this.warm(), 50);
      return { connection: spare, fromSpare: true };
    }
    setTimeout(() => this.warm(), 50);
    return { connection: new SarvamConnection(this.url(keyterms), this.apiKey), fromSpare: false };
  }

  async openStream(keyterms: string[], callbacks: StreamCallbacks): Promise<SttStream> {
    const { connection, fromSpare } = this.takeConnection(keyterms);
    let finished = false;
    let delivered = false;
    const finals: string[] = [];
    let pending = Buffer.alloc(0);
    connection.attach(
      (message) => {
        if (message.event === "transcript.partial" && message.text) callbacks.onPartial([...finals, message.text].join(" "));
        else if (message.event === "transcript.final") {
          if (message.text) finals.push(message.text);
          if (finished && !delivered) {
            delivered = true;
            callbacks.onFinal(finals.join(" ").trim());
            connection.close(true);
          } else if (message.text) callbacks.onPartial(finals.join(" "));
        } else if (message.event === "error" && message.is_fatal) {
          callbacks.onError(new Error(`${message.code}: ${message.message}`));
        }
      },
      (reason) => {
        if (!delivered) callbacks.onError(new Error(`Sarvam stream ${reason}`));
      },
    );
    await connection.ready;
    if (fromSpare && keyterms.length) connection.send({ event: "config.update", keyterms: keyterms.slice(0, 30) });
    connection.send({ event: "speech_start" });
    const flushChunk = (force: boolean) => {
      while (pending.length >= CHUNK_BYTES || (force && pending.length > 0)) {
        const chunk = pending.subarray(0, CHUNK_BYTES);
        pending = pending.subarray(chunk.length);
        connection.send({ event: "audio_input", audio: chunk.toString("base64") });
      }
    };
    return {
      sendAudio(pcm) {
        if (finished) return;
        pending = Buffer.concat([pending, pcm]);
        flushChunk(false);
      },
      finish() {
        if (finished) return;
        flushChunk(true);
        finished = true;
        connection.send({ event: "speech_end" });
        connection.send({ event: "flush" });
      },
      abort() {
        finished = true;
        delivered = true;
        connection.close();
      },
    };
  }

  async transcribeBatch(pcm: Buffer, keyterms: string[]) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(pcmToWav(pcm))], { type: "audio/wav" }), "utterance.wav");
    form.append("model", config.sttModel);
    form.append("mode", config.sttMode);
    form.append("language_code", "unknown");
    if (keyterms.length) form.append("keyterms", JSON.stringify(keyterms.slice(0, 30)));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("https://api.sarvam.ai/speech-to-text", {
        method: "POST",
        headers: { "api-subscription-key": this.apiKey },
        body: form,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Sarvam batch STT ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const body = (await response.json()) as { transcript?: string };
      return (body.transcript ?? "").trim();
    } finally {
      clearTimeout(timer);
    }
  }
}

class MockStt implements SttProvider {
  name = "mock";
  private index = 0;

  private nextScript() {
    const scripts = (process.env.MOCK_STT_SCRIPT ?? "add two paneer butter masala and one naan").split("|");
    const text = scripts[this.index % scripts.length];
    this.index++;
    return text;
  }

  warm() {}

  async openStream(_keyterms: string[], callbacks: StreamCallbacks): Promise<SttStream> {
    const text = this.nextScript();
    const words = text.split(" ");
    let shown = 0;
    let finished = false;
    let bytes = 0;
    const failMode = process.env.MOCK_STT_FAIL;
    return {
      sendAudio(pcm) {
        if (finished) return;
        bytes += pcm.length;
        const target = Math.min(words.length, Math.floor(bytes / 6400));
        if (failMode === "stream" && target >= 2) {
          finished = true;
          callbacks.onError(new Error("mock stream dropped"));
          return;
        }
        if (target > shown) {
          shown = target;
          callbacks.onPartial(words.slice(0, shown).join(" "));
        }
      },
      finish() {
        if (finished) return;
        finished = true;
        setTimeout(() => callbacks.onFinal(text), 150);
      },
      abort() {
        finished = true;
      },
    };
  }

  async transcribeBatch() {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return process.env.MOCK_STT_BATCH_TEXT ?? (process.env.MOCK_STT_SCRIPT ?? "add two paneer butter masala and one naan").split("|")[0];
  }
}

const globalForStt = globalThis as unknown as { __orderitStt?: SttProvider | null };

export function getStt(): SttProvider | null {
  if (globalForStt.__orderitStt !== undefined) return globalForStt.__orderitStt;
  let provider: SttProvider | null = null;
  if (config.sttProvider === "mock") provider = new MockStt();
  else if (config.sttProvider === "sarvam" && config.sarvamApiKey) provider = new SarvamStt(config.sarvamApiKey);
  globalForStt.__orderitStt = provider;
  return provider;
}
