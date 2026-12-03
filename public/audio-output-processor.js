class RythuOutputProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.queuedSamples = 0;
    this.current = null;
    this.position = 0;
    this.started = false;
    this.ratio = 24000 / sampleRate;
    this.port.onmessage = ({ data }) => {
      if (data.type === "audio") {
        const samples = new Int16Array(data.buffer);
        this.queue.push(samples);
        this.queuedSamples += samples.length;
      } else if (data.type === "flush") {
        this.queue = [];
        this.queuedSamples = 0;
        this.current = null;
        this.position = 0;
        this.started = false;
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0]?.[0];
    if (!output) return true;
    output.fill(0);
    if (!this.started && this.queuedSamples >= 2400) this.started = true;
    if (!this.started) return true;

    for (let index = 0; index < output.length; index += 1) {
      if (!this.current || this.position >= this.current.length) {
        this.current = this.queue.shift() ?? null;
        this.position = 0;
        if (!this.current) {
          this.started = false;
          this.port.postMessage({ type: "drained" });
          break;
        }
      }
      const offset = Math.floor(this.position);
      const next = Math.min(offset + 1, this.current.length - 1);
      const fraction = this.position - offset;
      const sample = this.current[offset] * (1 - fraction) + this.current[next] * fraction;
      output[index] = sample / 32768;
      this.position += this.ratio;
      this.queuedSamples = Math.max(0, this.queuedSamples - this.ratio);
    }
    return true;
  }
}

registerProcessor("rythu-output-processor", RythuOutputProcessor);
