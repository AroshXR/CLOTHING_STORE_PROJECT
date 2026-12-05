let loading;
let active = false;
const scriptUrl = 'https://www.payhere.lk/lib/payhere-2.0.js';

export function loadPayHere() {
  if (window.payhere?.startPayment) return Promise.resolve(window.payhere);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    const timeout = window.setTimeout(() => fail(), 15000);
    function fail() {
      clearTimeout(timeout); script.remove(); loading = undefined;
      reject(new Error('PayHere could not load. Check your connection and try again.'));
    }
    script.onload = () => {
      if (!window.payhere?.startPayment) return fail();
      clearTimeout(timeout); resolve(window.payhere);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

export async function openPayHere(payment) {
  if (payment.sandbox !== true) throw new Error('Only sandbox checkout is enabled.');
  const sdk = await loadPayHere();
  if (active) throw new Error('A PayHere payment window is already open.');
  active = true;
  return new Promise((resolve, reject) => {
    const finish = (result, error) => {
      active = false;
      sdk.onCompleted = sdk.onDismissed = sdk.onError = () => {};
      if (error) reject(error); else resolve(result);
    };
    sdk.onCompleted = orderId => orderId === payment.order_id
      ? finish('finished') : finish(null, new Error('The payment window returned an unexpected order. Refresh payment status before retrying.'));
    sdk.onDismissed = () => finish('dismissed');
    sdk.onError = () => finish(null, new Error('PayHere could not start this payment. Your order is still awaiting payment.'));
    try { sdk.startPayment({ ...payment, return_url: undefined, cancel_url: undefined }); }
    catch (_) { finish(null, new Error('PayHere could not open. You can retry this payment.')); }
  });
}
