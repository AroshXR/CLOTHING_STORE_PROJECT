import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../../AuthGuard/authGuard';
import { apiUrl } from '../../config/api';
import MediaImage from '../MediaImage';
import GarmentIllustration from './studio/GarmentIllustration';
import { designGarmentLabel } from './studio/garments';
import { readStudioDraft } from './studio/studioDraft';
import AccountPage from '../Editorial/AccountPage';
import './SavedDesigns.css';

export default function SavedDesigns() {
  const { token, logout } = useAuth(), navigate = useNavigate();
  const [designs, setDesigns] = useState([]), [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [deleting, setDeleting] = useState(null);
  const [temporaryDraft] = useState(readStudioDraft);
  const headers = { Authorization: 'Bearer ' + token };

  function signInAgain() {
    logout?.(); navigate('/login', { replace: true, state: { from: { pathname: '/saved-designs' } } });
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    axios.get(apiUrl('/cloth-customizer?scope=all'), { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data.status !== 'ok' || !Array.isArray(data.data)) throw new Error('Designs unavailable');
        setDesigns(data.data);
      }).catch(failure => {
        if (controller.signal.aborted) return;
        if (failure.response?.status === 401) signInAgain();
        else setError('Your saved designs could not be loaded. Please try again.');
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // Auth changes refetch the account-owned list; requests abort on navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, refresh]);

  async function remove(design) {
    const name = design.nickname || designGarmentLabel(design);
    if (deleting || !window.confirm('Delete "' + name + '"? This permanently removes the saved design' + (design.inCart !== false ? ' and its cart entry' : '') + '.')) return;
    setDeleting(design._id); setError(''); setNotice('');
    try {
      const { data } = await axios.delete(apiUrl('/cloth-customizer/' + encodeURIComponent(design._id)), { headers });
      if (data.status !== 'ok') throw new Error('Deletion failed');
      setDesigns(current => current.filter(item => item._id !== design._id)); setNotice('Design deleted.');
    } catch (failure) {
      if (failure.response?.status === 401) signInAgain();
      else setError('This design could not be deleted. Your saved design is still here.');
    } finally { setDeleting(null); }
  }

  return <AccountPage className="saved-designs" title="Saved designs." description="Your drafts and cart designs, ready to pick up where you left off." actions={<><Link className="account-button" to="/customizer"><Plus size={16} /> Create a design</Link><Link className="account-button account-button--outline" to="/orderManagement">Your cart</Link><button type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading || !!deleting} aria-label="Refresh saved designs"><RefreshCw size={16} /></button></>}>
    {temporaryDraft && !temporaryDraft.saved && <p className="account-feedback saved-designs-resume">You also have an unfinished design in this browser. <Link to="/customizer?resume=true">Resume your design</Link></p>}
    {error && <p role="alert" className="account-feedback">{error} <button type="button" disabled={loading || !!deleting} onClick={() => setRefresh(value => value + 1)}>Try again</button></p>}
    {notice && <p role="status" className="account-feedback">{notice}</p>}
    <div className="account-list-heading"><span>Your design library</span><span>{loading ? 'Loading' : `${designs.length} saved ${designs.length === 1 ? 'design' : 'designs'}`}</span></div>
    {loading ? <p role="status" className="account-state">Loading your saved designs…</p> : !designs.length && !error ? <section className="account-state saved-designs-empty"><h2>Your next idea starts here.</h2><p>Save a draft in the studio to keep it here. You can come back to edit it before adding it to your cart.</p><Link className="account-button" to="/customizer">Create your first design</Link></section> : <div className="saved-designs-grid">
      {designs.map(design => {
        const label = designGarmentLabel(design), name = design.nickname || 'My custom ' + label.toLowerCase();
        const artwork = design.placedDesigns || (design.selectedDesign ? [design.selectedDesign] : []);
        return <article className="saved-design-card" key={design._id} aria-label={name}>
          <div className="saved-design-image"><GarmentIllustration type={design.clothingType} color={/^#[a-f\d]{6}$/i.test(design.color || '') ? design.color : '#f5f5f5'} /><span>{design.inCart === false ? 'Draft' : 'In cart'}</span></div>
          <div className="saved-design-copy"><h2>{name}</h2><p>{label} · Size {design.size} · Quantity {design.quantity}</p><p>{artwork.length} artwork {artwork.length === 1 ? 'layer' : 'layers'} · {(design.lettering || []).length} text layers</p>
            {artwork.length > 0 && <div className="saved-design-artwork" aria-label="Saved artwork">{artwork.slice(0, 4).map((layer, index) => <MediaImage key={layer.layerId || index} src={layer.preview} alt={layer.name || 'Your artwork'} />)}</div>}
            {design.updatedAt && <p className="saved-design-date">Updated {new Date(design.updatedAt).toLocaleDateString()}</p>}
            <div className="saved-design-card-actions"><Link className="account-button" to={'/customizer?edit=true&id=' + encodeURIComponent(design._id)}><Pencil size={15} /> Edit design</Link><button className="account-button--danger" type="button" disabled={!!deleting} onClick={() => remove(design)} aria-label={'Delete ' + name}><Trash2 size={15} />{deleting === design._id ? 'Deleting…' : 'Delete'}</button></div>
          </div>
        </article>;
      })}
    </div>}
  </AccountPage>;
}
