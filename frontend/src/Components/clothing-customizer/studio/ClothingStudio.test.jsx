import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import ClothingStudio from './ClothingStudio';
import ClothCustomizer from '../ClothCustomizer';
import { GARMENTS } from './garments';
import { useAuth } from '../../../AuthGuard/authGuard';
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), interceptors: { request: { use: vi.fn() } } } }));
vi.mock('../../../AuthGuard/authGuard', () => ({ useAuth: vi.fn() }));
vi.mock('./StudioWorkspace', () => ({ __esModule: true, default: ({ design }) => <output data-testid="preview-config">{JSON.stringify(design)}</output> }));
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks();
  useAuth.mockReturnValue({ token: 'test-token', isAuthenticated: () => true });
  axios.get.mockResolvedValue({ data: { status: 'ok', data: { basePrices: { tshirt: 25 }, sizePrices: { M: 0 }, presetDesigns: [{ id: 1, name: 'Design 1', price: 15 }], customUploadPrice: 25, customTextPrice: 0 } } });
  axios.post.mockResolvedValue({ data: { status: 'ok', data: { _id: 'saved-design' } } });
  axios.put.mockResolvedValue({ data: { status: 'ok', data: { _id: 'saved-design' } } });
});
const show = () => render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClothingStudio /></MemoryRouter>);
test('a back-panel pattern and message reach the preview and saved cart payload, and a second save updates the same design', async () => {
  show();
  await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Back' }));
  fireEvent.change(screen.getByLabelText('Print style'), { target: { value: 'half-right' } });
  fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add a message' }));
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Made by me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  const payload = axios.post.mock.calls[0][1];
  expect(payload.placedDesigns[0]).toMatchObject({ side: 'back', mode: 'half-right', rotation: 30 });
  expect(payload.lettering[0]).toMatchObject({ side: 'back', text: 'Made by me' });
  expect(payload).not.toHaveProperty('totalPrice'); expect(payload).not.toHaveProperty('userId');
  expect(JSON.parse(screen.getByTestId('preview-config').textContent).lettering[0].text).toBe('Made by me');
  fireEvent.click(screen.getByRole('button', { name: 'Update in cart' }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer/saved-design'), expect.objectContaining({ inCart: true, designVersion: 2 })));
  expect(await screen.findByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/orderManagement');
}, 15000);
test('panel colour edits can be undone without changing another panel', async () => {
  show(); await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }));
  fireEvent.change(screen.getByLabelText('Apply colour to'), { target: { value: 'panel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #880e4f' }));
  let value = JSON.parse(screen.getByTestId('preview-config').textContent);
  expect(value.panelColors.back).toBe('#880e4f'); expect(value.panelColors.front).toBe('#f5f5f5');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  value = JSON.parse(screen.getByTestId('preview-config').textContent); expect(value.panelColors.back).toBe('#f5f5f5');
});

test('the customizer opens on garment cards without loading the studio', () => {
  sessionStorage.setItem('customizer-draft', JSON.stringify({ clothingType: 'hoodie' }));
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClothCustomizer /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Start with your canvas.' })).toBeInTheDocument();
  expect(screen.queryByTestId('preview-config')).not.toBeInTheDocument();
  GARMENTS.forEach(garment => expect(screen.getByRole('link', { name: 'Customize ' + garment.label })).toHaveAttribute('href', '/customizer?garment=' + garment.id));
});

test.each(GARMENTS)('$label opens from its card and saves its own artwork, text and colours', async garment => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClothCustomizer /></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'Customize ' + garment.label }));
  await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  expect(screen.queryByRole('button', { name: 'Left sleeve', exact: true }) !== null).toBe(garment.panels.includes('leftSleeve'));
  fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Back' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add a message' }));
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'My original' } });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #880e4f' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  expect(axios.post.mock.calls[0][1]).toMatchObject({ clothingType: garment.id, color: '#880e4f', placedDesigns: [expect.objectContaining({ side: 'back' })], lettering: [expect.objectContaining({ text: 'My original', side: 'back' })] });
  expect(Object.keys(axios.post.mock.calls[0][1].panelColors)).toEqual(garment.panels);
});

test('a saved hat opens directly for editing and a login draft retains its garment', async () => {
  const saved = { _id: 'hat', clothingType: 'bucket-hat', designVersion: 2, color: '#ffffff', size: 'M', quantity: 1, placedDesigns: [], lettering: [] };
  localStorage.setItem('editItemData', JSON.stringify({ _id: 'hat' }));
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/hat') ? saved : { basePrices: { tshirt: 25 }, presetDesigns: [], sizePrices: {} } } }));
  const view = render(<MemoryRouter initialEntries={['/customizer?edit=true']}><ClothCustomizer /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).clothingType).toBe('bucket-hat'));
  expect(screen.queryByRole('button', { name: 'Left sleeve', exact: true })).not.toBeInTheDocument();
  view.unmount();
  sessionStorage.setItem('customizer-draft', JSON.stringify({ ...saved, clothingType: 'hoodie' }));
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothCustomizer /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).clothingType).toBe('hoodie'));
});

test('choosing another garment returns to the cards and opens a fresh selection', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<MemoryRouter initialEntries={['/customizer?garment=cap']}><ClothCustomizer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Choose another garment' }));
  expect(await screen.findByRole('heading', { name: 'Start with your canvas.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Customize Hoodie' }));
  expect(JSON.parse((await screen.findByTestId('preview-config')).textContent).clothingType).toBe('hoodie');
  confirm.mockRestore();
});

test('the Shirt card contains both sleeve choices and long sleeves reach the saved design', async () => {
  render(<MemoryRouter><ClothCustomizer /></MemoryRouter>);
  const longSleeve = screen.getByRole('link', { name: 'Customize long sleeve shirt' });
  expect(longSleeve.closest('article')).toHaveTextContent('Shirt');
  expect(screen.getByRole('link', { name: 'Customize short sleeve shirt' })).toHaveAttribute('href', '/customizer?garment=shirt&sleeve=short');
  fireEvent.click(longSleeve);
  await screen.findByRole('button', { name: 'Long sleeve', exact: true });
  expect(screen.getByRole('button', { name: 'Long sleeve', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Front' }));
  fireEvent.click(screen.getByRole('button', { name: 'Short sleeve', exact: true }));
  expect(JSON.parse(screen.getByTestId('preview-config').textContent).placedDesigns).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Long sleeve', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  expect(axios.post.mock.calls[0][1]).toMatchObject({ clothingType: 'shirt', sleeveLength: 'long', placedDesigns: [expect.objectContaining({ side: 'front' })] });
});

test('saved long sleeve shirts and login drafts restore their sleeve choice', async () => {
  const saved = { _id: 'shirt', clothingType: 'shirt', sleeveLength: 'long', designVersion: 2, color: '#ffffff', size: 'M', quantity: 1, placedDesigns: [], lettering: [] };
  localStorage.setItem('editItemData', JSON.stringify({ _id: 'shirt' }));
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/shirt') ? saved : { basePrices: { shirt: 25 }, presetDesigns: [], sizePrices: {} } } }));
  const view = render(<MemoryRouter initialEntries={['/customizer?edit=true']}><ClothCustomizer /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: 'Long sleeve', exact: true })).toHaveAttribute('aria-pressed', 'true');
  view.unmount();
  sessionStorage.setItem('customizer-draft', JSON.stringify(saved));
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothCustomizer /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: 'Long sleeve', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('choosing a fresh garment does not consume an unrelated sign-in draft', async () => {
  const draft = JSON.stringify({ clothingType: 'hoodie', designVersion: 2, color: '#880e4f', placedDesigns: [], lettering: [] });
  sessionStorage.setItem('customizer-draft', draft);
  render(<MemoryRouter initialEntries={['/customizer?garment=cap']}><ClothCustomizer /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  expect(JSON.parse(screen.getByTestId('preview-config').textContent)).toMatchObject({ clothingType: 'cap', color: '#f5f5f5' });
  expect(sessionStorage.getItem('customizer-draft')).toBe(draft);
});

test('editing by URL uses the requested design and survives Strict Mode effect replay', async () => {
  const saved = { _id: 'requested-shirt', clothingType: 'shirt', sleeveLength: 'long', designVersion: 2, color: '#ffffff', size: 'M', quantity: 1, placedDesigns: [], lettering: [] };
  localStorage.setItem('editItemData', JSON.stringify({ _id: 'old-design' }));
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/requested-shirt') ? saved : { basePrices: { shirt: 25 }, presetDesigns: [], sizePrices: {} } } }));
  render(<React.StrictMode><MemoryRouter initialEntries={['/customizer?edit=true&id=requested-shirt']}><ClothCustomizer /></MemoryRouter></React.StrictMode>);
  expect(await screen.findByRole('button', { name: 'Long sleeve', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const requests = axios.get.mock.calls.filter(([url]) => url.includes('/cloth-customizer/'));
  expect(requests).toHaveLength(2);
  expect(requests.every(([url]) => url.endsWith('/requested-shirt'))).toBe(true);
  expect(requests[0][1].signal.aborted).toBe(true);
  expect(requests[1][1].signal.aborted).toBe(false);
});
