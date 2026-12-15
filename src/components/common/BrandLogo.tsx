import React, { useState } from 'react';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';

interface BrandLogoProps {
  className?: string;
  iconOnly?: boolean;
  forceTheme?: 'light' | 'dark';
}

export function BrandLogo({
  className = 'h-10 sm:h-11 w-auto',
  iconOnly = false,
  forceTheme,
}: BrandLogoProps) {
  const [lightError, setLightError] = useState(false);
  const [darkError, setDarkError] = useState(false);
  const [iconError, setIconError] = useState(false);

  if (iconOnly) {
    if (iconError) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white font-display font-bold text-sm shrink-0">
          S
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center shrink-0 select-none">
        <img
          src={resolveAssetUrl('/img/favicon.png')}
          alt="SKILLIQ"
          onError={() => setIconError(true)}
          className={`${className} object-contain`}
        />
      </span>
    );
  }

  if (lightError && darkError) {
    return (
      <span
        className={`font-display text-2xl font-bold tracking-tight whitespace-nowrap shrink-0 ${
          forceTheme === 'dark'
            ? 'text-slate-100'
            : forceTheme === 'light'
              ? 'text-slate-900'
              : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        SKILLIQ
      </span>
    );
  }

  if (forceTheme === 'dark') {
    return (
      <span className="inline-flex items-center shrink-0 select-none">
        {!darkError ? (
          <img
            src={resolveAssetUrl('/img/logo_dark.png')}
            alt="SKILLIQ"
            onError={() => setDarkError(true)}
            className={`${className} max-w-none object-contain block`}
          />
        ) : (
          <span className="font-display text-2xl font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            SKILLIQ
          </span>
        )}
      </span>
    );
  }

  if (forceTheme === 'light') {
    return (
      <span className="inline-flex items-center shrink-0 select-none">
        {!lightError ? (
          <img
            src={resolveAssetUrl('/img/logo_light.png')}
            alt="SKILLIQ"
            onError={() => setLightError(true)}
            className={`${className} max-w-none object-contain block`}
          />
        ) : (
          <span className="font-display text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SKILLIQ
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center shrink-0 select-none">
      {!lightError && (
        <img
          src={resolveAssetUrl('/img/logo_light.png')}
          alt="SKILLIQ"
          onError={() => setLightError(true)}
          className={`${className} max-w-none object-contain block dark:hidden`}
        />
      )}
      {!darkError && (
        <img
          src={resolveAssetUrl('/img/logo_dark.png')}
          alt="SKILLIQ"
          onError={() => setDarkError(true)}
          className={`${className} max-w-none object-contain hidden dark:block`}
        />
      )}
    </span>
  );
}
