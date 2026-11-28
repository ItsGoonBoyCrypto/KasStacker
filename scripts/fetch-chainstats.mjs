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
  get('/data/mainnet/activity.json'),
  get('/data/mainnet/consistency.json'),
]);

const sum = (arr, f) => arr.reduce((a, t) => a + (t[f] ?? 0), 0);
const fam = (needle) => tpl.templates.filter((t) => (t.name || '').includes(needle));
const kasware = fam('KasWare');
const kcc20 = fam('KCC20 token')[0] ?? null;
const reviewed = fam('reviewed KCC-20')[0] ?? null;
const p2sh = fam('p2sh commitment')[0] ?? null;
const escrow = fam('SilverScript')[0] ?? null;

// Daily series from DAA-bucketed activity (≈1 DAA per second; 86,400 per day).
const DAY_DAA = 86400;
const days = new Map();
for (const b of act.buckets ?? []) {
  const day = Math.floor(b.daa / DAY_DAA);
  const cur = days.get(day) ?? { events: 0 };
  cur.events += (b.births ?? 0) + (b.burns ?? 0) + (b.moves ?? 0);
  days.set(day, cur);
}
const dayKeys = [...days.keys()].sort((a, b) => a - b);
// Anchor wall-clock per day bucket from the tip (tip_daa ↔ tip_at_ms).
const tipDay = Math.floor(act.tip_daa / DAY_DAA);
const points = dayKeys.map((d) => ({
  t: act.tip_at_ms - (tipDay - d) * 86400 * 1000,
  events: days.get(d).events,
}));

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
    range: `${points.length}d`,
    bucketSeconds: 86400,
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
console.log(`wrote data/chainstats.json — ${out.totals.covenantsCreated} covenants, ${points.length} day buckets, ${out.tokens.indexed} tokens indexed`);
