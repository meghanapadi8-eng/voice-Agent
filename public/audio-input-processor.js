class RythuInputProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sampleStep = sampleRate / 16000;
    this.phase = 0;
    this.levelSamples = 0;
    this.levelTotal = 0;
    this.speechActive = false;
    this.silenceBlocks = 0;
    this.pending = [];
  }

  process(inputs, outputs) {
    outputs[0]?.[0]?.fill(0);
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    const pcm = [];
    for (let index = 0; index < channel.length; index += 1) {
      const sample = channel[index];
      this.levelTotal += sample * sample;
      this.levelSamples += 1;
      if (this.phase <= 0) {
        pcm.push(Math.max(-32768, Math.min(32767, Math.round(sample * (sample < 0 ? 32768 : 32767)))));
        this.phase += this.sampleStep;
      }
      this.phase -= 1;
    }

    this.pending.push(...pcm);
    if (this.pending.length >= 640) {
      const output = new Int16Array(this.pending.splice(0, 640));
      this.port.postMessage({ type: "pcm", buffer: output.buffer }, [output.buffer]);
    }

    if (this.levelSamples >= 2048) {
      const rms = Math.sqrt(this.levelTotal / this.levelSamples);
      const nowSpeaking = rms > 0.035;
      if (nowSpeaking) {
        this.silenceBlocks = 0;
        if (!this.speechActive) this.port.postMessage({ type: "speech-start" });
        this.speechActive = true;
      } else if (this.speechActive) {
        this.silenceBlocks += 1;
        if (this.silenceBlocks >= 5) {
          this.speechActive = false;
          this.port.postMessage({ type: "speech-end" });
        }
      }
      this.levelSamples = 0;
      this.levelTotal = 0;
    }
    return true;
  }
}

registerProcessor("rythu-input-processor", RythuInputProcessor);
