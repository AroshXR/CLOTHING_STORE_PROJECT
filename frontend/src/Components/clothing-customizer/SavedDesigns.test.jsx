import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import SavedDesigns from './SavedDesigns';
vi.mock('axios', () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock('../../config/api', () => ({ apiUrl: path => path }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'test-token', logout: vi.fn() }) }));
vi.mock('../MediaImage', () => ({ default: ({ src, alt }) => <img src={src} alt={alt} /> }));
const draft = { _id: 'draft-1', nickname: 'My island shirt', clothingType: 'shirt', sleeveLength: 'long', color: '#880e4f', size: 'XL', quantity: 3, inCart: false, placedDesigns: [], lettering: [] };
const show = () => render(<MemoryRouter><SavedDesigns /></MemoryRouter>);
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  axios.get.mockResolvedValue({ data: { status: 'ok', data: [draft, { ...draft, _id: 'cart-1', nickname: 'Cart shirt', inCart: true }] } });
  axios.delete.mockResolvedValue({ data: { status: 'ok' } });
});
afterEach(() => vi.restoreAllMocks());

test('shows account-owned drafts and cart designs with direct edit links', async () => {
  show(); await screen.findByRole('article', { name: draft.nickname });
  expect(axios.get).toHaveBeenCalledWith('/cloth-customizer?scope=all', expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }));
  expect(screen.getByText('Draft')).toBeInTheDocument(); expect(screen.getByText('In cart')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Edit design' })[0]).toHaveAttribute('href', '/customizer?edit=true&id=draft-1');
  expect(screen.getAllByText(/Long sleeve shirt/)).toHaveLength(2);
});
test('canceling deletion retains the draft and successful deletion removes only that draft', async () => {
  show(); await screen.findByRole('article', { name: draft.nickname });
  window.confirm.mockReturnValueOnce(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete ' + draft.nickname }));
  expect(axios.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete ' + draft.nickname }));
  await waitFor(() => expect(screen.queryByRole('article', { name: draft.nickname })).not.toBeInTheDocument());
  expect(axios.delete).toHaveBeenCalledWith('/cloth-customizer/draft-1', { headers: { Authorization: 'Bearer test-token' } });
  expect(screen.getByRole('article', { name: 'Cart shirt' })).toBeInTheDocument();
});
test('a failed deletion retains the draft and gives a retryable error', async () => {
  axios.delete.mockRejectedValue(new Error('Offline')); show(); await screen.findByRole('article', { name: draft.nickname });
  fireEvent.click(screen.getByRole('button', { name: 'Delete ' + draft.nickname }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your saved design is still here');
  expect(screen.getByRole('article', { name: draft.nickname })).toBeInTheDocument();
});
test('load errors can be retried and an empty library offers a new design', async () => {
  axios.get.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ data: { status: 'ok', data: [] } });
  show(); await screen.findByRole('alert'); fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('link', { name: 'Create your first design' })).toHaveAttribute('href', '/customizer');
});

test.each([false, true])('only unfinished browser designs offer a resume link: saved=%s', async saved => {
  sessionStorage.setItem('customizer-draft', JSON.stringify({ design: draft, editingId: 'draft-1', saved }));
  show(); await screen.findByRole('article', { name: draft.nickname });
  if (saved) expect(screen.queryByRole('link', { name: 'Resume your design' })).not.toBeInTheDocument();
  else expect(screen.getByRole('link', { name: 'Resume your design' })).toHaveAttribute('href', '/customizer?resume=true');
});
