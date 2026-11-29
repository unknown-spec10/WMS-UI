import { useEffect, useRef } from 'react';

/**
 * Escape-to-close + initial focus for lightweight modals. `active` lets a modal
 * whose markup is conditionally rendered inside a parent (the admin dialogs)
 * re-run its focus step when it actually appears.
 */
export function useDialogA11y<T extends HTMLElement>(
  onClose: () => void,
  focusSelector: string,
  active = true,
) {
  const dialogRef = useRef<T>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const target = dialogRef.current?.querySelector<HTMLElement>(focusSelector);
    target?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [focusSelector, active]);

  return dialogRef;
}
