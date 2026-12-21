import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRIMARY_SITE_ORIGIN, resolveSeoMeta } from '../src/lib/seo.ts';

describe('SEO configuration & dynamic meta resolver', () => {
  it('canonicalizes vercel.app previews and production host to https://skilliq1337.online', () => {
    const fromVercel = resolveSeoMeta({
      route: 'explore',
      origin: 'https://skilliq-1337.vercel.app',
    });
    expect(fromVercel.canonicalUrl).toBe(`${PRIMARY_SITE_ORIGIN}/courses`);
    expect(fromVercel.robots).toContain('index, follow');

    const fromProd = resolveSeoMeta({
      route: 'projects',
      origin: 'https://skilliq1337.online',
    });
    expect(fromProd.canonicalUrl).toBe(`${PRIMARY_SITE_ORIGIN}/projects`);
  });

  it('marks private authenticated and auth routes as noindex', () => {
    expect(resolveSeoMeta({ route: 'admin' }).robots).toBe('noindex, nofollow');
    expect(resolveSeoMeta({ route: 'settings' }).robots).toBe('noindex, nofollow');
    expect(resolveSeoMeta({ route: 'community' }).robots).toBe('noindex, nofollow');
    expect(resolveSeoMeta({ route: 'login' }).robots).toBe('noindex, nofollow');
  });

  it('supports indexable legal policy pages and dynamic entity canonical URLs with JSON-LD', () => {
    for (const legalRoute of ['privacy', 'terms', 'cookies', 'accessibility'] as const) {
      const meta = resolveSeoMeta({ route: legalRoute, origin: 'https://skilliq1337.online' });
      expect(meta.canonicalUrl).toBe(`${PRIMARY_SITE_ORIGIN}/${legalRoute}`);
      expect(meta.robots).toContain('index, follow');
    }

    const courseMeta = resolveSeoMeta({
      route: 'course-details',
      canonicalPath: '/courses/abc-123',
      customTitle: 'React Mastery — SKILLIQ',
      customDescription: 'Learn React step by step.',
      imageUrl: 'https://img.youtube.com/vi/abc/hqdefault.jpg',
      ogType: 'article',
      jsonLd: { '@context': 'https://schema.org', '@type': 'Course', name: 'React Mastery' },
      origin: 'https://skilliq-1337.vercel.app',
    });
    expect(courseMeta.canonicalUrl).toBe(`${PRIMARY_SITE_ORIGIN}/courses/abc-123`);
    expect(courseMeta.robots).toContain('index, follow');
    expect(courseMeta.imageUrl).toBe('https://img.youtube.com/vi/abc/hqdefault.jpg');
    expect(courseMeta.ogType).toBe('article');
    expect(courseMeta.jsonLd?.['@type']).toBe('Course');
  });

  it('ships valid robots.txt, sitemap.xml, and OG tags in index.html for skilliq1337.online', () => {
    const root = process.cwd();
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const robots = fs.readFileSync(path.join(root, 'public/robots.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8');

    expect(indexHtml).toContain('rel="canonical" href="https://skilliq1337.online/"');
    expect(indexHtml).toContain('property="og:image" content="https://skilliq1337.online/img/og-image.jpg"');
    expect(indexHtml).toContain('application/ld+json');
    expect(indexHtml).not.toContain('skilliq-1337.vercel.app');
    expect(robots).toContain('Sitemap: https://skilliq1337.online/sitemap.xml');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/courses</loc>');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/projects</loc>');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/privacy</loc>');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/terms</loc>');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/cookies</loc>');
    expect(sitemap).toContain('<loc>https://skilliq1337.online/accessibility</loc>');
  });
});

