/* The record: loads data/*.json and turns it into the arrays the scene and the panels read.
   Nothing here is random or modelled. `at(t)` answers "what was true at time t" for any point on the timeline. */
export async function loadRecord() {
  const get = (f) => fetch(f).then((r) => { if (!r.ok) throw Error(`${f}: HTTP ${r.status}`); return r.json(); });
  const [meta, commits, merges, links, flame, week, next, world, turns] = await Promise.all(['meta', 'commits', 'merges', 'links', 'flame', 'week', 'next', 'world', 'turns'].map((f) => get(`data/${f}.json`)));
  const DAY = 86400, D = meta.domains.length;
  const t0 = Math.floor(meta.from / DAY) * DAY, t1 = Math.ceil((Math.max(meta.to, merges[merges.length - 1][0]) + 1) / DAY) * DAY, days = Math.round((t1 - t0) / DAY);
  const perDay = Array.from({ length: D }, () => new Uint16Array(days)), filesDay = Array.from({ length: D }, () => new Uint32Array(days));
  const hours = new Uint16Array(24), slots = new Uint16Array(240), byDomain = Array.from({ length: D }, () => ({ commits: 0, files: 0, merges: 0, fixes: 0, repos: {}, leads: [] }));
  let files = 0;
  for (const [t, d, n, fix, r] of commits) {
    const k = Math.floor((t - t0) / DAY); perDay[d][k]++; filesDay[d][k] += n; files += n;
    hours[Math.floor((t % DAY) / 3600)]++; slots[Math.min(239, Math.floor((t - t0) / (t1 - t0) * 240))]++;
    const b = byDomain[d]; b.commits++; b.files += n; b.fixes += fix; b.repos[r] = (b.repos[r] || 0) + 1;
  }
  for (const [, d, , , lead] of merges) { byDomain[d].merges++; if (lead >= 0) byDomain[d].leads.push(lead); }

  // momentum: commits in the trailing 7 days, per wheel, on a 3-hour grid. This is what spins each wheel.
  const G = days * 8, momentum = Array.from({ length: D }, () => new Float32Array(G + 1));
  for (let d = 0; d < D; d++) {
    const ts = commits.filter((c) => c[1] === d).map((c) => c[0]); let a = 0, b = 0;
    for (let g = 0; g <= G; g++) { const t = t0 + g * DAY / 8; while (b < ts.length && ts[b] <= t) b++; while (a < b && ts[a] < t - 7 * DAY) a++; momentum[d][g] = b - a; }
  }
  const upper = (arr, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m][0] <= t) lo = m + 1; else hi = m; } return lo; };
  const cumFiles = new Uint32Array(commits.length + 1), cumDom = Array.from({ length: D }, () => new Uint16Array(commits.length + 1));
  commits.forEach((c, i) => { cumFiles[i + 1] = cumFiles[i] + c[2]; for (let d = 0; d < D; d++) cumDom[d][i + 1] = cumDom[d][i] + (c[1] === d ? 1 : 0); });
  const growth = meta.growth.map(([d, laws, modes]) => [Date.parse(d + 'T23:59:59Z') / 1000, laws, modes]);

  const at = (t) => {
    const i = upper(commits, t), g = growth[upper(growth, t) - 1];
    return { i, commits: i, files: cumFiles[i], merges: upper(merges, t), laws: g ? g[1] : 0, modes: g ? g[2] : 0, last: commits[i - 1], domain: (d) => cumDom[d][i] };
  };
  const spin = (d, t) => { const x = Math.max(0, Math.min(G, (t - t0) / DAY * 8)), k = Math.floor(x), f = x - k; return momentum[d][k] * (1 - f) + momentum[d][Math.min(G, k + 1)] * f; };
  const maxSpin = Math.max(...momentum.map((m) => Math.max(...m)));
  const homeOf = meta.repos.map((_, r) => { const n = Array(D).fill(0); for (const c of commits) if (c[4] === r) n[c[1]]++; return n.indexOf(Math.max(...n)); });      // the wheel most of a repository's commits are on
  return { meta, commits, merges, links, flame, week, next, world, turns, homeOf, files, t0, t1, days, D, perDay, filesDay, hours, slots, byDomain, momentum, growth, at, spin, maxSpin, DAY };
}
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const when = (t, o) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...o });
export const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
