import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import DeliveryManagement from './DeliveryManagement';
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../../config/api', () => ({ apiUrl: path => path }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'admin-token' }) }));
const queue = { rows: [
  { _id: 'order-a', OrderID: 'ORD-A', PaymentID: 'payment-a', itemType: 'product', quantity: 1, CustomerName: 'First customer', itemSnapshot: { name: 'Linen shirt' }, fulfillmentStatus: 'pending', payment: { status: 'pending', shippingDetails: { method: 'standard' }, paymentDetails: { method: 'cash_on_delivery' } } },
  { _id: 'order-b', OrderID: 'ORD-B', PaymentID: 'payment-b', itemType: 'product', quantity: 1, CustomerName: 'Second customer', itemSnapshot: { name: 'Cotton shirt' }, fulfillmentStatus: 'pending', payment: { status: 'pending', shippingDetails: { method: 'standard' }, paymentDetails: { method: 'cash_on_delivery' } } }
], pagination: { total: 2, pages: 1 } };
function show(path = '/admin/deliveries?view=queue') { return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin/deliveries" element={<DeliveryManagement />} /><Route path="/admin/deliveries/:id" element={<p>New tracking record</p>} /></Routes></MemoryRouter>); }
beforeEach(() => { vi.clearAllMocks(); axios.get.mockResolvedValue({ data: { data: queue } }); });
test('groups selected order items and prevents selecting a different checkout', async () => {
  axios.post.mockResolvedValue({ data: { data: { _id: 'new-delivery' } } });
  show();
  fireEvent.click(await screen.findByLabelText('Select ORD-A'));
  expect(screen.getByLabelText('Select ORD-B')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Courier'), { target: { value: 'Fixture courier' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create tracking record' }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith('/deliveries', expect.objectContaining({ orderIds: ['order-a'], courier: 'Fixture courier' }), expect.objectContaining({ headers: { Authorization: 'Bearer admin-token' } })));
  expect(await screen.findByText('New tracking record')).toBeInTheDocument();
});
test('status filters and overdue selection reach the backend with pagination reset', async () => {
  axios.get.mockResolvedValue({ data: { data: { rows: [], pagination: { total: 0, pages: 0 } } } });
  show('/admin/deliveries?page=3');
  await screen.findByText(/No tracking records match/);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'delayed' } });
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith('/deliveries', expect.objectContaining({ params: expect.objectContaining({ status: 'delayed' }) })));
  expect(axios.get.mock.calls.at(-1)[1].params.page).toBeUndefined();
  fireEvent.click(screen.getByLabelText('Overdue only'));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith('/deliveries', expect.objectContaining({ params: expect.objectContaining({ status: 'delayed', overdue: 'true' }) })));
});
test('failed creation retains the selection and displays the backend explanation', async () => {
  axios.post.mockRejectedValue({ response: { status: 409, data: { message: 'An item is already assigned; please refresh' } } });
  show();
  fireEvent.click(await screen.findByLabelText('Select ORD-A'));
  fireEvent.click(screen.getByRole('button', { name: 'Create tracking record' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('An item is already assigned');
  expect(screen.getByLabelText('Select ORD-A')).toBeChecked();
});
