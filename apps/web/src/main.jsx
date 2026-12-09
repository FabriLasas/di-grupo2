import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.jsx'
import { listenForInstall } from './lib/install.js'
// Fuentes servidas por la propia web: el navegador no le pasa la IP del cliente a Google Fonts
import '@fontsource/anton/400.css'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/600.css'
import './styles/tokens.css'
import './styles/app.css'

listenForInstall()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </StrictMode>,
)

// Solo para mostrar los avisos de pedidos; no cachea nada.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
