import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import DeliveryDetail from './DeliveryDetail';
vi.mock('axios', () => ({ default: { get: vi.fn(), patch: vi.fn() } }));
vi.mock('../config/api', () => ({ apiUrl: path => path }));
vi.mock('../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'fixture-token', currentUser: { type: 'Customer' } }) }));
const fixture = { _id: 'delivery-1', reference: 'DLV-TEST-123', version: 2, mode: 'delivery', status: 'dispatched', courier: 'Fixture courier', trackingNumber: 'TRACK-123', estimatedDate: '2030-01-03T00:00:00.000Z', updatedAt: '2030-01-01T05:00:00.000Z',
  recipient: { name: 'Fixture Customer', phone: '0771234567', address: '1 Fixture Road', city: 'Colombo' }, payment: { method: 'cash_on_delivery', status: 'pending' }, nextStatuses: ['out_for_delivery', 'delayed', 'delivery_attempted', 'returned_to_sender'],
  items: [{ _id: 'order-1', OrderID: 'ORD-ONE', itemSnapshot: { name: 'Weekend shirt' }, quantity: 2, fulfillmentStatus: 'completed' }],
  events: [{ _id: 'event-2', status: 'dispatched', message: 'Your parcel is with the courier.', createdAt: '2030-01-01T05:00:00.000Z', version: 2, internalNote: 'private-note', createdBy: 'admin-id', correctionReason: 'private-reason' }, { _id: 'event-1', status: 'preparing', message: 'Your delivery is being prepared.', createdAt: '2030-01-01T04:00:00.000Z', version: 0 }] };
function show(props = {}) { return render(<MemoryRouter initialEntries={['/tracking/delivery-1']}><Routes><Route path="/tracking/:id" element={<DeliveryDetail {...props} />} /></Routes></MemoryRouter>); }
beforeEach(() => { vi.clearAllMocks(); axios.get.mockResolvedValue({ data: { data: fixture } }); });
test('customer sees shipment progress, items and payment separately while admin-only information stays hidden', async () => {
  show();
  expect(await screen.findByText('TRACK-123')).toBeInTheDocument();
  expect(screen.getByText('Your parcel is with the courier.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Weekend shirt' })).toHaveAttribute('href', '/orders/order-1');
  expect(screen.getByText('cash on delivery')).toBeInTheDocument();
  expect(screen.getByText('pending')).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Delivery progress' })).toHaveTextContent('Out for delivery');
  expect(screen.queryByText('private-note')).not.toBeInTheDocument();
  expect(screen.queryByText('private-reason')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save update' })).not.toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith('/deliveries/delivery-1', expect.objectContaining({ headers: { Authorization: 'Bearer fixture-token' } }));
});
test('unassigned order shows its actual preparation state and does not invent courier updates', async () => {
  axios.get.mockResolvedValue({ data: { data: { delivery: null, mode: 'delivery', order: { OrderID: 'ORD-ONE', name: 'Weekend shirt', fulfillmentStatus: 'in_progress' }, payment: fixture.payment } } });
  show({ orderTracking: true });
  expect(await screen.findByRole('heading', { name: 'Awaiting delivery arrangement' })).toBeInTheDocument();
  expect(screen.getByText(/Weekend shirt · In progress/)).toBeInTheDocument();
  expect(screen.queryByText('Your parcel is with the courier.')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save update' })).not.toBeInTheDocument();
});
test('administrator updates carry the current version and leave payment controls separate', async () => {
  axios.patch.mockResolvedValue({ data: { data: { ...fixture, version: 3, status: 'out_for_delivery' } } });
  show({ admin: true });
  await screen.findByRole('heading', { name: 'Update tracking' });
  expect(screen.getByText(/private-note/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Manage payment separately' })).toHaveAttribute('href', '/paymentDetails');
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'out_for_delivery' } });
  fireEvent.change(screen.getByLabelText('Customer update'), { target: { value: 'Your parcel is on its final journey.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save update' }));
  await waitFor(() => expect(axios.patch).toHaveBeenCalledWith('/deliveries/delivery-1', expect.objectContaining({ version: 2, status: 'out_for_delivery', message: 'Your parcel is on its final journey.' }), expect.objectContaining({ headers: { Authorization: 'Bearer fixture-token' } })));
  expect(await screen.findByText('Tracking updated successfully.')).toBeInTheDocument();
});
test('changing recorded courier details requires a correction reason', async () => {
  show({ admin: true });
  const courier = await screen.findByLabelText('Courier');
  fireEvent.change(courier, { target: { value: 'Replacement courier' } });
  expect(screen.getByLabelText('Reason for this change (required)')).toBeRequired();
  fireEvent.click(screen.getByLabelText('Correct a previously recorded status'));
  expect(screen.getByRole('option', { name: 'Preparing' })).toBeInTheDocument();
});
test('a conflicting update displays the server message and permits a fresh reload', async () => {
  axios.patch.mockRejectedValue({ response: { status: 409, data: { message: 'This delivery changed; refresh before saving' } } });
  show({ admin: true });
  fireEvent.change(await screen.findByLabelText('Customer update'), { target: { value: 'Update after another administrator' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save update' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This delivery changed');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh delivery' }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
});
test('inaccessible tracking shows an error without revealing previous delivery data', async () => {
  axios.get.mockRejectedValue({ response: { status: 404, data: { message: 'Delivery not found' } } });
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Delivery not found');
  expect(screen.queryByText('TRACK-123')).not.toBeInTheDocument();
});
test('rental collections show pickup and return stages without courier fields', async () => {
  axios.get.mockResolvedValue({ data: { data: { ...fixture, mode: 'collection', rental: true, status: 'ready_for_collection', nextStatuses: ['collected'] } } });
  show({ admin: true });
  await screen.findByRole('heading', { name: 'Update tracking' });
  expect(screen.getByRole('list', { name: 'Collection progress' })).toHaveTextContent('Returned');
  expect(screen.queryByLabelText('Courier')).not.toBeInTheDocument();
  expect(screen.queryByText('1 Fixture Road, Colombo')).not.toBeInTheDocument();
});
