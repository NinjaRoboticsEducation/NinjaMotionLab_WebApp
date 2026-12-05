import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { CloseCircleIcon } from './icons';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** When provided, the body is a <form>; OK submits it. Return false to keep the dialog open. */
  onSubmit?: () => void | boolean | Promise<void | boolean>;
  children: ReactNode;
  okLabel?: string;
  cancelLabel?: string;
  okDisabled?: boolean;
  /** Hide the OK/Cancel footer (for custom footers). */
  hideFooter?: boolean;
  size?: 'default' | 'wide' | 'xwide';
  describedBy?: string;
}

/**
 * Centered blue-header modal. Uses native <dialog>.showModal() so the browser
 * provides the inert page, focus containment, Esc dismissal and focus return.
 */
export function Modal({
  open,
  title,
  onClose,
  onSubmit,
  children,
  okLabel = 'OK',
  cancelLabel = 'Cancel',
  okDisabled,
  hideFooter,
  size = 'default',
  describedBy,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  // Esc / back gesture fires `cancel`; route through onClose so React state stays the source of truth.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSubmit) return onClose();
    const r = await onSubmit();
    if (r !== false) onClose();
  };

  const cls = `nml-modal${size === 'wide' ? ' nml-modal--wide' : size === 'xwide' ? ' nml-modal--xwide' : ''}`;

  return (
    <dialog ref={ref} className={cls} aria-labelledby={titleId} aria-describedby={describedBy}>
      {open && (
        <form onSubmit={submit} noValidate style={{ display: 'contents' }}>
          <header className="nml-modal__header">
            <button type="button" className="nml-modal__close" onClick={onClose} aria-label={`Close ${title}`}>
              <CloseCircleIcon />
            </button>
            <h1 id={titleId}>{title}</h1>
          </header>
          <div className="nml-modal__body">{children}</div>
          {!hideFooter && (
            <footer className="nml-modal__footer">
              <button type="submit" className="nml-btn" disabled={okDisabled}>
                {okLabel}
              </button>
              <button type="button" className="nml-btn" onClick={onClose}>
                {cancelLabel}
              </button>
            </footer>
          )}
        </form>
      )}
    </dialog>
  );
}
