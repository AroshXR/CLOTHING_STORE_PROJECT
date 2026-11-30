import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import AdminApplicantDetail from './AdminApplicantDetail';

vi.mock('axios', () => ({
  __esModule: true,
  default: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}));

vi.mock('../../config/branding', () => ({
  useBranding: () => ({ branding: { name: 'Atelier' } }),
}));

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: vi.fn(),
    off: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/admin-applicants/app-1']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin-applicants/:id" element={<AdminApplicantDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

test('renders https meetingLink as an external link with rel="noopener noreferrer"', async () => {
  axios.get.mockImplementation((url) => {
    if (url.includes('/notifications')) return Promise.resolve({ data: { notifications: [] } });
    return Promise.resolve({
      data: {
        data: {
          _id: 'app-1',
          name: 'Jane Doe',
          gmail: 'jane@example.com',
          status: 'interview_scheduled',
          interview: {
            mode: 'Online',
            meetingLink: 'https://meet.example.com/room-42',
          },
        },
      },
    });
  });

  renderDetail();

  const link = await screen.findByRole('link', { name: 'Open' });
  expect(link).toHaveAttribute('href', 'https://meet.example.com/room-42');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

test('renders non-http meetingLink as plain text instead of an anchor href', async () => {
  axios.get.mockImplementation((url) => {
    if (url.includes('/notifications')) return Promise.resolve({ data: { notifications: [] } });
    return Promise.resolve({
      data: {
        data: {
          _id: 'app-1',
          name: 'Jane Doe',
          gmail: 'jane@example.com',
          status: 'interview_scheduled',
          interview: {
            mode: 'Online',
            meetingLink: 'javascript:alert(1)',
          },
        },
      },
    });
  });

  renderDetail();

  await waitFor(() => expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument());
  expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument();
});
