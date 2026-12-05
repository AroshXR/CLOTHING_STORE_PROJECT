import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import AccountPage from '../Components/Editorial/AccountPage';
import PageHeader from '../Components/Layout/PageHeader';
import DeliveryProgress from '../Components/Delivery/DeliveryProgress';
import { useAuth } from '../AuthGuard/authGuard';
import { apiUrl } from '../config/api';
import { productionLabel } from '../utils/production';
import { deliveryLabel, deliveryLabels, deliveryDate, deliveryTime, dateInput } from '../utils/delivery';
import '../Components/Delivery/Delivery.css';

const initialForm = delivery => ({ status: delivery.status, courier: delivery.courier || '', trackingNumber: delivery.trackingNumber || '', estimatedDate: dateInput(delivery.estimatedDate), message: '', internalNote: '', correctionReason: '' });
const human = value => String(value || 'pending').replace(/_/g, ' ');

function DeliveryEditor({ delivery, token, onSaved, onRefresh }) {
  const [form, setForm] = useState(() => initialForm(delivery)), [correction, setCorrection] = useState(false);
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const change = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const metadataChanged = ['courier', 'trackingNumber', 'estimatedDate'].some(key => Boolean(initialForm(delivery)[key]) && form[key] !== initialForm(delivery)[key]);
  const needsReason = correction || metadataChanged;
  const states = correction ? Object.keys(deliveryLabels).filter(status => delivery.mode === 'collection' ? ['preparing', 'ready_for_collection', 'collected', ...(delivery.rental ? ['returned'] : [])].includes(status) : !['ready_for_collection', 'collected', 'returned', 'cancelled'].includes(status)) : [delivery.status, ...delivery.nextStatuses];
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const { data } = await axios.patch(apiUrl('/deliveries/' + delivery._id), { ...form, version: delivery.version }, { headers: { Authorization: 'Bearer ' + token } });
      onSaved(data.data);
    } catch (err) { setError(err.response?.data?.message || 'Unable to save the delivery update.'); }
    finally { setSaving(false); }
  }
  if (delivery.status === 'cancelled') return <p className="delivery-notice">This delivery was cancelled with its payment arrangement. Its history is retained.</p>;
  return <section className="delivery-card"><h2>Update tracking</h2><p className="delivery-muted">Customer updates appear in their timeline and account notifications. Internal notes are visible to administrators.</p>
    {error && <div className="delivery-feedback" role="alert"><p>{error}</p><button type="button" disabled={saving} onClick={onRefresh}>Refresh delivery</button></div>}
    <form className="delivery-form" onSubmit={submit}>
      <label>Status<select value={form.status} onChange={e => change('status', e.target.value)}>{states.map(status => <option key={status} value={status}>{deliveryLabel(status)}</option>)}</select></label>
      <label>Estimated {delivery.mode === 'collection' ? 'collection' : 'delivery'} date<input type="date" value={form.estimatedDate} onChange={e => change('estimatedDate', e.target.value)} /></label>
      {delivery.mode === 'delivery' && <><label>Courier<input maxLength={100} value={form.courier} onChange={e => change('courier', e.target.value)} /></label><label>Tracking number<input maxLength={100} value={form.trackingNumber} onChange={e => change('trackingNumber', e.target.value)} /></label></>}
      <label className="delivery-wide">Customer update<textarea rows={3} maxLength={500} required={['delayed', 'delivery_attempted', 'returned_to_sender'].includes(form.status) && form.status !== delivery.status} placeholder="Progress, a delivery issue, or the next action for the customer" value={form.message} onChange={e => change('message', e.target.value)} /></label>
      <label className="delivery-wide">Internal note<textarea rows={2} maxLength={1000} value={form.internalNote} onChange={e => change('internalNote', e.target.value)} /></label>
      <label className="delivery-checkbox delivery-wide"><input type="checkbox" checked={correction} onChange={e => { setCorrection(e.target.checked); change('status', delivery.status); }} />Correct a previously recorded status</label>
      <label className="delivery-wide">Reason for {needsReason ? 'this change (required)' : 'a correction'}<input maxLength={500} required={needsReason} value={form.correctionReason} onChange={e => change('correctionReason', e.target.value)} /></label>
      <p className="delivery-muted delivery-wide">Previous updates are preserved. Courier and estimated-date changes require a reason.</p>
      <div className="delivery-form-actions delivery-wide"><button type="submit" className="delivery-primary" disabled={saving}>{saving ? 'Saving…' : 'Save update'}</button></div>
    </form>
  </section>;
}

export default function DeliveryDetail({ admin = false, orderTracking = false }) {
  const { id } = useParams(), { token, currentUser } = useAuth();
  const adminUser = admin || currentUser?.type === 'Admin' || currentUser?.role === 'admin';
  const [data, setData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    setData(null); setLoading(true); setError(''); setNotice('');
    async function load(background = false) {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await axios.get(apiUrl(orderTracking ? '/deliveries/order/' + id : '/deliveries/' + id), { signal: controller.signal, headers: { Authorization: 'Bearer ' + token } });
        if (!controller.signal.aborted) { setData(response.data.data); setError(''); setNotice(''); }
      } catch (err) {
        if (!controller.signal.aborted) {
          if (background && ![401, 403, 404].includes(err.response?.status)) setNotice('The latest tracking update could not be loaded. Showing the last received details.');
          else { setError(err.response?.data?.message || 'Unable to load tracking details.'); setData(null); }
        }
      } finally { inFlight = false; if (!controller.signal.aborted) setLoading(false); }
    }
    load();
    const timer = !adminUser ? setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 30000) : null;
    return () => { controller.abort(); if (timer) clearInterval(timer); };
  }, [id, token, revision, adminUser, orderTracking]);
  const delivery = orderTracking ? data?.delivery : data;
  const payment = delivery?.payment || data?.payment;
  const legacyClosed = ['delivered', 'cancelled'].includes(data?.order?.fulfillmentStatus);
  const content = <>
    {loading ? <p className="delivery-notice" role="status">Loading tracking details…</p> : error ? <div className="delivery-feedback" role="alert"><p>{error}</p><button type="button" onClick={() => setRevision(v => v + 1)}>Try again</button></div> : data && <>
      {notice && <p className="delivery-notice" role="status">{notice}</p>}
      {delivery ? <>
        <div className="delivery-detail-heading"><div><span className="delivery-eyebrow">{delivery.mode === 'collection' ? 'COLLECTION REFERENCE' : 'DELIVERY REFERENCE'}</span><h2>{delivery.reference}</h2></div><p>Last updated {deliveryTime(delivery.updatedAt)}</p></div>
        <DeliveryProgress delivery={delivery} />
        {adminUser && !admin && <p><Link className="account-button account-button--outline" to={'/admin/deliveries/' + delivery._id}>Manage this delivery</Link></p>}
        <div className="delivery-detail-grid"><div className="delivery-stack">
          <section className="delivery-card"><h2>{delivery.mode === 'collection' ? 'Collection details' : 'Shipment details'}</h2><dl className="delivery-facts"><div><dt>Estimated date</dt><dd>{deliveryDate(delivery.estimatedDate)}</dd></div>{delivery.mode === 'delivery' && <><div><dt>Courier</dt><dd>{delivery.courier || 'To be assigned'}</dd></div><div><dt>Tracking number</dt><dd>{delivery.trackingNumber || 'To be assigned'}</dd></div></>}<div><dt>Payment method</dt><dd>{human(payment?.method)}</dd></div><div><dt>Payment status</dt><dd>{human(payment?.status)}{payment?.needsReview ? ' · Needs review' : ''}</dd></div></dl>
            {payment?.method === 'payhere' && (payment.status !== 'completed' || payment.needsReview) && <p className="delivery-notice">{delivery.handedOverAt ? 'Payment needs review. Delivery updates do not change the payment record.' : 'Handover is awaiting verified PayHere payment.'}</p>}
            {admin && <Link to="/paymentDetails">Manage payment separately</Link>}
          </section>
          <section className="delivery-card"><h2>{delivery.mode === 'collection' ? 'Collected by' : 'Delivering to'}</h2><p><strong>{delivery.recipient?.name}</strong><br />{delivery.recipient?.phone}</p>{delivery.mode === 'delivery' && <address>{[delivery.recipient?.address, delivery.recipient?.city, [delivery.recipient?.state, delivery.recipient?.zipCode].filter(Boolean).join(' '), delivery.recipient?.country].filter(Boolean).join(', ')}</address>}</section>
          <section className="delivery-card"><h2>Items in this {delivery.mode === 'collection' ? 'collection' : 'shipment'}</h2><ul className="delivery-item-list">{delivery.items.map(item => <li key={item._id}><div><Link to={'/orders/' + item._id}>{item.itemSnapshot?.name || 'Clothing order'}</Link><small>{item.OrderID} · Quantity {item.quantity}</small></div><span>{productionLabel(item.fulfillmentStatus)}</span></li>)}</ul></section>
          {admin && <DeliveryEditor key={delivery._id + ':' + delivery.version} delivery={delivery} token={token} onRefresh={() => setRevision(v => v + 1)} onSaved={saved => { setData(saved); setNotice('Tracking updated successfully.'); }} />}
        </div><section className="delivery-card delivery-timeline-card"><h2>Tracking history</h2><p className="delivery-muted">Updates are shown in Sri Lanka time.</p><ol className="delivery-timeline">{delivery.events.map(event => <li key={event._id}><span className="delivery-timeline-dot" /><div><strong>{deliveryLabel(event.status)}</strong><time dateTime={event.createdAt}>{deliveryTime(event.createdAt)}</time>{event.message && <p>{event.message}</p>}{admin && <>{event.internalNote && <p className="delivery-internal"><b>Internal note:</b> {event.internalNote}</p>}{event.correctionReason && <p><b>Correction reason:</b> {event.correctionReason}</p>}{event.changes && Object.entries(event.changes).map(([key, value]) => <p key={key} className="delivery-muted">{human(key)}: {String(value.before || 'Not set')} → {String(value.after || 'Cleared')}</p>)}<small>Admin {event.createdBy || 'System'} · Update {event.version + 1}</small></>}</div></li>)}</ol></section></div>
      </> : <section className="delivery-card"><span className="delivery-eyebrow">{data.order?.OrderID}</span><h2>{legacyClosed ? data.order.fulfillmentStatus === 'delivered' ? 'Order recorded as delivered' : 'Order cancelled' : `Awaiting ${data.mode === 'collection' ? 'collection' : 'delivery'} arrangement`}</h2><p>{data.order?.name || 'Your order'} · {productionLabel(data.order?.fulfillmentStatus)}</p><p>{legacyClosed ? 'A detailed delivery timeline was not recorded for this order.' : `The store will add a tracking timeline when your ${data.mode === 'collection' ? 'collection' : 'shipment'} is arranged.`}</p><p>Payment: {human(payment?.status)} · {human(payment?.method)}</p>{adminUser && !legacyClosed && <Link className="account-button" to={'/admin/deliveries?view=queue&orderId=' + id}>Arrange delivery or collection</Link>}<br /><Link to={'/orders/' + id}>View order details</Link></section>}
    </>}
  </>;
  const actions = <><Link className="account-button account-button--outline" to={admin ? '/admin/deliveries' : '/deliveries'}><ArrowLeft size={15} aria-hidden="true" />{admin ? 'All deliveries' : 'My deliveries'}</Link><button type="button" className="account-button--outline" disabled={loading} onClick={() => setRevision(v => v + 1)}><RefreshCw size={15} aria-hidden="true" />Refresh</button></>;
  return admin ? <div className="delivery-workspace"><span className="delivery-eyebrow">YOUR STORE / ADMIN</span><PageHeader title="Delivery tracking" description="Manage progress, handover details, and the complete update history.">{actions}</PageHeader>{content}</div> : <AccountPage className="delivery-workspace" title="Track your order." description="Every update, from preparation to handover." actions={actions}>{content}</AccountPage>;
}
