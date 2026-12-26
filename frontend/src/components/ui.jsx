import React from 'react';

const OUTCOME_STYLE = {
  RETRY_SCHEDULED: { bg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80', dot: 'bg-emerald-500', label: 'Retry Scheduled' },
  ADDRESS_UPDATED: { bg: 'bg-teal-50 text-teal-700 ring-teal-200/80', dot: 'bg-teal-500', label: 'Address Updated' },
  PREPAID_SELECTED: { bg: 'bg-sky-50 text-sky-700 ring-sky-200/80', dot: 'bg-sky-500', label: 'Prepaid Selected' },
  RTO_CONFIRMED: { bg: 'bg-rose-50 text-rose-700 ring-rose-200/80', dot: 'bg-rose-500', label: 'RTO Confirmed' },
  HUMAN_TAKEOVER: { bg: 'bg-amber-50 text-amber-800 ring-amber-200/80', dot: 'bg-amber-500', label: 'Human Takeover' },
  OPTED_OUT: { bg: 'bg-slate-100 text-slate-600 ring-slate-200/80', dot: 'bg-slate-400', label: 'Opted Out' },
  PENDING: { bg: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80', dot: 'bg-indigo-500', label: 'Pending' },
  RESOLVED: { bg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80', dot: 'bg-emerald-500', label: 'Resolved' },
  SUCCEEDED: { bg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80', dot: 'bg-emerald-500', label: 'Succeeded' },
  FAILED: { bg: 'bg-rose-50 text-rose-700 ring-rose-200/80', dot: 'bg-rose-500', label: 'Failed' },
  UNCERTAIN: { bg: 'bg-amber-50 text-amber-800 ring-amber-200/80', dot: 'bg-amber-500', label: 'Uncertain' },
  AWAITING_CUSTOMER: { bg: 'bg-sky-50 text-sky-700 ring-sky-200/80', dot: 'bg-sky-500', label: 'Awaiting Reply' },
  AWAITING_CONFIRMATION: { bg: 'bg-violet-50 text-violet-700 ring-violet-200/80', dot: 'bg-violet-500', label: 'Awaiting Confirm' },
  NOT_STARTED: { bg: 'bg-slate-50 text-slate-500 ring-slate-200/80', dot: 'bg-slate-300', label: 'Not Started' },
  OPEN: { bg: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80', dot: 'bg-indigo-500', label: 'Open' },
  CLOSED: { bg: 'bg-slate-100 text-slate-600 ring-slate-200/80', dot: 'bg-slate-400', label: 'Closed' },
};

export function StatusBadge({ status, labelOverride }) {
  const s = OUTCOME_STYLE[status] || { bg: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-400', label: status };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${s.bg}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {labelOverride || s.label}
    </span>
  );
}

const LANG_MAP = {
  en: { label: 'EN', full: 'English', cls: 'bg-slate-100 text-slate-700 ring-slate-200' },
  hi: { label: 'HI', full: 'हिन्दी', cls: 'bg-orange-50 text-orange-700 ring-orange-200/70' },
  hinglish: { label: 'HIN', full: 'Hinglish', cls: 'bg-violet-50 text-violet-700 ring-violet-200/70' },
  ta: { label: 'TA', full: 'தமிழ்', cls: 'bg-cyan-50 text-cyan-700 ring-cyan-200/70' },
};

export function LanguagePill({ code, full = false }) {
  const meta = LANG_MAP[String(code || '').toLowerCase()] || { label: String(code || 'EN').toUpperCase(), full: code, cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${meta.cls}`}>
      {full ? meta.full : meta.label}
    </span>
  );
}

const REASON_LABELS = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Address Issue',
  FUTURE_DELIVERY_REQUESTED: 'Future Delivery',
  CUSTOMER_REFUSED: 'Refused',
  COD_NOT_READY: 'COD Not Ready',
};

export function formatReason(code) {
  return REASON_LABELS[code] || String(code || '').replace(/_/g, ' ');
}

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-700',
  'bg-emerald-100 text-emerald-700',
  'bg-violet-100 text-violet-700',
  'bg-amber-100 text-amber-800',
  'bg-sky-100 text-sky-700',
  'bg-rose-100 text-rose-700',
];

export function Monogram({ name = '?', size = 'md' }) {
  const clean = String(name || '?').trim();
  const parts = clean.split(/\s+/);
  const initials = parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : clean.slice(0, 2).toUpperCase();
  const idx = clean.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length;
  const sizeCls = size === 'sm' ? 'h-7 w-7 text-[10px]' : size === 'lg' ? 'h-11 w-11 text-sm' : 'h-9 w-9 text-xs';
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-xl font-bold ${sizeCls} ${AVATAR_TONES[idx]}`}>
      {initials}
    </div>
  );
}

export function PageHeader({ title, subtitle, badge, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          {badge && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200/70">
              {badge}
            </span>
          )}
        </div>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200/70">{icon}</div>}
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} />;
}
