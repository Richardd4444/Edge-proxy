import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AuthCallbackPage } from '../features/auth/AuthCallbackPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RequireAuth, RequireEditor } from '../features/auth/RequireAuth';
import { GlobalRuleEditorPage } from '../features/rules/components/GlobalRuleEditorPage';
import { PathRuleEditorPage } from '../features/rules/components/PathRuleEditorPage';
import { RulesPage } from '../features/rules/components/RulesPage';
import { SimulatorPage } from '../features/simulator/SimulatorPage';
import { StatusPage } from '../features/status/StatusPage';
import { VersionsPage } from '../features/versions/VersionsPage';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/rules" replace /> },
      { path: '/rules', element: <RulesPage /> },
      { path: '/rules/global/edit', element: <RequireEditor><GlobalRuleEditorPage /></RequireEditor> },
      { path: '/rules/paths/new', element: <RequireEditor><PathRuleEditorPage /></RequireEditor> },
      { path: '/rules/paths/:ruleId/edit', element: <RequireEditor><PathRuleEditorPage /></RequireEditor> },
      { path: '/simulator', element: <SimulatorPage /> },
      { path: '/versions', element: <VersionsPage /> },
      { path: '/status', element: <StatusPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
