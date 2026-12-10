import React from 'react';
import {
  BookOpen,
  Briefcase,
  Code2,
  Globe,
  Link2,
  Sparkles,
  Video,
} from 'lucide-react';
import type { UserWebsiteIcon } from '../../shared/types.ts';

export type SocialPlatformKey =
  | 'github'
  | 'linkedin'
  | 'twitter'
  | 'youtube'
  | 'discord'
  | 'telegram'
  | 'whatsapp'
  | 'reddit'
  | 'twitch'
  | 'kick'
  | 'website';

export interface SocialPlatformMeta {
  key: SocialPlatformKey;
  label: string;
  placeholder: string;
  accentClass: string;
}

export const SOCIAL_PLATFORM_META: SocialPlatformMeta[] = [
  {
    key: 'github',
    label: 'GitHub',
    placeholder: 'https://github.com/username or @username',
    accentClass: 'text-slate-900 dark:text-white',
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'https://linkedin.com/in/username',
    accentClass: 'text-sky-700 dark:text-sky-400',
  },
  {
    key: 'twitter',
    label: 'X / Twitter',
    placeholder: 'https://x.com/username or @username',
    accentClass: 'text-slate-900 dark:text-white',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    placeholder: 'https://youtube.com/@handle',
    accentClass: 'text-red-600 dark:text-red-400',
  },
  {
    key: 'discord',
    label: 'Discord',
    placeholder: 'https://discord.gg/invite or server URL',
    accentClass: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    key: 'telegram',
    label: 'Telegram',
    placeholder: 'https://t.me/username or @username',
    accentClass: 'text-sky-500 dark:text-sky-400',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    placeholder: 'https://wa.me/1234567890 or +1234567890',
    accentClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'reddit',
    label: 'Reddit',
    placeholder: 'https://reddit.com/u/username or u/username',
    accentClass: 'text-orange-600 dark:text-orange-400',
  },
  {
    key: 'twitch',
    label: 'Twitch',
    placeholder: 'https://twitch.tv/channel or @channel',
    accentClass: 'text-purple-600 dark:text-purple-400',
  },
  {
    key: 'kick',
    label: 'Kick',
    placeholder: 'https://kick.com/channel or @channel',
    accentClass: 'text-lime-600 dark:text-lime-400',
  },
];

export const WEBSITE_ICON_OPTIONS: Array<{ value: UserWebsiteIcon; label: string }> = [
  { value: 'globe', label: 'Globe' },
  { value: 'code', label: 'Code / Dev' },
  { value: 'briefcase', label: 'Portfolio' },
  { value: 'book', label: 'Blog / Docs' },
  { value: 'video', label: 'Media' },
  { value: 'sparkles', label: 'Featured' },
  { value: 'link', label: 'Link' },
];

export function WebsiteLinkIcon({
  icon = 'globe',
  className = 'w-4 h-4',
}: {
  icon?: UserWebsiteIcon;
  className?: string;
}) {
  switch (icon) {
    case 'code':
      return <Code2 className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'link':
      return <Link2 className={className} />;
    case 'globe':
    default:
      return <Globe className={className} />;
  }
}

export function SocialPlatformIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: SocialPlatformKey;
  className?: string;
}) {
  switch (platform) {
    case 'github':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.24 2.75.12 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M20.45 2H3.55A1.55 1.55 0 0 0 2 3.55v16.9A1.55 1.55 0 0 0 3.55 22h16.9A1.55 1.55 0 0 0 22 20.45V3.55A1.55 1.55 0 0 0 20.45 2ZM8.1 19H5.2V9.7h2.9V19ZM6.65 8.43a1.68 1.68 0 1 1 0-3.36 1.68 1.68 0 0 1 0 3.36ZM19 19h-2.9v-4.7c0-1.12-.02-2.56-1.56-2.56-1.56 0-1.8 1.22-1.8 2.48V19h-2.9V9.7h2.78v1.27h.04c.39-.73 1.33-1.5 2.74-1.5 2.93 0 3.6 1.93 3.6 4.44V19Z" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.9 2H22l-6.77 7.74L23.2 22h-6.25l-4.9-6.4L6.45 22H3.34l7.24-8.28L2.8 2h6.4l4.43 5.85L18.9 2Zm-1.1 18h1.73L8.27 3.9H6.42L17.8 20Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.56A3.02 3.02 0 0 0 .5 6.2C0 8.08 0 12 0 12s0 3.92.5 5.8a3.02 3.02 0 0 0 2.12 2.14C4.5 20.5 12 20.5 12 20.5s7.5 0 9.38-.56a3.02 3.02 0 0 0 2.12-2.14C24 15.92 24 12 24 12s0-3.92-.5-5.8ZM9.6 15.6V8.4l6.24 3.6-6.24 3.6Z" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M20.32 4.37a19.8 19.8 0 0 0-4.93-1.53c-.21.38-.46.89-.63 1.3a18.2 18.2 0 0 0-5.52 0c-.17-.41-.42-.92-.64-1.3a19.7 19.7 0 0 0-4.93 1.53C.55 9.04-.3 13.59.13 18.08a19.9 19.9 0 0 0 6.05 3.07c.49-.67.92-1.37 1.29-2.12-.71-.27-1.39-.6-2.04-.98.17-.13.34-.26.5-.4 3.93 1.82 8.21 1.82 12.1 0 .16.14.33.27.5.4-.65.38-1.33.71-2.04.98.37.75.8 1.45 1.29 2.12a19.9 19.9 0 0 0 6.06-3.07c.5-5.2-.85-9.71-3.52-13.71ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Zm7.96 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.9 3.6 2.4 11.1c-.85.34-.84 1.55.02 1.86l4.74 1.68 1.83 5.83c.24.75 1.19.97 1.74.41l2.74-2.79 5.26 3.88c.64.47 1.56.13 1.74-.65l3.08-16.5c.17-.9-.72-1.63-1.65-1.22ZM9.4 14.3l8.8-5.5-5.95 6.8-.23 3.17-1.45-4.38-4.23-1.42 11.86-4.67Z" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12.04 2a9.94 9.94 0 0 0-8.46 15.17L2 22l4.97-1.55A9.95 9.95 0 1 0 12.04 2Zm5.8 14.08c-.24.69-1.42 1.32-1.97 1.4-.52.08-1.18.11-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5.01-4.38-5.16-4.58-.15-.2-1.23-1.64-1.23-3.12 0-1.48.77-2.21 1.05-2.51.27-.3.6-.38.8-.38h.58c.18 0 .44-.07.69.52.25.6.86 2.09.93 2.24.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.31.32-.13.63.18.3.8 1.31 1.72 2.13 1.18 1.05 2.18 1.38 2.49 1.53.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.77.83 2.07.98.3.15.5.23.58.36.07.13.07.75-.17 1.44Z" />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M22 12a2.5 2.5 0 0 0-4.27-1.76c-1.45-.97-3.41-1.6-5.58-1.67l1.17-3.7 3.22.76a1.85 1.85 0 1 0 .22-1.3l-3.83-.9a.7.7 0 0 0-.82.46l-1.35 4.28c-2.22.05-4.22.68-5.7 1.67A2.5 2.5 0 1 0 3.4 13.7a4.6 4.6 0 0 0-.06.74c0 3.74 3.88 6.76 8.66 6.76s8.66-3.02 8.66-6.76c0-.25-.02-.5-.06-.74A2.5 2.5 0 0 0 22 12ZM8.5 13.2a1.35 1.35 0 1 1 2.7 0 1.35 1.35 0 0 1-2.7 0Zm6.86 3.76c-.9.9-2.61.97-3.36.97-.75 0-2.46-.07-3.36-.97a.65.65 0 0 1 .92-.92c.56.56 1.77.67 2.44.67.67 0 1.88-.11 2.44-.67a.65.65 0 1 1 .92.92Zm-.16-2.41a1.35 1.35 0 1 1 0-2.7 1.35 1.35 0 0 1 0 2.7Z" />
        </svg>
      );
    case 'twitch':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4.3 2 3 5.4V19h4.6v3h3.2l2.9-3h4.2L21 15.9V2H4.3Zm14.9 12.8-3 3H12l-2.8 2.8V17.8H5.4V3.8h13.8v11ZM15 7.2h1.8v5.2H15V7.2Zm-4.8 0H12v5.2h-1.8V7.2Z" />
        </svg>
      );
    case 'kick':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 3h5.5v5.5H12V6h2.5V3H20v5.5h-2.5V11H15v2h2.5v2.5H20V21h-5.5v-3H12v-2.5H9.5V21H4V3Z" />
        </svg>
      );
    case 'website':
    default:
      return <Globe className={className} />;
  }
}
