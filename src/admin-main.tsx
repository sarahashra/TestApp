import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminApp } from './admin/AdminApp';
import './styles/tokens.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AdminApp onGoStorefront={() => { window.location.href = '/'; }} onDataMutated={() => {}} />
  </StrictMode>
);
