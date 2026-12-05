import React from 'react';
import { Check, Circle, Truck, ShoppingBag } from 'lucide-react';
import { deliverySteps, collectionSteps, deliveryLabel } from '../../utils/delivery';
import './Delivery.css';

export default function DeliveryProgress({ delivery }) {
  const steps = delivery.mode === 'collection' ? [...collectionSteps, ...(delivery.rental ? ['returned'] : [])] : deliverySteps;
  const current = steps.indexOf(delivery.status);
  const seen = new Set((delivery.events || []).map(event => event.status));
  return <div className="delivery-progress-wrap"><p className={'delivery-status delivery-status--' + delivery.status}>{delivery.mode === 'collection' ? <ShoppingBag size={16} aria-hidden="true" /> : <Truck size={16} aria-hidden="true" />}{deliveryLabel(delivery.status)}</p>
    <ol className="delivery-progress" aria-label={delivery.mode === 'collection' ? 'Collection progress' : 'Delivery progress'}>{steps.map((status, index) => {
      const complete = current >= 0 ? index < current : seen.has(status);
      return <li key={status} className={status === delivery.status ? 'is-current' : complete ? 'is-complete' : ''} aria-current={status === delivery.status ? 'step' : undefined}><span>{complete ? <Check size={14} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}</span><strong>{deliveryLabel(status)}</strong></li>;
    })}</ol>
  </div>;
}
