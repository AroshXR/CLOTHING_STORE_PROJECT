import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PageNavigation, { PageBackButton } from './PageNavigation';

let originalHistoryState;
beforeEach(() => {
  originalHistoryState = window.history.state;
  window.scrollTo = vi.fn();
});
afterEach(() => {
  window.history.replaceState(originalHistoryState, '');
  vi.restoreAllMocks();
});

function show({ entries = ['/outlet'], reducedMotion = false } = {}) {
  render(<MemoryRouter initialEntries={entries}>
    <PageBackButton />
    <PageNavigation reducedMotion={reducedMotion} />
    <Routes>
      <Route path="/home" element={<h1>Home</h1>} />
      <Route path="/about" element={<h1>About</h1>} />
      <Route path="/outlet" element={<h1>Shop</h1>} />
    </Routes>
  </MemoryRouter>);
}

test('Back returns to the previous in-app page', () => {
  window.history.replaceState({ idx: 1 }, '');
  show({ entries: ['/about', '/outlet'] });
  fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
});

test.each([null, { idx: 0 }])('Back goes home for a directly opened page with history state %j', state => {
  window.history.replaceState(state, '');
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
});

test('scroll buttons use the current document height, including content loaded later', () => {
  let height = 2000;
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => height);
  vi.spyOn(document.body, 'scrollHeight', 'get').mockReturnValue(1800);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Go to bottom' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1200, behavior: 'smooth' });
  height = 3000;
  fireEvent.click(screen.getByRole('button', { name: 'Go to bottom' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2200, behavior: 'smooth' });
  fireEvent.click(screen.getByRole('button', { name: 'Go to top' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
});

test('scroll controls respect reduced motion and clamp short pages to zero', () => {
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(100);
  vi.spyOn(document.body, 'scrollHeight', 'get').mockReturnValue(200);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  show({ reducedMotion: true });
  fireEvent.click(screen.getByRole('button', { name: 'Go to bottom' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  fireEvent.click(screen.getByRole('button', { name: 'Go to top' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
});
