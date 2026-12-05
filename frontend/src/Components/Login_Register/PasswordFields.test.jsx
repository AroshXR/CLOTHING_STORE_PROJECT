import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import Login from './Login';
import Register from './Register';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ login: vi.fn() }) }));
vi.mock('../../config/api', () => ({ API_BASE_URL: 'http://api.test', mediaUrl: value => value, isApiMedia: () => false }));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const show = page => render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{page}</MemoryRouter>);
const change = (label, value) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
function fillLogin() {
  change('As a:', 'Customer'); change('Username:', 'customer'); change('Password:', 'ExamplePass1');
}
function fillRegister(password = 'ExamplePass1') {
  change('Username:', 'customer'); change('Address:', '1 Example Road');
  change('Email:', 'customer@example.test'); change('Password:', password); change('Confirm Password:', password);
}
function expectFieldError(input, alert) {
  expect(input.closest('.form-group')).toContainElement(alert);
  expect(input).toHaveAttribute('aria-describedby', alert.id);
  expect(document.querySelector('.error-message-container')).not.toBeInTheDocument();
}

test('login eye button reveals and hides the entered password without submitting', () => {
  show(<Login />); fillLogin();
  const password = screen.getByLabelText('Password:', { exact: true });
  expect(password).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Show password', exact: true }));
  expect(password).toHaveAttribute('type', 'text');
  expect(password).toHaveValue('ExamplePass1');
  expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(password).toHaveAttribute('type', 'password');
  expect(password).toHaveValue('ExamplePass1');
});

test('login failure appears under the password field and clears when edited', async () => {
  axios.post.mockRejectedValueOnce({ response: { data: { message: 'Invalid username or password' } } });
  show(<Login />); fillLogin();
  fireEvent.click(screen.getByRole('button', { name: 'Login', exact: true }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Invalid username or password');
  expectFieldError(screen.getByLabelText('Password:', { exact: true }), alert);
  change('Password:', 'CorrectedPass1');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test.each([false, true])('customer login opens Home even with a saved customizer draft: %s', async hasDraft => {
  const draft = JSON.stringify({ clothingType: 'hoodie' });
  if (hasDraft) sessionStorage.setItem('customizer-draft', draft);
  axios.post.mockResolvedValueOnce({ data: { status: 'ok', data: {
    token: 'example-token', user: { username: 'customer', type: 'Customer', role: 'customer' }
  } } });
  render(<MemoryRouter initialEntries={['/login']}><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/home" element={<h1>Home page</h1>} />
    <Route path="/customizer" element={<h1>Customizer</h1>} />
  </Routes></MemoryRouter>);
  fillLogin();
  fireEvent.click(screen.getByRole('button', { name: 'Login', exact: true }));
  expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument();
  if (hasDraft) expect(sessionStorage.getItem('customizer-draft')).toBe(draft);
});

test('registration password and confirmation visibility toggle independently', () => {
  show(<Register />); fillRegister();
  const password = screen.getByLabelText('Password:', { exact: true });
  const confirmation = screen.getByLabelText('Confirm Password:', { exact: true });
  fireEvent.click(screen.getByRole('button', { name: 'Show password', exact: true }));
  expect(password).toHaveAttribute('type', 'text');
  expect(confirmation).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }));
  expect(confirmation).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Hide password', exact: true }));
  expect(password).toHaveAttribute('type', 'password');
  expect(confirmation).toHaveAttribute('type', 'text');
  expect(password).toHaveValue('ExamplePass1'); expect(confirmation).toHaveValue('ExamplePass1');
  expect(axios.post).not.toHaveBeenCalled();
});

test('registration strength errors appear at Password while mismatches appear at Confirm Password', () => {
  show(<Register />); fillRegister('weakpass');
  fireEvent.click(screen.getByRole('button', { name: 'Register', exact: true }));
  let alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Password must have at least 8 characters');
  expectFieldError(screen.getByLabelText('Password:', { exact: true }), alert);
  expect(axios.post).not.toHaveBeenCalled();
  change('Password:', 'ExamplePass1');
  alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Passwords do not match');
  expectFieldError(screen.getByLabelText('Confirm Password:', { exact: true }), alert);
  expect(screen.getByRole('button', { name: 'Register', exact: true })).toBeDisabled();
  change('Confirm Password:', 'ExamplePass1');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Register', exact: true })).toBeEnabled();
});

test('registration server errors are displayed near Password instead of the form heading', async () => {
  axios.post.mockRejectedValueOnce({ response: { data: { message: 'This account already exists' } } });
  show(<Register />); fillRegister();
  fireEvent.click(screen.getByRole('button', { name: 'Register', exact: true }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('This account already exists');
  expectFieldError(screen.getByLabelText('Password:', { exact: true }), alert);
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).not.toHaveBeenCalled();
});
