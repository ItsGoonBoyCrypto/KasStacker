// Exhibits: real recent covenant token actions. The kcc20.info activity API
// that powered this went dark in late November 2026; no replacement feed with
// per-transaction detail is public yet (kascov publishes bucket counts only).
// Until one exists this writes an EMPTY exhibits list — the Exhibits
// component renders nothing for an empty list, which is the honest state.
// Exits 0 on purpose: an intentionally empty feed is not a pipeline failure.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await writeFile(
  join(root, 'data', 'exhibits.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      source: 'none — kcc20.info activity API dark since 2026-11; awaiting a per-transaction replacement feed',
      items: [],
    },
    null,
    2,
  ) + '\n',
);
console.log('wrote data/exhibits.json (intentionally empty — see source note)');
