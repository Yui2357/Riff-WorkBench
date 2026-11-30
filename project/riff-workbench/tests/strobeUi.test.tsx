import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TunerDisplay } from '../src/tuner/TunerDisplay'
import { TunerPage } from '../src/pages/TunerPage'
import { defaultTunerSettings } from '../src/tuner/settings'
import { centsPosition } from '../src/tuner/music'
import type { StrobePhase } from '../src/tuner/strobe'

function phase(cents: number): StrobePhase { return { status: 'tracking', reason: 'tracking', cycles: 1, deltaHz: 110*(2**(cents/1200)-1), harmonic: 1, targetHz: 110, acquiredAt: 1, windowEnd: 1.04, epoch: 1 } }
function reading(cents: number) { return { frequency: 110*2**(cents/1200), targetFrequency: 110, midi: 45, cents, confidence: .99, acquiredAt: 1, phase: phase(cents), receivedAtMs: 1000, ageAtReceipt: 0 } }
describe('shared fine display and functional strobe presentation', () => {
  it.each([-80,-50,-20,0,20,50,80])('shares exactly the same fine square and number at %s cents', cents => {
    const html = renderToStaticMarkup(<TunerDisplay tunerType="strobe" reading={reading(cents)} fine waiting="待機" />)
    expect(html).toContain(`data-testid="fine-indicator" style="left:${centsPosition(cents)}%"`)
    const formatted = `${cents>0?'+':''}${cents.toFixed(1)}`
    expect(html).toContain(`${formatted}</div>`); expect(html).toContain(`${formatted} <small>cent</small>`)
    expect(html).toContain('strobe-pattern'); expect(html).not.toContain('needle-gauge')
    expect(html.includes('範囲外')).toBe(Math.abs(cents)>50)
  })
  it.each([-5,0,5])('states signed phase direction at %s cents', cents => {
    const html = renderToStaticMarkup(<TunerDisplay tunerType="strobe" reading={reading(cents)} fine={false} waiting="待機" />)
    expect(html).toContain(cents<0?'← 低い':cents>0?'高い →':'ほぼ静止')
    expect(html).not.toContain('fine-values')
  })
  it.each([false,true])('never claims motion/tuned/zero on silence fine=%s', fine => {
    const html = renderToStaticMarkup(<TunerDisplay tunerType="strobe" reading={null} fine={fine} waiting="単音を鳴らしてください" />)
    expect(html).toContain('音程未検出'); expect(html).toContain('単音を鳴らしてください')
    expect(html).not.toContain('ほぼ静止'); expect(html).not.toContain('fine-indicator'); expect(html).not.toContain('0.0')
  })
  it('shows uncertainty even with help off when phase disagrees with pitch', () => {
    const r = reading(0); r.phase = { ...r.phase, status: 'uncertain', reason: 'disagreement', deltaHz: null }
    const html = renderToStaticMarkup(<TunerDisplay tunerType="strobe" reading={r} fine waiting="待機" />)
    expect(html).toContain('位相と音程が不確かです'); expect(html).not.toContain('ほぼ静止')
  })
  it('rejects low confidence in both renderer and fine scale', () => {
    const html = renderToStaticMarkup(<TunerDisplay tunerType="strobe" reading={{...reading(0),confidence:.2}} fine waiting="音程を確定できません" />)
    expect(html).toContain('音程を確定できません'); expect(html).not.toContain('fine-indicator')
  })
  for (const tunerType of ['needle','strobe'] as const) for (const detail of ['normal','fine'] as const) {
    it(`retains independent ${tunerType}/${detail} controls`, () => {
      const html = renderToStaticMarkup(<MemoryRouter><TunerPage preferences={{settings:{...defaultTunerSettings(),tunerType,detail},status:'ready',change:()=>{},recover:()=>{}}} helpMode={{enabled:false,status:'ready',setHelpMode:()=>{},resetSavedHelpMode:()=>{}}} /></MemoryRouter>)
      expect(html).toContain('チューナーの種類'); expect(html).toContain('ニードル'); expect(html).toContain('ストロボ')
      expect(html.includes('strobe-pattern')).toBe(tunerType==='strobe')
      expect(html.includes('fine-values')).toBe(detail==='fine')
      expect(html).not.toContain('data-context-help')
    })
  }
  it('uses shared help to explain phase direction/reference/fine only on request', () => {
    const html = renderToStaticMarkup(<MemoryRouter><TunerPage preferences={{settings:{...defaultTunerSettings(),tunerType:'strobe'},status:'ready',change:()=>{},recover:()=>{}}} helpMode={{enabled:true,status:'ready',setHelpMode:()=>{},resetSavedHelpMode:()=>{}}} /></MemoryRouter>)
    expect(html).toContain('低い音は左、高い音は右'); expect(html).toContain('基準音はクロマチック'); expect(html).toContain('緑の四角')
  })
})
