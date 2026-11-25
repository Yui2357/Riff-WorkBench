import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { analysisConfig, estimatePitch } from '../src/tuner/dsp'
import { centsBetween, midiFrequency } from '../src/tuner/music'
import { PitchTracker } from '../src/tuner/tracker'
import { StrobeTracker, strobeScale } from '../src/tuner/strobe'

const profiles = [
  { name:'harmonic', amplitudes:[.25,.12,.06], inharmonicity:0, decay:0, hum:0, noise:0 },
  { name:'decay', amplitudes:[.25,.12,.06], inharmonicity:0, decay:2, hum:0, noise:.002 },
  { name:'inharmonic-B0.0001', amplitudes:[.12,.24,.12,.06], inharmonicity:.0001, decay:0, hum:0, noise:0 },
  { name:'inharmonic-B0.0004-decay', amplitudes:[.12,.24,.12,.06], inharmonicity:.0004, decay:1.4, hum:0, noise:.003 },
  { name:'strong-second', amplitudes:[.04,.36,.12], inharmonicity:0, decay:0, hum:0, noise:0 },
  { name:'missing-fundamental', amplitudes:[0,.3,.18,.1], inharmonicity:0, decay:0, hum:0, noise:0 },
  { name:'hum50', amplitudes:[.2,.1,.04], inharmonicity:0, decay:0, hum:50, noise:.005 },
  { name:'hum60', amplitudes:[.2,.1,.04], inharmonicity:0, decay:0, hum:60, noise:.005 },
  { name:'noise', amplitudes:[.2,.12,.05], inharmonicity:0, decay:0, hum:0, noise:.12 },
]
function makeSignal(hz:number, sr:number, n:number, end:number, p:typeof profiles[number]) {
  let seed = 13579
  return Float32Array.from({length:n}, (_,i) => {
    const t = (Math.round(end*sr)-n+i)/sr
    let value=0
    p.amplitudes.forEach((a,k) => {
      const h=k+1, partial=hz*h*Math.sqrt((1+p.inharmonicity*h*h)/(1+p.inharmonicity))
      value += a*Math.exp(-p.decay*(1+k*.15)*t)*Math.sin(2*Math.PI*partial*t+.43*h)
    })
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return value+(p.hum?.06*Math.sin(2*Math.PI*p.hum*t):0)+p.noise*(seed/2147483648-1)
  })
}
function percentile(a:number[], p:number) { const s=[...a].sort((x,y)=>x-y); return s.length ? s[Math.floor((s.length-1)*p)] : null }
it('evaluates real shared DSP + tracker + I/Q on inharmonicity, decay, hum and micro-detuning', () => {
  const rows:Record<string,string|number|null>[]=[]
  const latencies:Record<string,string|number|null>[]=[]
  for (const mode of ['standard','precise'] as const) for (const sr of [44100,48000]) for (const midi of [36,40,64]) for (const profile of profiles) for (const cents of [-1,1]) {
    const c=analysisConfig(sr,mode), target=midiFrequency(midi), hz=target*2**(cents/1200), pt=new PitchTracker(), st=new StrobeTracker()
    let first:number|null=null
    for(let i=0;i<14;i++) {
      const end=(c.windowSize+i*c.hopSize)/sr, samples=makeSignal(hz,sr,c.windowSize,end,profile), start=performance.now()
      const pitch=pt.process(estimatePitch(samples,sr,mode),mode,end-c.windowSize/sr/2,end,0)
      const phase=st.process(samples,sr,pitch,end,target,'fixed'), processingMs=performance.now()-start
      if(phase.status==='tracking' && first===null) first=end*1000
      rows.push({mode,sampleRate:sr,midi,profile:profile.name,inputCents:cents,inputHz:hz,targetHz:target,windowEnd:end,acquiredAt:phase.acquiredAt,frequency:pitch.frequency,pitchErrorCents:pitch.frequency?centsBetween(pitch.frequency,hz):null,status:phase.status,reason:phase.reason,harmonic:phase.harmonic,deltaHz:phase.deltaHz,phaseErrorCents:phase.deltaHz===null?null:centsBetween(target+phase.deltaHz,hz),cycles:phase.cycles,epoch:phase.epoch,visualScale:strobeScale(target),visualCycles:phase.status==='tracking'?phase.cycles*strobeScale(target):null,visualCyclesPerSecond:phase.deltaHz===null?null:phase.deltaHz*strobeScale(target),processingMs})
    }
    latencies.push({mode,sampleRate:sr,midi,profile:profile.name,cents,firstPhaseTrackingMs:first})
  }
  const summaries = ['standard','precise'].flatMap(mode=>profiles.map(p=>{
    const r=rows.filter(x=>x.mode===mode && x.profile===p.name), tracked=r.filter(x=>x.status==='tracking'), errors=tracked.map(x=>x.phaseErrorCents as number), pitchErrors=r.flatMap(x=>x.pitchErrorCents===null?[]:[x.pitchErrorCents as number]), abs=errors.map(Math.abs), median=percentile(errors,.5)
    return {mode,profile:p.name,frames:r.length,tracking:tracked.length,uncertain:r.filter(x=>x.status==='uncertain').length,notTracked:r.length-tracked.length,medianPhaseErrorCents:median,p95AbsPhaseErrorCents:percentile(abs,.95),maxAbsPhaseErrorCents:abs.length?Math.max(...abs):null,phaseMAD:percentile(errors.map(e=>Math.abs(e-(median??0))),.5),phaseOutliersOver1Cent:abs.filter(e=>e>1).length,phaseOutliersOver5Cents:abs.filter(e=>e>5).length,wrongDirection:tracked.filter(x=>Math.sign(x.deltaHz as number)!==Math.sign(x.inputCents as number)).length,pitchMedianAbsErrorCents:percentile(pitchErrors.map(Math.abs),.5),pitchP95AbsErrorCents:percentile(pitchErrors.map(Math.abs),.95),processingMedianMs:percentile(r.map(x=>x.processingMs as number),.5),processingP95Ms:percentile(r.map(x=>x.processingMs as number),.95)}
  }))
  for(const s of summaries.filter(s=>s.profile==='harmonic')) {
    expect(s.tracking/s.frames).toBeGreaterThan(.75)
    expect(s.p95AbsPhaseErrorCents).toBeLessThan(.5)
    expect(s.wrongDirection).toBe(0)
  }
  if(process.env.STROBE_EVALUATE==='1') {
    const output = process.env.STROBE_OUTPUT_DIR ?? 'qa/task-1-3b'
    mkdirSync(output,{recursive:true})
    writeFileSync(join(output,'strobe-evaluation.json'),JSON.stringify({generatedAt:new Date().toISOString(),node:process.version,scope:'Known floating-point PCM through production pitch estimator/tracker and PCM phase analysis; excludes physical microphone/OS/Worker transfer/UI latency',definitions:{frequency:'filtered pitch estimate, independent of phase result',deltaHz:'base frequency difference from actual PCM phase increments',cycles:'unwrapped base relative phase in turns; reset on epoch change',visualCycles:'cycles multiplied by fixed per-reference scale',latency:'sample-clock window fill + pitch and phase acquisition; excludes processing/transfer/display',inharmonicity:'partial h = h*f0*sqrt((1+B*h^2)/(1+B)); fundamental stays f0',uncertain:'excluded from tracking accuracy statistics, counted separately; not presented as a valid moving pattern'},summaries,latencies,rows},null,2))
    writeFileSync(join(output,'strobe-timeseries.csv'),[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).map(v=>v??'').join(','))].join('\n')+'\n')
  }
},120000)
