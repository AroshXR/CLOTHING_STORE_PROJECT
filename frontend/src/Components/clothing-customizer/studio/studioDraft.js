export const STUDIO_SIGN_IN_STATE = { from: { pathname: '/customizer', search: '?resume=true' } };
const KEY = 'customizer-draft';

export function readStudioDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!saved || typeof saved !== 'object') return null;
    // Accept temporary designs saved by earlier versions of the studio too.
    const draft = saved.design ? saved : { design: saved };
    return draft.design?.clothingType ? draft : null;
  } catch (_) { return null; }
}

export function storeStudioDraft(design, { editingId = null, inCart = false, panel = 'front', saved = false } = {}) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ design, editingId, inCart, panel, saved }));
    return true;
  } catch (_) { return false; }
}

export function clearStudioDraft() {
  try { sessionStorage.removeItem(KEY); } catch (_) {}
}

export function studioAuthState(location) {
  const params = new URLSearchParams(location.search);
  return location.pathname === '/customizer' && (params.has('garment') || params.has('edit') || params.has('resume'))
    ? STUDIO_SIGN_IN_STATE : undefined;
}
