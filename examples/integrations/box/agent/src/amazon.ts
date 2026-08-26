export const AMAZON_ORDERS_URL =
  process.env.AMAZON_ORDERS_URL ??
  'https://www.amazon.com/gp/css/order-history';

export function amazonProxy() {
  const country = process.env.BROWSERBASE_PROXY_COUNTRY ?? 'US';
  const state = process.env.BROWSERBASE_PROXY_STATE;
  const city = process.env.BROWSERBASE_PROXY_CITY;

  return {
    type: 'browserbase' as const,
    geolocation: {
      country,
      ...(state ? { state } : {}),
      ...(city ? { city } : {}),
    },
  };
}
