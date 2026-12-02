import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Outfits from './Outfits';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../config/api', () => ({ API_BASE_URL: '/api' }));
vi.mock('../Components/Editorial/Reveal', () => ({ default: ({ children, className }) => <div className={className}>{children}</div> }));
vi.mock('../Components/MediaImage', () => ({ default: ({ src, alt }) => <img src={src} alt={alt} /> }));
const outfit = { _id: 'gown', brand: 'Studio', model: 'Evening gown', category: 'Evening Gowns', location: 'Colombo', pricePerDay: 4500, image: '/gown.jpg', size: 'M', isAvailable: true };
const show = (path = '/outfits') => render(<MemoryRouter initialEntries={[path]}><Outfits /></MemoryRouter>);
beforeEach(() => { vi.clearAllMocks(); axios.get.mockResolvedValue({ data: { success: true, outfits: [outfit] } }); });

test('keeps category links from the rentals page and outfit detail destinations', async () => {
  show('/outfits?category=Evening%20Gowns');
  expect(await screen.findByRole('link', { name: /Studio Evening gown/ })).toHaveAttribute('href', '/outfit-details/gown');
  expect(screen.getByLabelText('Rental category')).toHaveValue('Evening Gowns');
  expect(axios.get.mock.calls[0][0]).toBe('/api/api/owner/all-outfits?category=Evening+Gowns');
});

test('automatic filters retain API parameters and reset returns to the full collection', async () => {
  show(); await screen.findByRole('link', { name: /Studio Evening gown/ });
  fireEvent.change(screen.getByLabelText('Search rental outfits'), { target: { value: 'linen' } });
  fireEvent.change(screen.getByLabelText('Rental category'), { target: { value: "Men's Tuxedos & Suits" } });
  fireEvent.change(screen.getByLabelText('Rental location'), { target: { value: 'Gampaha' } });
  fireEvent.change(screen.getByLabelText('Minimum daily price'), { target: { value: '1000' } });
  fireEvent.change(screen.getByLabelText('Maximum daily price'), { target: { value: '6000' } });
  await waitFor(() => {
    const params = new URL(axios.get.mock.lastCall[0], 'https://preview.test').searchParams;
    expect(Object.fromEntries(params)).toEqual({ search: 'linen', category: "Men's Tuxedos & Suits", location: 'Gampaha', minPrice: '1000', maxPrice: '6000' });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  await waitFor(() => expect(axios.get.mock.lastCall[0]).toBe('/api/api/owner/all-outfits?'));
  expect(screen.getByLabelText('Search rental outfits')).toHaveValue('');
  expect(screen.getByLabelText('Rental category')).toHaveValue('');
  expect(screen.getByLabelText('Rental location')).toHaveValue('');
  expect(screen.getByLabelText('Minimum daily price')).toHaveValue(null);
  expect(screen.getByLabelText('Maximum daily price')).toHaveValue(null);
});

test('collection errors offer a retry and an empty result offers a filter reset', async () => {
  axios.get.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ data: { success: true, outfits: [] } });
  show(); expect(screen.getByRole('status')).toHaveTextContent('Loading rental outfits');
  expect(await screen.findByRole('alert')).toHaveTextContent('The rental collection could not be loaded');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/No outfits match these filters/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'View all outfits' })).toBeInTheDocument();
});
