// Hands the microphone's sound to the app in small pieces.
registerProcessor('zubaani-recorder', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const ch = input[0];
    if (ch) {
      for (const v of ch) {
        this.buf[this.n++] = v;
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
      }
    }
    return true;
  }
});
