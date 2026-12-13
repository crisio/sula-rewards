import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth'
import { BRAND } from './brand'
import { isConfigured } from './lib/api'
import Landing from './pages/Landing'
import { TourPanel } from './components/Tour'
import AppShell from './components/AppShell'

// La página de inicio va en el bundle inicial; lo demás se carga al entrar.
const Login = lazy(() => import('./pages/Login'))
const PanelHome = lazy(() => import('./pages/PanelHome'))
const NewProgram = lazy(() => import('./pages/NewProgram'))
const ProgramPage = lazy(() => import('./pages/ProgramPage'))
const StaffCardPage = lazy(() => import('./pages/StaffCardPage'))
const Scan = lazy(() => import('./pages/Scan'))
const Join = lazy(() => import('./pages/Join'))
const PublicCard = lazy(() => import('./pages/PublicCard'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const BackOffice = lazy(() => import('./pages/BackOffice'))
const BoBusinesses = lazy(() => import('./pages/BackOffice').then((m) => ({ default: m.BoBusinesses })))
const Guide = lazy(() => import('./pages/Guide'))
const BoBusiness = lazy(() => import('./pages/BackOffice').then((m) => ({ default: m.BoBusiness })))
// La billetera del cliente (solo marcas con `wallet`)
const AccountShell = lazy(() => import('./components/AccountShell'))
const AccountHome = lazy(() => import('./pages/account/AccountHome'))
const TopUp = lazy(() => import('./pages/account/TopUp'))
const Statement = lazy(() => import('./pages/account/Statement'))
const PayQr = lazy(() => import('./pages/account/PayQr'))
const Transfer = lazy(() => import('./pages/account/Transfer'))
const GiftCardLoad = lazy(() => import('./pages/account/GiftCardLoad'))
const Prizes = lazy(() => import('./pages/account/Prizes'))
const Merchants = lazy(() => import('./pages/account/Merchants'))
// La app del cliente de ClinPays (marcas con `walletHome`): otro diseño sobre la misma billetera
const RewardsApp = lazy(() => import('./components/RewardsApp'))
const RxInicio = lazy(() => import('./pages/rewards/Inicio'))
const RxCuenta = lazy(() => import('./pages/rewards/Cuenta'))
const RxRecargar = lazy(() => import('./pages/rewards/Recargar'))
const RxAgregarTarjeta = lazy(() => import('./pages/rewards/AgregarTarjeta'))
const RxMiQr = lazy(() => import('./pages/rewards/MiQr'))
const RxEstado = lazy(() => import('./pages/rewards/Estado'))
const DemoApp = lazy(() => import('./pages/DemoApp'))

function NeedsApi({ children }: { children: ReactNode }) {
  if (isConfigured) return children
  return (
    <main className="page narrow" style={{ paddingTop: 48 }}>
      <div className="panel stack">
        <h2>Falta conectar la API</h2>
        <p className="muted">Define VITE_API_URL en .env.local (local) o como variable del repositorio en GitHub. Revisa el README.</p>
      </div>
    </main>
  )
}

/** El panel del comercio y la billetera piden sesión; al entrar regresa a donde iba. */
function Private({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />
  return children
}

export default function App() {
  return (
    <Suspense fallback={<p className="center muted" style={{ paddingTop: 80 }}>Cargando…</p>}>
      <Routes>
        <Route index element={<Landing />} />
        <Route path="entrar" element={<NeedsApi><Login /></NeedsApi>} />
        <Route path="guia" element={<Guide />} />
        <Route path="app" element={<NeedsApi><DemoApp /></NeedsApi>} />
        <Route path="unete/:slug" element={<NeedsApi><Join /></NeedsApi>} />
        <Route path="tarjeta/:id" element={<NeedsApi><PublicCard /></NeedsApi>} />
        {/* El panel: con sesión y dentro del marco (menú a la izquierda en computadora y tablet) */}
        <Route element={<NeedsApi><Private><AppShell /></Private></NeedsApi>}>
          <Route path="panel" element={<PanelHome />} />
          <Route path="panel/programas/nuevo" element={<NewProgram />} />
          <Route path="panel/programas/:id" element={<ProgramPage />} />
          <Route path="panel/tarjetas/:id" element={<StaffCardPage />} />
          <Route path="panel/escanear" element={<Scan />} />
          <Route path="panel/asistente" element={<Assistant />} />
          <Route path="panel/tablero" element={<Dashboard />} />
          <Route path="bo" element={<BackOffice />} />
          <Route path="bo/comercios" element={<BoBusinesses />} />
          <Route path="bo/comercios/:id" element={<BoBusiness />} />
        </Route>
        {/* La app del cliente: con sesión, fuera del menú del panel, con su barra de abajo */}
        {BRAND.wallet && BRAND.walletHome && (
          <Route path="cuenta" element={<NeedsApi><Private><RewardsApp /></Private></NeedsApi>}>
            <Route index element={<RxInicio />} />
            <Route path="saldo" element={<RxCuenta />} />
            <Route path="recargar" element={<RxRecargar />} />
            <Route path="recargar/tarjeta" element={<RxAgregarTarjeta />} />
            <Route path="estado" element={<RxEstado />} />
            <Route path="qr" element={<RxMiQr />} />
            <Route path="transferir" element={<Transfer />} />
            <Route path="gift-card" element={<GiftCardLoad />} />
            <Route path="premios" element={<Prizes />} />
            <Route path="comercios" element={<Merchants />} />
          </Route>
        )}
        {BRAND.wallet && !BRAND.walletHome && (
          <Route path="cuenta" element={<NeedsApi><Private><AccountShell /></Private></NeedsApi>}>
            <Route index element={<AccountHome />} />
            <Route path="recargar" element={<TopUp />} />
            <Route path="estado" element={<Statement />} />
            <Route path="qr" element={<PayQr />} />
            <Route path="transferir" element={<Transfer />} />
            <Route path="gift-card" element={<GiftCardLoad />} />
            <Route path="premios" element={<Prizes />} />
            <Route path="comercios" element={<Merchants />} />
          </Route>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <TourPanel />
    </Suspense>
  )
}
