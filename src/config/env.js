// Environment configuration
export const ENV = {
  PORT: process.env.PORT || 3000,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  // Second Stripe account for low-price purchases
  STRIPE_SECRET_KEY_LOW_PRICE: process.env.STRIPE_SECRET_KEY_LOW_PRICE || null,
  STRIPE_LOW_PRICE_SHEET_NAME: process.env.STRIPE_LOW_PRICE_SHEET_NAME || 'LowPrice',
  // Primer API for PayPal payments
  PRIMER_API_KEY: process.env.PRIMER_API_KEY || null,
  PRIMER_API_URL: process.env.PRIMER_API_URL || 'https://api.primer.io',
  PRIMER_API_VERSION: process.env.PRIMER_API_VERSION || '2.3',
  PRIMER_SHEET_NAME: process.env.PRIMER_SHEET_NAME || 'Primer',
  PRIMER_WEBHOOK_SECRET: process.env.PRIMER_WEBHOOK_SECRET || null,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  SLACK_BOT_TOKEN: process.env.SLACK_BOT_TOKEN,
  SLACK_CHANNEL_ID: process.env.SLACK_CHANNEL_ID,
  // Optional separate channel for alerts (watchdog, creative death, pace...)
  // so they don't drown in the purchase feed; falls back to SLACK_CHANNEL_ID
  SLACK_ALERTS_CHANNEL_ID: process.env.SLACK_ALERTS_CHANNEL_ID || null,
  // Meta Marketing API for spend/ROAS alerts
  FB_ACCESS_TOKEN: process.env.FB_ACCESS_TOKEN || null,
  // Comma-separated act_XXX ids; if empty, auto-discovers accounts named "Testora"
  FB_AD_ACCOUNT_IDS: process.env.FB_AD_ACCOUNT_IDS || null,
  // Alert when a Meta campaign spent >= this (USD) today with zero purchases
  FB_SPEND_ALERT_USD: parseFloat(process.env.FB_SPEND_ALERT_USD || '50'),
  GOOGLE_SERVICE_EMAIL: process.env.GOOGLE_SERVICE_EMAIL,
  GOOGLE_SERVICE_PRIVATE_KEY: process.env.GOOGLE_SERVICE_PRIVATE_KEY,
  GOOGLE_SHEETS_DOC_ID: process.env.GOOGLE_SHEETS_DOC_ID,
  BOT_DISABLED: process.env.BOT_DISABLED === 'true',
  NOTIFICATIONS_DISABLED: process.env.NOTIFICATIONS_DISABLED === 'true',
  AUTO_SYNC_DISABLED: process.env.AUTO_SYNC_DISABLED === 'true',
  // Main (W2W) Stripe account → "payments" sheet. No sales since 2026-08-18,
  // so its 5-min polling + duplicate caches/cleanup are off unless set to 'true'.
  MAIN_STRIPE_SYNC_ENABLED: process.env.MAIN_STRIPE_SYNC_ENABLED === 'true',
  ADMIN_API_KEY: process.env.ADMIN_API_KEY || null
};

// Rate limiting configuration
export const RATE_LIMIT_CONFIG = {
  WINDOW: 15 * 60 * 1000, // 15 минут
  MAX_REQUESTS: 100 // максимум 100 запросов за 15 минут
};

// Cache configuration
export const CACHE_CONFIG = {
  SHEETS_TTL: 5 * 60 * 1000 // 5 минут кэш для Google Sheets
};

// Stripe configuration
export const STRIPE_CONFIG = {
  API_VERSION: '2024-06-20'
};
