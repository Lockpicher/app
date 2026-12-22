// Runs in the audio rendering thread. Emit mono little-endian PCM16 at the
// context's 16 kHz sample rate. The output remains silent.
class DictationProcessor extends AudioWorkletProcessor {
  buffer = new ArrayBuffer(3200);
  pcm = new DataView(this.buffer);
  count = 0;
  stopped = false;

  constructor() {
    super();
    this.port.onmessage = event => {
      if (event.data !== 'flush') return;
      this.stopped = true;
      this.emit();
      this.port.postMessage(null);
    };
  }

  emit() {
    if (!this.count) return;
    const chunk = this.buffer.slice(0, this.count * 2);
    this.port.postMessage(chunk, [chunk]);
    this.count = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      const value = Math.max(-1, Math.min(1, sample));
      this.pcm.setInt16(this.count++ * 2, value < 0 ? value * 32768 : value * 32767, true);
      if (this.count === this.buffer.byteLength / 2) this.emit();
    }
    return true;
  }
}

registerProcessor('konnect-dictation-pcm', DictationProcessor);
