import React from 'react';
import { ModernNavbar } from './ModernNavbar.tsx';
import type { AppRoute } from '../../shared/types.ts';

interface DesktopTitleBarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenCourse?: (courseId: string) => void;
  onOpenSearch: () => void;
}

export function DesktopTitleBar({
  activeRoute,
  onNavigate,
  onOpenCourse,
  onOpenSearch,
}: DesktopTitleBarProps) {
  return (
    <ModernNavbar
      activeRoute={activeRoute}
      onNavigate={onNavigate}
      onOpenCourse={onOpenCourse}
      onOpenSearch={onOpenSearch}
      showDesktopControls={true}
    />
  );
}
