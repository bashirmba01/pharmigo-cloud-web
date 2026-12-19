/** True for Ctrl+K / Cmd+K global-search shortcut. */
export const isGlobalSearchShortcut = (e: { ctrlKey?: boolean; metaKey?: boolean; key?: string }): boolean =>
  Boolean((e.ctrlKey || e.metaKey) && (e.key || '').toLowerCase() === 'k');
