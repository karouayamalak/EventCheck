import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PublicCatalogProvider } from './context/PublicCatalogContext';
import { TicketsProvider } from './context/TicketsContext';
import { NotificationsProvider } from './context/NotificationsContext';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <TicketsProvider>
        <NotificationsProvider>
          <PublicCatalogProvider>
            <App />
          </PublicCatalogProvider>
        </NotificationsProvider>
      </TicketsProvider>
    </AuthProvider>
  </React.StrictMode>
);
