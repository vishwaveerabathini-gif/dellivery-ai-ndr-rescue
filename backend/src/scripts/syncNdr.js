/**
 * CLI script to fetch open NDRs from the live TMS sandbox and store them in MongoDB.
 * Usage: npm run sync:ndr -- 2 50   (maxPages=2, perPage=50)
 */
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { TMSClient } = require('../services/tms/tmsClient');
const { syncOpenNdrs } = require('../services/ingestion/ndrIngestionService');

async function main() {
  const maxPages = Number(process.argv[2] || 1);
  const perPage = Number(process.argv[3] || 50);

  await connectDB(env.mongodbUri);
  const tmsClient = new TMSClient({ apiKey: env.tmsApiKey });
  const summary = await syncOpenNdrs({ tmsClient, maxPages, perPage, source: 'poll' });
  console.log('Sync complete:', summary);
  await disconnectDB();
}

main().catch(async (err) => {
  console.error('Sync failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
