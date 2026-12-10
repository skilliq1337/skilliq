import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en.ts';
import { fr } from '../src/i18n/fr.ts';
import { es } from '../src/i18n/es.ts';
import { ar } from '../src/i18n/ar.ts';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return collectKeys(v as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe('Internationalization (EN, FR, ES, AR) & RTL Completeness', () => {
  it('ensures FR, ES, and AR contain every translation key defined in EN', () => {
    const baseKeys = collectKeys(en as unknown as Record<string, unknown>).sort();
    expect(collectKeys(fr as unknown as Record<string, unknown>).sort()).toEqual(baseKeys);
    expect(collectKeys(es as unknown as Record<string, unknown>).sort()).toEqual(baseKeys);
    expect(collectKeys(ar as unknown as Record<string, unknown>).sort()).toEqual(baseKeys);
  });

  it('contains non-empty Arabic translations for RTL layout', () => {
    expect(ar.auth.welcomeHeadline.length).toBeGreaterThan(10);
    expect(ar.learning.syllabus.length).toBeGreaterThan(4);
    expect(ar.certificates.title.length).toBeGreaterThan(4);
  });
});
