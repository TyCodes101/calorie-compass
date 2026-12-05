#!/usr/bin/env node
// Applies a reviewed CANDIDATES line (copied from the ingest workflow log) to the catalog.
//   node scripts/restaurant-ingest/apply.mjs <file-with-CANDIDATES-json>
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { applyCandidates } from './core.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const raw = readFileSync(process.argv[2], 'utf8').trim().replace(/^.*?CANDIDATES\s+/, '');
const { sourceId, retrievedAt, sha256, accepted } = JSON.parse(raw);
const config = JSON.parse(readFileSync(path.join(root, 'data/restaurant-ingest/sources.json'), 'utf8'));
const source = config.sources.find((entry) => entry.id === sourceId);
if (!source) throw new Error(`Unknown source ${sourceId}`);
if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Missing document hash');

const catalogPath = path.join(root, 'data/nutrition-catalog.json');
const provenancePath = path.join(root, 'data/restaurant-ingest/provenance.json');
let provenance = {};
try { provenance = JSON.parse(readFileSync(provenancePath, 'utf8')); } catch { /* first run */ }
const next = applyCandidates({ catalog: JSON.parse(readFileSync(catalogPath, 'utf8')), provenance }, source, accepted, { retrievedAt, sha256 });
writeFileSync(catalogPath, JSON.stringify(next.catalog, null, 2) + '\n');
writeFileSync(provenancePath, JSON.stringify(next.provenance, null, 2) + '\n');
console.log(`Added ${next.added.length} ${source.chain} rows. Held back (generic name or id taken): ${next.heldBack.join(', ') || 'none'}.`);
