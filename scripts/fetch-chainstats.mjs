// Chain stats for the pulse + status page, fetched at build/refresh time —
// never at runtime. Primary source since 2026-11-28: the kascov indexer
// (kcc20.info's public API went dark in late November; its card says so).
// Fails loudly so stale numbers are never silently committed.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const get = async (path) => {
  const res = await fetch(`https://kascov.io${path}`, { headers: { 'User-Agent': 'kasstacker-stats' } });
  if (!res.ok) throw new Error(`kascov.io ${path}: ${res.status}`);
  return res.json();
};

const [tpl, act, cons] = await Promise.all([
  get('/data/mainnet/templates.json'),
  get('/data/mainnet/activity.json?range=24h'),
  get('/data/mainnet/consistency.json'),
]);

const sum = (arr, f) => arr.reduce((a, t) => a + (t[f] ?? 0), 0);
const fam = (needle) => tpl.templates.filter((t) => (t.name || '').includes(needle));
const kasware = fam('KasWare');
const kcc20 = fam('KCC20 token')[0] ?? null;
const reviewed = fam('reviewed KCC-20')[0] ?? null;
const p2sh = fam('p2sh commitment')[0] ?? null;
const escrow = fam('SilverScript')[0] ?? null;

// Last-24-hours series. Kaspa's DAA score advances ~10 per second (10 blocks
// per second since Crescendo), so 24 hours is 864,000 DAA. kascov leaves out
// buckets with no events; those are filled in as zero.
const DAA_PER_SEC = 10;
const DAY_DAA = 86400 * DAA_PER_SEC;
const span = act.tip_daa - act.window_start_daa;
if (act.range !== '24h' || !(act.bucket_daa > 0) || span < DAY_DAA * 0.95 || span > DAY_DAA * 1.1) {
  throw new Error(`unexpected activity window (range ${act.range}, ${span} DAA) — refusing to mislabel it as 24 hours`);
}
const byDaa = new Map((act.buckets ?? []).map((b) => [b.daa, (b.births ?? 0) + (b.burns ?? 0) + (b.moves ?? 0)]));
const points = [];
for (let daa = act.window_start_daa; daa <= act.tip_daa; daa += act.bucket_daa) {
  if (daa < act.tip_daa - DAY_DAA) continue; // bucket starts before the 24h window
  points.push({ t: act.tip_at_ms - ((act.tip_daa - daa) / DAA_PER_SEC) * 1000, events: byDaa.get(daa) ?? 0 });
}

const out = {
  generatedAt: new Date().toISOString(),
  source: 'https://kascov.io/data/mainnet/templates.json',
  totals: {
    // covenant instances decoded from program bytes — historically exactly
    // the genesis-event count the old feed reported
    covenantsCreated: sum(tpl.templates, 'covenants'),
    liveStates: sum(tpl.templates, 'live_states'),
  },
  tokens: {
    // tokens kascov indexes on mainnet (its own cross-check figure)
    indexed: cons.tokens_ours ?? null,
    kcc20TemplateTokens: kcc20?.covenants ?? null,
  },
  series: {
    range: '24h',
    bucketSeconds: act.bucket_daa / DAA_PER_SEC,
    total: points.reduce((n, p) => n + p.events, 0),
    points,
  },
  kascov: {
    source: 'https://kascov.io/data/mainnet/templates.json',
    generatedAtMs: tpl.generated_at_ms ?? null,
    templates: {
      kaswareVaults: { covenants: sum(kasware, 'covenants'), liveStates: sum(kasware, 'live_states') },
      kcc20: kcc20 ? { covenants: kcc20.covenants, liveStates: kcc20.live_states } : null,
      reviewedKcc20: reviewed ? { covenants: reviewed.covenants, liveStates: reviewed.live_states } : null,
      p2shCommitment: p2sh ? { covenants: p2sh.covenants, liveStates: p2sh.live_states } : null,
      silverscriptEscrow: escrow ? { covenants: escrow.covenants, liveStates: escrow.live_states } : null,
      totalCovenants: sum(tpl.templates, 'covenants'),
      totalLiveStates: sum(tpl.templates, 'live_states'),
    },
  },
};
if (!out.totals.covenantsCreated) throw new Error('no covenant count — refusing to write empty stats');
await writeFile(join(root, 'data', 'chainstats.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote data/chainstats.json — ${out.totals.covenantsCreated} covenants, ${out.series.total} events in 24h, ${out.tokens.indexed} tokens indexed`);
