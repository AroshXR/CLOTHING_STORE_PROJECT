export const deliveryLabels = { preparing: 'Preparing', ready_for_dispatch: 'Ready for dispatch', dispatched: 'Dispatched', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delayed: 'Delayed', delivery_attempted: 'Delivery attempted', returned_to_sender: 'Returned to sender', cancelled: 'Cancelled', ready_for_collection: 'Ready for collection', collected: 'Collected', returned: 'Returned' };
export const deliveryLabel = status => deliveryLabels[status] || status || 'Awaiting arrangement';
export const deliverySteps = ['preparing', 'ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivered'];
export const collectionSteps = ['preparing', 'ready_for_collection', 'collected'];
export const deliveryDate = value => value ? new Date(value).toLocaleDateString('en-LK', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }) : 'To be confirmed';
export const deliveryTime = value => value ? new Date(value).toLocaleString('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';
export const dateInput = value => value ? value.slice(0, 10) : '';
