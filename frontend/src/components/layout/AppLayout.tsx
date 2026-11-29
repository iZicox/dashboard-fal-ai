import { AlertTriangle, History, LayoutDashboard, LayoutTemplate, Sparkles, Wallet, Wand2 } from 'lucide-react';
import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Spinner } from '../ui/Feedback';
import { useHealth } from '../../api/hooks';

const NAV = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard, end: true },
  { to: '/studio', label: 'Estudio', icon: Wand2 },
  { to: '/history', label: 'Historial', icon: History },
  { to: '/templates', label: 'Plantillas', icon: LayoutTemplate },
];
const NAV_CONTROL = [{ to: '/costs', label: 'Gastos', icon: Wallet }];

export function AppLayout() {
  const health = useHealth();
  const backendDown = health.isError;
  const dbDown = health.data?.database === 'down';
  const falMissing = health.data && !health.data.fal.configured;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">
            <Sparkles size={18} />
          </div>
          <div>
            <div className="brand-name">fal Studio</div>
            <div className="brand-sub">IA generativa de imágenes</div>
          </div>
        </div>

        <nav className="nav">
          <div className="nav-section">Crear</div>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={17} /> {label}
            </NavLink>
          ))}
          <div className="nav-section">Control</div>
          {NAV_CONTROL.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={17} /> {label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-line">
            <span className={`dot ${backendDown ? 'bad' : health.data ? 'good' : ''}`} />
            API {backendDown ? 'desconectada' : health.data ? 'conectada' : '…'}
          </div>
          <div className="status-line">
            <span className={`dot ${dbDown || backendDown ? 'bad' : health.data ? 'good' : ''}`} />
            MySQL {dbDown || backendDown ? 'sin conexión' : health.data ? 'conectado' : '…'}
          </div>
          <div className="status-line">
            <span className={`dot ${falMissing ? 'warn' : health.data ? 'good' : ''}`} />
            fal.ai {falMissing ? 'sin FAL_KEY' : health.data ? 'configurado' : '…'}
          </div>
        </div>
      </aside>

      <main className="main">
        {(backendDown || dbDown || falMissing) && (
          <div className="page" style={{ paddingBottom: 0 }}>
            {backendDown && (
              <div className="banner danger">
                <AlertTriangle size={16} />
                <div>
                  No hay conexión con el backend. Arráncalo con <code>npm run dev</code> desde la raíz del proyecto.
                </div>
              </div>
            )}
            {dbDown && (
              <div className="banner danger">
                <AlertTriangle size={16} />
                <div>
                  El backend no llega a MySQL. Levanta la base de datos con <code>npm run db:up</code>.
                </div>
              </div>
            )}
            {falMissing && (
              <div className="banner warning">
                <AlertTriangle size={16} />
                <div>
                  Falta la clave de fal.ai. Añade <code>FAL_KEY=…</code> al fichero <code>.env</code> de la raíz del proyecto y
                  reinicia el backend. Puedes crearla en fal.ai → Dashboard → Keys.
                </div>
              </div>
            )}
          </div>
        )}
        <Suspense fallback={<div className="page" style={{ alignItems: 'center', paddingTop: 80 }}><Spinner large /></div>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
