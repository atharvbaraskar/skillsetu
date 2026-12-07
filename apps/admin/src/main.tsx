import {useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {Feedback} from '@skillsetu/ui/feedback';
import '@skillsetu/ui/tokens.css';

function subscribeToConnection(update: () => void) {
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}

function StaffFoundation() {
  const online = useSyncExternalStore(subscribeToConnection, () => navigator.onLine);
  return (
    <main className="panel">
      <h1>SkillSetu staff console</h1>
      {online ? (
        <Feedback state="empty" title="Staff workspace preview">
          Staff sign-in and verification cases will be available in a later phase.
        </Feedback>
      ) : (
        <Feedback state="offline" title="You’re offline">
          Reconnect to return to the staff preview.
        </Feedback>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StaffFoundation />);
