const logger = require('../utils/logger').child({ component: 'reminderScheduler' });
const cron = require('node-cron');
const Booking = require('../models/Booking');
const { sendReturnReminderEmail } = require('./emailService');
const { getEmailBranding } = require('./siteSettingsService');

// Track sent reminders by bookingId + send day to allow 2-day, 1-day, and 0-day reminders
const sentReminders = new Map();

// Function to check and send return reminders
const checkReturnReminders = async () => {
  try {
    logger.info('Checking for bookings that need return reminders...');
    
    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    const twoDaysFromNow = new Date(today);
    twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);
    
    // Set time to start of day for accurate comparison
    today.setHours(0, 0, 0, 0);
    twoDaysFromNow.setHours(23, 59, 59, 999);
    
    // Find bookings with return date within 2 days that are confirmed
    const upcomingReturns = await Booking.find({
      returnDate: {
        $gte: today,
        $lte: twoDaysFromNow
      },
      status: 'confirmed'      //Only confirmed bookings get reminders
    }).populate('user', 'username').populate('outfit', 'brand model category').lean();
    
    logger.info(`Found ${upcomingReturns.length} bookings with upcoming return dates`);

    const pendingReminders = upcomingReturns
      .map(booking => ({
        booking,
        reminderKey: `${booking._id}_${todayKey}`
      }))
      .filter(({ reminderKey }) => !sentReminders.has(reminderKey));

    if (pendingReminders.length) {
      const brand = await getEmailBranding();
      const results = await Promise.allSettled(
        pendingReminders.map(({ booking }) => sendReturnReminderEmail(booking, booking.email, brand))
      );
      results.forEach((entry, idx) => {
        const { booking, reminderKey } = pendingReminders[idx];
        if (entry.status === 'fulfilled' && entry.value?.success) {
          sentReminders.set(reminderKey, Date.now());
          logger.info('Return reminder sent', { bookingId: String(booking._id) });
        } else {
          const reason = entry.status === 'rejected' ? entry.reason : entry.value?.error;
          logger.error('Return reminder failed', { bookingId: String(booking._id), error: reason });
        }
      });
    }
    
    // Clean up old reminder keys (older than 7 days)
    const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const [key, sentAt] of sentReminders.entries()) {
      if (sentAt < weekAgoMs) {
        sentReminders.delete(key);
      }
    }
    
  } catch (error) {
    logger.error('Error in checkReturnReminders:', error);
  }
};

// Function to manually send reminder for a specific booking
const sendManualReminder = async (bookingId) => {
  try {
    const booking = await Booking.findById(bookingId)
      .populate('user')
      .populate('outfit');
    
    if (!booking) {
      return { success: false, error: 'Booking not found' };
    }
    
    if (booking.status !== 'confirmed') {
      return { success: false, error: 'Booking is not confirmed' };
    }
    
    const result = await sendReturnReminderEmail(booking, booking.email);
    
    if (result.success) {
      logger.info('Manual reminder sent', { bookingId: String(booking._id) });
    }
    
    return result;
  } catch (error) {
    logger.error('Manual reminder failed', { bookingId: String(bookingId), error });
    return { success: false, error: error.message };
  }
};

// Schedule the reminder check to run twice daily (9 AM and 5:15 PM)
const startReminderScheduler = () => {
  logger.info('Starting return reminder scheduler...');
  
  // Run at 9:00 AM every day
  cron.schedule('0 9 * * *', () => {
    checkReturnReminders();
  }, {
    timezone: "Asia/Colombo" // Adjust timezone as needed
  });
  
  // Run at 5:15 PM every day
  cron.schedule('15 17 * * *', () => {
    logger.info('Running scheduled return reminder check (5:15 PM)...');
    checkReturnReminders();
  }, {
    timezone: "Asia/Colombo" // Adjust timezone as needed
  });
  
  logger.info('Return reminder scheduler started successfully');
  logger.info('Reminders will be sent at 9:00 AM and 5:15 PM daily');
  
  // Run initial check after 30 seconds
  setTimeout(() => {
    logger.info('Running initial return reminder check...');
    checkReturnReminders();
  }, 30000);
};

// Stop the scheduler (useful for testing)
const stopReminderScheduler = () => {
  cron.getTasks().forEach(task => task.stop());
  logger.info('Return reminder scheduler stopped');
};

module.exports = {
  startReminderScheduler,
  stopReminderScheduler,
  checkReturnReminders,
  sendManualReminder
};
