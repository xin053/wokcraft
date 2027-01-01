import { useEffect, useId, useRef } from 'react';
import type { DialogHTMLAttributes, ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidthClass?: string;
  children: ReactNode;
}

type DialogWithClosedBy = DialogHTMLAttributes<HTMLDialogElement> & {
  closedby?: 'any' | 'closerequest' | 'none';
};

function isPointerOutsideRect(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  maxWidthClass = 'max-w-xl',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleNativeClose);

    // Fallback for browsers without native `closedby="any"` support (e.g. Safari/WebKit)
    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    if (!supportsClosedBy) {
      let pressedOutside = false;

      const handlePointerDown = (event: PointerEvent) => {
        if (!dialog.open) return;
        pressedOutside = isPointerOutsideRect(event, dialog);
      };

      const handlePointerUp = (event: PointerEvent) => {
        if (!dialog.open) return;
        if (pressedOutside && isPointerOutsideRect(event, dialog)) {
          dialog.close();
        }
        pressedOutside = false;
      };

      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);

      return () => {
        dialog.removeEventListener('close', handleNativeClose);
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, []);

  const handleCloseButton = () => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      onClose();
    }
  };

  const nativeDialogAttrs: DialogWithClosedBy = {
    closedby: 'any',
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...(nativeDialogAttrs as DialogHTMLAttributes<HTMLDialogElement>)}
      className={[
        'm-auto w-[calc(100%-2rem)] max-h-[85dvh] p-0',
        maxWidthClass,
        'open:flex open:flex-col overflow-hidden overscroll-contain',
        'rounded-2xl border border-stone-200/90 bg-[#fffdf9] text-stone-900 shadow-2xl',
        'dark:border-stone-700/80 dark:bg-stone-900 dark:text-stone-100',
        'backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-stone-950/55 backdrop:backdrop-blur-[2px]',
      ].join(' ')}
    >
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-stone-200/80 bg-[#faf5ec]/90 px-5 py-4 dark:border-stone-800 dark:bg-stone-900/95">
        <h1
          id={titleId}
          className="text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100"
        >
          {title}
        </h1>
        <button
          type="button"
          onClick={handleCloseButton}
          aria-label="关闭对话框"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        {children}
      </div>
    </dialog>
  );
}
