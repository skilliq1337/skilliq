export type DesktopPlatform = NodeJS.Platform;

export interface DesktopMenuActions {
  onNavigateDashboard: () => void;
  onNavigateExplore: () => void;
  onOpenSearch: () => void;
  onNavigateSettings: () => void;
  onCheckForUpdates: () => void;
  onReloadApp?: () => void;
  onQuit: () => void;
}

export interface DesktopMenuItemSpec {
  label?: string;
  role?:
    | 'about'
    | 'services'
    | 'hide'
    | 'hideOthers'
    | 'unhide'
    | 'quit'
    | 'undo'
    | 'redo'
    | 'cut'
    | 'copy'
    | 'paste'
    | 'delete'
    | 'selectAll'
    | 'reload'
    | 'togglefullscreen'
    | 'minimize'
    | 'zoom'
    | 'close'
    | 'front'
    | 'windowMenu';
  type?: 'normal' | 'separator' | 'submenu';
  accelerator?: string;
  click?: () => void;
  submenu?: DesktopMenuItemSpec[];
}

/**
 * Builds the cross-platform native Electron application menu.
 *
 * Crucial for macOS (`darwin`): Chromium disables standard Cut/Copy/Paste/Undo/Select All
 * keyboard shortcuts (`Cmd+C`, `Cmd+V`, `Cmd+X`, `Cmd+A`, `Cmd+Z`) inside renderer inputs
 * unless an `Edit` submenu with native Cocoa responder roles is present.
 */
export function buildDesktopApplicationMenuTemplate(
  platform: DesktopPlatform,
  actions: DesktopMenuActions
): DesktopMenuItemSpec[] {
  const isMac = platform === 'darwin';

  const appMenuSubmenu: DesktopMenuItemSpec[] = isMac
    ? [
        { role: 'about' },
        { type: 'separator' },
        {
          label: 'Dashboard',
          accelerator: 'CmdOrCtrl+1',
          click: actions.onNavigateDashboard,
        },
        {
          label: 'Explore Courses',
          accelerator: 'CmdOrCtrl+2',
          click: actions.onNavigateExplore,
        },
        {
          label: 'Search Catalog',
          accelerator: 'CmdOrCtrl+K',
          click: actions.onOpenSearch,
        },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: actions.onNavigateSettings,
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        {
          label: 'Quit SKILLIQ',
          accelerator: 'CmdOrCtrl+Q',
          click: actions.onQuit,
        },
      ]
    : [
        {
          label: 'Dashboard',
          accelerator: 'CmdOrCtrl+1',
          click: actions.onNavigateDashboard,
        },
        {
          label: 'Explore Courses',
          accelerator: 'CmdOrCtrl+2',
          click: actions.onNavigateExplore,
        },
        {
          label: 'Search Catalog',
          accelerator: 'CmdOrCtrl+K',
          click: actions.onOpenSearch,
        },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: actions.onNavigateSettings,
        },
        { type: 'separator' },
        {
          label: 'Quit SKILLIQ',
          accelerator: 'CmdOrCtrl+Q',
          click: actions.onQuit,
        },
      ];

  const editSubmenu: DesktopMenuItemSpec[] = isMac
    ? [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { role: 'selectAll' },
      ]
    : [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ];

  const template: DesktopMenuItemSpec[] = [
    {
      label: 'SKILLIQ',
      submenu: appMenuSubmenu,
    },
    {
      label: 'Edit',
      submenu: editSubmenu,
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        actions.onReloadApp
          ? {
              label: 'Reload',
              accelerator: 'CmdOrCtrl+R',
              click: actions.onReloadApp,
            }
          : { role: 'reload' },
      ],
    },
  ];

  if (isMac) {
    template.push({
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
        { role: 'close' },
      ],
    });
  }

  template.push({
    label: 'Updates',
    submenu: [
      {
        label: 'Check for Updates...',
        click: actions.onCheckForUpdates,
      },
    ],
  });

  return template;
}

export type DesktopWindowCloseAction =
  | 'allow-close'
  | 'hide'
  | 'leave-fullscreen-then-hide';

/**
 * Determines how the main BrowserWindow `close` event should behave per OS.
 *
 * On macOS (`darwin`), closing the window hides to Dock unless explicitly quitting;
 * hiding a window while still in native macOS Fullscreen leaves a broken black Space,
 * so fullscreen must be exited before hiding.
 */
export function resolveDesktopWindowCloseAction(input: {
  platform: DesktopPlatform;
  isQuitting: boolean;
  isFullScreen: boolean;
}): DesktopWindowCloseAction {
  if (input.platform !== 'darwin' || input.isQuitting) {
    return 'allow-close';
  }
  return input.isFullScreen ? 'leave-fullscreen-then-hide' : 'hide';
}
