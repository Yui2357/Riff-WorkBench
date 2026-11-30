import { afterEach, expect, it, vi } from 'vitest'
import { signal } from './tunerSignals'
import { analysisConfig } from '../src/tuner/dsp'
import type { AnalysisRequest, AnalysisResponse } from '../src/tuner/protocol'
import { midiFrequency } from '../src/tuner/music'
afterEach(()=>vi.unstubAllGlobals())
it('runs the production Worker handler and resets phase on target revision/generation without replacing the worker', async()=>{
  vi.resetModules()
  const scope={onmessage:null as ((event:{data:AnalysisRequest})=>void)|null,postMessage:vi.fn<(r:AnalysisResponse)=>void>()}
  vi.stubGlobal('self',scope)
  await import('../src/tuner/pitch.worker')
  const send=(i:number, revision=1, midi=45, mode:'standard'|'precise'='standard',generation=1)=>{
    const sr=48000,c=analysisConfig(sr,mode),end=.4+i*.05,hz=midiFrequency(midi)*2**(5/1200)
    scope.onmessage!({data:{generation,targetRevision:revision,target:{key:`string-${midi}`,midi},mode,sampleRate:sr,windowEnd:end,dropped:0,samples:signal(hz,sr,c.windowSize,{offset:Math.round(end*sr)-c.windowSize})}})
    return scope.postMessage.mock.calls.at(-1)![0]
  }
  send(0);send(1)
  const steady=send(2)
  expect(steady.measurement.phase?.status).toBe('tracking');expect(steady.measurement.phase?.deltaHz).toBeGreaterThan(0)
  expect(steady.measurement.targetMidi).toBe(45);expect(steady.targetRevision).toBe(1)
  const changed=send(3,2,50)
  expect(changed.measurement.phase?.status).not.toBe('tracking')
  send(4,2,50)
  expect(send(5,2,50).measurement.phase?.status).toBe('tracking')
  expect(send(6,2,50,'precise',2).measurement.phase?.status).not.toBe('tracking')
  send(7,2,50,'precise',2)
  expect(send(8,2,50,'precise',2).measurement.phase?.status).toBe('tracking')
})
