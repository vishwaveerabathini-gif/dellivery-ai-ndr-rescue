const { TMSOperation, ShipmentTimeline } = require('../../models');
const logger = require('../../utils/logger');
const {
  computeRequestHash,
  generateIdempotencyKey,
  doesShipmentReflectAction,
  reconcileShipmentAction,
} = require('./tmsReconciliation');

const ENDPOINT_MAP = {
  reattempt: (awb) => `/v1/shipments/${awb}/reattempt`,
  address_update: (awb) => `/v1/shipments/${awb}/address`,
  payment_mode: (awb) => `/v1/shipments/${awb}/payment-mode`,
  rto: (awb) => `/v1/shipments/${awb}/rto`,
  opt_out: (awb) => `/v1/shipments/${awb}/opt-out`,
};

/**
 * Executes a TMS write idempotently with MongoDB persistence, request hashing,
 * and read-after-write reconciliation for lost/uncertain responses.
 */
async function executeIdempotentWrite({
  tmsClient,
  awb,
  shipmentId = null,
  conversationId = null,
  action,
  payload = {},
  idempotencyKey = null,
  operationModel = TMSOperation,
  timelineModel = ShipmentTimeline,
}) {
  const requestHash = computeRequestHash(awb, action, payload);
  const stableKey = idempotencyKey || generateIdempotencyKey(awb, action, payload);
  const endpoint = ENDPOINT_MAP[action](awb);

  let op = await operationModel.findOne({ idempotencyKey: stableKey });
  if (op && op.status === 'SUCCEEDED') {
    logger.info('Skipping duplicate TMS write (already SUCCEEDED)', { awb, action, idempotencyKey: stableKey });
    return {
      operation: op,
      reused: true,
      reconciled: op.reconciledFromState,
      tmsResponse: op.tmsResponse,
    };
  }

  if (!op) {
    op = await operationModel.create({
      awb,
      conversationId,
      action,
      idempotencyKey: stableKey,
      requestHash,
      endpoint,
      payload,
      status: 'PENDING',
      attempts: 0,
    });
  }

  let lastReconciliation = null;
  const reconcileFn = async () => {
    lastReconciliation = await reconcileShipmentAction({ tmsClient, awb, action, payload });
    return lastReconciliation;
  };

  try {
    let result;
    const opts = { idempotencyKey: stableKey, reconcileFn };
    switch (action) {
      case 'reattempt':
        result = await tmsClient.scheduleReattempt(awb, payload, opts);
        break;
      case 'address_update':
        result = await tmsClient.updateAddress(awb, payload, opts);
        break;
      case 'payment_mode':
        result = await tmsClient.updatePaymentMode(awb, payload, opts);
        break;
      case 'rto':
        result = await tmsClient.confirmRto(awb, payload, opts);
        break;
      case 'opt_out':
        result = await tmsClient.optOut(awb, opts);
        break;
      default:
        throw new Error(`Unsupported TMS write action: ${action}`);
    }

    op.status = 'SUCCEEDED';
    op.attempts += result.attempts || 1;
    op.lastHttpStatus = result.status;
    op.reconciledFromState = Boolean(result.reconciled);
    op.reconciliationResult = lastReconciliation
      ? {
          applied: lastReconciliation.applied,
          checkedAt: lastReconciliation.checkedAt,
          observedStatus: lastReconciliation.observedStatus,
          observedNextAttempt: lastReconciliation.observedNextAttempt,
          observedPaymentMode: lastReconciliation.observedPaymentMode,
          observedOptedOut: lastReconciliation.observedOptedOut,
        }
      : null;
    op.tmsResponse = result.data;
    op.lastError = null;
    op.completedAt = new Date();
    await op.save();

    if (timelineModel) {
      await timelineModel.create({
        awb,
        shipmentId,
        event: `TMS_${action.toUpperCase()}_SUCCEEDED`,
        actor: 'agent',
        detail: result.reconciled
          ? `Confirmed ${action} via state reconciliation after uncertain response`
          : `Updated TMS via ${action}`,
        meta: {
          idempotencyKey: stableKey,
          requestHash,
          reconciled: Boolean(result.reconciled),
          attempts: op.attempts,
        },
      });
    }

    return {
      operation: op,
      reused: false,
      reconciled: Boolean(result.reconciled),
      tmsResponse: result.data,
    };
  } catch (err) {
    op.attempts += 1;
    op.lastHttpStatus = err.status || null;
    op.lastError = err.message;
    op.status = err.isUncertainWrite ? 'UNCERTAIN' : 'FAILED';
    if (lastReconciliation) {
      op.reconciliationResult = {
        applied: lastReconciliation.applied,
        checkedAt: lastReconciliation.checkedAt,
        observedStatus: lastReconciliation.observedStatus,
      };
    }
    await op.save();

    if (timelineModel) {
      await timelineModel.create({
        awb,
        shipmentId,
        event: err.isUncertainWrite ? `TMS_${action.toUpperCase()}_UNCERTAIN` : `TMS_${action.toUpperCase()}_FAILED`,
        actor: 'system',
        detail: err.message,
        meta: { idempotencyKey: stableKey, requestHash, status: err.status || null },
      });
    }

    throw err;
  }
}

module.exports = {
  generateIdempotencyKey,
  computeRequestHash,
  doesShipmentReflectAction,
  executeIdempotentWrite,
};
