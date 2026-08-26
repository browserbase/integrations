import 'dotenv/config';

import Browserbase from '@browserbasehq/sdk';
import { AMAZON_ORDERS_URL } from './amazon.js';

const browserbase = new Browserbase({
  apiKey: process.env.BROWSERBASE_API_KEY,
});

async function main() {
  const agent = await browserbase.agents.create({
    name: 'Amazon invoice gatherer for Box',
    systemPrompt: `Download the latest Amazon invoice.

The browser session already contains the user's authenticated Amazon state.
Open ${AMAZON_ORDERS_URL}, open the newest order, and download Invoice exactly once.
The invoice must be a real browser download attached to the Browserbase session so it can be retrieved with the Downloads API.

If you see a sign-in page, OTP, CAPTCHA, or unusual-activity challenge, stop and return status AUTH_EXPIRED.
Do not type credentials. Do not create an account. Do not use search, fetch, or shell downloads.
Do not inspect the local filesystem or confirm the filename; the application verifies the download through the Browserbase Downloads API.`,
  });

  console.log(`Created Browserbase Agent: ${agent.agentId}`);
  console.log(`Set BROWSERBASE_AGENT_ID=${agent.agentId} in .env`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
