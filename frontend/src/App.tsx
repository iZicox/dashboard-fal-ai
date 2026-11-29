import { lazy, Suspense, type ComponentType } from 'react';
import { Route, Routes } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { Spinner } from './components/ui/Feedback';

// Cada página se carga bajo demanda (bundle inicial más ligero)
const page = <K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => loader().then((module) => ({ default: module[name] })));

const DashboardPage = page(() => import('./pages/DashboardPage'), 'DashboardPage');
const StudioPage = page(() => import('./pages/StudioPage'), 'StudioPage');
const HistoryPage = page(() => import('./pages/HistoryPage'), 'HistoryPage');
const GenerationDetailPage = page(() => import('./pages/GenerationDetailPage'), 'GenerationDetailPage');
const TemplatesPage = page(() => import('./pages/TemplatesPage'), 'TemplatesPage');
const TemplateEditorPage = page(() => import('./pages/TemplateEditorPage'), 'TemplateEditorPage');
const TemplateRunPage = page(() => import('./pages/TemplateRunPage'), 'TemplateRunPage');
const CostsPage = page(() => import('./pages/CostsPage'), 'CostsPage');
const NotFoundPage = page(() => import('./pages/NotFoundPage'), 'NotFoundPage');

const fallback = (
  <div className="page" style={{ alignItems: 'center', paddingTop: 80 }}>
    <Spinner large />
  </div>
);

/** Rutas de la app. Para añadir una sección: crea la página, regístrala aquí y en el menú (AppLayout). */
export function App() {
  return (
    <Suspense fallback={fallback}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="history/:id" element={<GenerationDetailPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="templates/new" element={<TemplateEditorPage />} />
          <Route path="templates/:id" element={<TemplateRunPage />} />
          <Route path="templates/:id/edit" element={<TemplateEditorPage />} />
          <Route path="costs" element={<CostsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
