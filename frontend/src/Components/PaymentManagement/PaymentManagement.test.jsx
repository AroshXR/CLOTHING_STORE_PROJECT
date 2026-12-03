import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from 'axios';
import PaymentManagement from './PaymentManagement';
vi.mock('axios', () => ({ __esModule: true, default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ currentUser: { email: 'customer@example.com' } }) }));
vi.mock('../../config/api', () => ({ apiUrl: path => path }));
vi.mock('../NavBar/navBar', () => ({ default: () => null }));
vi.mock('../Footer/Footer', () => ({ default: () => null }));
vi.mock('../MediaImage', () => ({ default: () => null }));
const productId = '123456789012345678901234';
const quote = { items: [{ kind: 'product', sourceId: productId, name: 'Shirt', quantity: 1, totalPrice: 30 }], subtotal: 30, tax: 2.4, shipping: 0, shippingMethod: 'collection', giftWrapFee: 0, total: 32.4 };
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear();
  sessionStorage.setItem('directPurchase', JSON.stringify({ type: 'product', id: productId, quantity: 1 }));
  localStorage.setItem('outletCart', JSON.stringify([{ _id: 'another-item', quantity: 2 }]));
});
test('cash collection needs contact only, retries with the same key, and leaves the main cart intact', async () => {
  let attempts = 0;
  axios.post.mockImplementation((url, body) => {
    if (url === '/payment/quote') return Promise.resolve({ data: { data: quote } });
    if (++attempts === 1) return Promise.reject(new Error('Network response lost'));
    return Promise.resolve({ data: { data: { total: 32.4, orders: [{ _id: 'order', itemName: 'Shirt', orderId: 'ORD-1' }] } } });
  });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PaymentManagement /></MemoryRouter>);
  await screen.findByText('Shirt');
  fireEvent.change(screen.getByLabelText('Delivery method'), { target: { value: 'collection' } });
  expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
  for (const [label, value] of [['First name', 'Test'], ['Last name', 'Customer'], ['Phone', '0771234567']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  await waitFor(() => expect(screen.getByText('Continue')).toBeEnabled());
  fireEvent.click(screen.getByText('Continue'));
  fireEvent.click(screen.getByText('Continue'));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Place cash order'));
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByText('Place cash order')).toBeEnabled());
  fireEvent.click(screen.getByText('Place cash order'));
  await screen.findByText('Thank you for your order');
  expect(screen.getByRole('link', { name: 'View order details for Shirt' })).toHaveAttribute('href', '/orders/order');
  const writes = axios.post.mock.calls.filter(([url]) => url === '/payment');
  expect(writes).toHaveLength(2);
  expect(writes[0][1]).toMatchObject({ expectedTotal: 32.4, shippingMethod: 'collection', items: [{ kind: 'product', id: productId, quantity: 1 }] });
  expect(writes[0][2].headers['Idempotency-Key']).toBe(writes[1][2].headers['Idempotency-Key']);
  expect(JSON.parse(localStorage.getItem('outletCart'))).toEqual([{ _id: 'another-item', quantity: 2 }]);
  expect(sessionStorage.getItem('directPurchase')).toBeNull();
  expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
});

test('checkout uses the explicit bag selection without depending on customizer loading', async () => {
  const items = [{ kind: 'product', id: productId, quantity: 1 }];
  sessionStorage.removeItem('directPurchase');
  axios.get.mockRejectedValue(new Error('Customizer offline'));
  axios.post.mockResolvedValue({ data: { data: quote } });
  render(<MemoryRouter initialEntries={[{ pathname: '/paymentManagement', state: { cartItems: items } }]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PaymentManagement /></MemoryRouter>);
  await screen.findByText('Shirt');
  expect(axios.get).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledWith('/payment/quote', expect.objectContaining({ items }), expect.anything());
});

test('review can return to contact details without losing values or placing an order', async () => {
  axios.post.mockResolvedValue({ data: { data: quote } });
  render(<MemoryRouter><PaymentManagement /></MemoryRouter>);
  await screen.findByText('Shirt');
  fireEvent.change(screen.getByLabelText('Delivery method'), { target: { value: 'collection' } });
  for (const [label, value] of [['First name', 'Preview'], ['Last name', 'Customer'], ['Phone', '0771234567']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  await waitFor(() => expect(screen.getByText('Continue')).toBeEnabled());
  fireEvent.click(screen.getByText('Continue')); fireEvent.click(screen.getByText('Continue'));
  expect(screen.getByRole('list', { name: 'Checkout progress' }).querySelector('[aria-current=step]')).toHaveTextContent('Review');
  fireEvent.click(screen.getByRole('button', { name: 'Edit contact details' }));
  expect(screen.getByLabelText('First name')).toHaveValue('Preview');
  expect(screen.getByLabelText('Last name')).toHaveValue('Customer');
  expect(screen.getByLabelText('Phone')).toHaveValue('0771234567');
  expect(axios.post.mock.calls.every(([url]) => url === '/payment/quote')).toBe(true);
});

test.each(['Back to checkout', 'Escape'])('reading terms and returning with %s preserves the checkout review', async closeWith => {
  axios.post.mockImplementation((url, body) => Promise.resolve({ data: { data: {
    ...quote, shippingMethod: body.shippingMethod, giftWrapFee: body.giftWrap ? 5 : 0
  } } }));
  const items = [{ kind: 'product', id: productId, quantity: 1 }];
  function CurrentRoute() { return <output aria-label="Current route">{useLocation().pathname}</output>; }
  render(<MemoryRouter initialEntries={[{ pathname: '/paymentManagement', state: { cartItems: items } }]}>
    <PaymentManagement /><CurrentRoute />
  </MemoryRouter>);
  await screen.findByText('Shirt');
  const fields = [['First name', 'Preview'], ['Last name', 'Customer'], ['Email', 'preview@example.com'],
    ['Phone', '0771234567'], ['Street address', '12 Test Street'], ['City', 'Colombo'],
    ['Province / state', 'Western'], ['Postal code', '00100']];
  for (const [label, value] of fields) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await waitFor(() => expect(screen.getByText('Continue')).toBeEnabled());
  fireEvent.click(screen.getByText('Continue'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Add gift wrapping' }));
  await waitFor(() => expect(screen.getByText('Continue')).toBeEnabled());
  fireEvent.click(screen.getByText('Continue'));

  const requestsBeforeTerms = axios.post.mock.calls.length;
  const trigger = screen.getByRole('button', { name: 'terms and conditions', exact: true });
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Terms and conditions' });
  expect(within(dialog).getByRole('heading', { name: 'Terms and Conditions for Your Store' })).toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: 'Purchases and Payments' })).toBeInTheDocument();
  if (closeWith === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape' });
  else fireEvent.click(within(dialog).getByRole('button', { name: 'Back to checkout' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/paymentManagement');
  expect(screen.getByRole('list', { name: 'Checkout progress' }).querySelector('[aria-current=step]')).toHaveTextContent('Review');
  expect(screen.getByText('Gift wrapping added', { exact: false })).toBeInTheDocument();
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(axios.post.mock.calls).toHaveLength(requestsBeforeTerms);
  expect(axios.post.mock.calls.every(([url]) => url === '/payment/quote')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Edit contact details' }));
  for (const [label, value] of fields) expect(screen.getByLabelText(label)).toHaveValue(value);
  expect(screen.getByLabelText('Delivery method')).toHaveValue('standard');
});
