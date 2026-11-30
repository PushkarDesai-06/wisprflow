const TARGET_RATE = 16000;
const FRAME_SAMPLES = 320;

class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capturing = false;
    this.ratio = sampleRate / TARGET_RATE;
    this.position = 0;
    this.frame = new Int16Array(FRAME_SAMPLES);
    this.frameIndex = 0;
    this.levelSum = 0;
    this.levelCount = 0;
    this.port.onmessage = (event) => {
      if (typeof event.data?.capturing === "boolean") {
        this.capturing = event.data.capturing;
        if (!this.capturing) this.flush();
      }
    };
  }

  flush() {
    if (this.frameIndex > 0) {
      const partial = this.frame.slice(0, this.frameIndex);
      this.port.postMessage({ type: "frame", pcm: partial.buffer }, [partial.buffer]);
      this.frameIndex = 0;
    }
  }

  push(sample) {
    const clamped = Math.max(-1, Math.min(1, sample));
    this.frame[this.frameIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    this.levelSum += clamped * clamped;
    this.levelCount++;
    if (this.frameIndex === FRAME_SAMPLES) {
      const out = this.frame;
      this.frame = new Int16Array(FRAME_SAMPLES);
      this.frameIndex = 0;
      const level = Math.sqrt(this.levelSum / Math.max(1, this.levelCount));
      this.levelSum = 0;
      this.levelCount = 0;
      this.port.postMessage({ type: "frame", pcm: out.buffer, level }, [out.buffer]);
    }
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || !this.capturing) return true;
    if (this.ratio === 1) {
      for (let i = 0; i < channel.length; i++) this.push(channel[i]);
      return true;
    }
    while (this.position < channel.length) {
      const start = Math.floor(this.position);
      const end = Math.min(channel.length, Math.floor(this.position + this.ratio));
      let sum = 0;
      for (let i = start; i < end; i++) sum += channel[i];
      this.push(end > start ? sum / (end - start) : channel[start] ?? 0);
      this.position += this.ratio;
    }
    this.position -= channel.length;
    return true;
  }
}

registerProcessor("pcm-capture", PcmCapture);
