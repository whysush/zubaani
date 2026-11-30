// Hands the microphone's sound to the app in small pieces.
const BLOCK = 128;
const SILENCE = new Float32Array(BLOCK);
registerProcessor('zubaani-recorder', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process([input]) {
    // A browser may leave out the sound while it is silent. Keep the silence: without
    // it, words run into each other and a short "haan" is not recognised.
    for (const v of input?.[0] ?? SILENCE) {
      this.buf[this.n++] = v;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});
