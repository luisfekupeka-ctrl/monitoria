import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { Layout } from './components/Layout';

const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Stock = lazy(() => import('./pages/Stock').then(m => ({ default: m.Stock })));
const Notebooks = lazy(() => import('./pages/Notebooks').then(m => ({ default: m.Notebooks })));
const Loans = lazy(() => import('./pages/Loans').then(m => ({ default: m.Loans })));
const Users = lazy(() => import('./pages/Users').then(m => ({ default: m.Users })));
const Reports = lazy(() => import('./pages/Reports').then(m => ({ default: m.Reports })));
const AdminManagement = lazy(() => import('./pages/AdminManagement').then(m => ({ default: m.AdminManagement })));
const TeacherRequest = lazy(() => import('./pages/TeacherRequest'));
const Purchases = lazy(() => import('./pages/Purchases').then(m => ({ default: m.Purchases })));
const PurchaseFormPublic = lazy(() => import('./pages/PurchaseFormPublic'));

function PageLoader() {
  return (
    <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 gap-3">
      <div className="animate-spin rounded-full h-10 w-10 border-3 border-sesi-blue border-t-transparent"></div>
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Carregando...</p>
    </div>
  );
}

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sesi-blue"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" />;
  }

  return <Layout>{children}</Layout>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sesi-blue"></div>
      </div>
    );
  }

  if (!user || user.role !== 'admin') {
    return <Navigate to="/" />;
  }

  return <Layout>{children}</Layout>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NotificationProvider>
          <BrowserRouter>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/r/:token" element={<TeacherRequest />} />
                <Route path="/compras/solicitar" element={<PurchaseFormPublic />} />
                <Route path="/solicitar-compra" element={<PurchaseFormPublic />} />
                
                <Route path="/" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
                <Route path="/estoque" element={<PrivateRoute><Stock /></PrivateRoute>} />
                <Route path="/notebooks" element={<PrivateRoute><Notebooks /></PrivateRoute>} />
                <Route path="/emprestimos" element={<PrivateRoute><Loans /></PrivateRoute>} />
                <Route path="/usuarios" element={<PrivateRoute><Users /></PrivateRoute>} />
                <Route path="/relatorios" element={<PrivateRoute><Reports /></PrivateRoute>} />
                <Route path="/compras" element={<AdminRoute><Purchases /></AdminRoute>} />
                <Route path="/gestao-acesso" element={<AdminRoute><AdminManagement /></AdminRoute>} />
                
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </NotificationProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
