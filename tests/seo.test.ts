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
  });
});
