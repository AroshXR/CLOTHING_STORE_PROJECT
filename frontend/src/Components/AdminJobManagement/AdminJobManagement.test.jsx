import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import AdminJobManagement from './AdminJobManagement';

vi.mock('../../config/branding', () => ({
  useBranding: () => ({ branding: { name: 'Atelier' } }),
}));

vi.mock('axios', () => ({
  __esModule: true,
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    patch: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}));

vi.mock('../AdminPanel/AdminBackButton', () => ({
  default: () => <button type="button">Back</button>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  axios.get.mockResolvedValue({
    data: {
      data: [
        {
          _id: 'job-1',
          title: 'Pattern Maker',
          department: 'Production',
          location: 'Colombo',
          type: 'Full-time',
          experience: '2 years',
          description: 'Draft garment patterns',
          requirements: ['CAD'],
          responsibilities: ['Grading'],
          benefits: ['Health'],
          salary: { min: 50000, max: 80000, currency: 'LKR' },
          deadline: '2026-12-31T00:00:00.000Z',
          isActive: true,
        },
      ],
    },
  });
});

test('slices ISO deadline to YYYY-MM-DD and preserves empty salary inputs when cleared', async () => {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AdminJobManagement />
    </MemoryRouter>
  );

  await waitFor(() => expect(screen.getByText('Pattern Maker')).toBeInTheDocument());

  fireEvent.click(screen.getByRole('button', { name: /edit/i }));

  const deadlineInput = screen.getByLabelText(/application deadline/i);
  expect(deadlineInput).toHaveValue('2026-12-31');

  const minSalaryInput = screen.getByLabelText(/minimum salary/i);
  const maxSalaryInput = screen.getByLabelText(/maximum salary/i);

  fireEvent.change(minSalaryInput, { target: { value: '' } });
  fireEvent.change(maxSalaryInput, { target: { value: '' } });

  expect(minSalaryInput).toHaveValue(null);
  expect(maxSalaryInput).toHaveValue(null);
});
