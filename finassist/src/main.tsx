import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { AppProvider } from './store/store.tsx'
import { Toaster } from './components/ui.tsx'

// Build « page hébergée » (VITE_MEMORY_ROUTER=1) : routage en mémoire, car l'URL de l'hébergeur ne peut pas porter de chemins.
const Router = import.meta.env.VITE_MEMORY_ROUTER ? MemoryRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode><Router><AppProvider><App /><Toaster /></AppProvider></Router></StrictMode>,
)
