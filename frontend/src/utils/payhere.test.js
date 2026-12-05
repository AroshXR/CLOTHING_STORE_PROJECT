import { fireEvent } from '@testing-library/react';
let gateway;
const payment = { sandbox: true, order_id: 'PH-TEST', amount: '100.00', currency: 'LKR', hash: 'server-generated-hash' };
beforeEach(async () => { vi.resetModules(); delete window.payhere; gateway = await import('./payhere'); });
afterEach(() => { delete window.payhere; document.querySelectorAll('script[src*="payhere-2.0.js"]').forEach(script => script.remove()); });

test('sandbox popup completion is only an event and preserves the backend hash', async () => {
  window.payhere = { startPayment: vi.fn() };
  const pending = gateway.openPayHere(payment);
  await Promise.resolve();
  expect(window.payhere.startPayment).toHaveBeenCalledWith({ ...payment, return_url: undefined, cancel_url: undefined });
  window.payhere.onCompleted('PH-TEST');
  await expect(pending).resolves.toBe('finished');
});

test('popup dismissal can be retried and live-mode payloads are rejected', async () => {
  window.payhere = { startPayment: vi.fn() };
  const first = gateway.openPayHere(payment); await Promise.resolve(); window.payhere.onDismissed();
  await expect(first).resolves.toBe('dismissed');
  const second = gateway.openPayHere(payment); await Promise.resolve(); window.payhere.onDismissed();
  await expect(second).resolves.toBe('dismissed');
  await expect(gateway.openPayHere({ ...payment, sandbox: false })).rejects.toThrow('Only sandbox');
  expect(window.payhere.startPayment).toHaveBeenCalledTimes(2);
});

test('a mismatched completion order and SDK errors never become successful payments', async () => {
  window.payhere = { startPayment: vi.fn() };
  let pending = gateway.openPayHere(payment); const wrong = expect(pending).rejects.toThrow('unexpected order');
  await Promise.resolve(); window.payhere.onCompleted('OTHER'); await wrong;
  pending = gateway.openPayHere(payment); const failed = expect(pending).rejects.toThrow('could not start');
  await Promise.resolve(); window.payhere.onError('provider details'); await failed;
});

test('SDK load failures clean up the failed script so a later attempt can succeed', async () => {
  const first = gateway.loadPayHere(); const failed = expect(first).rejects.toThrow('could not load');
  fireEvent.error(document.querySelector('script[src*="payhere-2.0.js"]')); await failed;
  const next = gateway.loadPayHere(); window.payhere = { startPayment: vi.fn() };
  fireEvent.load(document.querySelector('script[src*="payhere-2.0.js"]'));
  await expect(next).resolves.toBe(window.payhere);
});
