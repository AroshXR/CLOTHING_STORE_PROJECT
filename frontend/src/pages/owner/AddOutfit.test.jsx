import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import AddOutfit from './AddOutfit';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
vi.mock('../../config/api', () => ({ API_BASE_URL: 'http://api.test', mediaUrl: value => value, isApiMedia: () => false }));
vi.mock('../../AuthGuard/authGuard', () => ({ useAuth: () => ({ getToken: () => 'test-token' }) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('listing an outfit preserves the multipart upload contract and resets the form', async () => {
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:test-image'); static revokeObjectURL = vi.fn(); });
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  axios.post.mockResolvedValue({ data: { success: true } });
  render(<AddOutfit />);
  const image = new File(['main image'], 'outfit.png', { type: 'image/png' });
  const extra = new File(['extra image'], 'outfit-back.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Main image (required)'), { target: { files: [image] } });
  fireEvent.change(screen.getByLabelText('Additional image 2 (optional)'), { target: { files: [extra] } });
  for (const [label, value] of [['Brand', 'Studio'], ['Model', 'Evening gown'], ['Condition', 'New'], [/Daily Price/, '2500'], [/^Category/, 'Evening Gowns'], [/^Size/, 'Medium (UK10)'], [/^Color/, 'Black'], ['Material', 'Silk'], [/^Location/, 'Colombo'], ['Description', 'A silk evening gown.']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'List Your Outfit' }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  const [url, body, config] = axios.post.mock.calls[0];
  expect(url).toMatch(/\/api\/owner\/add-outfit$/);
  expect(body.get('mainImage')).toBe(image);
  expect(body.getAll('additionalImages')).toEqual([extra]);
  expect(JSON.parse(body.get('outfitData'))).toMatchObject({ brand: 'Studio', category: 'Evening Gowns', size: 'Medium (UK10)', color: 'Black', pricePerDay: '2500', description: 'A silk evening gown.' });
  expect(config.headers.Authorization).toBe('Bearer test-token');
  await waitFor(() => expect(screen.getByLabelText('Brand')).toHaveValue(''));
  expect(screen.queryByAltText('Main image (required) preview')).not.toBeInTheDocument();
});
