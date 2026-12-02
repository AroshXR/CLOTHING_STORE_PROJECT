import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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

test('saved draft URLs reopen and update the same draft without adding it to the cart', async () => {
  const saved = { _id: 'draft-1', inCart: false, nickname: 'Printed hoodie', clothingType: 'hoodie', designVersion: 2,
    color: '#880e4f', size: 'XL', quantity: 3, placedDesigns: [], lettering: [] };
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/draft-1') ? saved : fallbackTestPrices } }));
  axios.put.mockResolvedValue({ data: { status: 'ok', data: saved } });
  render(<MemoryRouter initialEntries={['/customizer?edit=true&id=draft-1']}><ClothCustomizer /></MemoryRouter>);
  await screen.findByDisplayValue('Printed hoodie');
  fireEvent.change(screen.getByLabelText('Name your design'), { target: { value: 'Updated hoodie' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Your draft is saved.');
  expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer/draft-1'), expect.objectContaining({ inCart: false, nickname: 'Updated hoodie', clothingType: 'hoodie', size: 'XL', quantity: 3 }));
  expect(axios.post).not.toHaveBeenCalled();
});
const fallbackTestPrices = { basePrices: { hoodie: 25 }, presetDesigns: [], sizePrices: {} };

test('refreshing the resume page after saving reopens the same draft for updates', async () => {
  sessionStorage.setItem('customizer-draft', JSON.stringify({ clothingType: 'hoodie', nickname: 'Kept after refresh' }));
  const view = render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothCustomizer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
  await screen.findByText('Your draft is saved.');
  view.unmount();
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothCustomizer /></MemoryRouter>);
  expect(await screen.findByDisplayValue('Kept after refresh')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer/saved-design'), expect.objectContaining({ inCart: false, nickname: 'Kept after refresh' })));
  expect(axios.post).toHaveBeenCalledTimes(1);
});

test('an expired sign-in preserves changes and the editing ID for the return to studio', async () => {
  const saved = { _id: 'draft-1', inCart: false, nickname: 'My draft', clothingType: 'hoodie', designVersion: 2,
    color: '#880e4f', size: 'M', quantity: 1, placedDesigns: [], lettering: [] };
  useAuth.mockReturnValue({ token: 'expired-token', isAuthenticated: () => true, logout: () => sessionStorage.removeItem('customizer-draft') });
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/draft-1') ? saved : fallbackTestPrices } }));
  axios.put.mockRejectedValue({ response: { status: 401 } });
  function SignIn() { const location = useLocation(); return <output data-testid="sign-in-return">{JSON.stringify(location.state)}</output>; }
  render(<MemoryRouter initialEntries={['/customizer?edit=true&id=draft-1']}><Routes>
    <Route path="/customizer" element={<ClothCustomizer />} /><Route path="/login" element={<SignIn />} />
  </Routes></MemoryRouter>);
  await screen.findByDisplayValue('My draft');
  fireEvent.change(screen.getByLabelText('Name your design'), { target: { value: 'My latest changes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(JSON.parse((await screen.findByTestId('sign-in-return')).textContent)).toMatchObject({ from: { pathname: '/customizer', search: '?resume=true' } });
  expect(JSON.parse(sessionStorage.getItem('customizer-draft'))).toMatchObject({ editingId: 'draft-1', inCart: false, design: { nickname: 'My latest changes', clothingType: 'hoodie' } });
});

test('tropical prints default to patterns and keep their placement when changing sleeve length, saving and resuming', async () => {
  const view = render(<MemoryRouter initialEntries={['/customizer?garment=shirt&sleeve=short']}><ClothingStudio /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  fireEvent.click(screen.getByRole('button', { name: 'Tropical', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Tropical Canopy to Front' }));
  expect(screen.getByLabelText('Print style')).toHaveValue('repeat');
  fireEvent.change(screen.getByLabelText('Pattern density'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Long sleeve', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  const payload = axios.post.mock.calls[0][1];
  expect(payload).toMatchObject({ clothingType: 'shirt', sleeveLength: 'long', placedDesigns: [expect.objectContaining({
    id: 101, side: 'front', mode: 'repeat', repeat: 4, rotation: 30, preview: '/artwork/patterns/tropical-canopy.svg' })] });
  view.unmount();
  sessionStorage.setItem('customizer-draft', JSON.stringify(payload));
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothingStudio /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).placedDesigns).toHaveLength(1));
  fireEvent.click(screen.getByRole('button', { name: 'Front', exact: true }));
  expect(screen.getByLabelText('Pattern density')).toHaveValue('4');
  expect(screen.getByLabelText('Rotation')).toHaveValue('30');
  expect(screen.getByRole('button', { name: 'Long sleeve', exact: true })).toHaveAttribute('aria-pressed', 'true');
}, 15000);

test('striped prints can be placed independently on a hoodie hood', async () => {
  render(<MemoryRouter initialEntries={['/customizer?garment=hoodie']}><ClothingStudio /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Hood', exact: true });
  fireEvent.click(screen.getByRole('button', { name: 'Hood', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Stripes', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Heritage Stripes to Hood' }));
  const preview = JSON.parse(screen.getByTestId('preview-config').textContent);
  expect(preview.placedDesigns).toEqual([expect.objectContaining({ id: 201, side: 'hood', mode: 'repeat',
    preview: '/artwork/patterns/heritage-stripes.svg' })]);
  expect(screen.getByLabelText('Print style')).toHaveValue('repeat');
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer'), expect.objectContaining({
    placedDesigns: [expect.objectContaining({ side: 'hood', id: 201 })] })));
});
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
  for (const label of ['Brim', 'Band']) expect(screen.queryByRole('button', { name: label, exact: true }) !== null).toBe(['cap', 'bucket-hat'].includes(garment.id));
  expect(screen.queryByRole('button', { name: 'Hood', exact: true }) !== null).toBe(garment.id === 'hoodie');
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

test('hood artwork and its colour reach the preview and cart, then survive resuming the design', async () => {
  const view = render(<MemoryRouter initialEntries={['/customizer?garment=hoodie']}><ClothingStudio /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Add Design 1 to Front' });
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Front' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hood', exact: true }));
  expect(screen.getByRole('button', { name: 'Add a message' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Hood' }));
  expect(screen.getByLabelText('Print scale')).toHaveValue('40');
  fireEvent.change(screen.getByLabelText('Print scale'), { target: { value: '90' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset placement' }));
  expect(screen.getByLabelText('Print scale')).toHaveValue('40');
  fireEvent.change(screen.getByLabelText('Print style'), { target: { value: 'repeat' } });
  fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '25' } });
  fireEvent.change(screen.getByLabelText('Apply colour to'), { target: { value: 'panel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #64b5f6' }));
  const preview = JSON.parse(screen.getByTestId('preview-config').textContent);
  expect(preview.panelColors).toMatchObject({ hood: '#64b5f6', front: '#f5f5f5' });
  expect(preview.placedDesigns.map(layer => layer.side)).toEqual(['front', 'hood']);
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  const payload = axios.post.mock.calls[0][1];
  expect(payload.panelColors.hood).toBe('#64b5f6');
  expect(payload.placedDesigns[1]).toMatchObject({ side: 'hood', mode: 'repeat', rotation: 25, size: 40 });
  expect(payload.lettering).toEqual([]);
  view.unmount();
  sessionStorage.setItem('customizer-draft', JSON.stringify(payload));
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothingStudio /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).placedDesigns).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Hood', exact: true }));
  expect(screen.getByLabelText('Print style')).toHaveValue('repeat');
  expect(screen.getByLabelText('Rotation')).toHaveValue('25');
  expect(JSON.parse(screen.getByTestId('preview-config').textContent).panelColors.hood).toBe('#64b5f6');
  fireEvent.click(screen.getByRole('button', { name: 'Front', exact: true }));
  expect(screen.getByRole('button', { name: 'Add a message' })).toBeEnabled();
}, 15000);

test('a saved hoodie restores hood layers when opened from the cart', async () => {
  const saved = { _id: 'hoodie-design', clothingType: 'hoodie', designVersion: 2, color: '#ffffff', trimColor: '#ffffff', panelColors: { hood: '#263238' }, size: 'M', quantity: 1, placedDesigns: [{ layerId: 'hood-art', side: 'hood', id: 1, name: 'Hood design', preview: '/art.jpg', mode: 'graphic', rotation: 0, size: 60, position: { x: 5, y: -10 } }], lettering: [] };
  localStorage.setItem('editItemData', JSON.stringify({ _id: saved._id }));
  axios.get.mockImplementation(url => Promise.resolve({ data: { status: 'ok', data: url.endsWith('/hoodie-design') ? saved : { basePrices: { hoodie: 25 }, presetDesigns: [], sizePrices: {} } } }));
  render(<MemoryRouter initialEntries={['/customizer?edit=true']}><ClothingStudio /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).clothingType).toBe('hoodie'));
  fireEvent.click(screen.getByRole('button', { name: 'Hood', exact: true }));
  expect(screen.getByRole('button', { name: 'Remove Hood design' })).toBeInTheDocument();
  expect(screen.getByLabelText('Print scale')).toHaveValue('60');
  fireEvent.click(screen.getByRole('button', { name: 'Update in cart' }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer/hoodie-design'), expect.objectContaining({ panelColors: expect.objectContaining({ hood: '#263238' }), placedDesigns: [expect.objectContaining({ side: 'hood', size: 60, position: { x: 5, y: -10 } })] })));
});

test.each(['cap', 'bucket-hat'])('%s saves and restores independent brim and band patterns, placements and colours', async type => {
  const view = render(<MemoryRouter initialEntries={['/customizer?garment=' + type]}><ClothingStudio /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Brim', exact: true });
  fireEvent.click(screen.getByRole('button', { name: 'Brim', exact: true }));
  expect(screen.getByRole('button', { name: 'Add a message' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Brim' }));
  fireEvent.change(screen.getByLabelText('Print style'), { target: { value: 'half-right' } });
  fireEvent.change(screen.getByLabelText('Pattern density'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '35' } });
  fireEvent.change(screen.getByLabelText('Horizontal position'), { target: { value: '18' } });
  fireEvent.change(screen.getByLabelText('Vertical position'), { target: { value: '-22' } });
  fireEvent.change(screen.getByLabelText('Apply colour to'), { target: { value: 'panel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #64b5f6' }));

  fireEvent.click(screen.getByRole('button', { name: 'Band', exact: true }));
  expect(screen.getByRole('button', { name: 'Add a message' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add Design 1 to Band' }));
  fireEvent.change(screen.getByLabelText('Print style'), { target: { value: 'repeat' } });
  fireEvent.change(screen.getByLabelText('Pattern density'), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '-15' } });
  fireEvent.change(screen.getByLabelText('Horizontal position'), { target: { value: '-7' } });
  fireEvent.change(screen.getByLabelText('Vertical position'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #880e4f' }));
  const preview = JSON.parse(screen.getByTestId('preview-config').textContent);
  expect(preview.panelColors).toEqual({ front: '#f5f5f5', back: '#f5f5f5', brim: '#64b5f6', band: '#880e4f' });
  expect(preview.trimColor).toBe('#f5f5f5');
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  const payload = axios.post.mock.calls[0][1];
  expect(payload.placedDesigns).toEqual([
    expect.objectContaining({ side: 'brim', mode: 'half-right', repeat: 4, rotation: 35, position: { x: 18, y: -22 } }),
    expect.objectContaining({ side: 'band', mode: 'repeat', repeat: 5, rotation: -15, position: { x: -7, y: 12 } })
  ]);
  expect(payload.panelColors).toEqual(preview.panelColors);
  expect(payload.lettering).toEqual([]);
  view.unmount();
  sessionStorage.setItem('customizer-draft', JSON.stringify(payload));
  render(<MemoryRouter initialEntries={['/customizer?resume=true']}><ClothingStudio /></MemoryRouter>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId('preview-config').textContent).placedDesigns).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Band', exact: true }));
  expect(screen.getByLabelText('Print style')).toHaveValue('repeat');
  expect(screen.getByLabelText('Pattern density')).toHaveValue('5');
  expect(screen.getByLabelText('Rotation')).toHaveValue('-15');
  expect(screen.getByLabelText('Horizontal position')).toHaveValue('-7');
  expect(screen.getByLabelText('Vertical position')).toHaveValue('12');
  fireEvent.click(screen.getByRole('button', { name: 'Brim', exact: true }));
  expect(screen.getByLabelText('Print style')).toHaveValue('half-right');
  expect(screen.getByLabelText('Pattern density')).toHaveValue('4');
  expect(screen.getByLabelText('Rotation')).toHaveValue('35');
  expect(JSON.parse(screen.getByTestId('preview-config').textContent).panelColors).toEqual(preview.panelColors);
}, 15000);

test.each(['cap', 'bucket-hat'])('%s defaults to colouring the selected brim or band without recolouring the rest of the hat', async type => {
  render(<MemoryRouter initialEntries={['/customizer?garment=' + type]}><ClothingStudio /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Brim', exact: true });
  const current = () => JSON.parse(screen.getByTestId('preview-config').textContent);
  fireEvent.click(screen.getByRole('button', { name: 'Brim', exact: true }));
  expect(screen.getByLabelText('Apply colour to')).toHaveValue('brim');
  fireEvent.click(screen.getByRole('button', { name: 'Colour #64b5f6' }));
  expect(current()).toMatchObject({ color: '#f5f5f5', trimColor: '#f5f5f5', panelColors: {
    front: '#f5f5f5', back: '#f5f5f5', brim: '#64b5f6', band: '#f5f5f5'
  } });

  fireEvent.click(screen.getByRole('button', { name: 'Band', exact: true }));
  expect(screen.getByLabelText('Apply colour to')).toHaveValue('band');
  fireEvent.click(screen.getByRole('button', { name: 'Colour #ba68c8' }));
  expect(current()).toMatchObject({ color: '#f5f5f5', trimColor: '#f5f5f5', panelColors: {
    front: '#f5f5f5', back: '#f5f5f5', brim: '#64b5f6', band: '#ba68c8'
  } });
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(current().panelColors).toEqual({ front: '#f5f5f5', back: '#f5f5f5', brim: '#64b5f6', band: '#f5f5f5' });
  fireEvent.click(screen.getByRole('button', { name: 'Colour #ba68c8' }));

  // An explicit colour target remains independent of the active artwork tab.
  fireEvent.change(screen.getByLabelText('Apply colour to'), { target: { value: 'brim' } });
  expect(screen.getByRole('button', { name: 'Band', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Colour #ff7043' }));
  expect(current()).toMatchObject({ color: '#f5f5f5', trimColor: '#f5f5f5', panelColors: {
    front: '#f5f5f5', back: '#f5f5f5', brim: '#ff7043', band: '#ba68c8'
  } });
  fireEvent.click(screen.getByRole('button', { name: 'Save to cart' }));
  await screen.findByText('Your design is saved in your cart.');
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/cloth-customizer'), expect.objectContaining({
    clothingType: type, color: '#f5f5f5', trimColor: '#f5f5f5',
    panelColors: { front: '#f5f5f5', back: '#f5f5f5', brim: '#ff7043', band: '#ba68c8' }
  }));
});
