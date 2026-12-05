import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Package, RefreshCw, Search, Truck } from 'lucide-react';
import PageHeader from '../../Components/Layout/PageHeader';
import { useAuth } from '../../AuthGuard/authGuard';
import { apiUrl } from '../../config/api';
import { deliveryLabels, deliveryLabel, deliveryDate, deliveryTime } from '../../utils/delivery';
import { productionLabel } from '../../utils/production';
import '../../Components/Delivery/Delivery.css';

export default function DeliveryManagement() {
  const { token } = useAuth(), navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const queue = params.get('view') === 'queue';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(params.get('q') || '');
  const [result, setResult] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [revision, setRevision] = useState(0), [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false), [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ courier: '', trackingNumber: '', estimatedDate: '', message: '', internalNote: '' });
  const queryString = params.toString();
  const updateQuery = (updates, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) if (value) next.set(key, value); else next.delete(key);
    if (resetPage) next.delete('page');
    setParams(next);
  };
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setSelected([]); setCreateError('');
    setSearch(new URLSearchParams(queryString).get('q') || '');
    const query = Object.fromEntries(new URLSearchParams(queryString));
    delete query.view;
    if (!queue) delete query.orderId;
    axios.get(apiUrl(queue ? '/deliveries/eligible' : '/deliveries'), { params: { ...query, limit: 20 }, signal: controller.signal, headers: { Authorization: 'Bearer ' + token } })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Unable to load delivery records.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [queryString, queue, revision, token]);
  const collection = selected.length && (selected[0].itemType === 'booking' || selected[0].payment?.shippingDetails?.method === 'collection');
  async function create(event) {
    event.preventDefault(); setCreating(true); setCreateError('');
    try {
      const { data } = await axios.post(apiUrl('/deliveries'), { ...form, ...(collection ? { courier: '', trackingNumber: '' } : {}), orderIds: selected.map(order => order._id) }, { headers: { Authorization: 'Bearer ' + token } });
      navigate('/admin/deliveries/' + data.data._id);
    } catch (err) { setCreateError(err.response?.data?.message || 'Unable to arrange this delivery.'); }
    finally { setCreating(false); }
  }
  return <div className="delivery-workspace delivery-management"><span className="delivery-eyebrow">YOUR STORE / ADMIN</span>
    <PageHeader title="Delivery management" description="Arrange shipments, manage collections, and keep customers informed."><Link to="/admin-hub">Admin workspace<ArrowUpRight size={15} aria-hidden="true" /></Link><button type="button" disabled={loading || creating} onClick={() => setRevision(v => v + 1)}><RefreshCw size={15} aria-hidden="true" />Refresh</button></PageHeader>
    <nav className="delivery-tabs" aria-label="Delivery views"><button type="button" disabled={creating} aria-current={!queue ? 'page' : undefined} onClick={() => updateQuery({ view: '', orderId: '', q: '' })}><Truck size={16} aria-hidden="true" />Tracking records</button><button type="button" disabled={creating} aria-current={queue ? 'page' : undefined} onClick={() => updateQuery({ view: 'queue', status: '', mode: '', overdue: '' })}><Package size={16} aria-hidden="true" />Awaiting arrangement</button></nav>
    <form className="delivery-filters" onSubmit={event => { event.preventDefault(); updateQuery({ q: search.trim() }); }}>
      <label className="delivery-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search {queue ? 'orders' : 'deliveries'}</span><input aria-label={queue ? 'Search orders' : 'Search deliveries'} maxLength={100} placeholder={queue ? 'Order number, customer, or item' : 'Reference, customer, courier, or tracking number'} value={search} onChange={event => setSearch(event.target.value)} /></label>
      {!queue && <><label>Status<select value={params.get('status') || ''} onChange={event => updateQuery({ status: event.target.value })}><option value="">All statuses</option>{Object.entries(deliveryLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Method<select value={params.get('mode') || ''} onChange={event => updateQuery({ mode: event.target.value })}><option value="">All methods</option><option value="delivery">Delivery</option><option value="collection">Collection</option></select></label><label className="delivery-checkbox"><input type="checkbox" checked={params.get('overdue') === 'true'} onChange={event => updateQuery({ overdue: event.target.checked ? 'true' : '' })} />Overdue only</label></>}
      <button type="submit" disabled={creating}>Search</button><button type="button" disabled={creating} onClick={() => { setSearch(''); setParams(queue ? { view: 'queue' } : {}); }}>Reset filters</button>
    </form>
    {params.get('orderId') && queue && <p className="delivery-notice">Showing the selected order. If it is already assigned, open its <Link to={'/orders/' + encodeURIComponent(params.get('orderId')) + '/tracking'}>delivery tracker</Link>.</p>}
    {error && <div className="delivery-feedback" role="alert">{error}</div>}
    {loading ? <p className="delivery-notice" role="status">Loading delivery records…</p> : !error && <>
      {queue && <p className="delivery-notice">Select whole order items from the same checkout to prepare one shipment. Arrange rentals separately; grouped rentals must have the same owner. Custom clothing must finish production before handover.</p>}
      {queue && selected.length > 0 && <section className="delivery-card delivery-create"><h2>Arrange {collection ? 'collection' : 'delivery'}</h2><p>{selected.length} item{selected.length === 1 ? '' : 's'} selected for {selected[0].CustomerName || 'this customer'}. Payment and customer details come from the original checkout.</p>{createError && <p className="delivery-feedback" role="alert">{createError}</p>}
        <form className="delivery-form" onSubmit={create}>
          {!collection && <><label>Courier<input maxLength={100} value={form.courier} onChange={e => setForm(old => ({ ...old, courier: e.target.value }))} /></label><label>Tracking number<input maxLength={100} value={form.trackingNumber} onChange={e => setForm(old => ({ ...old, trackingNumber: e.target.value }))} /></label></>}
          <label>Estimated {collection ? 'collection' : 'delivery'} date<input type="date" value={form.estimatedDate} onChange={e => setForm(old => ({ ...old, estimatedDate: e.target.value }))} /></label>
          <label className="delivery-wide">Customer update<textarea rows={2} maxLength={500} placeholder="Leave blank to use the preparation update" value={form.message} onChange={e => setForm(old => ({ ...old, message: e.target.value }))} /></label>
          <label className="delivery-wide">Internal note<textarea rows={2} maxLength={1000} value={form.internalNote} onChange={e => setForm(old => ({ ...old, internalNote: e.target.value }))} /></label>
          <div className="delivery-form-actions delivery-wide"><button type="submit" className="delivery-primary" disabled={creating}>{creating ? 'Creating…' : 'Create tracking record'}</button><button type="button" disabled={creating} onClick={() => setSelected([])}>Clear selection</button></div>
        </form>
      </section>}
      <section className="delivery-card"><div className="delivery-card-heading"><h2>{queue ? 'Orders awaiting arrangement' : 'Deliveries and collections'}</h2><span className="delivery-muted">{result?.pagination.total || 0} records</span></div>
        <div className="delivery-table-scroll" role="region" aria-label={queue ? 'Orders awaiting arrangement' : 'Delivery records'} tabIndex={0}><table className="delivery-table"><thead><tr>{queue ? <><th>Select</th><th>Order / item</th><th>Customer</th><th>Method</th><th>Payment</th><th>Preparation</th></> : <><th>Reference / updated</th><th>Customer</th><th>Method</th><th>Status</th><th>Courier / tracking</th><th>Estimated date</th><th>Details</th></>}</tr></thead><tbody>{result?.rows.map(row => queue ? <tr key={row._id}>
          <td><input type="checkbox" aria-label={'Select ' + row.OrderID} checked={selected.some(order => order._id === row._id)} disabled={creating || Boolean(selected.length && (selected[0].PaymentID !== row.PaymentID || (selected[0].itemType === 'booking') !== (row.itemType === 'booking')))} onChange={event => setSelected(old => event.target.checked ? [...old, row] : old.filter(order => order._id !== row._id))} /></td>
          <td><Link to={'/orders/' + row._id}>{row.itemSnapshot?.name || 'Clothing order'}</Link><small>{row.OrderID}</small><small>Quantity {row.quantity}</small></td><td>{row.CustomerName || 'Customer'}</td><td>{row.itemType === 'booking' ? 'Rental collection' : row.payment?.shippingDetails?.method === 'collection' ? 'Store collection' : 'Delivery'}</td><td>{row.payment?.status}<small>{row.payment?.paymentDetails?.method?.replace(/_/g, ' ')}</small></td><td>{productionLabel(row.fulfillmentStatus)}</td>
        </tr> : <tr key={row._id}><td><Link to={'/admin/deliveries/' + row._id}>{row.reference}</Link><small>{deliveryTime(row.updatedAt)}</small></td><td>{row.recipient?.name || 'Customer'}</td><td>{row.rental ? 'Rental collection' : row.mode === 'collection' ? 'Collection' : 'Delivery'}<small>{row.orderIds.length} item{row.orderIds.length === 1 ? '' : 's'}</small></td><td><span className={'delivery-status delivery-status--' + row.status}>{deliveryLabel(row.status)}</span></td><td>{row.courier || '—'}<small>{row.trackingNumber || '—'}</small></td><td>{deliveryDate(row.estimatedDate)}</td><td><Link className="delivery-detail-link" to={'/admin/deliveries/' + row._id}>Manage<ArrowUpRight size={14} aria-hidden="true" /></Link></td></tr>)}</tbody></table>
        {!result?.rows.length && <p className="delivery-empty">{queue ? 'No order items are awaiting arrangement.' : 'No tracking records match these filters. Arrange a shipment from the Awaiting arrangement tab.'}</p>}</div>
        <div className="delivery-pagination"><span>Page {page} of {Math.max(1, result?.pagination.pages || 0)}</span><div><button type="button" disabled={page <= 1 || creating} onClick={() => updateQuery({ page: String(page - 1) }, false)}>Previous</button><button type="button" disabled={page >= (result?.pagination.pages || 0) || creating} onClick={() => updateQuery({ page: String(page + 1) }, false)}>Next</button></div></div>
      </section>
    </>}
  </div>;
}
