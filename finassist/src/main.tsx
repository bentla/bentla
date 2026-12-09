import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { AppProvider } from './store/store.tsx'
import { Toaster } from './components/ui.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><AppProvider><App /><Toaster /></AppProvider></BrowserRouter></StrictMode>,
)
