import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Deliveries from './Deliveries';
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../config/api', () => ({ apiUrl: path => path }));
vi.mock('../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'fixture-token' }) }));
beforeEach(() => vi.clearAllMocks());
test('customer delivery list requests their own records and links each timeline', async () => {
  axios.get.mockResolvedValue({ data: { data: { rows: [{ _id: 'delivery-1', reference: 'DLV-ONE', mode: 'delivery', status: 'dispatched', courier: 'Fixture courier', orderIds: ['order-1'], updatedAt: '2030-01-01T05:00:00Z' }], pagination: { total: 13, pages: 2 } } } });
  render(<MemoryRouter><Deliveries /></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'View tracking' })).toHaveAttribute('href', '/deliveries/delivery-1');
  expect(screen.getByText('Dispatched')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith('/deliveries', expect.objectContaining({ params: { page: 2, limit: 12, mine: 'true' } })));
});
test('empty tracking directs customers to existing orders', async () => {
  axios.get.mockResolvedValue({ data: { data: { rows: [], pagination: { total: 0, pages: 0 } } } });
  render(<MemoryRouter><Deliveries /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Your next delivery starts here.' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'View my orders' })[0]).toHaveAttribute('href', '/user/account');
});
test('delivery list failure is visible and can be refreshed', async () => {
  axios.get.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ data: { data: { rows: [], pagination: { total: 0, pages: 0 } } } });
  render(<MemoryRouter><Deliveries /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your deliveries.');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByRole('heading', { name: 'Your next delivery starts here.' })).toBeInTheDocument();
});
