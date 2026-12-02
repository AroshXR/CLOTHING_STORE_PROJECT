import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from 'axios';
import MyBookings from './MyBookings';

vi.mock('axios', () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock('../config/api', () => ({ API_BASE_URL: '/api' }));
const auth = { currentUser: { id: 'customer' }, isAuthenticated: () => true, getToken: () => 'test-token' };
vi.mock('../AuthGuard/authGuard', () => ({ useAuth: () => auth }));
vi.mock('../Components/MediaImage', () => ({ default: ({ src, alt }) => <img src={src} alt={alt} /> }));
const booking = { _id: 'booking-1', outfit: { brand: 'Linen', model: 'Suit', category: 'Formal', location: 'Colombo' }, status: 'confirmed', paymentStatus: 'unpaid', price: 5000, collectionAmount: 4500, reservationDate: '2026-12-10', returnDate: '2026-12-12', createdAt: '2026-12-02', phone: '0771234567', email: 'preview@example.test' };
function Location() { return <output aria-label="Current route">{useLocation().pathname}</output>; }
const show = () => render(<MemoryRouter initialEntries={['/my-bookings']}><MyBookings /><Location /></MemoryRouter>);
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); axios.get.mockResolvedValue({ data: { success: true, bookings: [booking] } }); });

test('keeps booking payment and edit actions restricted by status', async () => {
  axios.get.mockResolvedValue({ data: { success: true, bookings: [booking, { ...booking, _id: 'paid', outfit: { ...booking.outfit, model: 'Paid' }, paymentStatus: 'paid' }, { ...booking, _id: 'pending', outfit: { ...booking.outfit, model: 'Pending' }, status: 'pending' }] } });
  show(); const confirmed = await screen.findByRole('article', { name: 'Linen Suit' });
  expect(within(confirmed).getByRole('button', { name: 'Arrange cash collection' })).toBeInTheDocument();
  expect(within(confirmed).queryByRole('button', { name: 'Remove booking' })).not.toBeInTheDocument();
  const paid = screen.getByRole('article', { name: 'Linen Paid' });
  expect(within(paid).getByText('Cash payment received')).toBeInTheDocument();
  expect(within(paid).queryByRole('button', { name: 'Arrange cash collection' })).not.toBeInTheDocument();
  const pending = screen.getByRole('article', { name: 'Linen Pending' });
  expect(within(pending).getByRole('button', { name: 'Edit booking' })).toBeInTheDocument();
  expect(within(pending).getByRole('button', { name: 'Remove booking' })).toBeInTheDocument();
});

test('cash collection retains the selected booking and opens checkout', async () => {
  show(); fireEvent.click(await screen.findByRole('button', { name: 'Arrange cash collection' }));
  expect(JSON.parse(sessionStorage.getItem('directPurchase'))).toEqual({ type: 'booking', id: booking._id, bookingId: booking._id, quantity: 1 });
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/paymentManagement');
});
