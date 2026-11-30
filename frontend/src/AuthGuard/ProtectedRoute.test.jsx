import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { useAuth } from './authGuard';

vi.mock('./authGuard', () => ({ useAuth: vi.fn() }));

function LoginProbe() {
  const location = useLocation();
  return <div data-testid="login-page" data-from={location.state?.from?.pathname || ''} />;
}

function renderProtected(props = {}, initialPath = '/secret') {
  return render(
    <MemoryRouter initialEntries={[initialPath]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route path="/unauthorized" element={<div>Unauthorized page</div>} />
        <Route
          path="/secret"
          element={
            <ProtectedRoute {...props}>
              <div>Secret content</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

test('renders loading indicator while auth state is initializing', () => {
  useAuth.mockReturnValue({ isAuthenticated: () => false, currentUser: null, loading: true });
  renderProtected();
  expect(screen.getByText('Loading...')).toBeInTheDocument();
});

test('redirects unauthenticated users to /login and preserves origin location', () => {
  useAuth.mockReturnValue({ isAuthenticated: () => false, currentUser: null, loading: false });
  renderProtected();
  expect(screen.getByTestId('login-page')).toHaveAttribute('data-from', '/secret');
});

test('allows authenticated users when no role restriction is specified', () => {
  useAuth.mockReturnValue({
    isAuthenticated: () => true,
    currentUser: { type: 'Customer', role: 'customer' },
    loading: false,
  });
  renderProtected();
  expect(screen.getByText('Secret content')).toBeInTheDocument();
});

test('enforces allowedUserTypes case-insensitively across both type and owner/admin role', () => {
  useAuth.mockReturnValue({
    isAuthenticated: () => true,
    currentUser: { type: 'Customer', role: 'owner' },
    loading: false,
  });
  const { unmount } = renderProtected({ allowedUserTypes: ['Owner'] });
  expect(screen.getByText('Secret content')).toBeInTheDocument();
  unmount();

  useAuth.mockReturnValue({
    isAuthenticated: () => true,
    currentUser: { type: 'Customer', role: 'customer' },
    loading: false,
  });
  renderProtected({ allowedUserTypes: ['Admin', 'Owner'] });
  expect(screen.getByText('Unauthorized page')).toBeInTheDocument();
});
