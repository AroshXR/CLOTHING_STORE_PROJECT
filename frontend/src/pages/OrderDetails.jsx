import React, { Component, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Package } from 'lucide-react';
import { useAuth } from '../AuthGuard/authGuard';
import { apiUrl } from '../config/api';
import AccountPage from '../Components/Editorial/AccountPage';
import MediaImage from '../Components/MediaImage';
import GarmentIllustration from '../Components/clothing-customizer/studio/GarmentIllustration';
import { loadDesign, panelLabel } from '../Components/clothing-customizer/studio/design';
import { designGarmentLabel, getGarment } from '../Components/clothing-customizer/studio/garments';
import { productionLabel } from '../utils/production';
import { formatMoney } from '../utils/money';
import './OrderDetails.css';

const OrderDesignPreview = lazy(() => import('../Components/clothing-customizer/studio/OrderDesignPreview'));
const label = value => value ? String(value).replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase()) : 'Unavailable';
const date = value => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Unavailable';
const shippingLabels = { standard: 'Standard delivery', express: 'Express delivery', overnight: 'Overnight delivery', collection: 'Collect in person' };

function ItemVisual({ item, design }) {
  return <div className="order-item-photo">
    {design ? <GarmentIllustration type={design.clothingType} color={design.color} /> : item.imageUrl ? <MediaImage src={item.imageUrl} alt={item.name || 'Ordered item'} /> : <><Package size={64} strokeWidth={1} aria-hidden="true" /><p>No item photo available</p></>}
  </div>;
}

class PreviewBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="order-preview-fallback" role="status">{this.props.fallback}<p>The 3D preview could not be loaded. Your order details are still available.</p><button type="button" onClick={() => this.setState({ failed: false })}>Retry 3D preview</button></div>;
    return this.props.children;
  }
}

export default function OrderDetails() {
  const { id } = useParams();
  const { token, currentUser } = useAuth();
  const location = useLocation();
  const from = location.state?.returnTo;
  const adminReturn = currentUser?.type === 'Admin' || currentUser?.role === 'admin' ? typeof from === 'string' && /^\/(admin-hub|orderSummary)(\?|$)/.test(from) ? from : '/admin-hub' : null;
  const [order, setOrder] = useState(null), [payment, setPayment] = useState(null);
  const money = value => formatMoney(value, payment?.currency);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [paymentError, setPaymentError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : undefined };
    setLoading(true); setError(''); setPaymentError(''); setOrder(null); setPayment(null);
    async function load() {
      try {
        const { data } = await axios.get(apiUrl('/orders/' + encodeURIComponent(id)), options);
        if (controller.signal.aborted) return;
        if (!data?.data) throw new Error('Order not found.');
        setOrder(data.data);
        if (/^[a-f\d]{24}$/i.test(data.data.PaymentID || '')) {
          try {
            const response = await axios.get(apiUrl('/payment/' + data.data.PaymentID), options);
            if (!controller.signal.aborted) {
              if (!response.data?.data) throw new Error('Payment details unavailable');
              setPayment(response.data.data);
            }
          } catch (err) {
            if (!controller.signal.aborted) setPaymentError('Delivery and payment details could not be loaded. Please try again.');
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.response?.data?.message || err.message || 'Unable to load your order.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [id, token, revision]);

  const item = order?.itemSnapshot || {};
  const kind = item.kind || order?.itemType || (order?.DesignID ? 'custom' : 'product');
  const sourceDesign = kind === 'custom' ? item.design || (typeof order?.DesignID === 'object' ? order.DesignID : null) : null;
  const design = useMemo(() => sourceDesign?.clothingType ? loadDesign({ ...sourceDesign, nickname: sourceDesign.nickname || item.name || 'Ordered garment' }) : null, [sourceDesign, item.name]);
  const name = item.name || (design ? designGarmentLabel(design) : 'Clothing order');
  const quantity = item.quantity ?? order?.quantity ?? 1;
  const total = item.totalPrice ?? order?.Price ?? 0;
  const delivery = payment?.deliveryDetails;
  const multipleItems = (payment?.orderDetails?.cartItems?.length || 0) > 1;

  return <AccountPage className="order-details-page" title="Order details." eyebrow={adminReturn ? 'ADMIN / ORDER DETAILS' : undefined} navigation={!adminReturn} description={adminReturn ? 'Review the purchased item, saved design, delivery and payment details.' : 'Your item, just as you ordered it. Review its design, delivery and payment details.'} actions={<Link className="account-button account-button--outline" to={adminReturn || '/user/account'}><ArrowLeft size={16} aria-hidden="true" />{adminReturn ? 'Back to dashboard' : 'Back to my orders'}</Link>}>
    {loading ? <p className="account-state" role="status">Loading your order…</p> : error ? <div className="account-feedback" role="alert"><p>{error}</p><button type="button" onClick={() => setRevision(value => value + 1)}>Try again</button></div> : order && <>
      <div className="order-details-heading"><div><span className="ed-kicker">ORDER NUMBER</span><strong>{order.OrderID || order._id}</strong><p>Placed on {date(order.CreatedAt || order.createdAt)}</p></div><span className="order-details-status">{productionLabel(order.fulfillmentStatus || order.status)}</span></div>
      <p><Link className="account-button account-button--outline" to={'/orders/' + encodeURIComponent(order._id || id) + '/tracking'}><Package size={16} aria-hidden="true" />Track delivery or collection</Link></p>
      <div className="order-details-grid">
        <section className="order-details-preview" aria-label="Item preview">
          {design ? <PreviewBoundary key={id} fallback={<ItemVisual item={item} design={design} />}><Suspense fallback={<p className="account-state" role="status">Loading your 3D preview…</p>}><OrderDesignPreview design={design} /></Suspense></PreviewBoundary> : <ItemVisual item={item} />}
          {design && <p className="order-preview-caption">{item.design ? 'Rotate and zoom to inspect your purchased design. Colors and artwork are saved with your order.' : 'Rotate and zoom to inspect the design linked to this order.'}</p>}
        </section>
        <section className="order-details-card" aria-labelledby="order-item-name"><span className="ed-kicker">{kind === 'custom' ? 'YOUR CUSTOM DESIGN' : kind === 'booking' ? 'YOUR RENTAL' : 'YOUR COLLECTION PIECE'}</span><h2 id="order-item-name">{name}</h2>
          <dl className="order-details-facts">
            {design && <div><dt>Garment</dt><dd>{designGarmentLabel(design)}</dd></div>}
            <div><dt>Size</dt><dd>{item.size || design?.size || 'Not specified'}</dd></div>
            <div><dt>Color</dt><dd>{item.color || design?.color || 'Not specified'}</dd></div>
            <div><dt>Quantity</dt><dd>{quantity}</dd></div>
            <div><dt>Unit price</dt><dd>{money(item.unitPrice ?? (quantity ? total / quantity : total))}</dd></div>
            <div className="order-item-total"><dt>Item total</dt><dd>{money(total)}</dd></div>
            {item.rentalPeriod?.reservationDate && <div><dt>Rental period</dt><dd>{date(item.rentalPeriod.reservationDate)} – {date(item.rentalPeriod.returnDate)}</dd></div>}
          </dl>
          {design && <div className="order-design-details"><h3>Your customization</h3><dl className="order-details-facts">{getGarment(design.clothingType).panels.map(panel => <div key={panel}><dt>{panelLabel(panel)}</dt><dd>{design.panelColors[panel]}</dd></div>)}<div><dt>{getGarment(design.clothingType).trim}</dt><dd>{design.trimColor}</dd></div></dl>
            {design.placedDesigns.length > 0 && <><h3>Artwork</h3><ul>{design.placedDesigns.map(layer => <li key={layer.layerId}>{layer.name || 'Custom artwork'} · {panelLabel(layer.side)}</li>)}</ul></>}
            {design.lettering.length > 0 && <><h3>Personal messages</h3><ul>{design.lettering.map(layer => <li key={layer.layerId}>“{layer.text}” · {panelLabel(layer.side)}</li>)}</ul></>}
          </div>}
          {kind === 'custom' && !design && <p>The saved 3D design is unavailable for this order.</p>}
        </section>
      </div>
      {paymentError && <div className="account-feedback" role="alert"><p>{paymentError}</p><button type="button" onClick={() => setRevision(value => value + 1)}>Retry payment details</button></div>}
      <div className="order-details-secondary">
        <section className="order-details-card" aria-label="Delivery details"><h2>{payment?.shippingDetails?.method === 'collection' ? 'Collection details' : 'Delivery details'}</h2>
          {delivery ? <><p><strong>{delivery.firstName} {delivery.lastName}</strong><br />{delivery.email}<br />{delivery.phone}</p><p>{shippingLabels[payment.shippingDetails?.method] || label(payment.shippingDetails?.method)}</p>{payment.shippingDetails?.method !== 'collection' && <address>{[delivery.address, delivery.city, [delivery.state, delivery.zipCode].filter(Boolean).join(' '), delivery.country].filter(Boolean).map((line, index) => <React.Fragment key={index}>{line}<br /></React.Fragment>)}</address>}</> : <p>Delivery details are unavailable for this order.</p>}
        </section>
        <section className="order-details-card" aria-label="Payment summary"><h2>{multipleItems ? 'Checkout summary' : 'Payment summary'}</h2><p>{label(payment?.paymentDetails?.method || (payment?.shippingDetails?.method === 'collection' ? 'cash_on_collection' : payment ? 'cash_on_delivery' : ''))}</p><dl className="order-details-facts"><div><dt>Payment status</dt><dd>{label(payment?.status || order.paymentStatus || 'pending')}</dd></div>
          {payment?.orderDetails && <><div><dt>Subtotal</dt><dd>{money(payment.orderDetails.subtotal)}</dd></div><div><dt>Tax</dt><dd>{money(payment.orderDetails.tax)}</dd></div><div><dt>Delivery</dt><dd>{money(payment.shippingDetails?.cost)}</dd></div>{payment.orderDetails.giftWrap && <div><dt>Gift wrapping</dt><dd>{money(payment.orderDetails.giftWrapFee)}</dd></div>}<div className="order-item-total"><dt>{multipleItems ? 'Checkout total' : 'Order total'}</dt><dd>{money(payment.orderDetails.total)}</dd></div></>}
        </dl>{multipleItems && <p className="order-preview-caption">This total includes all items in the same checkout.</p>}</section>
      </div>
    </>}
  </AccountPage>;
}
