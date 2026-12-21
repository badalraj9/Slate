import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './planning.css';
import './workspace.css';
import './studio.css';
import './creative.css';
import './desk.css';
import './grade.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

