/**
 * IST (Asia/Kolkata, UTC+5:30) date utilities & delivery window validator.
 * Rules from Dellivery brief / TMS docs:
 * - Allowed dates: today to +3 days ahead (IST)
 * - No Sundays allowed
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstDateParts(dateObj = new Date()) {
  const ist = new Date(dateObj.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
    dayOfWeek: ist.getUTCDay(), // 0 = Sunday
  };
}

function formatIsoDate(dateObj = new Date()) {
  const { year, month, day } = getIstDateParts(dateObj);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDaysIst(baseDateObj, offsetDays) {
  return new Date(baseDateObj.getTime() + offsetDays * 24 * 60 * 60 * 1000);
}

function isSundayIso(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!match) return false;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return d.getUTCDay() === 0;
}

function getAllowedDeliveryDates({ now = new Date(), maxDaysAhead = 3 } = {}) {
  const allowed = [];
  for (let offset = 0; offset <= maxDaysAhead; offset += 1) {
    const dt = addDaysIst(now, offset);
    const iso = formatIsoDate(dt);
    const sunday = isSundayIso(iso);
    if (!sunday) {
      allowed.push({ date: iso, dayOffset: offset, label: offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : `+${offset} days` });
    }
  }
  return allowed;
}

function validateDeliveryDate(isoDate, { now = new Date(), maxDaysAhead = 3 } = {}) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }
  if (isSundayIso(isoDate)) {
    return { valid: false, reason: 'SUNDAY_NOT_ALLOWED' };
  }
  const todayIso = formatIsoDate(now);
  const maxIso = formatIsoDate(addDaysIst(now, maxDaysAhead));
  if (isoDate < todayIso || isoDate > maxIso) {
    return { valid: false, reason: 'OUT_OF_RANGE', minDate: todayIso, maxDate: maxIso };
  }
  return { valid: true, date: isoDate };
}

function resolveDayOffsetToIso(dayOffset, { now = new Date(), maxDaysAhead = 3 } = {}) {
  if (dayOffset === null || dayOffset === undefined) return null;
  const offset = Number(dayOffset);
  if (Number.isNaN(offset) || offset < 0 || offset > maxDaysAhead) return null;
  return formatIsoDate(addDaysIst(now, offset));
}

function getNextValidDate(isoDate, { now = new Date(), maxDaysAhead = 3 } = {}) {
  const allowed = getAllowedDeliveryDates({ now, maxDaysAhead });
  return allowed.find((d) => d.date >= isoDate) || allowed[allowed.length - 1] || null;
}

module.exports = {
  getIstDateParts,
  formatIsoDate,
  addDaysIst,
  isSundayIso,
  getAllowedDeliveryDates,
  validateDeliveryDate,
  resolveDayOffsetToIso,
  getNextValidDate,
};
