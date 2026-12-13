import { createRoot } from 'react-dom/client';
import { ConfirmProvider, ToastProvider } from '@skillsetu/ui/kit';
import '@skillsetu/ui/skillsetu.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  </ToastProvider>,
);
