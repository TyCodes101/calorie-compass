import upstreamConfig from '@/data/restaurant-ingest/sources.json';
import expansionConfig from '@/data/restaurant-catalog/sources.json';
import signatures from '@/data/restaurant-catalog/signature-items.json';
import { brandLexicon } from '@/lib/nutrition/trust/brandLexicon';
import { containsPhrase, normalizeIdentity } from './dataQuality/identity.mjs';

type ScopedCatalogRow = {
  brand?: string | null;
  canonicalName: string;
};

const localAliases: Record<string, string[]> = {
  'jack in the box': ['jack'],
  culvers: ['culver'],
  wingstop: ['wing'],
  'panda express': ['panda'],
  'raising canes': ['canes'],
  doritos: ['dorittos'],
  'legendary foods': ['legendairy'],
};

const ambiguousAliases = new Set(['jack', 'sonic', 'culver', 'wing', 'panda']);
const menuWord = /\b(?:burger|hamburger|cheeseburger|sandwich|fries|shake|slush|slushie|ice|chicken|wings?|nuggets|tenders|hot dog|drink|soda|onion rings|tots|latte|rice|chow mein)\b/;
const sources: { chain: string; aliases?: string[] }[] = [...upstreamConfig.sources, ...expansionConfig.sources];

function hasBrandAndDish(text: string, aliases: Set<string>) {
  return [...aliases].some((alias) => {
    if (!containsPhrase(text, alias)) return false;
    const remainder = ` ${text} `.replace(` ${alias} `, ' ').trim()
      .split(' ').filter((word) => !/^(?:a|an|the|at|from|for|of|and|with|please|\d+)$/.test(word)).join(' ');
    return Boolean(remainder) && (!ambiguousAliases.has(alias) || menuWord.test(remainder));
  });
}

/** Identify a brand on the query or accept chain context already resolved by menu scan. */
export function isChainScopedMatch(query: string, row: ScopedCatalogRow, restaurantContext?: string | null): boolean {
  const brand = normalizeIdentity(row.brand);
  if (!brand) return true;

  const text = normalizeIdentity(query);
  if (!text) return false;
  if (restaurantContext && normalizeIdentity(restaurantContext) === brand) return true;

  const aliases = new Set([
    brand, ...(localAliases[brand] ?? []),
    ...sources.filter((source) => normalizeIdentity(source.chain) === brand).flatMap((source) => source.aliases ?? []),
    ...brandLexicon.filter((entry) => normalizeIdentity(entry.canonical) === brand).flatMap((entry) => entry.aliases),
  ].map(normalizeIdentity));
  if (hasBrandAndDish(text, aliases)) return true;

  const name = normalizeIdentity(row.canonicalName);
  return signatures.some(({ chain, phrase }) => {
    const signature = normalizeIdentity(phrase);
    return normalizeIdentity(chain) === brand && containsPhrase(text, signature) && containsPhrase(name, signature);
  });
}
