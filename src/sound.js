// All of the sound is synthesized here. The only sample buffers are a loop
// of white noise and a short stereo room impulse, both generated at start.
const { sin, min, max, random, PI } = Math
const hz = (key) => 440 * 2 ** ((key - 69) / 12)

// A repeating eight-bar miniature in D, with spaces for the island sounds.
// The lower voices overlap as the higher ones are plucked.
const score = [
  [
    [38, 45, 54, 61],
    [74, null, 81, 76]
  ],
  [
    [47, 54, 62, 66],
    [78, null, null, 73]
  ],
  [
    [43, 50, 59, 62],
    [71, 69, 74, null]
  ],
  [
    [45, 52, 59, 64],
    [76, null, null, null]
  ],
  [
    [42, 49, 57, 64],
    [78, null, 81, 85]
  ],
  [
    [47, 54, 62, 66],
    [83, null, 78, 76]
  ],
  [
    [43, 50, 57, 62],
    [74, null, 71, 69]
  ],
  [
    [45, 52, 57, 64],
    [73, null, 76, 81]
  ]
]

export function createSound() {
  let ctx, output, wind, wash, foam, hall, noise, strings, master, orchestra, air, sail, sailFilter
  let musicOn = true,
    paused = false,
    lastShard = null
  let muted = false,
    nextCall = 0,
    nextBar = 0,
    bar = 0,
    nextStep = 0
  let lastUpdate = 0,
    lastLanding = 0,
    stride = 0

  function gain(target, volume) {
    const g = ctx.createGain()
    g.gain.value = volume
    g.connect(target)
    return g
  }
  function pan(target, x) {
    if (!ctx.createStereoPanner) return target
    const p = ctx.createStereoPanner()
    p.pan.value = x
    p.connect(target)
    return p
  }
  function filter(target, type, frequency, q) {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = frequency
    f.Q.value = q
    f.connect(target)
    return f
  }
  function randomBuffer(seconds, decay) {
    const buf = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
    for (let i = 0; i < 2; i++) {
      const ch = buf.getChannelData(i)
      for (let j = 0; j < ch.length; j++)
        ch[j] = (2 * random() - 1) * (decay ? (1 - j / ch.length) ** decay : 1)
    }
    return buf
  }
  function hiss(target, time, duration) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.playbackRate.value = 0.78 + 0.35 * random()
    source.loop = true
    source.connect(target)
    source.start(time, random() * noise.duration)
    if (duration) source.stop(time + duration)
  }
  function envelope(target, start, attack, length, peak) {
    const g = gain(target, 0)
    g.gain.setValueAtTime(0, start)
    g.gain.linearRampToValueAtTime(peak, start + attack)
    g.gain.exponentialRampToValueAtTime(0.00001, start + length)
    return g
  }
  function tone(target, time, duration, start, end, wave) {
    const o = ctx.createOscillator()
    if (wave) o.setPeriodicWave(wave)
    o.frequency.setValueAtTime(start, time)
    if (end !== start) o.frequency.exponentialRampToValueAtTime(end, time + duration)
    o.connect(target)
    o.start(time)
    o.stop(time + duration + 0.012)
    return o
  }
  function start() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => {})
      return
    }
    try {
      ctx = new Audio()
    } catch {
      return
    }
    ctx.resume()?.catch?.(() => {})
    master = gain(ctx.destination, 0)
    master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.23)
    output = ctx.createDynamicsCompressor()
    output.threshold.value = -16
    output.ratio.value = 3.5
    output.knee.value = 10
    output.connect(master)

    noise = randomBuffer(3.7, 0)
    const room = ctx.createConvolver()
    room.buffer = randomBuffer(2.35, 3)
    room.connect(gain(output, 0.34))
    hall = gain(output, 0.91)
    hall.connect(room)
    orchestra = gain(hall, musicOn ? 1 : 0)
    air = gain(output, 1)
    strings = ctx.createPeriodicWave(
      new Float32Array(6),
      new Float32Array([0, 0.85, 0.27, 0.125, 0.025, 0.012])
    )
    // Three independent, differently filtered layers at the water's edge.
    wind = gain(air, 0)
    wash = gain(air, 0)
    foam = gain(air, 0)
    hiss(filter(wind, 'bandpass', 415, 0.72), ctx.currentTime)
    hiss(filter(wash, 'lowpass', 335, 0.75), ctx.currentTime)
    hiss(filter(foam, 'bandpass', 1730, 0.65), ctx.currentTime)
    sail = gain(air, 0)
    sailFilter = filter(sail, 'bandpass', 520, 0.86)
    hiss(sailFilter, ctx.currentTime)
    nextBar = ctx.currentTime + 0.26
    nextCall = ctx.currentTime + 3.8 + random() * 2
  }

  function setMuted(value) {
    muted = value
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.035)
  }

  function setMusic(value) {
    musicOn = value
    if (ctx) orchestra.gain.setTargetAtTime(value ? (paused ? 0.38 : 1) : 0, ctx.currentTime, 0.16)
  }

  function setPaused(value) {
    paused = value
    if (!ctx) return
    air.gain.setTargetAtTime(value ? 0.24 : 1, ctx.currentTime, 0.12)
    if (value) sail.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
    setMusic(musicOn)
  }

  function bell(key, time, volume, length = 2, x = 0, target = hall) {
    const f = hz(key)
    const g = pan(target, x)
    tone(envelope(g, time, 0.009, length, volume), time, length, f * 1.003, f)
    tone(envelope(g, time, 0.002, 0.44 * length, 0.32 * volume), time, 0.44 * length, f * 2.007, f * 2)
    tone(envelope(g, time, 0.002, 0.18 * length, 0.14 * volume), time, 0.18 * length, f * 3.015, f * 3.01)
  }

  function music(now, day) {
    if (now + 0.25 < nextBar) return
    const t = max(now + 0.025, nextBar),
      measure = 5.5
    const [chord, melody] = score[bar % score.length]
    for (let j = 0; j < chord.length; j++) {
      const f = hz(chord[j])
      const start = t + j * 0.135
      const g = gain(pan(orchestra, (j - 1.5) * 0.22), 0)
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(0.036 - j * 0.005, start + 1.6)
      g.gain.linearRampToValueAtTime(0.018 - j * 0.003, start + 4.4)
      g.gain.exponentialRampToValueAtTime(0.00001, start + 8.5)
      tone(g, start, 8.5, f, f, strings)
      tone(gain(g, 0.52), start, 8.5, f * 1.005, f * 0.997, strings)
    }
    for (let i = 0; i < 4; i++) {
      if (melody[i] && (i === 0 || random() < 0.66)) {
        const shift = bar % 16 >= 8 || day < 0.35 ? -12 : 0
        bell(
          melody[i] + shift,
          t + (i * measure) / 4,
          0.033 - 0.003 * i,
          3.65,
          0.42 * sin(i + bar),
          orchestra
        )
      }
    }
    bar++
    nextBar = t + measure
  }

  // A rising cry with a quavering fall. Shorter calls at night.
  function birds(now, day) {
    if (now < nextCall) return
    const side = random() * 1.6 - 0.8
    if (day > 0.35) {
      const calls = 1 + Math.floor(random() * 3)
      for (let i = 0; i < calls; i++) {
        const t = now + i * 0.51,
          peak = (1160 + random() * 205) * (1 - 0.08 * i)
        const dest = pan(hall, side * (1 - 0.19 * i))
        const o = tone(envelope(dest, t, 0.082, 0.6, 0.018), t, 0.6, peak * 0.72, peak * 0.72, strings)
        o.frequency.linearRampToValueAtTime(peak, t + 0.082)
        o.frequency.linearRampToValueAtTime(peak * 0.92, t + 0.16)
        o.frequency.exponentialRampToValueAtTime(peak * 0.46, t + 0.48)
        tone(gain(o.frequency, 28), t, 0.61, 22, 8)
      }
      nextCall = now + 11 + random() * 17
    } else {
      const dest = pan(hall, side)
      for (let i = 0; i < 4; i++) {
        const t = now + i * 0.083
        tone(envelope(dest, t, 0.013, 0.064, 0.006), t, 0.065, 3830, 3990)
      }
      nextCall = now + 0.72 + random() * 2.5
    }
  }

  function brush(t, f, length, volume, x = 0) {
    const pulse = envelope(pan(output, x), t, 0.012, length, volume)
    hiss(filter(pulse, 'bandpass', f, 0.86), t, length)
  }
  function splash(t, volume) {
    brush(t, 810, 0.49, 0.23 * volume)
    brush(t + 0.05, 2460, 0.47, 0.094 * volume)
    for (let j = 0; j < 6; j++) {
      const at = t + 0.14 * random(),
        f = 280 + random() * 540
      tone(envelope(output, at, 0.005, 0.09, 0.022 * volume), at, 0.09, f, f * 1.65)
    }
  }
  function jump() {
    if (!ctx || muted) return
    const t = ctx.currentTime
    brush(t, 545, 0.29, 0.17)
    tone(envelope(output, t, 0.021, 0.21, 0.066), t, 0.21, 110, 234)
  }
  function glide() {
    if (!ctx || muted) return
    const t = ctx.currentTime
    brush(t, 355, 0.76, 0.27)
    brush(t + 0.095, 1110, 0.74, 0.16)
    bell(81, t + 0.15, 0.038, 1.4)
  }
  function land(wet) {
    if (!ctx || muted) return
    const t = ctx.currentTime
    if (t < lastLanding + 0.18) return
    lastLanding = t
    nextStep = t + 0.16
    if (wet) return splash(t, 1)
    brush(t, 450, 0.26, 0.31)
    brush(t + 0.012, 2240, 0.14, 0.074)
    tone(envelope(output, t, 0.008, 0.21, 0.18), t, 0.21, 133, 49)
  }
  function collect(count = 1) {
    if (!ctx || muted) return
    const key = [69, 71, 74, 76, 78, 81, 86][(max(1, count) - 1) % 7],
      t = ctx.currentTime
    bell(key - 12, t, 0.14)
    bell(key - 5, t + 0.085, 0.1)
    bell(key, t + 0.185, 0.14, 2.8)
    bell(key + 12, t + 0.24, 0.043, 1.7)
  }
  function win() {
    if (!ctx || muted) return
    const t = ctx.currentTime + 0.076
    ;[50, 57, 62, 66, 69, 74, 76, 78, 81, 86].forEach((key, i) => {
      bell(key, t + i * 0.133, 0.145 - i * 0.007, 5.8, 0.38 * sin(i))
    })
    bar = 0
    nextBar = t + 3.25
  }

  // A low answering horn lands on the frame the beacon catches fire.
  function ignite() {
    if (!ctx || muted) return
    const t = ctx.currentTime
    brush(t, 310, 1.42, 0.25)
    brush(t + 0.035, 1810, 0.82, 0.085)
    for (const [note, side] of [
      [38, -0.22],
      [45, 0.22],
      [54, 0]
    ]) {
      const g = envelope(pan(hall, side), t, 0.32, 4.8, 0.068)
      tone(g, t, 4.8, hz(note) * 0.992, hz(note), strings)
    }
    bell(86, t + 0.07, 0.089, 3.2)
    nextCall = t + 5
  }

  function shimmer(t, p, yaw, shard) {
    if (!shard) {
      lastShard = null
      return
    }
    const dx = shard.x - p.x,
      dz = shard.z - p.z
    const distance = Math.hypot(dx, dz, shard.y - p.y)
    if (distance > 20) lastShard = null
    if (lastShard === shard || distance >= 15 || distance < 4) return
    lastShard = shard
    const side = (dx * Math.cos(yaw) + dz * sin(yaw)) / distance
    bell(86, t, 0.028, 1.75, 0.78 * side)
    bell(93, t + 0.14, 0.016, 1.45, 0.68 * side)
  }

  function select() {
    if (ctx && !muted) bell(81, ctx.currentTime, 0.065, 0.52)
  }
  function update(time, daylight, motor, yaw, shard, footing) {
    if (!ctx || muted || paused) return
    const now = ctx.currentTime
    const { speed, grounded, swimming, gliding, position } = motor || {}
    if (now > lastUpdate + 0.07) {
      lastUpdate = now
      const coast = 1 - min(1, max(0, (position?.y ?? 16) / 13))
      const swell = 0.5 + 0.31 * sin(0.855 * time) + 0.19 * sin(1.54 * time)
      const gust = 0.5 + 0.26 * sin(0.62 * time) + 0.24 * sin(1.06 * time)
      wind.gain.setTargetAtTime((0.049 + 0.115 * gust) * (1 - coast * 0.63), now, 0.45)
      wash.gain.setTargetAtTime((0.085 + 0.3 * coast) * (0.47 + swell), now, 0.34)
      foam.gain.setTargetAtTime((0.015 + 0.13 * coast) * (0.18 + swell * swell), now, 0.29)
      const rush = gliding ? min(1, speed / 11.8) : 0
      const flutter = 0.88 + 0.09 * sin(12 * time) + 0.03 * sin(23 * time)
      sail.gain.setTargetAtTime(rush * 0.22 * flutter, now, 0.12)
      sailFilter.frequency.setTargetAtTime(260 + 760 * rush * flutter, now, 0.15)
      if (motor && speed > 0.8) shimmer(now, position, yaw, shard)
      music(now, daylight)
      if (motor) birds(now, daylight)
    }
    if (speed > 0.7 && (grounded || swimming) && now > nextStep) {
      const pace = min(1, speed / 8)
      nextStep = now + (swimming ? 0.67 : PI / (6 + speed * 1.6))
      const side = (++stride % 2 === 0 ? 1 : -1) * 0.14
      const surface = footing(position)
      if (swimming || surface === 'water') return splash(now, 0.41)
      const grass = surface === 'grass',
        stone = surface === 'stone',
        sand = surface === 'sand'
      brush(now, (stone ? 650 : 300) + random() * 170, stone ? 0.08 : 0.13, 0.14 + pace * 0.065, side)
      brush(
        now + 0.024,
        (grass ? 2370 : 1430) + random() * 600,
        grass || sand ? 0.17 : 0.1,
        grass ? 0.068 : 0.032,
        side
      )
      const volume = (0.049 + pace * 0.027) * (grass ? 0.72 : sand ? 0.54 : 1)
      tone(envelope(output, now, 0.004, 0.12, volume), now, 0.12, (stone ? 216 : 127) + random() * 30, 58)
    }
  }
  return { start, setMuted, setPaused, setMusic, update, jump, glide, land, collect, win, ignite, select }
}
