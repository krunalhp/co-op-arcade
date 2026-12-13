// Every sound is synthesised here with the Web Audio API. No audio file is loaded.
export class Sound {
  on = true
  ctx = null

  // Browsers hold sound back until a key, click or pad button has been used.
  unlock() {
    try {
      this.ctx ??= new AudioContext()
      if (this.ctx.state === 'suspended') this.ctx.resume()
    } catch {
      // A browser without Web Audio plays in silence.
    }
  }

  // A tone that slides from one pitch to another and fades out.
  tone(type, from, to, time, gain, at = this.ctx.currentTime) {
    const osc = this.ctx.createOscillator(),
      amp = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + time)
    amp.gain.setValueAtTime(gain, at)
    amp.gain.exponentialRampToValueAtTime(0.001, at + time)
    osc.connect(amp).connect(this.ctx.destination)
    osc.start(at)
    osc.stop(at + time + 0.02)
  }

  // A burst of white noise through a band-pass filter, for clacks and thuds.
  burst(time, gain, frequency, at = this.ctx.currentTime) {
    if (!this.white) {
      this.white = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate)
      const data = this.white.getChannelData(0)
      for (const i in data) data[i] = Math.random() * 2 - 1
    }
    const source = this.ctx.createBufferSource(),
      filter = this.ctx.createBiquadFilter(),
      amp = this.ctx.createGain()
    source.buffer = this.white
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 1.2
    amp.gain.setValueAtTime(gain, at)
    amp.gain.exponentialRampToValueAtTime(0.001, at + time)
    source.connect(filter).connect(amp).connect(this.ctx.destination)
    source.start(at, Math.random() * 0.3)
    source.stop(at + time + 0.02)
  }

  // Faster shots and bounces are louder and sharper, with strength from 0 to 1.
  play(name, strength = 0) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    switch (name) {
      // Paddle on puck.
      case 'hit':
        this.burst(0.035, 0.2 + 0.4 * strength, 1800 + 1200 * strength, t)
        this.tone('sine', 700 + 500 * strength, 500, 0.06, 0.12 + 0.2 * strength, t)
        break
      // Puck on boards.
      case 'wall':
        this.tone('sine', 150, 70, 0.12, 0.12 + 0.25 * strength, t)
        this.burst(0.05, 0.08 + 0.1 * strength, 420, t)
        break
      case 'post':
        this.tone('triangle', 880, 660, 0.16, 0.25, t)
        break
      // A goal shield taking a shot.
      case 'block':
        this.tone('square', 700, 180, 0.16, 0.1, t)
        this.tone('sine', 1320, 880, 0.2, 0.12, t)
        break
      case 'goal':
        this.tone('square', 110, 110, 0.75, 0.1, t)
        this.tone('square', 113, 113, 0.75, 0.1, t)
        break
      case 'pickup':
        for (const [i, f] of [660, 880, 1320].entries()) this.tone('sine', f, f, 0.22, 0.18, t + i * 0.07)
        break
      case 'turbo':
        this.burst(0.3, 0.25, 3200, t)
        this.tone('sawtooth', 300, 1400, 0.3, 0.08, t)
        break
      case 'expire':
        this.tone('sine', 520, 330, 0.16, 0.09, t)
        break
      case 'count':
        this.tone('sine', 560, 560, 0.09, 0.18, t)
        break
      case 'go':
        this.tone('sine', 840, 840, 0.28, 0.22, t)
        break
      case 'overtime':
        this.tone('square', 110, 110, 0.4, 0.1, t)
        this.tone('square', 165, 165, 0.4, 0.08, t)
        break
      // The match is won.
      case 'over':
        for (const [i, f] of [523, 659, 784, 1047].entries())
          this.tone('triangle', f, f, 0.34, 0.2, t + i * 0.12)
        break
      case 'move':
        this.tone('sine', 520, 520, 0.04, 0.08, t)
        break
      case 'confirm':
        this.tone('sine', 780, 780, 0.09, 0.14, t)
        break
    }
  }
}
