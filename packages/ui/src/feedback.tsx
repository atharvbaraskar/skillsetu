import type {ReactNode} from 'react';

type FeedbackProps = {
  state: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
  children?: ReactNode;
  action?: {label: string; run: () => void};
};

export function Feedback({state, title, children, action}: FeedbackProps) {
  return (
    <section className="feedback" data-state={state}>
      <div role={state === 'error' ? 'alert' : 'status'}>
        <h2>{title}</h2>
        {children && <p>{children}</p>}
        {state === 'loading' && <span className="skeleton" aria-hidden="true" />}
      </div>
      {action && <button type="button" onClick={action.run}>{action.label}</button>}
    </section>
  );
}
