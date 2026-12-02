import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { AuthProvider, useAuth } from '../AuthGuard/authGuard';
import { ThemeProvider } from './theme';
import AppShell from '../Components/Layout/AppShell';

vi.mock('axios', () => ({ default: { get: vi.fn(), patch: vi.fn() } }));
vi.mock('./api', () => ({ API_BASE_URL: '', apiUrl: path => path, mediaUrl: path => path }));
vi.mock('./branding', () => ({ useBranding: () => ({ branding: { name: 'Sample store', logoUrl: '', tagline: 'Made for you', socialLinks: {} } }) }));
const first = { id: 'first-user', username: 'First user', type: 'Customer', theme: 'light' };
const second = { id: 'second-user', username: 'Second user', type: 'Customer', theme: 'light' };
function Session() {
  const { login, logout } = useAuth();
  return <><button onClick={() => login('second-token', second)}>Switch account</button><button onClick={logout}>End session</button><AppShell><h1>Theme preview</h1></AppShell></>;
}
const show = () => render(<MemoryRouter initialEntries={['/home']}><AuthProvider><ThemeProvider><Session /></ThemeProvider></AuthProvider></MemoryRouter>);
let serverUser;
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); window.scrollTo = vi.fn(); serverUser = { ...first };
  localStorage.setItem('token', 'first-token'); localStorage.setItem('authUser', JSON.stringify(serverUser));
  axios.get.mockImplementation(async () => ({ data: { status: 'ok', user: { ...serverUser } } }));
  axios.patch.mockImplementation(async (url,body) => { serverUser = { ...serverUser, ...body }; return { data: { status: 'ok', preferences: body } }; });
});
afterEach(() => { delete document.documentElement.dataset.theme; document.documentElement.style.colorScheme = ''; });
async function openAccount() { await screen.findByText('Account', { exact: true }); fireEvent.click(screen.getByText('Account', { exact: true })); }

test('Account theme controls save to the server and restore after remounting the session', async () => {
  const view = show(); await openAccount();
  expect(screen.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'));
  expect(axios.patch).toHaveBeenCalledWith('/users/me/preferences', { theme: 'dark' }, expect.objectContaining({ headers: { Authorization: 'Bearer first-token' } }));
  expect(JSON.parse(localStorage.getItem('authUser')).theme).toBe('dark');
  fireEvent.click(screen.getByRole('link', { name: 'Shop', exact: true }));
  expect(document.querySelector('.ui-app')).toHaveAttribute('data-theme', 'dark');
  view.unmount(); show(); await openAccount();
  expect(screen.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
});

test('a failed save keeps the previous theme and can be retried', async () => {
  axios.patch.mockRejectedValueOnce(new Error('Offline')); show(); await openAccount();
  fireEvent.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your theme could not be saved');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(JSON.parse(localStorage.getItem('authUser')).theme).toBe('light');
  fireEvent.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'));
});

test('a pending save disables both choices and another account uses its own preference', async () => {
  let complete;
  axios.patch.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  show(); await openAccount(); fireEvent.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  expect(screen.getByRole('button', { name: 'Light', exact: true })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Dark', exact: true })).toBeDisabled();
  await act(async () => complete({ data: { status: 'ok', preferences: { theme: 'dark' } } }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  fireEvent.click(screen.getByRole('button', { name: 'Switch account' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(JSON.parse(localStorage.getItem('authUser'))).toMatchObject({ id: second.id, theme: 'light' });
  fireEvent.click(screen.getByRole('button', { name: 'End session' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('a delayed save from the previous account cannot overwrite the current account theme', async () => {
  let complete;
  axios.patch.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  show(); await openAccount(); fireEvent.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Switch account' }));
  await act(async () => complete({ data: { status: 'ok', preferences: { theme: 'dark' } } }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(JSON.parse(localStorage.getItem('authUser'))).toMatchObject({ id: second.id, theme: 'light' });
});
