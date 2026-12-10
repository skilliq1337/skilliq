import React from 'react';
import { Globe, Smartphone, Terminal } from 'lucide-react';
import type { PlatformId } from '../../shared/platforms.ts';

interface PlatformBrandIconProps {
  platformId: PlatformId;
  className?: string;
}

export function PlatformBrandIcon({
  platformId,
  className = 'w-5 h-5',
}: PlatformBrandIconProps) {
  switch (platformId) {
    case 'windows':
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
        >
          <path d="M3 5.2L10.9 4v7.4H3V5.2zm8.9-1.35L21 2.5v8.9h-9.1V3.85zM3 12.6h7.9V20L3 18.8v-6.2zm8.9 0H21v8.9l-9.1-1.35V12.6z" />
        </svg>
      );

    case 'macos':
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
        >
          <path d="M16.52 12.64c-.02-2.25 1.84-3.34 1.92-3.39-1.05-1.53-2.68-1.74-3.26-1.77-1.37-.14-2.7.82-3.4.82-.71 0-1.78-.81-2.94-.79-1.5.02-2.89.88-3.66 2.22-1.57 2.72-.4 6.74 1.12 8.95.75 1.08 1.63 2.29 2.79 2.25 1.13-.05 1.56-.72 2.93-.72 1.36 0 1.75.72 2.94.69 1.22-.02 1.98-1.09 2.72-2.18.87-1.26 1.22-2.49 1.24-2.55-.03-.02-2.37-.91-2.4-3.56zM14.29 6.02c.61-.75 1.03-1.78.92-2.82-.89.04-1.97.59-2.6 1.33-.56.65-1.06 1.71-.93 2.72.99.08 2-.5 2.61-1.23z" />
        </svg>
      );

    case 'linux':
      return <Terminal aria-hidden="true" className={className} />;

    case 'web':
      return <Globe aria-hidden="true" className={className} />;

    case 'android':
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
        >
          <path d="M16.6 8.3l1.38-2.39a.46.46 0 10-.8-.46L15.77 7.9a7.77 7.77 0 00-7.54 0L6.82 5.45a.46.46 0 10-.8.46L7.4 8.3A7.07 7.07 0 004 14.33V15h16v-.67a7.07 7.07 0 00-3.4-6.03zM8.85 12.65a.85.85 0 110-1.7.85.85 0 010 1.7zm6.3 0a.85.85 0 110-1.7.85.85 0 010 1.7zM6 16.25V19a1 1 0 002 0v-2.75H6zm10 0V19a1 1 0 002 0v-2.75h-2zM9.25 16.25h5.5V19a1.25 1.25 0 01-2.5 0v-1h-.5v1a1.25 1.25 0 01-2.5 0v-2.75z" />
        </svg>
      );

    case 'ios':
      return <Smartphone aria-hidden="true" className={className} />;
  }
}
