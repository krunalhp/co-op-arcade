let ctx, engine, volume, master
export function enable() {
  if (ctx) return ctx.resume()
  ctx = new AudioContext()
  master = ctx.createGain()
  master.connect(ctx.destination)
  volume = ctx.createGain()
  volume.gain.value = 0
  volume.connect(master)
  engine = ctx.createOscillator()
  engine.type = 'triangle'
  engine.connect(volume)
  engine.start()
}
export function mute(off) {
  enable()
  master.gain.value = off ? 0 : 1
}
export function motor(speed) {
  if (!ctx) return
  volume.gain.setTargetAtTime(speed === null ? 0 : 0.09, ctx.currentTime, 0.06)
  engine.frequency.setTargetAtTime(44 + Math.abs(speed) * 3, ctx.currentTime, 0.06)
}
const tones = {
  shot: [255, 36, 0.085],
  wreck: [123, 24, 0.35],
  hurt: [90, 38, 0.22],
  swing: [430, 90, 0.12],
  parry: [460, 1260, 0.22],
  repair: [340, 880, 0.28],
  boost: [95, 500, 0.45],
  ram: [132, 45, 0.17],
  click: [440, 710, 0.08],
  lost: [300, 40, 1],
  won: [210, 1200, 1],
  draft: [380, 780, 0.4],
  explosion: [160, 25, 0.5],
  jump: [185, 480, 0.27],
}
export function sound(type) {
  if (!ctx || !tones[type]) return
  const [a, b, t] = tones[type],
    o = ctx.createOscillator(),
    g = ctx.createGain(),
    now = ctx.currentTime
  o.type = b < 80 ? 'sawtooth' : 'triangle'
  o.frequency.value = a
  o.frequency.exponentialRampToValueAtTime(b, now + t)
  g.gain.value = b < 80 ? 0.09 : 0.19
  g.gain.exponentialRampToValueAtTime(0.001, now + t)
  o.connect(g)
  g.connect(master)
  o.start()
  o.stop(now + t)
}
