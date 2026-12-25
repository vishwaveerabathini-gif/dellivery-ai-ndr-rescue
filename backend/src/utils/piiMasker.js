/**
 * Masks sensitive customer PII before sending any text or context to an LLM or logs.
 * Keeps pincodes (needed for validation/address parsing) while hiding phone numbers
 * and full street addresses.
 */

function maskPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `******${digits.slice(-4)}`;
}

function maskAddress(address) {
  if (!address) return '[ADDRESS_REDACTED]';
  if (typeof address === 'string') return '[ADDRESS_REDACTED]';
  const city = address.city || 'Unknown City';
  const pincode = address.pincode || 'XXXXXX';
  return `[STREET_REDACTED], ${city} - ${pincode}`;
}

function maskTextForLLM(text) {
  if (!text) return '';
  return String(text)
    // Mask Indian 10-digit mobile numbers (with optional +91 / 0 prefix)
    .replace(/(\+?91[\s-]?)?[6-9]\d{9}\b/g, '[PHONE_REDACTED]')
    // Mask email addresses just in case
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]');
}

function buildSafeCustomerContext(shipment) {
  return {
    awb: shipment.awb,
    brand: shipment.brand,
    reasonCode: shipment.reasonCode,
    courierRemark: shipment.courierRemark,
    paymentMode: shipment.paymentMode,
    codAmount: shipment.codAmount,
    city: shipment.address?.city || '',
    pincode: shipment.address?.pincode || '',
    customerFirstName: (shipment.customer?.name || 'Customer').split(' ')[0],
    preferredLanguage: shipment.customer?.preferredLanguage || null,
    attemptNo: shipment.attemptNo,
    items: (shipment.items || []).map((i) => ({ name: i.name, qty: i.qty })),
  };
}

module.exports = {
  maskPhone,
  maskAddress,
  maskTextForLLM,
  buildSafeCustomerContext,
};
