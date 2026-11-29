import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal } from './Modal';

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;
const DialogContext = createContext<Confirm | null>(null);

/** Diálogo de confirmación propio (evita window.confirm, que bloquea la página). */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(value: boolean) => void>(undefined);

  const confirm = useCallback<Confirm>(
    (next) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOptions(next);
      }),
    [],
  );

  const close = (value: boolean) => {
    resolver.current?.(value);
    setOptions(null);
  };

  return (
    <DialogContext.Provider value={confirm}>
      {children}
      <Modal
        open={options !== null}
        size="sm"
        title={options?.title}
        onClose={() => close(false)}
        footer={
          <>
            <button className="btn" onClick={() => close(false)}>
              Cancelar
            </button>
            <button className={`btn ${options?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>
              {options?.confirmLabel ?? 'Confirmar'}
            </button>
          </>
        }
      >
        <div className="muted">{options?.message}</div>
      </Modal>
    </DialogContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const context = useContext(DialogContext);
  if (!context) throw new Error('useConfirm debe usarse dentro de <DialogProvider>');
  return context;
}
