// @vitest-environment node
import { expect, it } from 'vitest';
import { classifyTerms, termsRetrySelection } from '../../scripts/catalog/retry-chain-terms.mjs';

it('never grants automated access from an empty shell or an apparently unrestricted excerpt', () => {
  expect(classifyTerms('Terms of use', 200)).toMatchObject({ status: 'NO_ACCESS' });
  expect(classifyTerms('Welcome to our website.', 200)).toMatchObject({ status: 'NO_ACCESS' });
  expect(classifyTerms('You may use this site solely for personal, non-commercial use.', 200)).toMatchObject({
    status: 'NO_ACCESS', excerpts: ['You may use this site solely for personal, non-commercial use.'],
  });
});

it.each([403, 429])('classifies HTTP %s or an interstitial as blocked', (code) => {
  expect(classifyTerms('', code)).toMatchObject({ status: 'BLOCKED' });
  expect(classifyTerms('Checking your browser', 200)).toMatchObject({ status: 'BLOCKED' });
  expect(classifyTerms('', 200, 'Verify you are human')).toMatchObject({ status: 'BLOCKED' });
});

it('retries only the reviewed priority queue while preserving existing access decisions', () => {
  const source = { termsReviewed: false, status: 'NO_ACCESS', termsUrl: 'https://example.test/terms' };
  expect(termsRetrySelection([
    { ...source, id: 'tacobell_official' },
    { ...source, id: 'dairyqueen_official' },
    { ...source, id: 'chickfila_official' },
    { ...source, id: 'burgerking_official', status: 'BLOCKED' },
    { ...source, id: 'popeyes_official', termsReviewed: true },
  ]).map(({ id }) => id)).toEqual(['chickfila_official', 'tacobell_official']);
});