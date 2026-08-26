import 'dotenv/config';

import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import Browserbase from '@browserbasehq/sdk';
import { AMAZON_ORDERS_URL, amazonProxy } from './amazon.js';

const browserbase = new Browserbase({
  apiKey: process.env.BROWSERBASE_API_KEY,
});

type ContextTarget =
  | { mode: 'create' }
  | { mode: 'update'; id: string };

function parseArgs(argv: string[]): ContextTarget {
  const args = argv.filter(arg => arg !== '--');
  const updateIndex = args.findIndex(
    arg => arg === 'update' || arg === '--update' || arg === '-u'
  );

  if (updateIndex === -1) {
    if (args.length === 0) {
      return { mode: 'create' };
    }

    throw new Error(
      'Unknown argument. Create with `pnpm setup-context`, or update with `pnpm setup-context update`.'
    );
  }

  const id = args[updateIndex + 1] ?? process.env.BROWSERBASE_CONTEXT_ID;
  if (!id) {
    throw new Error(
      'No context to update. Pass an ID (`pnpm setup-context update <id>`) or set BROWSERBASE_CONTEXT_ID.'
    );
  }

  return { mode: 'update', id };
}

async function resolveContext(target: ContextTarget): Promise<string> {
  if (target.mode === 'create') {
    const context = await browserbase.contexts.create();
    console.log(`Created Browserbase Context: ${context.id}`);
    return context.id;
  }

  await browserbase.contexts.retrieve(target.id);
  console.log(`Updating Browserbase Context: ${target.id}`);
  return target.id;
}

async function main() {
  const contextId = await resolveContext(parseArgs(process.argv.slice(2)));
  const session = await browserbase.sessions.create({
    browserSettings: {
      context: { id: contextId, persist: true },
      verified: true,
      logSession: false,
      recordSession: false,
    },
    proxies: [amazonProxy()],
    keepAlive: true,
  });
  const liveView = await browserbase.sessions.debug(session.id);

  console.log(`Open Live View: ${liveView.debuggerFullscreenUrl}`);
  console.log(`Navigate to: ${AMAZON_ORDERS_URL}`);
  console.log('Log in normally, including any MFA steps.');

  const prompt = createInterface({ input: stdin, output: stdout });
  await prompt.question(
    'Once Amazon order history is accessible, press Enter to save the login...'
  );
  prompt.close();

  await browserbase.sessions.update(session.id, {
    status: 'REQUEST_RELEASE',
  });

  while (true) {
    const current = await browserbase.sessions.retrieve(session.id);
    if (current.status === 'COMPLETED') {
      break;
    }
    if (['ERROR', 'TIMED_OUT'].includes(current.status)) {
      throw new Error(`Login session ended with ${current.status}.`);
    }
    await new Promise(resolve => setTimeout(resolve, 1_000));
  }

  await new Promise(resolve => setTimeout(resolve, 5_000));
  console.log('Login saved to the Browserbase Context.');
  console.log(`BROWSERBASE_CONTEXT_ID=${contextId}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
