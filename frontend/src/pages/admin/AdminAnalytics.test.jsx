import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import AdminAnalytics from './AdminAnalytics';
import OrderDetails from '../OrderDetails';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../../config/api', () => ({ apiUrl: path => path }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ token: 'admin-token', currentUser: { type: 'Admin', username: 'Admin' } }) }));
vi.mock('../../config/theme', () => ({ useTheme: () => ({ theme: 'light' }) }));
vi.mock('../../Components/MediaImage', () => ({ default: ({ src, alt }) => <img src={src} alt={alt} /> }));
vi.mock('react-chartjs-2', () => ({ Line: () => <div role="img" aria-label="Item value over time" />, Doughnut: () => <div role="img" aria-label="Order item fulfillment status" />, Bar: ({ options }) => <button type="button" onClick={() => options.onClick(null, [{ index: 0 }])}>Inspect custom garments chart</button> }));
const currency = { currency: 'USD', lines: 21, checkouts: 10, quantity: 30, itemValue: 1500, checkoutValue: 1620, collected: 1080, outstanding: 540, pendingProduction: 8, unlinkedLines: 0, missingCollectionDate: 0 };
const fixture = { generatedAt: '2026-12-03T08:00:00Z', filters: { range: 'period', from: '2026-11-04', to: '2026-12-03', dateBasis: 'placed' },
  summary: { byCurrency: [currency], lines: 21, checkouts: 10, quantity: 30, pendingProduction: 8, customers: 5 }, comparison: { from: '2026-10-05', to: '2026-11-03', summary: { checkouts: 5, quantity: 15, pendingProduction: 4 } },
  rows: [{ id: 'order-1', orderNumber: 'ORD-1', itemName: 'Weekend hoodie', itemType: 'custom', quantity: 2, itemValue: 60, currency: 'USD', customerName: 'Sample Customer', email: 'sample@example.test', placedAt: '2026-12-03T05:00:00Z', paymentStatus: 'completed', fulfillmentStatus: 'in_progress' }],
  pagination: { page: 1, limit: 20, total: 21, pages: 2 }, trend: [{ date: '2026-12-03', currency: 'USD', itemValue: 60, quantity: 2 }], itemTypes: [{ type: 'custom', currency: 'USD', itemValue: 60, quantity: 2 }], fulfillment: [{ _id: 'in_progress', count: 1 }], paymentStatuses: [{ _id: 'completed', count: 8 }], topItems: [], operations: { lowStock: 2, outOfStock: 1, lowMaterials: 2, upcomingCollections: 3, pendingApplications: 4 }, notes: ['Each payment is counted once.'] };
function Location() { const location = useLocation(); return <output aria-label="Current route">{location.pathname + location.search}</output>; }
function show(path = '/admin-hub') { return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin-hub" element={<AdminAnalytics />} /><Route path="/orderSummary" element={<AdminAnalytics />} /><Route path="/orders/:id" element={<OrderDetails />} /></Routes><Location /></MemoryRouter>); }
beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  axios.get.mockImplementation((url, options) => url === '/analytics/reports' ? Promise.resolve({ data: new Blob(['report']) }) : url.startsWith('/orders/') ? Promise.resolve({ data: { data: { _id: 'order-1', OrderID: 'ORD-1', Price: 60, itemType: 'product', itemSnapshot: { kind: 'product', name: 'Weekend hoodie', quantity: 2, unitPrice: 30, totalPrice: 60 } } } }) : Promise.resolve({ data: { data: { ...fixture, pagination: { ...fixture.pagination, page: Number(options?.params?.page || 1) } } } }));
  URL.createObjectURL = vi.fn(() => 'blob:test-report'); URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

test('overview shows distinct checkout and quantity metrics with links to every management area', async () => {
  show(); await screen.findByRole('heading', { name: 'Business overview' });
  await screen.findByRole('heading', { name: 'Order records' });
  expect(within(screen.getByText('Checkouts', { exact: true }).closest('article')).getByText('10')).toBeInTheDocument();
  expect(within(screen.getByText('Items ordered', { exact: true }).closest('article')).getByText('30')).toBeInTheDocument();
  expect(screen.getByText('$1,080.00')).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Admin management' })).getByRole('link', { name: /Delivery management/ })).toHaveAttribute('href', '/admin/deliveries');
  expect(screen.getByRole('region', { name: 'Live store activity' })).toBeInTheDocument();
});
test('all-time and collection-date filters are applied without invalid dates or stale pagination', async () => {
  show('/admin-hub?page=2'); await screen.findByRole('heading', { name: 'Order records' });
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'all' } });
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith('/analytics/dashboard', expect.objectContaining({ params: expect.objectContaining({ range: 'all' }) })));
  expect(screen.getByLabelText('From')).toBeDisabled();
  expect(screen.getByLabelText('Current route')).not.toHaveTextContent('page=2');
  fireEvent.change(screen.getByLabelText('Date basis'), { target: { value: 'collected' } });
  expect(screen.getByLabelText('Payment')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith('/analytics/dashboard', expect.objectContaining({ params: expect.objectContaining({ dateBasis: 'collected', paymentStatus: 'completed' }) })));
});
test('chart drillthrough opens order details and returns to the same filtered dashboard', async () => {
  show(); fireEvent.click(await screen.findByRole('button', { name: 'Inspect custom garments chart' }));
  await screen.findByRole('heading', { name: 'Orders & production' });
  expect(screen.getByLabelText('Current route')).toHaveTextContent('itemType=custom');
  fireEvent.click(await screen.findByRole('link', { name: 'View order ORD-1' }));
  fireEvent.click(await screen.findByRole('link', { name: 'Back to dashboard' }));
  await screen.findByRole('heading', { name: 'Orders & production' });
  expect(screen.getByLabelText('Current route')).toHaveTextContent('itemType=custom');
});
test('report downloads preserve filters and omit table pagination', async () => {
  show('/admin-hub?view=reports&page=2&from=2026-12-01&to=2026-12-03&itemType=custom');
  fireEvent.click(await screen.findByRole('button', { name: 'Download CSV' }));
  await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  const options = axios.get.mock.calls.find(([url]) => url === '/analytics/reports')[1];
  expect(options.params).toEqual({ from: '2026-12-01', to: '2026-12-03', itemType: 'custom', format: 'csv' });
  expect(options.headers.Authorization).toBe('Bearer admin-token');
  expect(options.responseType).toBe('blob');
});
test('the existing report URL opens the report center and analytics failures can be retried', async () => {
  axios.get.mockRejectedValueOnce({ response: { data: { message: 'Analytics temporarily unavailable' } } });
  show('/orderSummary');
  expect(await screen.findByRole('alert')).toHaveTextContent('Analytics temporarily unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Download XLSX' })).toBeInTheDocument();
});
