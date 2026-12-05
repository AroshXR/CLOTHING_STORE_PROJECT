export const STORE_CURRENCY = (process.env.REACT_APP_CURRENCY || 'USD').toUpperCase();
export function formatMoney(value, currency = STORE_CURRENCY) {
  const amount = Number(value || 0);
  const code = /^[A-Z]{3}$/.test(currency || '') ? currency : STORE_CURRENCY;
  if (code === 'USD') return '$' + amount.toFixed(2);
  if (code === 'LKR') return 'LKR ' + amount.toFixed(2);
  return new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(amount);
}
