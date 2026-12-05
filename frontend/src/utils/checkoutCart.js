const parse = (storage, key, fallback) => {
  try { return JSON.parse(storage.getItem(key) || 'null') || fallback; } catch (_) { return fallback; }
};
const parseArray = (storage, key) => {
  const value = parse(storage, key, []);
  return Array.isArray(value) ? value : [];
};
const rawItem = item => {
  if (!item || typeof item !== 'object') return null;
  const kind = item.type === 'booking' || item.kind === 'booking' ? 'booking' : 'product';
  const rawId = kind === 'booking' ? (item.bookingId || item._id || item.id) : (item._id || item.id);
  if (!rawId) return null;
  return { kind, id: String(rawId),
    quantity: kind === 'booking' ? 1 : Math.max(1, Number(item.quantity) || 1),
    ...(kind === 'product' && item.size && item.size !== 'N/A' ? { size: item.size } : {}),
    ...(kind === 'product' && item.color && item.color !== 'N/A' ? { color: item.color } : {}) };
};
const key = item => [item.kind, item.id, item.kind === 'product' ? item.size || '' : '', item.kind === 'product' ? item.color || '' : ''].join(':');
const mergeItems = items => {
  const map = new Map();
  for (const item of items) {
    if (!item) continue;
    const itemKey = key(item);
    const prev = map.get(itemKey);
    if (!prev) map.set(itemKey, { ...item });
    else if (item.kind !== 'booking') prev.quantity += item.quantity;
  }
  return [...map.values()];
};
export function cartRequest(designs, local = localStorage, session = sessionStorage) {
  const direct = parse(session, 'directPurchase', null);
  if (direct && typeof direct === 'object') {
    const directItem = rawItem({ ...direct, _id: direct.id || direct._id });
    if (directItem) return { direct: true, items: [directItem] };
  }
  const customItems = (Array.isArray(designs) ? designs : [])
    .filter(item => item && item._id)
    .map(item => ({ kind: 'custom', id: String(item._id), quantity: Math.max(1, Number(item.quantity) || 1) }));
  const browserItems = parseArray(local, 'outletCart').map(rawItem).filter(Boolean);
  return { direct: false, items: mergeItems([...customItems, ...browserItems]) };
}
export function clearPurchasedCart(request, local = localStorage, session = sessionStorage) {
  if (request.direct) {
    const direct = parse(session, 'directPurchase', null), current = rawItem(direct);
    const bought = current && request.items?.find(item => key(item) === key(current));
    if (bought && current.quantity > bought.quantity) session.setItem('directPurchase', JSON.stringify({ ...direct, quantity: current.quantity - bought.quantity }));
    else if (bought || !Array.isArray(request.items)) session.removeItem('directPurchase');
    return;
  }
  const purchased = new Map(request.items.filter(item => item.kind !== 'custom').map(item => [key(item), item.quantity]));
  const remaining = parseArray(local, 'outletCart').flatMap(item => {
    const source = rawItem(item);
    if (!source) return [];
    const bought = purchased.get(key(source));
    if (!bought) return [item];
    if (source.kind === 'booking' || source.quantity <= bought) return [];
    return [{ ...item, quantity: source.quantity - bought }];
  });
  local.setItem('outletCart', JSON.stringify(remaining));
}
