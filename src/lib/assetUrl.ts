/**
 * Resolves local static asset paths against Vite's configured base path
 * (`/` for Web deployments, `./` for Electron `file://` production builds)
 * while leaving external `https:`, `http:`, `data:`, `blob:`, and `file:` URLs untouched.
 */
export function resolveAssetUrl(
  rawPath: string,
  baseUrl?: string
): string {
  if (!rawPath) return rawPath;
  if (/^(https?:|data:|blob:|file:)/i.test(rawPath)) {
    return rawPath;
  }

  const runtimeBase =
    typeof baseUrl === 'string'
      ? baseUrl
      : typeof import.meta !== 'undefined' &&
          typeof import.meta.env?.BASE_URL === 'string'
        ? import.meta.env.BASE_URL
        : '/';

  const normalizedBase = runtimeBase.endsWith('/')
    ? runtimeBase
    : `${runtimeBase}/`;
  const trimmedPath = rawPath.replace(/^\/+/, '');
  return `${normalizedBase}${trimmedPath}`;
}
