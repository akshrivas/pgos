import { describe, expect, it } from 'vitest';
import en from './en';
import hi from './hi';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!).sort();
}

describe('acceptance: every screen works fully in Hindi', () => {
  it('Hindi has every English key', () => {
    expect(keys(hi).sort()).toEqual(keys(en).sort());
  });

  it('Hindi strings keep the same placeholders', () => {
    const flat = (o: object, p = ''): Record<string, string> =>
      Object.fromEntries(
        Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? Object.entries(flat(v as object, `${p}${k}.`)) : [[`${p}${k}`, v as string]])),
      );
    const enFlat = flat(en);
    const hiFlat = flat(hi);
    for (const key of Object.keys(enFlat)) {
      expect({ key, p: placeholders(hiFlat[key]!) }).toEqual({ key, p: placeholders(enFlat[key]!) });
    }
  });

  it('no Hindi string is left empty', () => {
    const empty = keys(hi).filter((k) => k.split('.').reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], hi) === '');
    expect(empty).toEqual([]);
  });
});
