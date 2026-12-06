import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Feedback} from '@skillsetu/ui/feedback';
import '@skillsetu/ui/tokens.css';

function Examples() {
  const [retried, setRetried] = useState(false);
  return <>
    <h1>Feedback component examples</h1>
    <Feedback state="loading" title="Loading cases…" />
    {retried
      ? <Feedback state="empty" title="No cases to review" />
      : <Feedback state="error" title="Cases could not load" action={{label: 'Retry example', run: () => setRetried(true)}} />}
    <Feedback state="offline" title="You’re offline">Reconnect to see updates.</Feedback>
  </>;
}
createRoot(document.getElementById('root')!).render(<Examples />);
