import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useApp } from './store/store.tsx'
import { AppShell } from './components/AppShell.tsx'
import { Skeleton } from './components/ui.tsx'
import Landing from './pages/Landing.tsx'
import Auth from './pages/Auth.tsx'
import Onboarding from './pages/Onboarding.tsx'

const Overview = lazy(() => import('./pages/Overview.tsx'))
const Assistant = lazy(() => import('./pages/Assistant.tsx'))
const Documents = lazy(() => import('./pages/Documents.tsx'))
const Transactions = lazy(() => import('./pages/Transactions.tsx'))
const Reconciliation = lazy(() => import('./pages/Reconciliation.tsx'))
const ClientInvoices = lazy(() => import('./pages/ClientInvoices.tsx'))
const Reminders = lazy(() => import('./pages/Reminders.tsx'))
const Tax = lazy(() => import('./pages/Tax.tsx'))
const Reports = lazy(() => import('./pages/Reports.tsx'))
const SettingsPage = lazy(() => import('./pages/Settings.tsx'))

const Splash = () => <div className="mx-auto max-w-3xl space-y-4 p-10"><Skeleton className="h-8 w-48" /><Skeleton className="h-40 w-full" /></div>

function Protected() {
  const { state, data } = useApp()
  if (!state.ready) return <Splash />
  if (!state.mode) return <Navigate to="/connexion" replace />
  if (state.mode !== 'demo' && !data.company?.onboarded) return <Onboarding />
  return <AppShell />
}

export default function App() {
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/connexion" element={<Auth initialMode="signin" />} />
        <Route path="/inscription" element={<Auth initialMode="signup" />} />
        <Route path="/app" element={<Protected />}>
          <Route index element={<Overview />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="documents" element={<Documents />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="rapprochements" element={<Reconciliation />} />
          <Route path="justificatifs" element={<Navigate to="/app/rapprochements?tab=manquants" replace />} />
          <Route path="factures-clients" element={<ClientInvoices />} />
          <Route path="relances" element={<Reminders />} />
          <Route path="tva-charges" element={<Tax />} />
          <Route path="rapports" element={<Reports />} />
          <Route path="parametres" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
