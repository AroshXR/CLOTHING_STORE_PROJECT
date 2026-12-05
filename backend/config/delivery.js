const deliveryStates = ['preparing', 'ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivered', 'delayed', 'delivery_attempted', 'returned_to_sender', 'cancelled'];
const collectionStates = ['preparing', 'ready_for_collection', 'collected', 'returned', 'cancelled'];
const labels = { preparing: 'Preparing', ready_for_dispatch: 'Ready for dispatch', dispatched: 'Dispatched', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delayed: 'Delayed', delivery_attempted: 'Delivery attempted', returned_to_sender: 'Returned to sender', cancelled: 'Cancelled', ready_for_collection: 'Ready for collection', collected: 'Collected', returned: 'Returned' };
const next = {
  preparing: ['ready_for_dispatch', 'ready_for_collection'],
  ready_for_dispatch: ['dispatched', 'delayed'],
  dispatched: ['out_for_delivery', 'delayed', 'delivery_attempted', 'returned_to_sender'],
  out_for_delivery: ['delivered', 'delayed', 'delivery_attempted', 'returned_to_sender'],
  delayed: ['ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivery_attempted', 'returned_to_sender'],
  delivery_attempted: ['out_for_delivery', 'delayed', 'returned_to_sender'],
  ready_for_collection: ['collected'], collected: ['returned']
};
const terminal = ['delivered', 'returned', 'returned_to_sender', 'cancelled'];
module.exports = { deliveryStates, collectionStates, labels, next, terminal };
