import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/query';
import { App } from './App';
import { applyDemoTiming } from './features/measurement/demo-timing';
import './styles.css';

applyDemoTiming();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

// 홈 화면 설치와 휴대폰 알림용 service worker (캐시는 하지 않음, public/sw.js)
if ('serviceWorker' in navigator && window.isSecureContext)
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
