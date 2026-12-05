const checkout = require('./checkoutService');
const logger = require('../utils/logger').child({ component: 'paymentScheduler' });
let timer;
let running = false;
async function check() {
  if (running) return;
  running = true;
  try { await checkout.expirePayHerePayments(); }
  catch (error) { logger.error('PayHere reservation expiry check failed', { error }); }
  finally { running = false; }
}
exports.start = () => {
  if (timer) return;
  timer = setInterval(check, 60000);
  timer.unref();
  check();
};
exports.stop = () => { clearInterval(timer); timer = undefined; };
