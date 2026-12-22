// Sandbox entrypoint for predicted-stocks-race-01 (program/v1, Node 22, standard library only).
// Copies PREDICTED.json from the repository root (/bot) to /output/PREDICTED.json.
// Written as plain JavaScript in a .ts file on purpose: no type annotations means it runs
// on any Node 22 build, whether or not that build strips TypeScript.
//
// The live strategy runs on the entrant's own machine via bot/runner.mjs; this sandbox runs
// with no network and env_secrets: false, and nothing else it writes is scored.

import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BOT_DIR = process.env.MAKEFUN_BOT_DIR || '/bot';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(OUTPUT_DIR, { recursive: true });
try {
  copyFileSync(join(BOT_DIR, 'PREDICTED.json'), join(OUTPUT_DIR, 'PREDICTED.json'));
} catch (err) {
  console.error(`PREDICTED.json could not be copied from ${BOT_DIR}: ${err.message}`);
  process.exit(1);
}
