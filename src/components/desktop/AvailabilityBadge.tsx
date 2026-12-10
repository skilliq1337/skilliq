import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import type { PlatformAvailabilityStatus } from '../../shared/platforms.ts';

interface AvailabilityBadgeProps {
  status: PlatformAvailabilityStatus;
  availableLabel: string;
  comingSoonLabel: string;
}

export function AvailabilityBadge({
  status,
  availableLabel,
  comingSoonLabel,
}: AvailabilityBadgeProps) {
  if (status === 'available') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
        <span>{availableLabel}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
      <Clock aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span>{comingSoonLabel}</span>
    </span>
  );
}
