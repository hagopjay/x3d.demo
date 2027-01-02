/* The record as a score. A day is a bar of eight steps, three hours each. A wheel rings on a step when it had commits in those hours, louder when it had more;
   a merge rings high above. The bells are frequency-modulated sines, made here; there are no samples. When the record has run out under the tree,
   the same bells play "Joy to the World" (Lowell Mason's setting of 1839). */
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [[50, 57, 62, 66, 69, 74, 78, 81], [47, 54, 62, 66, 71, 74, 78, 83], [43, 55, 59, 62, 67, 71, 74, 79], [45, 57, 61, 64, 69, 73, 76, 81]];       // D, B minor, G, A
const JOY = [[86, 1], [85, .75], [83, .25], [81, 1.5], [79, .5], [78, 1], [76, 1], [74, 1.5], [81, .5], [83, 1.5], [83, .5], [85, 1.5], [85, .5], [86, 1.5], [86, .5], [86, .5], [85, .5], [83, .5], [81, .5], [81, .75], [79, .25], [78, .5], [86, .5],
  [86, .5], [85, .5], [83, .5], [81, .5], [81, .75], [79, .25], [78, .5], [78, .5], [78, .5], [78, .5], [78, .5], [78, .25], [79, .25], [81, 1.5], [79, .25], [78, .25], [76, .5], [76, .5], [76, .5], [76, .25], [78, .25], [79, 1.5], [78, .25], [76, .25],
  [74, .5], [86, 1], [83, .5], [81, .75], [79, .25], [78, .5], [79, .5], [78, 1], [76, 1], [74, 2.5]];

export function score(rec) {               // steps[k] = { bells: [[wheel, commits, fixes]], merges }
  const n = rec.days * 8, S = Array.from({ length: n }, () => ({ by: new Map(), merges: 0 })), at = (t) => Math.min(n - 1, Math.floor((t - rec.t0) / 10800));
  for (const [t, d, , fix] of rec.commits) { const m = S[at(t)].by, x = m.get(d) || [d, 0, 0]; x[1]++; x[2] += fix; m.set(d, x); }
  for (const m of rec.merges) S[at(m[0])].merges++;
  return S.map((s) => ({ bells: [...s.by.values()].sort((a, b) => b[1] - a[1]).slice(0, 5), merges: s.merges }));
}
export function makeBand(ctx, rec) {
  const S = score(rec), rank = []; [...Array(rec.D).keys()].sort((a, b) => rec.byDomain[b].commits - rec.byDomain[a].commits).forEach((d, i) => { rank[d] = i; });       // heavy wheels ring low
  const out = ctx.createGain(), comp = ctx.createDynamicsCompressor(), wet = ctx.createGain(), room = ctx.createConvolver(), dry = ctx.createGain();
  comp.threshold.value = -16; comp.ratio.value = 5; out.gain.value = 0.8; dry.connect(comp); wet.connect(room).connect(comp); comp.connect(out).connect(ctx.destination); wet.gain.value = 0.55;
  { const n = Math.floor(ctx.sampleRate * 2.8), b = ctx.createBuffer(2, n, ctx.sampleRate); let s = 5; for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const x = s / 1073741823.5 - 1; lp += (x - lp) * (0.75 - 0.6 * i / n); d[i] = lp * (1 - i / n) ** 3.2; } } room.buffer = b; }
  function bell(note, t, v, long = 1.5, pan = 0, ratio = 3.51) {
    const f = hz(note), c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner(); c.frequency.value = f; m.frequency.value = f * ratio; mg.gain.setValueAtTime(f * (0.7 + v), t); mg.gain.exponentialRampToValueAtTime(f * 0.01, t + long * 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.36, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0004, t + long); p.pan.value = pan; m.connect(mg).connect(c.frequency); c.connect(g).connect(p); p.connect(dry); p.connect(wet); c.start(t); m.start(t); c.stop(t + long + 0.05); m.stop(t + long + 0.05);
  }
  const pad = [0, 1, 2, 3].map((i) => { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'triangle'; o2.detune.value = 7; l.type = 'lowpass'; l.frequency.value = 420; g.gain.value = 0; o.connect(l); o2.connect(l); l.connect(g).connect(wet); o.start(); o2.start(); return { o, o2, g, l, i }; });
  function chord(c, t, level, bright) { for (const p of pad) { const f = hz(c[p.i]); p.o.frequency.setTargetAtTime(f, t, 0.25); p.o2.frequency.setTargetAtTime(f, t, 0.25); p.g.gain.setTargetAtTime(level * (p.i ? 0.05 : 0.085), t, 0.6); p.l.frequency.setTargetAtTime(260 + 900 * bright, t, 0.8); } }
  function step(k, t) {                    // sounds step k of the record at audio time t; returns how many bells rang
    const s = S[k], day = Math.floor(k / 8), left = rec.days - 1 - day, c = CHORDS[(4 - Math.floor(left / 2) % 4) % 4]; if (!s) return 0;
    if (k % 16 === 0 || k % 8 === 0) { let m = 0; for (let d = 0; d < rec.D; d++) m += rec.spin(d, rec.t0 + k * 10800); chord(c, t, 0.5 + Math.min(1, m / 400), Math.min(1, m / 400)); }
    for (const [d, n, fix] of s.bells) { const r = rank[d], note = c[1 + r % 7] + (r > 6 ? 12 : 0); bell(note, t, Math.min(0.9, 0.24 + 0.16 * Math.log2(n + 1)), r < 4 ? 2.2 : 1.4, (r / 12 - 0.5) * 1.3, fix * 2 > n ? 2.76 : 3.51); }
    for (let i = 0; i < Math.min(3, s.merges); i++) bell(c[4 + i] + 24, t + 0.045 * i, 0.16, 1.1, 0.4 - 0.4 * i, 5.4);
    return s.bells.length;
  }
  let carolEnd = 0;
  function carol(t) { if (t < carolEnd) return; let x = Math.max(t, carolEnd) + 0.4; const beat = 0.56, start = x; for (const [n, l] of JOY) { bell(n, x, 0.62, 1.9, 0.1, 3.0); bell(n - 12, x, 0.26, 1.5, -0.2, 2.0); x += l * beat; } for (let b = 0; b < 38; b += 2) { const c = [0, 3, 0, 0, 2, 3, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 3, 0][b / 2]; chord(CHORDS[c], start + b * beat, 0.9, 0.35); } carolEnd = x + 5; }
  const quiet = (t) => pad.forEach((p) => p.g.gain.setTargetAtTime(0, t, 0.5));
  return { step, carol, quiet, out, S, get carolEnd() { return carolEnd; } };
}
/* Keeps the band with the playhead: each frame, everything due in the next 0.12 s is given an exact audio time. */
export function makePlayer(rec) {
  let ctx = null, band = null, next = -1, lastT = 0;
  return {
    get on() { return !!ctx && ctx.state === 'running' && !this.muted; }, muted: true, stream: null,
    async toggle() { if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); band = makeBand(ctx, rec); } await ctx.resume(); this.muted = !this.muted; band.out.gain.setTargetAtTime(this.muted ? 0 : 0.8, ctx.currentTime, 0.08); next = -1; return !this.muted; },
    tap() { if (!ctx) return null; this.stream ||= ctx.createMediaStreamDestination(); band.out.connect(this.stream); return this.stream.stream; },
    frame(t, rate, tree) {               // rate: record seconds per real second, 0 when paused
      if (!this.on) return; const now = ctx.currentTime, k = (t - rec.t0) / 10800;
      if (t < lastT || Math.abs(k - next) > 12) next = Math.ceil(k); lastT = t;
      if (rate > 0 && t < rec.t1) { const ahead = k + 0.12 * rate / 10800; while (next < ahead && next < band.S.length) { band.step(next, Math.max(now, now + (next - k) * 10800 / rate)); next++; } }
      else if (t >= rec.t1 && tree) band.carol(now); else if (now > band.carolEnd) band.quiet(now);
    } };
}
