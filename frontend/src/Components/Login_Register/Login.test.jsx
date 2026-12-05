import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import Login from './Login';
import Register from './Register';
import ProtectedRoute from '../../AuthGuard/ProtectedRoute';
import { AuthProvider } from '../../AuthGuard/authGuard';

vi.mock('axios', () => ({ default: { post: vi.fn(), get: vi.fn() } }));
vi.mock('../../config/api', () => ({ API_BASE_URL: '/api', mediaUrl: value => value, isApiMedia: () => false }));
let log, errorLog;
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear();
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
function Destination() {
  const location = useLocation();
  return <><h1>Signed in destination</h1><output aria-label="Destination">{location.pathname + location.search + location.hash}</output></>;
}
function show(path = '/login', state) {
  return render(<AuthProvider><MemoryRouter initialEntries={[{ pathname: path.split(/[?#]/)[0], search: path.includes('?') ? '?' + path.split('?')[1].split('#')[0] : '', hash: path.includes('#') ? '#' + path.split('#')[1] : '', state }]}><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/admin/*" element={<ProtectedRoute allowedUserTypes="Admin"><Destination /></ProtectedRoute>} />
    <Route path="/owner/*" element={<ProtectedRoute allowedUserTypes={['owner', 'Admin']}><Destination /></ProtectedRoute>} />
    <Route path="/orders/:id/tracking" element={<ProtectedRoute allowedUserTypes={['Customer', 'Applicant', 'Admin']}><Destination /></ProtectedRoute>} />
    <Route path="/applicant-dashboard" element={<ProtectedRoute allowedUserTypes={['Applicant', 'Admin']}><Destination /></ProtectedRoute>} />
    <Route path="*" element={<Destination />} />
  </Routes></MemoryRouter></AuthProvider>);
}
async function submit(type) {
  await screen.findByRole('button', { name: 'Login', exact: true });
  fireEvent.change(screen.getByLabelText('As a:'), { target: { value: type } });
  fireEvent.change(screen.getByLabelText('Username:'), { target: { value: 'fixture-user' } });
  fireEvent.change(screen.getByLabelText('Password:', { exact: true }), { target: { value: 'FixturePassword123!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login', exact: true }));
}
test.each([
  ['Admin', 'admin', '/admin/deliveries?view=queue&orderId=order-1#arrange', '/home'],
  ['Customer', 'customer', '/orders/order-1/tracking?source=account#history', '/home'],
  ['Customer', 'customer', '/admin/deliveries', '/home'],
  ['Applicant', 'customer', '/applicant-dashboard', '/home'],
  ['Customer', 'owner', '/owner/manage-bookings?status=confirmed', '/home'],
  ['Customer', 'customer', '/owner/manage-bookings', '/home']
])('sign-in from a protected page sends %s to Home: %s %s', async (type, role, path, destination) => {
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data: { token: 'fixture-token', user: { id: 'fixture-user', type, role } } } });
  show(path);
  await submit(type);
  expect(await screen.findByRole('heading', { name: 'Signed in destination' })).toBeInTheDocument();
  expect(screen.getByRole('status', { name: 'Destination' })).toHaveTextContent(destination);
  expect(localStorage.getItem('token')).toBe('fixture-token');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(log).not.toHaveBeenCalled();
  expect(errorLog).not.toHaveBeenCalled();
});
test.each([['Customer', 'customer'], ['Applicant', 'customer'], ['Admin', 'admin'], ['Customer', 'owner']])('normal %s sign-in also opens Home', async (type, role) => {
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data: { token: 'fixture-token', user: { type, role } } } });
  show(); await submit(type);
  expect(await screen.findByRole('status', { name: 'Destination' })).toHaveTextContent('/home');
});
test('after an expired session is rejected, signing in returns to Home instead of the previous workspace', async () => {
  localStorage.setItem('token', 'expired-fixture-token');
  localStorage.setItem('authUser', JSON.stringify({ id: 'fixture-user', type: 'Admin', role: 'admin', theme: 'dark' }));
  axios.get.mockRejectedValueOnce({ response: { status: 401 }, config: { headers: { Authorization: 'Bearer expired-fixture-token' } } });
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data: { token: 'new-fixture-token', user: { id: 'fixture-user', type: 'Admin', role: 'admin' } } } });
  show('/admin/deliveries?view=queue');
  await submit('Admin');
  expect(await screen.findByRole('status', { name: 'Destination' })).toHaveTextContent('/home');
  expect(localStorage.getItem('token')).toBe('new-fixture-token');
  expect(JSON.stringify(errorLog.mock.calls)).not.toContain('expired-fixture-token');
});
test.each(['/login', '/orders/order-1/tracking'])('login and registration share the system auth layout from %s', async path => {
  show(path);
  await screen.findByRole('button', { name: 'Login', exact: true });
  expect(document.querySelector('.auth-page')).toHaveAttribute('data-auth-layout', 'system');
  expect(screen.getByRole('img', { name: 'Custom clothing in the studio' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Register here' }));
  await screen.findByRole('button', { name: 'Register', exact: true });
  expect(document.querySelector('.auth-page')).toHaveAttribute('data-auth-layout', 'system');
  expect(screen.getByRole('img', { name: 'Custom clothing in the studio' })).toBeInTheDocument();
});
test('malformed saved return state cannot leave a successful login stranded on the login page', async () => {
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data: { token: 'fixture-token', user: { type: 'Customer', role: 'customer' } } } });
  show('/login', { from: { pathname: 123 } });
  await submit('Customer');
  expect(await screen.findByRole('status', { name: 'Destination' })).toHaveTextContent('/home');
});
test.each([undefined, {}, { token: '', user: { type: 'Customer' } }, { token: 'fixture-token', user: { type: 'Unknown' } }])('an incomplete successful response does not persist a partial session: %j', async data => {
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data } });
  show(); await submit('Customer');
  expect(await screen.findByRole('alert')).toHaveTextContent('The login response was incomplete. Please try again.');
  expect(localStorage.getItem('token')).toBeNull();
  expect(localStorage.getItem('authUser')).toBeNull();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Login', exact: true })).toBeEnabled());
});
test('failed requests show a useful error without logging credential-bearing request objects', async () => {
  axios.post.mockRejectedValueOnce({ response: { status: 401, data: { message: 'Invalid credentials' } }, config: { data: { password: 'FixturePassword123!' } } });
  show(); await submit('Customer');
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials');
  expect(log).not.toHaveBeenCalled();
  expect(errorLog).not.toHaveBeenCalled();
  expect(localStorage.getItem('token')).toBeNull();
});
