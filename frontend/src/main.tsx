import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import { App, ServerApp } from './app/App';
import './styles/global.css';

const queryClient = new QueryClient();
const root = document.getElementById('root');
if (!root) throw new Error('Missing root element');
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>{import.meta.env.VITE_DATA_MODE === 'server' ? <ServerApp/> : <App/>}</HashRouter>
    </QueryClientProvider>
  </StrictMode>,
);
