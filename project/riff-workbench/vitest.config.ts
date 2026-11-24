import { defineConfig } from 'vitest/config'

// Accuracy suites are CPU-bound. Run files sequentially so the two full DSP
// evaluations do not contend for the same core or distort each other's timings.
export default defineConfig({ test: { fileParallelism: false } })
