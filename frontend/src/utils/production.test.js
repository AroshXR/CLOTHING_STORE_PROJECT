import { productionStates, nextProductionState, productionLabel } from './production';

test('defines all expected production states and forward transitions', () => {
  expect(productionStates).toEqual(['pending', 'in_progress', 'completed', 'delivered', 'cancelled']);
  expect(nextProductionState.pending).toBe('in_progress');
  expect(nextProductionState.in_progress).toBe('completed');
  // Handover is managed by delivery tracking after production is complete.
  expect(nextProductionState.completed).toBeUndefined();
  expect(nextProductionState.delivered).toBeUndefined();
});

test('formats status labels, action labels, and fallbacks', () => {
  expect(productionLabel('pending')).toBe('Pending');
  expect(productionLabel('in_progress')).toBe('In progress');
  expect(productionLabel('in_progress', true)).toBe('Start production');
  expect(productionLabel('delivered', true)).toBe('Mark delivered');
  expect(productionLabel('custom_state')).toBe('custom_state');
  expect(productionLabel('')).toBe('—');
  expect(productionLabel(null)).toBe('—');
});
