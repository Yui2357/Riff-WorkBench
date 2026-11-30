import { describe, expect, it } from 'vitest'
import { accentsForGroups, clampBpm, defaultSettings, groupPatterns, METERS, validateSettings } from '../src/metronome/settings'
import { barSeconds, beatSeconds, bpmForBar, offsets, silentBar, TapTempo, Timeline } from '../src/metronome/timing'

describe('metronome time model', () => {
  it.each([[0, 20], [19, 20], [20, 20], [300, 300], [999, 300], [120.6, 121], [NaN, 120], [Infinity, 120]])('clamps BPM %s to %s', (value, result) => expect(clampBpm(value)).toBe(result))
  it.each([[20, 3], [120, 0.5], [300, 0.2]])('converts %s BPM to %ss per denominator beat', (bpm, seconds) => expect(beatSeconds(bpm)).toBe(seconds))
  it.each(METERS)('has the correct bar duration and downbeat in %s', (meter) => {
    const s = defaultSettings()
    const [n, d] = meter.split('/').map(Number)
    s.numerator = n; s.denominator = d as 4 | 8; s.accents = accentsForGroups(groupPatterns(n, d)[0])
    const timeline = new Timeline(s, 7)
    const events = Array.from({ length: n + 1 }, () => timeline.take())
    expect(events[n].time - events[0].time).toBeCloseTo(barSeconds(120, n), 10)
    expect(events[n].beat).toBe(0)
    expect(events[n].bar).toBe(1)
    expect(events[0].level).toBe(1)
    expect(events[0].frequency).toBe(1760)
    expect(events[1].frequency).toBe(880)
  })
  it.each([1, 2, 3, 4])('subdivides the denominator beat by %s', (division) => {
    const s = defaultSettings(); s.division = division as 1 | 2 | 3 | 4
    const t = new Timeline(s, 1)
    const events = Array.from({ length: division + 1 }, () => t.take())
    events.forEach((event, i) => expect(event.time).toBeCloseTo(1 + i * 0.5 / division, 10))
  })
  it.each([50, 66.7, 75])('schedules actual swing offsets at %s percent', (swing) => {
    const s = defaultSettings(); s.division = 2; s.swing = swing
    const t = new Timeline(s, 0)
    expect(t.take().time).toBe(0)
    expect(t.take().time).toBeCloseTo(0.5 * swing / 100, 12)
    expect(t.take().time).toBe(0.5)
  })
  it('keeps triplets and four-way divisions straight with stored swing', () => {
    expect(offsets(3, 75)).toEqual([0, 1 / 3, 2 / 3])
    expect(offsets(4, 75)).toEqual([0, 0.25, 0.5, 0.75])
  })
  it('supports all 7/8 group patterns', () => {
    expect(groupPatterns(7, 8)).toEqual([[2, 2, 3], [2, 3, 2], [3, 2, 2]])
    expect(accentsForGroups([2, 3, 2])).toEqual(['strong', 'normal', 'strong', 'normal', 'normal', 'strong', 'normal'])
  })
  it('mutes an entire beat including all its divisions and supports per-division silence', () => {
    const s = defaultSettings(); s.division = 4; s.accents[0] = 'mute'; s.divisionLevels[2] = 0
    const t = new Timeline(s, 0)
    const events = Array.from({ length: 8 }, () => t.take())
    expect(events.slice(0, 4).every((e) => e.level === 0)).toBe(true)
    expect(events[6].level).toBe(0)
    expect(events[4].level).toBeCloseTo(0.65)
  })
  it('changes tempo at the next unstarted beat, without shifting an already started beat', () => {
    const s = defaultSettings(); s.division = 2
    const t = new Timeline(s, 0)
    expect(t.take().time).toBe(0)
    t.update({ ...s, bpm: 60 })
    expect(t.take().time).toBe(0.25)
    expect(t.take().time).toBe(0.5)
    expect(t.take().time).toBe(1)
    expect(t.take().time).toBe(1.5)
  })
  it('applies the meter at the next unreserved bar and preserves time continuity', () => {
    const s = defaultSettings(); const t = new Timeline(s, 0)
    t.take()
    t.update({ ...s, numerator: 7, denominator: 8, accents: accentsForGroups([2, 2, 3]) })
    const events = Array.from({ length: 11 }, () => t.take())
    expect(events.slice(0, 3).map((e) => e.numerator)).toEqual([4, 4, 4])
    expect(events[3]).toMatchObject({ time: 2, bar: 1, beat: 0, numerator: 7, denominator: 8 })
    expect(events[10]).toMatchObject({ time: 5.5, bar: 2, beat: 0 })
  })
  it('does not accumulate timer-driven drift over 10000 beats', () => {
    const s = defaultSettings(); s.bpm = 137
    const t = new Timeline(s, 0.06)
    for (let i = 0; i < 10000; i++) expect(t.take().time).toBeCloseTo(0.06 + i * 60 / 137, 7)
  })
  it('keeps current-bar custom accents when a different meter is pending', () => {
    const s = defaultSettings(); const t = new Timeline(s, 0)
    t.take()
    s.accents[1] = 'mute'; t.update(s)
    t.update({ ...s, numerator: 6, denominator: 8, accents: accentsForGroups([3, 3]) })
    expect(t.take()).toMatchObject({ beat: 1, numerator: 4, level: 0 })
    t.take(); t.take()
    expect(t.take()).toMatchObject({ bar: 1, beat: 0, numerator: 6, level: 1 })
  })
})

describe('practice transport', () => {
  it('increases only on complete bar boundaries and holds the target indefinitely', () => {
    const s = defaultSettings(); s.ramp = { enabled: true, start: 120, target: 132, step: 5, every: 4 }
    expect([0, 3, 4, 7, 8, 12, 99].map((bar) => bpmForBar(s, bar))).toEqual([120, 120, 125, 125, 130, 132, 132])
    const t = new Timeline(s, 0)
    const firstBeats = Array.from({ length: 56 }, () => t.take()).filter((e) => e.beat === 0)
    let expectedTime = 0
    firstBeats.forEach((tick, bar) => {
      expect(tick.time).toBeCloseTo(expectedTime, 9)
      expectedTime += 4 * 60 / bpmForBar(s, bar)
    })
  })
  it('accepts an equal start and target, rejects descending targets and zero steps', () => {
    const s = defaultSettings(); s.ramp.target = s.ramp.start
    expect(validateSettings(s)).toBeUndefined()
    s.ramp.target--
    expect(validateSettings(s)).toBeDefined()
    s.ramp.target = 160; s.ramp.step = 0
    expect(validateSettings(s)).toBeDefined()
  })
  it('keeps silent bars in time and resumes on exactly the next downbeat', () => {
    const s = defaultSettings(); s.silence.enabled = true
    expect(Array.from({ length: 9 }, (_, bar) => silentBar(s, bar))).toEqual([false, false, false, true, false, false, false, true, false])
    const t = new Timeline(s, 0); const events = Array.from({ length: 20 }, () => t.take())
    expect(events.slice(12, 16).every((e) => e.level === 0)).toBe(true)
    expect(events[16]).toMatchObject({ time: 8, bar: 4, beat: 0, silent: false, level: 1 })
  })
  it.each([0, 1, 2] as const)('counts in %s bars with no tempo or mute phase shift', (precount) => {
    const s = defaultSettings(); s.precount = precount; s.silence.enabled = true; s.ramp.enabled = true; s.ramp.every = 1
    const t = new Timeline(s, 0)
    const events = Array.from({ length: (precount + 2) * 4 }, () => t.take())
    expect(events[precount * 4]).toMatchObject({ time: precount * 2, bar: 0, beat: 0, precount: false, bpm: 120, silent: false })
    expect(events[(precount + 1) * 4]).toMatchObject({ bar: 1, beat: 0, bpm: 125 })
    expect(events.slice(0, precount * 4).every((e) => e.precount && !e.silent && e.bpm === 120)).toBe(true)
  })
  it('restarts at the count-in and initial tempo with a new transport', () => {
    const s = defaultSettings(); s.precount = 2; s.ramp.enabled = true
    const first = new Timeline(s, 0); for (let i = 0; i < 99; i++) first.take()
    expect(new Timeline(s, 80).take()).toMatchObject({ time: 80, bar: -2, beat: 0, sub: 0, bpm: 120 })
  })
})

describe('tap tempo', () => {
  it('requires at least four taps', () => {
    const tap = new TapTempo()
    expect(tap.tap(0).bpm).toBeUndefined(); expect(tap.tap(500).bpm).toBeUndefined(); expect(tap.tap(1000).bpm).toBeUndefined()
    expect(tap.tap(1500).bpm).toBe(120)
  })
  it('resets after a 4-second pause and ignores accidental double taps', () => {
    const tap = new TapTempo(); tap.tap(0); tap.tap(500)
    expect(tap.tap(520).count).toBe(2)
    expect(tap.tap(5000)).toEqual({ count: 1 })
  })
  it('rejects an extreme interval once there are enough stable samples', () => {
    const tap = new TapTempo()
    const result = [0, 500, 1000, 1500, 2700, 3200, 3700].map((time) => tap.tap(time)).at(-1)
    expect(result?.bpm).toBe(120)
  })
  it.each([[3000, 20], [180, 300]])('bounds taps every %sms to %s BPM', (interval, bpm) => {
    const tap = new TapTempo()
    expect([0, 1, 2, 3].map((i) => tap.tap(i * interval)).at(-1)?.bpm).toBe(bpm)
  })
  it('does not confirm inconsistent intervals without three stable samples', () => {
    const tap = new TapTempo()
    expect([0, 200, 800, 2300].map((time) => tap.tap(time)).at(-1)?.bpm).toBeUndefined()
  })
})
