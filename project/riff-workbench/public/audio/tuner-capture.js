/* Capture only. DSP runs in a dedicated Worker, never in this audio rendering thread. */
class RiffTunerCapture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.configure(options.processorOptions)
    this.port.onmessage = ({ data }) => {
      if (data.type === 'configure') this.configure(data)
      if (data.type === 'ready') this.ready = true
      if (data.type === 'stop') this.stopped = true
    }
  }
  configure({ windowSize, hopSize, generation }) {
    this.ring = new Float32Array(windowSize)
    this.index = 0; this.filled = 0; this.sinceFrame = 0
    this.hopSize = hopSize; this.ready = true; this.dropped = 0; this.generation = generation
  }
  process(inputs, outputs) {
    // The microphone is never monitored. Every output sample is explicitly zero.
    for (const output of outputs) for (const channel of output) channel.fill(0)
    if (this.stopped) return false
    const channels = inputs[0]
    if (!channels?.length) return true
    for (let i = 0; i < channels[0].length; i++) {
      let sample = 0
      for (const channel of channels) sample += channel[i]
      this.ring[this.index] = sample / channels.length
      this.index = (this.index + 1) % this.ring.length
      this.filled = Math.min(this.ring.length, this.filled + 1)
      this.sinceFrame++
      if (this.filled === this.ring.length && this.sinceFrame >= this.hopSize) {
        this.sinceFrame = 0
        if (!this.ready) { this.dropped++; continue }
        const samples = new Float32Array(this.ring.length)
        samples.set(this.ring.subarray(this.index)); samples.set(this.ring.subarray(0, this.index), this.ring.length - this.index)
        this.port.postMessage({ samples, sampleRate, windowEnd: currentTime + (i + 1) / sampleRate, dropped: this.dropped, generation: this.generation }, [samples.buffer])
        this.ready = false
      }
    }
    return true
  }
}
registerProcessor('riff-tuner-capture', RiffTunerCapture)
