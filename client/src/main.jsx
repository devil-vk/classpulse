import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AuthProvider, RequireAuth } from './auth.jsx';
import { ThemeProvider } from './theme.jsx';
import { ToastProvider } from './components/ui.jsx';
import ColdStartBanner from './components/ColdStartBanner.jsx';
import LoginPage from './pages/LoginPage.jsx';
import CoursesPage from './pages/CoursesPage.jsx';
import CourseLayout from './pages/CourseLayout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import SheetPage from './pages/SheetPage.jsx';
import VivaHistoryPage from './pages/VivaHistoryPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import './styles.css';

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Navigate to="/courses" replace /> },
      { path: '/courses', element: <CoursesPage /> },
      { path: '/profile', element: <ProfilePage /> },
      {
        path: '/courses/:courseId',
        element: <CourseLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'students', element: <SheetPage /> },
          { path: 'viva', element: <VivaHistoryPage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/courses" replace /> },
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <ColdStartBanner />
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
