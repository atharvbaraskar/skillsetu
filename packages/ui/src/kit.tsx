'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';
import { statusText, type Lang } from './format.ts';

export { Icon, type IconName };

/** One status chip everywhere: the colour comes from the status, the words from the reader's language. */
export function StatusBadge({ status, label, lang = 'en' }: { status: string; label?: string; lang?: Lang }) {
  const cls = status.toLowerCase().replace(/\s/g, '-');
  return (
    <span className={`status-badge status-${cls}`}>
      <i />
      {label ?? statusText(status, lang)}
    </span>
  );
}

export function StatCard({ icon, label, value, note }: { icon: IconName; label: string; value: ReactNode; note: string }) {
  return (
    <div className="stat-card">
      <span className="stat-icon">
        <Icon name={icon} size={19} />
      </span>
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

export function EmptyState({ icon = 'Search', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <Icon name={icon} size={28} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Modal({ title, kicker, icon, onClose, children, wide }: { title: string; kicker?: string; icon?: IconName; onClose: () => void; children: ReactNode; wide?: boolean | 'xl' }) {
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    card.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={card} style={wide ? { width: wide === 'xl' ? 'min(100%, 1040px)' : 'min(100%, 620px)' } : undefined}>
        <button className="modal-close icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="X" />
        </button>
        {icon && (
          <div className="modal-icon">
            <Icon name={icon} size={24} />
          </div>
        )}
        {kicker && <span className="section-kicker">{kicker}</span>}
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

type ToastFn = (message: string) => void;
const ToastContext = createContext<ToastFn>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4200);
    return () => clearTimeout(timer);
  }, [message]);
  const show = useCallback((m: string) => setMessage(m), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite">
        {message && (
          <div className="toast" role="status">
            <Icon name="CheckCircle2" />
            {message}
            <button onClick={() => setMessage('')} aria-label="Dismiss">
              <Icon name="X" size={15} />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-line" style={{ width: `${90 - i * 17}%` }} />
      ))}
    </div>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="rating" aria-label={`${value.toFixed(1)} out of 5`}>
      <Icon name="Star" size={14} fill="currentColor" />
      {value.toFixed(1)}
    </span>
  );
}

/** A failed load: plain message plus "Try again" (blueprint §5 standard states). */
export function ErrorState({ title, children, retryLabel, onRetry }: { title: string; children?: ReactNode; retryLabel: string; onRetry: () => void }) {
  return (
    <div className="empty-state error-state" role="alert">
      <Icon name="AlertTriangle" size={28} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      <button className="btn btn-outline" onClick={onRetry}>
        <Icon name="RefreshCw" size={15} /> {retryLabel}
      </button>
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirm: string;
  cancel: string;
  /** Red confirm button, for actions that cannot be undone. */
  danger?: boolean;
}
type Ask = (options: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Ask>(async (o) => window.confirm(o.title));
/** "Are you sure?" before destructive actions: const confirm = useConfirm(); if (await confirm({...})) ... */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(answer: boolean) => void>(undefined);
  const ask = useCallback<Ask>((options) => {
    resolver.current?.(false);
    setRequest(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);
  const answer = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = undefined;
    setRequest(null);
  }, []);
  const cancel = useCallback(() => answer(false), [answer]);
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {request && (
        <Modal title={request.title} icon={request.danger ? 'AlertTriangle' : 'CircleHelp'} onClose={cancel}>
          {request.body && <p>{request.body}</p>}
          <div className="confirm-actions">
            <button className="btn btn-quiet" onClick={cancel}>{request.cancel}</button>
            <button className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => answer(true)}>{request.confirm}</button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmContext);
