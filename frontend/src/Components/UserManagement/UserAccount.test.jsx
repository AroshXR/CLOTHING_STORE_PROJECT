import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import UserAccount from './UserAccount';

vi.mock('axios', () => ({ default: { get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('../../config/api', () => ({ API_BASE_URL: '/api' }));
const user = { id: 'customer', username: 'Preview', email: 'preview@example.test', address: 'Colombo', phoneNumber: '0771234567', type: 'Customer' };
const auth = { currentUser: user, updateStoredUser: vi.fn(), refreshAuth: vi.fn(), logout: vi.fn(), getToken: () => 'test-token' };
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => auth }));
const show = () => render(<MemoryRouter initialEntries={['/user/account']}><UserAccount /></MemoryRouter>);
beforeEach(() => {
  vi.clearAllMocks();
  axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith('/users/me') ? { status: 'ok', user } : url.includes('notifications') ? { status: 'ok', notifications: [{ _id: 'notification', message: 'Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLast line', read: false, createdAt: '2026-12-02' }] } : url.endsWith('/api/booking/user') ? { success: true, bookings: [] } : { status: 'ok', data: [] } }));
  axios.put.mockResolvedValue({ data: { status: 'ok', user: { ...user, username: 'Updated name' } } });
});

test('profile details remain editable and update the signed-in user', async () => {
  show(); const username = await screen.findByLabelText('Username');
  expect(username).toHaveValue('Preview');
  expect(screen.getByLabelText('Account Type')).toBeDisabled();
  fireEvent.change(username, { target: { value: 'Updated name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith('/api/users/me', { username: 'Updated name', email: user.email, address: user.address, phoneNumber: user.phoneNumber }));
  expect(await screen.findByRole('status')).toHaveTextContent('Profile updated successfully');
  expect(auth.updateStoredUser).toHaveBeenCalledWith(expect.objectContaining({ username: 'Updated name' }));
});

test('notifications expand without changing their read state', async () => {
  show(); fireEvent.click(await screen.findByRole('button', { name: 'Show More' }));
  expect(screen.getByText('Last line')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show Less' }));
  expect(screen.queryByText('Last line')).not.toBeInTheDocument();
  expect(axios.patch).not.toHaveBeenCalled();
});

test('order history links to the purchased item details', async () => {
  const get = axios.get.getMockImplementation();
  axios.get.mockImplementation((url, options) => url.endsWith('/orders/my')
    ? Promise.resolve({ data: { status: 'ok', data: [{ _id: 'order-1', OrderID: 'ORD-1', itemSnapshot: { name: 'My custom hoodie' }, Price: 50, CreatedAt: '2026-12-03' }] } })
    : get(url, options));
  show();
  expect(await screen.findByRole('link', { name: 'View order ORD-1' })).toHaveAttribute('href', '/orders/order-1');
  expect(screen.getByText('My custom hoodie')).toBeInTheDocument();
});
