import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import OrderDetails from './OrderDetails';
import OrderDesignPreview from '../Components/clothing-customizer/studio/OrderDesignPreview';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../config/api', () => ({ apiUrl: path => '/api' + path }));
vi.mock('../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'test-token' }) }));
vi.mock('../Components/MediaImage', () => ({ default: ({ src, alt }) => <img src={src} alt={alt} /> }));
vi.mock('../Components/clothing-customizer/studio/OrderDesignPreview', () => ({ default: vi.fn(({ design }) => <div role="region" aria-label="Ordered item 3D preview">{design.clothingType}</div>) }));

const orderId = '123456789012345678901234', paymentId = '123456789012345678901235';
const design = { designVersion: 2, clothingType: 'hoodie', nickname: 'Weekend hoodie', color: '#112233', panelColors: { front: '#cc3344', back: '#336655' }, trimColor: '#112233', size: 'L', quantity: 2,
  placedDesigns: [{ layerId: 'art-1', id: '1', name: 'Mountain graphic', preview: '/artwork.jpg', side: 'back', mode: 'graphic', size: 45, rotation: 12, position: { x: 8, y: 4 } }],
  lettering: [{ layerId: 'text-1', text: 'Made for the weekend', side: 'front', font: 'sans', color: '#ffffff', size: 10, position: { x: 0, y: 0 } }] };
const order = { _id: orderId, OrderID: 'ORD-123', PaymentID: paymentId, CreatedAt: '2026-12-03T05:00:00Z', quantity: 2, Price: 60, itemType: 'custom', fulfillmentStatus: 'in_progress', paymentStatus: 'pending',
  DesignID: { clothingType: 'tshirt', color: '#ffffff', nickname: 'Edited later' },
  itemSnapshot: { kind: 'custom', name: 'Weekend hoodie', quantity: 2, unitPrice: 30, totalPrice: 60, color: '#112233', size: 'L', design } };
const payment = { status: 'pending', deliveryDetails: { firstName: 'Test', lastName: 'Customer', email: 'customer@example.test', phone: '0771234567', address: '12 Test Street', city: 'Colombo', state: 'Western', zipCode: '00100', country: 'Sri Lanka' },
  shippingDetails: { method: 'express', cost: 5 }, paymentDetails: { method: 'cash_on_delivery' },
  currency: 'LKR', orderDetails: { subtotal: 90, tax: 7.2, giftWrap: true, giftWrapFee: 5, total: 107.2, cartItems: [order.itemSnapshot, { kind: 'product', name: 'Another shirt' }] } };

const show = () => render(<MemoryRouter initialEntries={['/orders/' + orderId]}><Routes><Route path="/orders/:id" element={<OrderDetails />} /></Routes></MemoryRouter>);
beforeEach(() => {
  vi.clearAllMocks();
  axios.get.mockImplementation(url => Promise.resolve({ data: { data: url.includes('/payment/') ? payment : order } }));
});

test('opens the purchased design snapshot in 3D and shows item, delivery and checkout details', async () => {
  show();
  expect(await screen.findByRole('heading', { name: 'Weekend hoodie' })).toBeInTheDocument();
  await screen.findByRole('region', { name: 'Ordered item 3D preview' });
  const preview = OrderDesignPreview.mock.calls.at(-1)[0].design;
  expect(preview).toMatchObject({ clothingType: 'hoodie', panelColors: { front: '#cc3344', back: '#336655' }, trimColor: '#112233', placedDesigns: design.placedDesigns, lettering: design.lettering });
  expect(screen.queryByText('Edited later')).not.toBeInTheDocument();
  expect(screen.getByText('Mountain graphic · Back')).toBeInTheDocument();
  expect(screen.getByText('“Made for the weekend” · Front')).toBeInTheDocument();
  expect(screen.getByText('In progress')).toBeInTheDocument();
  expect(screen.getByText('LKR 60.00')).toBeInTheDocument();
  expect(screen.getByText('LKR 107.20')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Track delivery or collection' })).toHaveAttribute('href', '/orders/' + orderId + '/tracking');
  expect(screen.getByText('This total includes all items in the same checkout.')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Delivery details' })).toHaveTextContent('12 Test Street');
  expect(screen.getByText('Cash on delivery')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to my orders' })).toHaveAttribute('href', '/user/account');
  expect(axios.get).toHaveBeenCalledWith('/api/orders/' + orderId, expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }));
});

test.each(['product', 'booking'])('%s orders use their saved item photo and details without fabricating a 3D design', async kind => {
  const item = { kind, name: 'Linen suit', imageUrl: '/original-suit.jpg', quantity: 1, size: 'M', color: 'Blue', totalPrice: 90, unitPrice: 90,
    ...(kind === 'booking' ? { rentalPeriod: { reservationDate: '2026-12-10', returnDate: '2026-12-12' } } : {}) };
  axios.get.mockImplementation(url => Promise.resolve({ data: { data: url.includes('/payment/') ? { ...payment, shippingDetails: { method: 'collection', cost: 0 }, paymentDetails: { method: 'cash_on_collection' } } : { ...order, DesignID: undefined, itemType: kind, itemSnapshot: item } } }));
  show();
  const photo = await screen.findByRole('img', { name: 'Linen suit' });
  expect(photo).toHaveAttribute('src', '/original-suit.jpg');
  expect(OrderDesignPreview).not.toHaveBeenCalled();
  expect(screen.getByText('Blue')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Delivery details' })).toHaveTextContent('Collect in person');
  expect(screen.getByText('Cash on collection')).toBeInTheDocument();
  expect(screen.queryByText('12 Test Street')).not.toBeInTheDocument();
  if (kind === 'booking') expect(screen.getByText('Rental period')).toBeInTheDocument();
});

test('an inaccessible order shows the API error and does not load a payment or 3D preview', async () => {
  axios.get.mockRejectedValue({ response: { status: 404, data: { message: 'Order not found' } } });
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Order not found');
  expect(OrderDesignPreview).not.toHaveBeenCalled();
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('link', { name: 'Back to my orders' })).toBeInTheDocument();
});

test('payment details can be retried without hiding the purchased item permanently', async () => {
  let fail = true;
  axios.get.mockImplementation(url => url.includes('/payment/') && fail ? Promise.reject(new Error('Offline')) : Promise.resolve({ data: { data: url.includes('/payment/') ? payment : order } }));
  show();
  expect(await screen.findByRole('heading', { name: 'Weekend hoodie' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Delivery and payment details could not be loaded');
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry payment details' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(await screen.findByText('Cash on delivery')).toBeInTheDocument();
});
