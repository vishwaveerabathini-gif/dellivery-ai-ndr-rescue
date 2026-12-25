/**
 * Validates the original pilot dataset files AND optionally verifies MongoDB imported counts.
 * Usage: node scripts/validateDataset.js [--check-db]
 */
const fs = require('fs');
const path = require('path');
const { parseJsonl } = require('./importNdrDataset');
const { parseConversationJsonl } = require('./importConversationDataset');
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const { Shipment, EvaluationConversation } = require('../src/models');

function countBy(arr, fn) {
  return arr.reduce((acc, item) => {
    const key = String(fn(item));
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

async function main() {
  const checkDb = process.argv.includes('--check-db');
  const root = path.join(__dirname, '../../pilot_data');
  const ndrPath = path.join(root, 'ndr_events.jsonl');
  const convPath = path.join(root, 'sample_conversations.jsonl');

  const files = fs.readdirSync(root);
  const ndrParsed = parseJsonl(ndrPath);
  const convParsed = parseConversationJsonl(convPath);

  const ndrAwbs = new Set();
  let ndrDupes = 0;
  for (const r of ndrParsed.valid) {
    if (ndrAwbs.has(r.awb)) ndrDupes += 1;
    ndrAwbs.add(r.awb);
  }

  const convIds = new Set();
  let convDupes = 0;
  for (const c of convParsed.valid) {
    if (convIds.has(c.conversation_id)) convDupes += 1;
    convIds.add(c.conversation_id);
  }

  const report = {
    filesFound: files,
    ndr: {
      totalLines: ndrParsed.totalLines,
      valid: ndrParsed.valid.length,
      invalid: ndrParsed.invalid.length,
      duplicates: ndrDupes,
      reasonDistribution: countBy(ndrParsed.valid, (r) => r.reason_code),
      languageDistribution: countBy(ndrParsed.valid, (r) => r.customer?.preferred_language),
    },
    conversations: {
      totalLines: convParsed.totalLines,
      valid: convParsed.valid.length,
      invalid: convParsed.invalid.length,
      duplicates: convDupes,
      languageDistribution: countBy(convParsed.valid, (c) => c.language),
      goldActionDistribution: countBy(convParsed.valid, (c) => c.gold.action),
      mustRejectPincodes: countBy(
        convParsed.valid.filter((c) => c.gold.must_reject_pincode),
        (c) => c.gold.must_reject_pincode
      ),
    },
  };

  if (checkDb) {
    await connectDB(env.mongodbUri);
    report.mongodb = {
      shipmentsImported: await Shipment.countDocuments({ tmsTenantTag: 'pilot_pack_v1.1' }),
      totalShipments: await Shipment.countDocuments(),
      evalConversationsImported: await EvaluationConversation.countDocuments(),
    };
    await disconnectDB();
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch(async (err) => {
  console.error('Validation failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
