import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import ClothCustomizer from '../ClothCustomizer';
import Login from '../../Login_Register/Login';
import Register from '../../Login_Register/Register';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), interceptors: { request: { use: vi.fn() } } } }));
vi.mock('../../../AuthGuard/authGuard', () => ({ useAuth: () => React.useContext(TestAuth) }));
vi.mock('./StudioWorkspace', () => ({ default: ({ design }) => <output data-testid="design">{JSON.stringify(design)}</output> }));
const TestAuth = React.createContext(null);
function Session({ children }) {
  const [signedIn, setSignedIn] = React.useState(false);
  return <TestAuth.Provider value={{ token: signedIn ? 'test-token' : null, isAuthenticated: () => signedIn, login: () => setSignedIn(true) }}>{children}</TestAuth.Provider>;
}
function show() {
  render(<Session><MemoryRouter initialEntries={['/customizer?garment=shirt&sleeve=long']}><Routes>
    <Route path="/customizer" element={<ClothCustomizer />} />
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/home" element={<h1>Home page</h1>} />
  </Routes></MemoryRouter></Session>);
}
const change = (label, value) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  axios.get.mockResolvedValue({ data: { status: 'ok', data: { basePrices: { shirt: 25 }, sizePrices: {}, presetDesigns: [{ id: 1, name: 'Design 1', price: 15 }] } } });
  axios.post.mockImplementation(url => Promise.resolve({ data: url.endsWith('/login') ? { status: 'ok', data: { token: 'test-token', user: { type: 'Customer' } } } : url.endsWith('/register') ? { status: 'ok' } : { status: 'ok', data: { _id: 'draft-1', inCart: false } } }));
});
afterEach(() => vi.restoreAllMocks());

test.each([false, true])('studio edits survive sign-in, including account creation: %s', async registerFirst => {
  show(); await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  change('Name your design', 'Evening shirt'); change('Size', 'XL'); change('Quantity', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Colour #880e4f' }));
  fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Back' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add a message' })); change('Your message', 'Keep creating');
  const expected = JSON.parse(screen.getByTestId('design').textContent);
  fireEvent.click(screen.getByRole('link', { name: 'Sign in to save' }));
  if (registerFirst) {
    fireEvent.click(screen.getByRole('link', { name: 'Register here' }));
    change('Username:', 'designer'); change('Address:', '1 Test Road'); change('Email:', 'designer@example.test');
    change('Password:', 'ExamplePass1'); change('Confirm Password:', 'ExamplePass1');
    fireEvent.click(screen.getByRole('button', { name: 'Register', exact: true }));
    await screen.findByRole('button', { name: 'Login', exact: true });
  }
  change('As a:', 'Customer'); change('Username:', 'designer'); change('Password:', 'ExamplePass1');
  fireEvent.click(screen.getByRole('button', { name: 'Login', exact: true }));
  await waitFor(() => expect(JSON.parse(screen.getByTestId('design').textContent)).toEqual(expected));
  expect(screen.getByRole('button', { name: 'Back', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('heading', { name: 'Home page' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Your draft is saved.');
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer'), expect.objectContaining({
    inCart: false, clothingType: 'shirt', sleeveLength: 'long', nickname: 'Evening shirt', size: 'XL', quantity: 3,
    placedDesigns: [expect.objectContaining({ side: 'back' })], lettering: [expect.objectContaining({ text: 'Keep creating' })]
  }));
  expect(JSON.parse(sessionStorage.getItem('customizer-draft'))).toMatchObject({ saved: true, editingId: 'draft-1', inCart: false });
  expect(screen.getByRole('link', { name: 'View saved designs' })).toHaveAttribute('href', '/saved-designs');
}, 15000);
