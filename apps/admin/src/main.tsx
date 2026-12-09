import { createRoot } from 'react-dom/client';
import { ToastProvider } from '@skillsetu/ui/kit';
import '@skillsetu/ui/skillsetu.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <App />
  </ToastProvider>,
);
