import { type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "./primitives";

/**
 * A modal on the native <dialog>: focus is trapped, Escape and a click on the backdrop close it,
 * and focus goes back to where it was. Rendered only while open.
 */
export function Dialog({ open, onClose, title, children, actions }: { open: boolean; onClose: () => void; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const titleId = useId();
  // Taking an open dialog off the page skips its close, and with it handing focus back; do that here.
  // Declared before the effect that opens it, so it sees what had focus first.
  useEffect(() => {
    if (!open) return;
    // Run twice (as React's strict mode does), the second run finds focus already inside the dialog.
    const active = document.activeElement;
    if (active instanceof HTMLElement && !ref.current?.contains(active)) before.current = active;
    return () => {
      if (before.current?.isConnected) before.current.focus();
    };
  }, [open]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-body">
        <h2 id={titleId}>{title}</h2>
        {children}
        {actions ? <div className="actions dialog-actions">{actions}</div> : null}
      </div>
    </dialog>
  );
}

/** Asks before something that cannot be undone. The confirm button says what will happen. */
export function ConfirmDialog({ open, title, children, confirmLabel, busy, error, onConfirm, onCancel }: { open: boolean; title: ReactNode; children?: ReactNode; confirmLabel: string; busy?: boolean; error?: string | null; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      actions={
        <>
          <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? "Working…" : confirmLabel}</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </>
      }
    >
      {children ? <div className="dialog-text">{children}</div> : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </Dialog>
  );
}
