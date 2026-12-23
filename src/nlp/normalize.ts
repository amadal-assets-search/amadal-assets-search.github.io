/** Matching form only. The text the person typed is always kept as typed for display. */
export function normalize(s: string): string {
  return s.normalize('NFKD').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '') // tashkeel, tatweel
    .replace(/[\u0300-\u036f]/g, '')                           // Latin accents (after NFKD)
    .replace(/[أإآٱا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ڤ/g, 'ف').replace(/گ|ڭ/g, 'ك')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/œ/g, 'oe').replace(/[’‘`´]/g, "'");
}

export const isArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

export function tokenize(s: string): string[] {
  return normalize(s).match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu)?.flatMap(w => /^(?:[ldjmtnsc]|qu)'/.test(w) ? [w.slice(w.indexOf("'") + 1)] : [w]) ?? [];
}

/** Arabic glues conjunctions, prepositions and the article to the word: وبالدرون → درون. */
export function variants(w: string): string[] {
  const out = [w];
  if (isArabic(w)) {
    let base = w;
    if (/^[وف]/.test(base) && base.length > 3) out.push(base = base.slice(1));
    const m = /^(?:بال|فال|كال|لل|ال|هال)(.{2,})$/.exec(base); if (m) out.push(m[1], 'ال' + m[1]);
    if (/^[بلفك]/.test(base) && base.length > 3) out.push(base.slice(1), 'ال' + base.slice(1));
    if (!base.startsWith('ال') && base.length > 2) out.push('ال' + base);
  } else {
    if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) out.push(w.slice(0, -1));
    if (w.length > 5 && w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
    const apos = /^(.+)'(?:s|re|ve|ll|d|m)$/.exec(w); if (apos) out.push(apos[1]);
  }
  return [...new Set(out)];
}

export function distance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i), pp = p;
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) {
      n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], pp[j - 2] + 1); // swapped letters
    }
    if (Math.min(...n) > max) return max + 1;
    pp = p; p = n;
  }
  return p[b.length];
}
