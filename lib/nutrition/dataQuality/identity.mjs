export function normalizeIdentity(value) {
  return (value ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function containsPhrase(text, phrase) {
  return Boolean(phrase) && ` ${text} `.includes(` ${phrase} `);
}

const sizes = [
  { family: 'standard', words: ['kids|junior', 'small', 'medium', 'large'] },
  { family: 'coffee', words: ['short', 'tall', 'grande', 'venti', 'trenta'] },
  { family: 'length', words: ['6 inch', 'footlong'] },
];

export function sizeIdentity(name) {
  const count = name.match(/\b(4|6|8|10|12|20) (?:count|ct|pieces?)\b/);
  if (count) return { item: name.replace(count[0], ' ').replace(/ +/g, ' ').trim(), family: 'count', rank: Number(count[1]) };
  for (const { family, words } of sizes) {
    for (const [rank, word] of words.entries()) {
      const matched = name.match(new RegExp(`(?:^| )(${word})$`)) ?? name.match(new RegExp(`^(${word}) `));
      if (matched) return { item: name.replace(matched[0], ' ').trim(), family, rank };
    }
  }
  return { item: name, family: null, rank: null };
}

export function itemIdentity(row, brand) {
  const name = normalizeIdentity(row.canonicalName);
  const item = brand && name.startsWith(`${brand} `) ? name.slice(brand.length + 1) : name;
  return sizeIdentity(item);
}

export function orderedSizes(smaller, larger, family, smallerRank, largerRank) {
  if (larger <= smaller) return false;
  if (family === 'length') return larger >= smaller * 1.7 && larger <= smaller * 2.3;
  if (family === 'count') {
    const expected = smaller / smallerRank * largerRank;
    return larger >= expected * 0.8 && larger <= expected * 1.2;
  }
  return true;
}