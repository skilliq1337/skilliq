import React from 'react';
import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  isDark: boolean;
  onToggle: () => void;
  lightLabel: string;
  darkLabel: string;
  variant?: 'switch' | 'icon';
  className?: string;
}

/**
 * Modern light/dark theme toggle with GPU-accelerated spring thumb glide,
 * subtle ambient sky/night micro-details, RTL-safe motion, and clean keyboard focus.
 */
export function ThemeToggle({
  isDark,
  onToggle,
  lightLabel,
  darkLabel,
  variant = 'switch',
  className = '',
}: ThemeToggleProps) {
  const actionLabel = isDark ? lightLabel : darkLabel;

  if (variant === 'icon') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={actionLabel}
        title={actionLabel}
        onClick={onToggle}
        className={`group relative inline-flex w-9 h-9 rounded-xl border items-center justify-center overflow-hidden transition-all duration-300 ease-out active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 shrink-0 cursor-pointer ${
          isDark
            ? 'border-slate-700/80 bg-slate-900/90 hover:bg-slate-800/90 text-blue-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'border-slate-200/90 bg-white/95 hover:bg-amber-50/60 text-amber-500 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
        } ${className}`}
      >
        <span className="relative w-4 h-4 flex items-center justify-center">
          <Sun
            aria-hidden="true"
            className={`absolute w-4 h-4 text-amber-500 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isDark
                ? 'rotate-90 scale-0 opacity-0'
                : 'rotate-0 scale-100 opacity-100 group-hover:rotate-12'
            }`}
          />
          <Moon
            aria-hidden="true"
            className={`absolute w-4 h-4 text-sky-300 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isDark
                ? 'rotate-0 scale-100 opacity-100 group-hover:-rotate-12'
                : '-rotate-90 scale-0 opacity-0'
            }`}
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={actionLabel}
      title={actionLabel}
      onClick={onToggle}
      className={`group relative inline-flex items-center w-[58px] h-8 p-[3px] rounded-full border overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950 shrink-0 cursor-pointer ${
        isDark
          ? 'bg-gradient-to-r from-[#0f172a] via-[#131d38] to-[#1e293b] border-slate-700/80 shadow-[inset_0_1px_3px_rgba(0,0,0,0.55),0_1px_2px_rgba(0,0,0,0.2)]'
          : 'bg-gradient-to-r from-sky-100/90 via-slate-100/95 to-indigo-100/70 border-slate-200/90 shadow-[inset_0_1px_3px_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.03)]'
      } ${className}`}
    >
      {/* Ambient night micro-stars (visible in dark mode) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          isDark ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="absolute start-[10px] top-[9px] w-[3px] h-[3px] rounded-full bg-sky-200/90 shadow-[0_0_4px_rgba(186,230,253,0.9)]" />
        <span className="absolute start-[18px] top-[18px] w-[2px] h-[2px] rounded-full bg-indigo-200/75" />
        <span className="absolute start-[22px] top-[8px] w-[1.5px] h-[1.5px] rounded-full bg-white/80" />
      </span>

      {/* Ambient day horizon dots (visible in light mode) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          isDark ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="absolute end-[9px] top-[11px] w-3 h-1.5 rounded-full bg-white/80 blur-[0.3px]" />
        <span className="absolute end-[14px] top-[17px] w-2 h-1 rounded-full bg-white/70" />
      </span>

      {/* Sliding precision thumb */}
      <span
        aria-hidden="true"
        className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isDark
            ? 'ltr:translate-x-[26px] rtl:-translate-x-[26px] bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 border border-sky-400/25 shadow-[0_2px_8px_rgba(0,0,0,0.45),0_0_10px_rgba(56,189,248,0.22)]'
            : 'translate-x-0 bg-gradient-to-br from-white via-amber-50/90 to-amber-100/70 border border-amber-200/70 shadow-[0_2px_6px_rgba(245,158,11,0.22),0_1px_2px_rgba(15,23,42,0.08)]'
        }`}
      >
        <Sun
          className={`absolute w-3.5 h-3.5 text-amber-500 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isDark
              ? 'rotate-90 scale-0 opacity-0'
              : 'rotate-0 scale-100 opacity-100 group-hover:rotate-[20deg]'
          }`}
        />
        <Moon
          className={`absolute w-3.5 h-3.5 text-sky-300 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isDark
              ? 'rotate-0 scale-100 opacity-100 group-hover:-rotate-12'
              : '-rotate-90 scale-0 opacity-0'
          }`}
        />
      </span>
    </button>
  );
}
