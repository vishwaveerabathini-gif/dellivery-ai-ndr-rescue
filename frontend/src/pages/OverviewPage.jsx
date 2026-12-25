import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';

function MetricCard({ label, value, sub, tone = 'slate' }) {
  const toneClass = {
    slate: 'text-slate-900',
    emerald: 'text-emerald-700',
    indigo: 'text-indigo-700',
    amber: 'text-amber-700',
    rose: 'text-rose-700',
  }[tone];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-2 text-2xl font-bold ${toneClass}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function OverviewPage() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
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
    setSyncMsg('');
    try {
      const res = await api.post('/api/sync/ndr?maxPages=1&perPage=50');
      const s = res.data.summary;
      setSyncMsg(`Synced ${s.fetched} NDRs (${s.created} new, ${s.skipped} existing).`);
      loadMetrics();
    } catch (err) {
      setSyncMsg(err.response?.data?.error || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Operations Overview</h1>
          <p className="text-sm text-slate-500">Live NDR metrics computed directly from MongoDB records.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleSync}
            disabled={syncing}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {syncing ? 'Syncing TMS...' : 'Sync Open NDRs'}
          </button>
          <Link to="/shipments" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            View Shipments
          </Link>
        </div>
      </div>

      {syncMsg && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">{syncMsg}</div>
      )}

      {loading && <div className="text-sm text-slate-500">Loading real metrics...</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {metrics && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Total NDR Shipments" value={metrics.totalNdr} />
            <MetricCard label="Contacted" value={metrics.contacted} sub={`${metrics.contactRatePct}% contact rate`} tone="indigo" />
            <MetricCard label="Resolved" value={metrics.resolved} sub={`${metrics.pending} pending`} />
            <MetricCard label="Rescued Shipments" value={metrics.rescued} sub={`${metrics.rescuePct}% rescue rate`} tone="emerald" />
            <MetricCard label="RTO Confirmed" value={metrics.rtoConfirmed} sub={`${metrics.rtoRatePct}% RTO share`} tone="rose" />
            <MetricCard label="Escalated / Takeover" value={metrics.escalated} sub={`${metrics.optedOut} opted out`} tone="amber" />
            <MetricCard label="Avg Time to Resolve" value={`${metrics.avgResolutionMinutes}m`} sub="NDR to verified outcome" />
            <MetricCard
              label="Cost / Rescued"
              value={`₹${metrics.costPerRescuedInr}`}
              sub={`Est. freight saved: ₹${metrics.freightSavedInrLow}–₹${metrics.freightSavedInrHigh}`}
              tone="emerald"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">NDR Reasons Breakdown</h2>
              {Object.keys(metrics.byReason || {}).length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No NDR records in database yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {Object.entries(metrics.byReason).map(([reason, count]) => (
                    <li key={reason} className="flex justify-between border-b border-slate-100 pb-1">
                      <span className="text-slate-700">{reason}</span>
                      <span className="font-semibold text-slate-900">{count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">Conversations by Language</h2>
              {Object.keys(metrics.byLanguage || {}).length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No conversations started yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {Object.entries(metrics.byLanguage).map(([lang, count]) => (
                    <li key={lang} className="flex justify-between border-b border-slate-100 pb-1">
                      <span className="uppercase text-slate-700">{lang}</span>
                      <span className="font-semibold text-slate-900">{count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
