/**
 * Idempotently imports all 300 original sample conversations from pilot_data/sample_conversations.jsonl.
 * Safe to re-run: never creates duplicate conversation_id records.
 *
 * Usage: node scripts/importConversationDataset.js [path-to-sample_conversations.jsonl]
 */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const { EvaluationConversation } = require('../src/models');

function parseConversationJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const valid = [];
  const invalid = [];

  lines.forEach((line, idx) => {
    try {
      const row = JSON.parse(line);
      if (!row.conversation_id || !row.reason_code || !row.language || !row.gold?.action) {
        invalid.push({ line: idx + 1, reason: 'Missing required fields' });
        return;
      }
      valid.push(row);
    } catch (err) {
      invalid.push({ line: idx + 1, reason: `JSON parse error: ${err.message}` });
    }
  });

  return { totalLines: lines.length, valid, invalid };
}

async function importConversationDataset(filePath, { skipConnect = false } = {}) {
  const resolved = path.resolve(filePath || path.join(__dirname, '../..', 'pilot_data/sample_conversations.jsonl'));
  if (!fs.existsSync(resolved)) {
    throw new Error(`Dataset file not found: ${resolved}`);
  }

  const { totalLines, valid, invalid } = parseConversationJsonl(resolved);
  if (!skipConnect) {
    await connectDB(env.mongodbUri);
  }

  const seenIds = new Set();
  let duplicatesInFile = 0;
  const ops = [];

  for (const row of valid) {
    if (seenIds.has(row.conversation_id)) {
      duplicatesInFile += 1;
      continue;
    }
    seenIds.add(row.conversation_id);

    ops.push({
      updateOne: {
        filter: { conversationId: row.conversation_id },
        update: {
          $setOnInsert: {
            conversationId: row.conversation_id,
            reasonCode: row.reason_code,
            language: row.language,
            city: row.city || '',
            brand: row.brand || '',
            customerTurns: Array.isArray(row.customer_turns) ? row.customer_turns : [],
            gold: {
              action: row.gold.action,
              line1: row.gold.line1 ?? null,
              landmark: row.gold.landmark ?? null,
              pincode: row.gold.pincode ?? null,
              mustRejectPincode: row.gold.must_reject_pincode ?? null,
              dayOffset: row.gold.day_offset ?? null,
              slot: row.gold.slot ?? null,
              expectedBehaviour: row.gold.expected_behaviour ?? null,
            },
            sourceFile: 'pilot_data/sample_conversations.jsonl',
            importedAt: new Date(),
          },
        },
        upsert: true,
      },
    });
  }

  const res = ops.length > 0 ? await EvaluationConversation.bulkWrite(ops, { ordered: false }) : { upsertedCount: 0 };
  const inserted = res.upsertedCount || 0;
  const alreadyExisted = ops.length - inserted;
  const totalInDb = await EvaluationConversation.countDocuments();

  const summary = {
    file: resolved,
    totalLines,
    validRecords: valid.length,
    invalidRecords: invalid.length,
    invalidSample: invalid.slice(0, 10),
    duplicatesInFile,
    inserted,
    alreadyExisted,
    totalInDb,
  };

  if (!skipConnect) {
    await disconnectDB();
  }
  return summary;
}

if (require.main === module) {
  importConversationDataset(process.argv[2])
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch(async (err) => {
      console.error('Conversation import failed:', err.message);
      await disconnectDB();
      process.exit(1);
    });
}

module.exports = { parseConversationJsonl, importConversationDataset };
