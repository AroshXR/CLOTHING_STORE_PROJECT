import React from 'react';
import { render, screen } from '@testing-library/react';
import PageBoundary from './PageBoundary';

test('resets error state automatically when resetKey changes', () => {
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  let shouldThrow = true;

  function FlakyChild() {
    if (shouldThrow) throw new Error('boom');
    return <h1>Healthy view</h1>;
  }

  const { rerender } = render(
    <PageBoundary resetKey="loc-1">
      <FlakyChild />
    </PageBoundary>
  );

  expect(screen.getByRole('alert')).toHaveTextContent('Unable to display this page');

  shouldThrow = false;
  rerender(
    <PageBoundary resetKey="loc-2">
      <FlakyChild />
    </PageBoundary>
  );

  expect(screen.getByRole('heading', { name: 'Healthy view' })).toBeInTheDocument();
  errSpy.mockRestore();
});
