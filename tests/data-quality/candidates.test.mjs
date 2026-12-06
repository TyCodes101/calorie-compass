// @vitest-environment node
import { expect, it } from 'vitest';
import { auditCandidates, readCandidatePackages } from '../../scripts/catalog/audit.mjs';
import queries from '../fixtures/chain-catalog/queries.json';

it('gates every candidate and requires one query fixture for each sourced chain', () => {
  const sourceIds = new Set(readCandidatePackages().flatMap(({ candidates }) => candidates.map(({ sourceId }) => sourceId)));
  expect(Object.keys(queries).sort()).toEqual([...sourceIds].sort());
  expect(auditCandidates()).toEqual([]);
});
