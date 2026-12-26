import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';
import {
  IconAlert,
  IconCheckCircle,
  IconClock,
  IconCurrency,
  IconPackage,
  IconRefresh,
  IconShield,
  IconTrendingUp,
} from '../components/Icons';
import { EmptyState, formatReason, PageHeader, Skeleton } from '../components/ui';

const REASON_COLORS = {
  CUSTOMER_NOT_REACHABLE: '#4f46e5',
  ADDRESS_ISSUE: '#0ea5e9',
  FUTURE_DELIVERY_REQUESTED: '#8b5cf6',
  CUSTOMER_REFUSED: '#f43f5e',
  COD_NOT_READY: '#f59e0b',
};

const LANG_META = {
  en: { label: 'English', color: '#4f46e5' },
  hi: { label: 'Hindi', color: '#f97316' },
  hinglish: { label: 'Hinglish', color: '#8b5cf6' },
  ta: { label: 'Tamil', color: '#06b6d4' },
};

function formatPct(num, den) {
  if (!den || den <= 0) return '0%';
  const pct = (num / den) * 100;
  if (pct > 0 && pct < 1) return `${pct.toFixed(2)}%`;
  return `${Number(pct.toFixed(1))}%`;
}

function KpiCard({ icon: Icon, iconBg, label, value, denominator, accent = 'text-slate-900', pill }) {
  return (
    <div className="saas-card saas-card-hover p-5">
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconBg}`}>
          <Icon className="h-4 w-4" />
        </span>
        {pill && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
            {pill}
          </span>
        )}
      </div>
      <div className="mt-4 text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${accent}`}>{value}</div>
      {denominator && <div className="mt-1.5 text-[11px] text-slate-400">{denominator}</div>}
    </div>
  );
}

function LanguageDonut({ byLanguage }) {
  const entries = Object.entries(byLanguage || {});
  const total = entries.reduce((s, [, c]) => s + c, 0);

  if (total === 0) {
    return (
      <EmptyState
        title="No active languages yet"
        description="Start a customer chat to populate real-time language mix analytics."
      />
    );
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="18" />
          {entries.map(([code, count]) => {
            const frac = count / total;
            const dash = frac * circumference;
            const currentOffset = offset;
            offset += dash;
            const color = LANG_META[code]?.color || '#64748b';
            return (
              <circle
                key={code}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
                className="transition-all duration-500"
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold tabular-nums text-slate-900">{total}</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Chats</span>
        </div>
      </div>

      <ul className="w-full flex-1 space-y-2.5 text-sm">
        {entries.map(([code, count]) => {
          const meta = LANG_META[code] || { label: code.toUpperCase(), color: '#64748b' };
          return (
            <li key={code} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
                <span className="font-medium text-slate-700">{meta.label}</span>
              </div>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="font-semibold text-slate-900">{count}</span>
                <span className="text-xs text-slate-400">({formatPct(count, total)})</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function OverviewPage() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncMsg, setSyncMsg] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const loadMetrics = () => {
    setLoading(true);
    setError('');
    api
      .get('/api/metrics')
      .then((res) => setMetrics(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load metrics from backend/database.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMetrics();
    const socket = getSocket();
    socket.emit('join:ops');
    socket.on('ops:update', loadMetrics);
    return () => socket.off('ops:update', loadMetrics);
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await api.post('/api/sync/ndr?maxPages=1&perPage=50');
      const s = res.data.summary;
      setSyncMsg({ type: 'ok', text: `Synced ${s.fetched} open NDRs from TMS (${s.created} new, ${s.skipped} already stored).` });
      loadMetrics();
    } catch (err) {
      setSyncMsg({ type: 'err', text: err.response?.data?.error || 'TMS sync failed.' });
    } finally {
      setSyncing(false);
    }
  };

  const reasonEntries = Object.entries(metrics?.byReason || {}).sort((a, b) => b[1] - a[1]);
  const maxReason = reasonEntries.reduce((m, [, c]) => Math.max(m, c), 1);

  const funnelSteps = metrics
    ? [
        { label: 'Total NDRs', count: metrics.totalNdr, base: metrics.totalNdr, color: 'bg-slate-700' },
        { label: 'Contacted', count: metrics.contacted, base: metrics.totalNdr, color: 'bg-indigo-600' },
        { label: 'Resolved', count: metrics.resolved, base: metrics.contacted || metrics.totalNdr, color: 'bg-sky-500' },
        { label: 'Rescued', count: metrics.rescued, base: metrics.eligibleNdr || metrics.totalNdr, color: 'bg-emerald-500' },
      ]
    : [];

  const targetBudget = 10;
  const costProgress = metrics ? Math.min(100, (metrics.costPerRescuedInr / targetBudget) * 100) : 0;

  return (
    <div className="animate-page space-y-6">
      <PageHeader
        title="Operations Overview"
        subtitle="Real-time NDR recovery analytics computed live from MongoDB."
        badge="Live Sync"
        actions={
          <>
            <button onClick={handleSync} disabled={syncing} className="btn-primary">
              <IconRefresh className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing TMS…' : 'Sync Open NDRs'}
            </button>
            <Link to="/shipments" className="btn-secondary">
              View Queue
            </Link>
          </>
        }
      />

      {syncMsg && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            syncMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{syncMsg.text}</span>
          <button onClick={() => setSyncMsg(null)} className="text-xs font-semibold opacity-70 hover:opacity-100">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {loading && !metrics && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="saas-card space-y-3 p-5">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      )}

      {metrics && (
        <>
          {/* KPI Grid with Accurate Denominators */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={IconPackage}
              iconBg="bg-slate-100 text-slate-700"
              label="Total NDR Shipments"
              value={metrics.totalNdr.toLocaleString()}
              denominator={`${reasonEntries.length} active failure categories`}
            />
            <KpiCard
              icon={IconTrendingUp}
              iconBg="bg-indigo-50 text-indigo-600"
              label="Contacted Shipments"
              value={metrics.contacted.toLocaleString()}
              pill={formatPct(metrics.contacted, metrics.totalNdr)}
              denominator={`${metrics.contacted} of ${metrics.totalNdr.toLocaleString()} total NDRs`}
              accent="text-indigo-700"
            />
            <KpiCard
              icon={IconCheckCircle}
              iconBg="bg-emerald-50 text-emerald-600"
              label="Rescued Shipments"
              value={metrics.rescued.toLocaleString()}
              pill={formatPct(metrics.rescued, metrics.eligibleNdr)}
              denominator={`${metrics.rescued} of ${metrics.eligibleNdr} eligible contacted`}
              accent="text-emerald-700"
            />
            <KpiCard
              icon={IconCurrency}
              iconBg="bg-emerald-50 text-emerald-600"
              label="Cost / Rescued Shipment"
              value={`₹${metrics.costPerRescuedInr.toFixed(2)}`}
              pill={metrics.costPerRescuedInr <= 10 ? 'Under ₹10 target' : 'Over target'}
              denominator={`₹${metrics.totalCostInr.toFixed(2)} total ÷ ${metrics.rescued} rescued`}
              accent="text-emerald-700"
            />
            <KpiCard
              icon={IconCheckCircle}
              iconBg="bg-sky-50 text-sky-600"
              label="Resolved Outcomes"
              value={metrics.resolved.toLocaleString()}
              pill={formatPct(metrics.resolved, metrics.contacted)}
              denominator={`${metrics.pending} pending · ${metrics.resolved} of ${metrics.contacted} contacted`}
            />
            <KpiCard
              icon={IconAlert}
              iconBg="bg-rose-50 text-rose-600"
              label="RTO Confirmed"
              value={metrics.rtoConfirmed.toLocaleString()}
              pill={formatPct(metrics.rtoConfirmed, metrics.resolved)}
              denominator={`${metrics.rtoConfirmed} of ${metrics.resolved} resolved shipments`}
              accent={metrics.rtoConfirmed > 0 ? 'text-rose-700' : 'text-slate-900'}
            />
            <KpiCard
              icon={IconShield}
              iconBg="bg-amber-50 text-amber-600"
              label="Escalated / Takeover"
              value={metrics.escalated.toLocaleString()}
              denominator={`${metrics.optedOut} opted out (STOP honored)`}
              accent={metrics.escalated > 0 ? 'text-amber-700' : 'text-slate-900'}
            />
            <KpiCard
              icon={IconClock}
              iconBg="bg-violet-50 text-violet-600"
              label="Avg Time to Resolve"
              value={`${metrics.avgResolutionMinutes}m`}
              denominator="From NDR detection to verified outcome"
            />
          </div>

          {/* Analytics Row 1 */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* NDR Reasons Horizontal Bar Chart */}
            <div className="saas-card p-6 lg:col-span-2">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">NDR Failure Reasons</h2>
                  <p className="text-xs text-slate-500">Share of {metrics.totalNdr.toLocaleString()} total failed COD shipments</p>
                </div>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-600">
                  n = {metrics.totalNdr.toLocaleString()}
                </span>
              </div>

              {reasonEntries.length === 0 ? (
                <EmptyState title="No NDR records yet" description="Sync open NDRs from the TMS to inspect failure reasons." />
              ) : (
                <div className="space-y-4">
                  {reasonEntries.map(([reason, count]) => {
                    const widthPct = Math.max(4, (count / maxReason) * 100);
                    const share = formatPct(count, metrics.totalNdr);
                    const color = REASON_COLORS[reason] || '#64748b';
                    return (
                      <div key={reason} className="group">
                        <div className="mb-1.5 flex items-baseline justify-between text-xs">
                          <span className="font-semibold text-slate-700">{formatReason(reason)}</span>
                          <span className="tabular-nums text-slate-500">
                            <strong className="font-semibold text-slate-900">{count.toLocaleString()}</strong> · {share}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full transition-all duration-500 group-hover:opacity-90"
                            style={{ width: `${widthPct}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Language Mix Donut */}
            <div className="saas-card p-6">
              <div className="mb-5">
                <h2 className="text-sm font-semibold text-slate-900">Language Distribution</h2>
                <p className="text-xs text-slate-500">Detected customer conversation languages</p>
              </div>
              <LanguageDonut byLanguage={metrics.byLanguage} />
            </div>
          </div>

          {/* Analytics Row 2 */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Recovery Funnel */}
            <div className="saas-card p-6">
              <div className="mb-5">
                <h2 className="text-sm font-semibold text-slate-900">Recovery Conversion Funnel</h2>
                <p className="text-xs text-slate-500">Step-by-step progression from failed delivery to rescue</p>
              </div>
              <div className="space-y-4">
                {funnelSteps.map((step) => {
                  const pct = step.base > 0 ? Math.min(100, (step.count / step.base) * 100) : 0;
                  return (
                    <div key={step.label}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">{step.label}</span>
                        <span className="tabular-nums text-slate-500">
                          <strong className="text-slate-900">{step.count.toLocaleString()}</strong> / {step.base.toLocaleString()} ({formatPct(step.count, step.base)})
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${step.color}`}
                          style={{ width: `${step.count > 0 ? Math.max(2, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unit Economics */}
            <div className="saas-card flex flex-col justify-between p-6">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Unit Economics & Freight Savings</h2>
                    <p className="text-xs text-slate-500">Based on brief RTO cost range: ₹150–₹200 per shipment</p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
                    ROI Positive
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <div className="text-[11px] font-medium text-slate-500">Est. Freight Saved</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      ₹{metrics.freightSavedInrLow.toLocaleString()}–₹{metrics.freightSavedInrHigh.toLocaleString()}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{metrics.rescued} rescued × ₹150–₹200</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <div className="text-[11px] font-medium text-slate-500">Total Recovery Spend</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">₹{metrics.totalCostInr.toFixed(2)}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">Messaging + tracked LLM cost</div>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Cost per rescued vs ₹10.00 pilot cap</span>
                  <span className="font-bold tabular-nums text-emerald-700">₹{metrics.costPerRescuedInr.toFixed(2)} / ₹10.00</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${costProgress <= 100 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ width: `${metrics.costPerRescuedInr > 0 ? Math.max(4, costProgress) : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
