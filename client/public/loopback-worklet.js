// Toca no AudioContext os blocos de áudio do sistema que o app Tauri captura (veja lib/desktop/loopback.ts).
// Recebe PCM f32 intercalado e o entrega ao áudio em tempo real, com uma fila curta (descarta o excesso para não acumular atraso).
class LoopbackProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channels = Math.max(1, (options.processorOptions && options.processorOptions.channels) | 0);
    this.queue = [];
    this.queued = 0; // quadros na fila
    this.offset = 0; // quadros já consumidos do primeiro bloco
    this.maxFrames = sampleRate * 0.5;
    this.port.onmessage = (event) => {
      const chunk = event.data;
      if (!(chunk instanceof Float32Array) || chunk.length < this.channels) return;
      this.queue.push(chunk);
      this.queued += Math.floor(chunk.length / this.channels);
      while (this.queued > this.maxFrames && this.queue.length > 1) {
        const dropped = this.queue.shift();
        this.queued -= Math.floor(dropped.length / this.channels) - this.offset;
        this.offset = 0;
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    const left = output[0];
    const right = output[1] || output[0];
    const channels = this.channels;
    for (let i = 0; i < left.length; i++) {
      const chunk = this.queue[0];
      if (!chunk) {
        left[i] = 0;
        right[i] = 0;
        continue;
      }
      const base = this.offset * channels;
      left[i] = chunk[base];
      right[i] = channels > 1 ? chunk[base + 1] : chunk[base];
      this.offset++;
      this.queued--;
      if ((this.offset + 1) * channels > chunk.length) {
        this.queue.shift();
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("sirius-loopback", LoopbackProcessor);
