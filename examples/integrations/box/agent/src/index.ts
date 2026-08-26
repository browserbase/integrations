import 'dotenv/config';

import Browserbase from '@browserbasehq/sdk';
import { AMAZON_ORDERS_URL } from './amazon.js';
import {
  applyGlobalProperties,
  askBox,
  boxAccessToken,
  DOCUMENT_FIELDS,
  extractBoxMetadata,
  uploadToBox,
} from './box.js';
import { getAgentDownload } from './downloads.js';

const browserbase = new Browserbase({
  apiKey: process.env.BROWSERBASE_API_KEY,
});

async function runAgent() {
  const { runId } = await browserbase.agents.runs.create({
    agentId: process.env.BROWSERBASE_AGENT_ID as string,
    task: `Go directly to ${AMAZON_ORDERS_URL}
You are already logged in via the saved browser session.
If you see a sign-in page, OTP, CAPTCHA, or "unusual activity", stop immediately and return status AUTH_EXPIRED. Do not type credentials.
Otherwise open the most recent order, click Invoice / print invoice, and download it.
Finish after the download starts. Do not confirm the file on disk.`,
    resultSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['DOWNLOADED', 'AUTH_EXPIRED'],
        },
      },
      required: ['status'],
    },
    browserSettings: {
      context: {
        id: process.env.BROWSERBASE_CONTEXT_ID as string,
        persist: true,
      },
      proxies: true,
      verified: true,
    },
  });

  console.log(`Browserbase Agent run started: ${runId}`);
  let previousStatus: string | undefined;

  while (true) {
    const run = await browserbase.agents.runs.retrieve(runId);
    if (run.status !== previousStatus) {
      console.log(`Agent status: ${run.status}`);
      previousStatus = run.status;
    }

    if (!['PENDING', 'RUNNING'].includes(run.status)) {
      if (run.status !== 'COMPLETED') {
        throw new Error(`Browserbase Agent run ended with ${run.status}.`);
      }
      if (runResultStatus(run.result) === 'AUTH_EXPIRED') {
        throw new Error(
          'Amazon session expired. Re-run `pnpm setup-context`, log in via Live View, and replace BROWSERBASE_CONTEXT_ID.'
        );
      }
      if (!run.sessionId) {
        throw new Error('Browserbase Agent run did not return a session ID.');
      }

      return run;
    }

    await new Promise(resolve => setTimeout(resolve, 2_000));
  }
}

function runResultStatus(result: unknown): string | undefined {
  if (!result || typeof result !== 'object' || !('status' in result)) {
    return undefined;
  }

  return typeof result.status === 'string' ? result.status : undefined;
}

async function main() {
  console.log(
    'Starting Amazon invoice intake with Browserbase Agent + Box AI...'
  );
  const run = await runAgent();
  const file = await getAgentDownload(run.sessionId as string);
  const token = await boxAccessToken();

  const boxFile = await uploadToBox(token, file);
  const [qa, extraction] = await Promise.all([
    askBox(token, boxFile),
    extractBoxMetadata(token, boxFile, DOCUMENT_FIELDS),
  ]);

  await applyGlobalProperties(token, boxFile, {
    ...extraction.answer,
    boxAiAnswer: qa.answer,
    browserbaseAgentId: run.agentId,
    browserbaseContextId: process.env.BROWSERBASE_CONTEXT_ID,
    browserbaseRunId: run.runId,
    browserbaseSessionId: run.sessionId,
    sourceUrl: AMAZON_ORDERS_URL,
  });

  console.log('\n=== Box AI Q&A ===');
  console.log('Completed; the answer is stored privately in Box metadata.');

  console.log('\n=== Public-safe invoice metadata ===');
  console.log(JSON.stringify(extraction.answer, null, 2));
  console.log('\nPrivate invoice uploaded to Box and metadata applied.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
