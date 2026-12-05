import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../AuthGuard/authGuard';
import { apiUrl } from '../../config/api';
import { cartRequest, clearPurchasedCart } from '../../utils/checkoutCart';
import MediaImage from '../MediaImage';
import { ArrowLeft, ArrowRight, ArrowUpRight, Banknote, Check, CheckCircle2, Clock3, CreditCard, ShoppingBag, Truck } from 'lucide-react';
import { formatMoney, STORE_CURRENCY } from '../../utils/money';
import { openPayHere } from '../../utils/payhere';
import GarmentIllustration from '../clothing-customizer/studio/GarmentIllustration';
import { TermsAndConditionsContent } from '../PrivacyPolicy_Terms/TermsAndConditions';
import '../Editorial/Editorial.css';
import '../Editorial/Commerce.css';
import './CashCheckout.css';

const contactFields = [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel']];
const addressFields = [['address', 'Street address'], ['city', 'City'], ['state', 'Province / state'], ['zipCode', 'Postal code'], ['country', 'Country']];
export default function CheckoutPage() {
  const { currentUser } = useAuth();
  const location = useLocation();
  const selectedItems = location.state?.cartItems;
  const [cart, setCart] = useState(null), [quote, setQuote] = useState(null);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [quoting, setQuoting] = useState(false);
  const [shippingMethod, setShippingMethod] = useState('standard'), [giftWrap, setGiftWrap] = useState(false);
  const [step, setStep] = useState(1), [submitting, setSubmitting] = useState(false), [result, setResult] = useState(null);
  const [quoteRevision, setQuoteRevision] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [payhereEnabled, setPayhereEnabled] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false), [paymentNote, setPaymentNote] = useState('');
  const cleared = useRef(null);
  const pendingKey = 'payhere-pending-' + (currentUser?._id || currentUser?.id || currentUser?.email || 'account');
  const [details, setDetails] = useState({ firstName: '', lastName: '', email: currentUser?.email || '', phone: currentUser?.phoneNumber || '',
    address: currentUser?.address || '', city: '', state: '', zipCode: '', country: 'Sri Lanka' });
  const attempt = useRef(null);
  const collectionOnly = Boolean(cart?.items.length && cart.items.every(item => item.kind === 'booking'));
  const collection = collectionOnly || shippingMethod === 'collection';
  const online = paymentMethod === 'payhere';
  const onlineResult = result?.paymentMethod === 'payhere';
  const confirmed = !onlineResult || (result.status === 'completed' && result.payhereState === 'paid' && !result.needsReview);
  const terminal = ['paid', 'failed', 'cancelled', 'expired', 'charged_back', 'review'].includes(result?.payhereState);
  const amount = value => formatMoney(value, result?.currency || quote?.currency || STORE_CURRENCY);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(apiUrl('/payment/methods'), { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setPayhereEnabled(data.data?.payhere?.enabled === true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        let saved;
        try { saved = JSON.parse(sessionStorage.getItem(pendingKey) || 'null'); } catch (_) {}
        const requestedPayment = new URLSearchParams(location.search).get('paymentId');
        if (requestedPayment && /^[a-f\d]{24}$/i.test(requestedPayment)) saved = { paymentId: requestedPayment, cart: saved?.paymentId === requestedPayment ? saved.cart : { items: [] } };
        if (saved?.paymentId) {
          try {
            const response = await axios.get(apiUrl('/payment/' + saved.paymentId + '/status'));
            if (!cancelled) { setResult(response.data.data); setCart(saved.cart || { items: [] }); }
            return;
          } catch (err) {
            if (err.response?.status === 404) sessionStorage.removeItem(pendingKey);
            else throw new Error('Unable to check your previous payment. Refresh before starting another checkout.');
          }
        }
        const fromBag = Array.isArray(selectedItems) && selectedItems.length > 0;
        let request = fromBag ? { direct: false, items: selectedItems } : cartRequest([]);
        if (!request.direct && !fromBag) {
          const { data } = await axios.get(apiUrl('/cloth-customizer'));
          request = cartRequest(data.data || []);
        }
        if (!cancelled) {
          setCart(request);
          if (!request.items.length) setError('Your cart is empty.');
        }
      } catch (err) { if (!cancelled) setError(err.response?.data?.message || 'Unable to load your cart. Please try again.'); }
      finally { if (!cancelled) setLoading(false); }
    }
    load();
    return () => { cancelled = true; };
  }, [selectedItems, pendingKey, location.search]);

  useEffect(() => {
    if (!result || !cart) return;
    if (onlineResult && !terminal) {
      try { sessionStorage.setItem(pendingKey, JSON.stringify({ paymentId: result.paymentId, cart: { direct: cart.direct, items: cart.items } })); } catch (_) {}
    }
    if (confirmed && cleared.current !== result.paymentId) {
      try { clearPurchasedCart(cart); } catch (_) {}
      cleared.current = result.paymentId;
    }
    if (confirmed || terminal) { try { sessionStorage.removeItem(pendingKey); } catch (_) {} }
  }, [result, cart, onlineResult, terminal, confirmed, pendingKey]);

  useEffect(() => {
    if (!onlineResult || terminal || !result.paymentId) return;
    const controller = new AbortController();
    let timer;
    const refresh = async () => {
      try {
        const { data } = await axios.get(apiUrl('/payment/' + result.paymentId + '/status'), { signal: controller.signal });
        if (!controller.signal.aborted) {
          setResult(data.data);
          setPaymentNote(note => data.data.payhereState !== 'pending' || note.startsWith('Payment status is temporarily') ? '' : note);
        }
      } catch (_) {
        if (!controller.signal.aborted) setPaymentNote('Payment status is temporarily unavailable. We will keep checking.');
      } finally { if (!controller.signal.aborted) timer = setTimeout(refresh, 2500); }
    };
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [onlineResult, terminal, result?.paymentId]);

  async function launchPayHere(paymentId) {
    setPaymentBusy(true); setError(''); setPaymentNote('');
    try {
      const { data } = await axios.get(apiUrl('/payment/' + paymentId + '/payhere'));
      const event = await openPayHere(data.data);
      setPaymentNote(event === 'dismissed' ? 'Payment window closed. You can resume this payment while your order is reserved.' : 'Checking payment confirmation…');
      const status = await axios.get(apiUrl('/payment/' + paymentId + '/status'));
      setResult(status.data.data);
      if (status.data.data.payhereState !== 'pending') setPaymentNote('');
    } catch (err) { setError(err.response?.data?.message || err.message || 'Unable to open PayHere. You can retry this payment.'); }
    finally { setPaymentBusy(false); }
  }

  useEffect(() => {
    if (!cart?.items.length || result) return undefined;
    const controller = new AbortController();
    setQuoting(true); setError(''); setQuote(null);
    axios.post(apiUrl('/payment/quote'), { items: cart.items, shippingMethod, giftWrap }, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setQuote(data.data); })
      .catch(err => { if (err.code !== 'ERR_CANCELED') setError(err.response?.data?.message || 'Unable to calculate your total.'); })
      .finally(() => { if (!controller.signal.aborted) setQuoting(false); });
    return () => controller.abort();
  }, [cart, shippingMethod, giftWrap, quoteRevision, result]);

  async function submit(event) {
    event.preventDefault();
    if (step === 1) {
      const phone = String(details.phone || '').trim();
      if (!/^\+?[\d\s\-()]{7,20}$/.test(phone)) {
        setError('Please enter a valid phone number.');
        return;
      }
      if (!collection && String(details.zipCode || '').trim().length > 10) {
        setError('Postal code must be 10 characters or fewer.');
        return;
      }
      setError('');
      setStep(2);
      return;
    }
    if (step < 3) { setStep(step + 1); return; }
    if (!quote || quoting || submitting) return;
    const body = { items: cart.items, deliveryDetails: details, shippingMethod, giftWrap, expectedTotal: quote.total };
    if (online) body.paymentMethod = 'payhere';
    const signature = JSON.stringify(body);
    if (!attempt.current || attempt.current.signature !== signature) attempt.current = {
      signature, key: window.crypto?.randomUUID?.() || 'checkout-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
    };
    setSubmitting(true); setError('');
    try {
      const { data } = await axios.post(apiUrl('/payment'), body, { headers: { 'Idempotency-Key': attempt.current.key } });
      setResult(data.data);
      if (data.data.paymentMethod === 'payhere' && data.data.payhereState === 'pending') await launchPayHere(data.data.paymentId);
    } catch (err) {
      setError(err.response?.data?.message || 'The order response was not received. Please retry; the same order will not be created twice.');
      if (err.response?.status === 409) setQuoteRevision(value => value + 1);
    } finally { setSubmitting(false); }
  }

  return <section className="ed-page ed-commerce cash-checkout">
    <header className="cash-heading ed-pad"><div><span className="ed-kicker">{result ? 'YOUR NEXT CHAPTER' : 'THE FINAL DETAILS'}</span><h1>{result ? confirmed ? 'Order placed.' : 'Your payment.' : 'Checkout.'}</h1><p>{result ? confirmed ? 'Your choices are on their way to becoming your everyday.' : 'Your order is reserved while payment is confirmed.' : 'Your pieces, your details. Bring everything together.'}</p></div><Link className="cash-back-link" to="/orderManagement">Back to cart <ArrowUpRight size={17} /></Link></header>
    {result ? <section className="cash-complete ed-pad"><div className="cash-success" role="status">
      {confirmed ? <CheckCircle2 size={42} strokeWidth={1.3} aria-hidden="true" /> : <Clock3 size={42} strokeWidth={1.3} aria-hidden="true" />}<span className="ed-kicker">{confirmed ? 'ORDER CONFIRMED' : 'PAYHERE SANDBOX'}</span>
      <h2>{confirmed ? 'Thank you for your order' : result.needsReview ? 'Payment needs review' : terminal ? 'Payment not completed' : 'Awaiting payment confirmation'}</h2>
      <p>{onlineResult ? confirmed ? 'Your PayHere sandbox payment has been verified.' : result.needsReview ? 'A payment update needs attention. Contact the store with the order reference below.' : terminal ? 'This reservation is closed. Unpaid reserved items have been released; return to your cart to try again.' : 'We will confirm your order after PayHere verifies the payment.' : 'Cash payment is due on delivery or collection.'}</p>
      {error && <p className="cash-error" role="alert">{error}</p>}
      {paymentNote && <p role="status">{paymentNote}</p>}
      {onlineResult && !terminal && <><button type="button" className="cash-button" disabled={paymentBusy} onClick={() => launchPayHere(result.paymentId)}>{paymentBusy ? 'Payment window open…' : 'Continue with PayHere'}</button>{result.expiresAt && <p>Reserved until {new Date(result.expiresAt).toLocaleTimeString()}.</p>}</>}
      <div className="cash-success-total"><span>Order total</span><strong>{amount(result.total)}</strong></div>
      <ul className="cash-confirmed-orders">{result.orders.map(order => <li key={order._id}><div><span>{order.itemName}</span><small>{order.orderId}</small></div><Link className="cash-back-link" to={'/orders/' + encodeURIComponent(order._id || order.orderId)} aria-label={'View order details for ' + order.itemName}>View details <ArrowUpRight size={16} aria-hidden="true" /></Link></li>)}</ul>
      <div className="cash-success-actions"><Link className="cash-button" to="/user/account">View my orders <ArrowUpRight size={17} /></Link><Link className="cash-back-link" to="/outlet">Continue shopping <ArrowRight size={16} /></Link></div>
    </div></section> : <div className="cash-body ed-pad">
      <ol className="cash-steps" aria-label="Checkout progress">{['Contact', 'Delivery and payment', 'Review'].map((name, index) =>
        <li key={name} aria-current={step === index + 1 ? 'step' : undefined} data-complete={step > index + 1}><span className="cash-step-number" aria-hidden="true">{step > index + 1 ? <Check size={16} /> : '0' + (index + 1)}</span><div><span>{name}</span><small>{['Your contact & delivery details', 'How you receive and pay', 'One final look'][index]}</small></div></li>)}</ol>
      {error && <p className="cash-error" role="alert">{error}</p>}
      {loading ? <p className="cash-loading" role="status">Loading your cart…</p> : cart?.items.length ? <div className="cash-layout">
        <form className="cash-card cash-form" onSubmit={submit}>
          <span className="ed-kicker">STEP 0{step} / 03</span>
          {step === 1 && <><h2>Contact details</h2><p className="cash-form-intro">Let us know who this is for and where it should go.</p>
            <label>Delivery method<select value={collectionOnly ? 'collection' : shippingMethod} disabled={collectionOnly}
              onChange={event => setShippingMethod(event.target.value)}>
              <option value="standard">Standard delivery</option><option value="express">Express delivery</option>
              <option value="overnight">Overnight delivery</option><option value="collection">Collect in person</option>
            </select></label>
            <div className="cash-fields">
            {[...contactFields, ...(collection ? [] : addressFields)].map(([name, label, type]) => <label key={name} className={['address', 'country'].includes(name) ? 'cash-field-wide' : undefined}>{label}
              <input name={name} type={type || 'text'} required maxLength={name === 'address' ? 200 : name === 'email' ? 254 : 50}
                value={details[name]} onChange={event => setDetails({ ...details, [name]: event.target.value })} />
            </label>)}</div>
            {collection && <p className="cash-collection-note"><ShoppingBag size={16} aria-hidden="true" />Your rental or order will be collected in person.</p>}
          </>}
          {step === 2 && <><h2>Delivery and payment</h2><p className="cash-form-intro">A few details before your pieces become yours.</p>
            <div className="cash-method"><Truck size={22} strokeWidth={1.4} aria-hidden="true" /><div><span className="ed-kicker">DELIVERY METHOD</span><strong>{collection ? 'Collect in person' : ({ standard: 'Standard delivery', express: 'Express delivery', overnight: 'Overnight delivery' }[shippingMethod])}</strong></div></div>
            <fieldset className="cash-payment-options"><legend>Payment method</legend>
              <label className="cash-method"><input type="radio" name="paymentMethod" value="cash" checked={!online} onChange={() => setPaymentMethod('cash')} /><Banknote size={22} aria-hidden="true" /><span><strong>{collection ? 'Cash on collection' : 'Cash on delivery'}</strong><small>Pay when you receive your items.</small></span></label>
              <label className="cash-method"><input type="radio" name="paymentMethod" value="payhere" checked={online} disabled={!payhereEnabled} onChange={() => setPaymentMethod('payhere')} /><CreditCard size={22} aria-hidden="true" /><span><strong>PayHere sandbox</strong><small>{payhereEnabled ? 'Test online payment. No real money is charged.' : 'Online payment is currently unavailable.'}</small></span></label>
            </fieldset>
            {online && collection && <><h3>Billing address</h3><div className="cash-fields">{addressFields.filter(([name]) => ['address', 'city', 'country'].includes(name)).map(([name, label]) => <label key={name}>{label}<input name={name} required value={details[name]} onChange={event => setDetails({ ...details, [name]: event.target.value })} /></label>)}</div></>}
            {!collectionOnly && <label className="cash-check cash-gift"><input type="checkbox" checked={giftWrap} onChange={event => setGiftWrap(event.target.checked)} /><span>Add gift wrapping</span></label>}
          </>}
          {step === 3 && <><h2>Review your order</h2>
            <p className="cash-form-intro">Check the details below before placing your order.</p>
            <div className="cash-review"><section><h3>Your contact details</h3><p>{details.firstName} {details.lastName}<br />{details.email}<br />{details.phone}</p></section><section><h3>{collection ? 'Collection & payment' : 'Delivery & payment'}</h3>{(!collection || online) && <p>{details.address}<br />{details.city}{details.state ? ', ' + details.state : ''}{details.zipCode ? ', ' + details.zipCode : ''}<br />{details.country}</p>}<p>{online ? 'PayHere sandbox' : collection ? 'Cash on collection' : 'Cash on delivery'}{giftWrap && <><br />Gift wrapping added</>}</p></section></div>
            <button className="cash-edit-details" type="button" onClick={() => setStep(1)} disabled={submitting}>Edit contact details <ArrowUpRight size={14} /></button>
            <Dialog.Root>
              <label className="cash-check cash-terms"><input type="checkbox" required /><span>I agree to the <Dialog.Trigger asChild><button type="button" className="cash-terms-link">terms and conditions</button></Dialog.Trigger>.</span></label>
              <Dialog.Portal>
                <Dialog.Overlay className="cash-terms-overlay" />
                <Dialog.Content className="cash-terms-dialog" aria-describedby={undefined}>
                  <Dialog.Title className="sr-only">Terms and conditions</Dialog.Title>
                  <div className="cash-terms-dialog-body"><TermsAndConditionsContent /></div>
                  <div className="cash-terms-dialog-actions"><Dialog.Close asChild><button type="button" className="cash-terms-return"><ArrowLeft size={16} aria-hidden="true" />Back to checkout</button></Dialog.Close></div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </>}
          <div className="cash-actions">
            {step > 1 && <button type="button" onClick={() => setStep(step - 1)} disabled={submitting}><ArrowLeft size={16} />Back</button>}
            <button className="cash-button" type="submit" disabled={submitting || quoting || !quote}>
              {submitting ? 'Preparing your order…' : step === 3 ? online ? 'Pay with PayHere' : 'Place cash order' : 'Continue'}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </form>
        <aside className="cash-card cash-summary" aria-label="Order summary"><span className="ed-kicker">YOUR PIECES, TOGETHER</span><h2>Order summary</h2>
          {quoting && <p role="status">Updating total…</p>}
          {quote?.items.map(item => <article className="cash-line" key={[item.kind, item.sourceId, item.size, item.color].join(':')}>
            <div className="cash-line-image">{item.kind === 'custom' && item.design ? <GarmentIllustration type={item.design.clothingType} color={/^#[a-f\d]{6}$/i.test(item.design.color || '') ? item.design.color : '#ddd'} /> : item.imageUrl ? <MediaImage src={item.imageUrl} alt="" /> : <ShoppingBag size={22} strokeWidth={1.2} aria-hidden="true" />}</div>
            <div className="cash-line-copy"><small>{item.kind === 'custom' ? 'CUSTOM DESIGN' : item.kind === 'booking' ? 'RENTAL BOOKING' : 'SHOP COLLECTION'}</small><strong>{item.name}</strong><p>Quantity: {item.quantity}{item.size ? ' · Size ' + item.size : ''}</p></div><span>{amount(item.totalPrice)}</span>
          </article>)}
          {quote && <dl className="cash-totals">
            <div><dt>Subtotal</dt><dd>{amount(quote.subtotal)}</dd></div>
            <div><dt>Tax</dt><dd>{amount(quote.tax)}</dd></div>
            <div><dt>{quote.shippingMethod === 'collection' ? 'Collection' : 'Delivery'}</dt><dd>{amount(quote.shipping)}</dd></div>
            {quote.giftWrapFee > 0 && <div><dt>Gift wrapping</dt><dd>{amount(quote.giftWrapFee)}</dd></div>}
            <div className="cash-total"><dt>Total due</dt><dd>{amount(quote.total)}</dd></div>
          </dl>}
          <div className="cash-payment-note">{online ? <CreditCard size={20} aria-hidden="true" /> : <Banknote size={20} strokeWidth={1.4} aria-hidden="true" />}<p>{online ? <>PayHere sandbox.<br />Order confirmed after payment verification.</> : <>Cash on delivery or collection.<br />Pay when you receive your items.</>}</p></div>
        </aside>
      </div> : <div className="cash-empty"><ShoppingBag size={38} strokeWidth={1.1} aria-hidden="true" /><h2>Room for something you.</h2><p>Choose a piece from the collection, or create a design of your own.</p><Link className="cash-button" to="/outlet">Browse clothing <ArrowUpRight size={17} /></Link></div>}
    </div>}
  </section>;
}
