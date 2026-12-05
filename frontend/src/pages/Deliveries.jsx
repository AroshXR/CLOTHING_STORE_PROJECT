import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Package, RefreshCw } from 'lucide-react';
import AccountPage from '../Components/Editorial/AccountPage';
import { useAuth } from '../AuthGuard/authGuard';
import { apiUrl } from '../config/api';
import { deliveryLabel, deliveryDate, deliveryTime } from '../utils/delivery';
import '../Components/Delivery/Delivery.css';

export default function Deliveries() {
  const { token } = useAuth();
  const [result, setResult] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    axios.get(apiUrl('/deliveries'), { params: { page, limit: 12, mine: 'true' }, signal: controller.signal, headers: { Authorization: 'Bearer ' + token } })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Unable to load your deliveries.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, page, revision]);
  return <AccountPage className="customer-deliveries delivery-workspace" title="Your deliveries." description="Follow your pieces from preparation to your doorstep, or keep track of your collection." actions={<button type="button" className="account-button--outline" disabled={loading} onClick={() => setRevision(v => v + 1)}><RefreshCw size={15} aria-hidden="true" />Refresh</button>}>
    {error && <div className="account-feedback" role="alert">{error}</div>}
    {loading ? <p className="account-state" role="status">Loading your deliveries…</p> : !error && <>
      <div className="account-list-heading"><span>{result?.pagination.total || 0} arrangements</span><Link to="/user/account">View my orders</Link></div>
      <div className="delivery-customer-list">{result?.rows.map(delivery => <article className="delivery-card" key={delivery._id}>
        <div className="delivery-card-heading"><span className="ed-kicker">{delivery.mode === 'collection' ? 'COLLECT IN PERSON' : 'YOUR DELIVERY'}</span><span className={'delivery-status delivery-status--' + delivery.status}>{deliveryLabel(delivery.status)}</span></div>
        <h2>{delivery.reference}</h2><p>{delivery.orderIds.length} order item{delivery.orderIds.length === 1 ? '' : 's'} · {delivery.rental ? 'Rental collection' : delivery.mode === 'collection' ? 'Store collection' : delivery.courier || 'Courier to be assigned'}</p>
        <dl className="delivery-facts"><div><dt>Estimated {delivery.mode === 'collection' ? 'collection' : 'delivery'}</dt><dd>{deliveryDate(delivery.estimatedDate)}</dd></div><div><dt>Last updated</dt><dd>{deliveryTime(delivery.updatedAt)}</dd></div></dl>
        <Link className="account-button account-button--outline" to={'/deliveries/' + delivery._id}>View tracking<ArrowUpRight size={15} aria-hidden="true" /></Link>
      </article>)}</div>
      {!result?.rows.length && <section className="account-state"><Package size={30} strokeWidth={1.2} aria-hidden="true" /><h2>Your next delivery starts here.</h2><p>Delivery details appear when the store arranges your shipment or collection. You can also open an order to check its preparation and payment status.</p><Link className="account-button" to="/user/account">View my orders</Link></section>}
      {(result?.pagination.pages || 0) > 1 && <div className="delivery-pagination"><button type="button" disabled={page <= 1} onClick={() => setPage(v => v - 1)}>Previous</button><span>Page {page} of {result.pagination.pages}</span><button type="button" disabled={page >= result.pagination.pages} onClick={() => setPage(v => v + 1)}>Next</button></div>}
    </>}
  </AccountPage>;
}
