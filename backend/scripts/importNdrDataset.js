/**
 * Idempotently imports all original NDR events from pilot_data/ndr_events.jsonl into MongoDB.
 * Safe to re-run: never creates duplicate AWBs or ndr_id records.
 *
 * Usage: node scripts/importNdrDataset.js [path-to-ndr_events.jsonl]
 */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const { Shipment, ShipmentTimeline } = require('../src/models');
const { maskPhone } = require('../src/utils/piiMasker');

function parseJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const valid = [];
  const invalid = [];

  lines.forEach((line, idx) => {
    try {
      const row = JSON.parse(line);
      if (!row.awb || !row.ndr_id || !row.reason_code) {
        invalid.push({ line: idx + 1, reason: 'Missing required fields (awb, ndr_id, reason_code)' });
        return;
      }
      if (!/^\d{6}$/.test(String(row.address?.pincode || ''))) {
        invalid.push({ line: idx + 1, awb: row.awb, reason: `Invalid pincode format: ${row.address?.pincode}` });
        return;
      }
      valid.push(row);
    } catch (err) {
      invalid.push({ line: idx + 1, reason: `JSON parse error: ${err.message}` });
    }
  });

  return { totalLines: lines.length, valid, invalid };
}

async function importNdrDataset(filePath, { skipConnect = false } = {}) {
  const resolved = path.resolve(filePath || path.join(__dirname, '../..', 'pilot_data/ndr_events.jsonl'));
  if (!fs.existsSync(resolved)) {
    throw new Error(`Dataset file not found: ${resolved}`);
  }

  const { totalLines, valid, invalid } = parseJsonl(resolved);
  if (!skipConnect) {
    await connectDB(env.mongodbUri);
  }

  const seenAwbs = new Set();
  let duplicatesInFile = 0;
  let inserted = 0;
  let alreadyExisted = 0;

  const ops = [];
  for (const row of valid) {
    if (seenAwbs.has(row.awb)) {
      duplicatesInFile += 1;
      continue;
    }
    seenAwbs.add(row.awb);

    ops.push({
      updateOne: {
        filter: { awb: row.awb },
        update: {
          $setOnInsert: {
            awb: row.awb,
            ndrId: row.ndr_id,
            brand: row.brand || 'Unknown',
            reasonCode: row.reason_code,
            courierRemark: row.courier_remark || '',
            attemptNo: row.attempt_no || 1,
            attemptedAt: row.attempted_at ? new Date(row.attempted_at) : new Date(),
            paymentMode: String(row.payment_mode || 'COD').toUpperCase() === 'PREPAID' ? 'PREPAID' : 'COD',
            codAmount: Number(row.cod_amount) || 0,
            status: 'NDR',
            customer: {
              name: row.customer?.name || 'Customer',
              phone: row.customer?.phone || '',
              phoneMasked: maskPhone(row.customer?.phone),
              preferredLanguage: row.customer?.preferred_language || null,
            },
            address: {
              line1: row.address?.line1 || '',
              landmark: row.address?.landmark || '',
              city: row.address?.city || '',
              pincode: String(row.address?.pincode || ''),
            },
            items: Array.isArray(row.items) ? row.items : [],
            source: 'dataset',
            tmsTenantTag: 'pilot_pack_v1.1',
            lastSyncedAt: new Date(),
          },
        },
        upsert: true,
      },
    });
  }

  // Execute in chunks of 500 for speed & safety
  const chunkSize = 500;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const res = await Shipment.bulkWrite(chunk, { ordered: false });
    inserted += res.upsertedCount || 0;
    alreadyExisted += (chunk.length - (res.upsertedCount || 0));

    // Seed initial timeline events ONLY for newly upserted shipments
    const upsertedEntries = Object.entries(res.upsertedIds || {});
    if (upsertedEntries.length > 0) {
      const timelineDocs = upsertedEntries.map(([idxStr, shipmentId]) => {
        const localIdx = Number(idxStr);
        const orig = valid[i + localIdx];
        return {
          awb: orig.awb,
          shipmentId,
          event: 'NDR_DETECTED',
          actor: 'tms',
          detail: `${orig.reason_code}: ${orig.courier_remark || 'Delivery failed'}`,
          meta: { ndrId: orig.ndr_id, attemptNo: orig.attempt_no, source: 'pilot_pack_v1.1' },
          occurredAt: orig.attempted_at ? new Date(orig.attempted_at) : new Date(),
        };
      });
      await ShipmentTimeline.insertMany(timelineDocs, { ordered: false });
    }
  }

  const totalInDb = await Shipment.countDocuments({ tmsTenantTag: 'pilot_pack_v1.1' });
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
  importNdrDataset(process.argv[2])
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch(async (err) => {
      console.error('NDR import failed:', err.message);
      await disconnectDB();
      process.exit(1);
    });
}

module.exports = { parseJsonl, importNdrDataset };
