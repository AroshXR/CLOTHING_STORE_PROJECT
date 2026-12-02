import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import AppShell from './AppShell';
import { useAuth } from '../../AuthGuard/authGuard';
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: vi.fn() }));
vi.mock('../../config/branding', () => ({ useBranding: () => ({ branding: { name: 'Sample store', logoUrl: '', tagline: 'Made for you', socialLinks: {} } }) }));
vi.mock('../../config/api', () => ({ mediaUrl: path => path }));
beforeEach(() => {
  useAuth.mockReturnValue({ currentUser: null, isAuthenticated: () => false, logout: vi.fn() });
  window.scrollTo = vi.fn();
});
function show(path = '/') {
  render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <AppShell><Routes>
      <Route path="/" element={<h1>Home page</h1>} />
      <Route path="/outlet" element={<h1>Shop page</h1>} />
      <Route path="/owner" element={<h1>Owner overview</h1>} />
    </Routes></AppShell>
  </MemoryRouter>);
}
test('every route shares one header, footer and main landmark', () => {
  show();
  expect(screen.getAllByRole('banner')).toHaveLength(1);
  expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  expect(screen.getAllByRole('main')).toHaveLength(1);
  expect(screen.getByRole('navigation', { name: 'Page navigation' })).toBeInTheDocument();
  expect(within(screen.getByRole('main')).getByRole('button', { name: 'Go back' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Page navigation' })).queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main-content');
  fireEvent.click(screen.getByRole('link', { name: 'Shop', exact: true }));
  expect(screen.getByRole('heading', { name: 'Shop page' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Shop', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(document.activeElement).toBe(screen.getByRole('main'));
  expect(screen.getAllByRole('banner')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Go to top' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Go to bottom' })).toBeInTheDocument();
});
test('mobile navigation closes on a route change and on Escape', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('link', { name: 'Shop', exact: true }));
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
});

test('the site header sign-in returns an active customizer to its saved browser draft', () => {
  function SignInProbe() { const location = useLocation(); return <output data-testid="sign-in-state">{JSON.stringify(location.state)}</output>; }
  render(<MemoryRouter initialEntries={['/customizer?garment=hoodie']}><AppShell><Routes>
    <Route path="/customizer" element={<h1>Design studio</h1>} /><Route path="/login" element={<SignInProbe />} />
  </Routes></AppShell></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'Sign in', exact: true }));
  expect(JSON.parse(screen.getByTestId('sign-in-state').textContent)).toEqual({ from: { pathname: '/customizer', search: '?resume=true' } });
});
test('the garment catalog uses the site layout and query navigation opens the editor layout', () => {
  render(<MemoryRouter initialEntries={['/customizer']}><AppShell>
    <Link to="/customizer?garment=hoodie">Open hoodie studio</Link>
    <Link to="/customizer?edit=true&id=draft-1">Edit a saved draft</Link>
    <Link to="/customizer?resume=true">Resume a design</Link>
    <Link to="/customizer">Choose a garment</Link>
  </AppShell></MemoryRouter>);
  const main = screen.getByRole('main');
  expect(main).toHaveClass('ui-page--landing');
  expect(main).toHaveAttribute('data-page', 'customizer-catalog');
  for (const name of ['Open hoodie studio', 'Edit a saved draft', 'Resume a design']) {
    fireEvent.click(screen.getByRole('link', { name, exact: true }));
    expect(main).toHaveClass('ui-page--editor');
    expect(main).toHaveAttribute('data-page', 'customizer');
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    fireEvent.click(screen.getByRole('link', { name: 'Choose a garment', exact: true }));
    expect(main).toHaveClass('ui-page--landing');
  }
});
test('owners receive their rental management link without administrator-only links', () => {
  useAuth.mockReturnValue({ currentUser: { type: 'Customer', role: 'owner', username: 'Owner' }, isAuthenticated: () => true, logout: vi.fn() });
  show('/owner');
  fireEvent.click(screen.getByText('Account'));
  expect(screen.getByRole('link', { name: 'Rental management' })).toHaveAttribute('href', '/owner');
  expect(screen.queryByRole('link', { name: 'Admin Hub' })).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveAttribute('data-page', 'owner-dashboard');
});
test('a page failure preserves navigation and the footer and supports retry', () => {
  let fail = true;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  function Page() { if (fail) throw new Error('Test-only page failure'); return <h1>Recovered page</h1>; }
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AppShell><Page /></AppShell></MemoryRouter>);
  expect(screen.getByRole('alert')).toHaveTextContent('Unable to display this page');
  expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
  expect(document.querySelectorAll('.site-navigation')).toHaveLength(1); expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  fail = false; fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.getByRole('heading', { name: 'Recovered page' })).toBeInTheDocument(); log.mockRestore();
});
