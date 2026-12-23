import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PublicCatalogProvider } from './context/PublicCatalogContext';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <PublicCatalogProvider>
        <App />
      </PublicCatalogProvider>
    </AuthProvider>
  </React.StrictMode>
);
