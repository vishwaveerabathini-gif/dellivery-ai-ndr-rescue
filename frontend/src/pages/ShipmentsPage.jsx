import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';
import { IconChat, IconPackage, IconSearch, IconX } from '../components/Icons';
import { EmptyState, formatReason, LanguagePill, Monogram, PageHeader, Skeleton, StatusBadge } from '../components/ui';

const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'];
const OUTCOMES = ['PENDING', 'RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED', 'RTO_CONFIRMED', 'HUMAN_TAKEOVER', 'OPTED_OUT'];
const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'hinglish', label: 'Hinglish' },
  { code: 'ta', label: 'Tamil' },
];

const LIMIT = 25;

export default function ShipmentsPage() {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', reason: '', outcome: '', language: '', date: '' });

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const loadShipments = (p = page, activeFilters = filters) => {
    setLoading(true);
    setError('');
    const params = { page: p, limit: LIMIT };
    Object.entries(activeFilters).forEach(([k, v]) => {
      if (v) params[k] = v;
    });
    api
      .get('/api/shipments', { params })
      .then((res) => {
        setRows(res.data.data || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      })
      .catch((err) => setError(err.response?.data?.error || 'Could not load shipments.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadShipments(page, filters);
    const socket = getSocket();
    socket.emit('join:ops');
    const handler = () => loadShipments(page, filters);
    socket.on('ops:update', handler);
    return () => socket.off('ops:update', handler);
  }, [page, filters.reason, filters.outcome, filters.language, filters.date]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    loadShipments(1, filters);
  };

  const clearFilters = () => {
    const empty = { search: '', reason: '', outcome: '', language: '', date: '' };
    setFilters(empty);
    setPage(1);
    loadShipments(1, empty);
  };

  const startRow = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const endRow = Math.min(page * LIMIT, total);

  return (
    <div className="animate-page space-y-5">
      <PageHeader
        title="NDR Shipments"
        subtitle="Search, filter, and inspect every failed COD shipment synced in MongoDB."
        badge={`${total.toLocaleString()} records`}
      />

      {/* Clean 2-Row Filter Toolbar */}
      <form onSubmit={handleSearch} className="saas-card space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search AWB or customer name…"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="saas-input w-full pl-9"
            />
          </div>
          <input
            type="date"
            aria-label="Filter by date"
            value={filters.date}
            onChange={(e) => { setPage(1); setFilters({ ...filters, date: e.target.value }); }}
            className="saas-input w-full shrink-0 text-sm sm:w-44"
          />
          <button type="submit" className="btn-primary shrink-0 px-5">Search</button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            value={filters.reason}
            onChange={(e) => { setPage(1); setFilters({ ...filters, reason: e.target.value }); }}
            className="saas-select w-full"
          >
            <option value="">All Reasons</option>
            {REASONS.map((r) => <option key={r} value={r}>{formatReason(r)}</option>)}
          </select>
          <select
            value={filters.outcome}
            onChange={(e) => { setPage(1); setFilters({ ...filters, outcome: e.target.value }); }}
            className="saas-select w-full"
          >
            <option value="">All Outcomes</option>
            {OUTCOMES.map((o) => <option key={o} value={o}>{o.replace(/_/g, ' ')}</option>)}
          </select>
          <select
            value={filters.language}
            onChange={(e) => { setPage(1); setFilters({ ...filters, language: e.target.value }); }}
            className="saas-select w-full"
          >
            <option value="">All Languages</option>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </div>

        {activeFilterCount > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>{activeFilterCount} active filter{activeFilterCount > 1 ? 's' : ''} applied</span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <IconX className="h-3.5 w-3.5" />
              Clear filters
            </button>
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {/* High-Density Enterprise Table */}
      <div className="saas-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/80 text-xs">
            <thead className="bg-slate-50/90 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5">AWB</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Brand</th>
                <th className="px-3 py-2.5">Reason</th>
                <th className="px-3 py-2.5">COD</th>
                <th className="px-3 py-2.5">Lang</th>
                <th className="px-3 py-2.5">Outcome</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                [...Array(8)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(8)].map((__, j) => (
                      <td key={j} className="px-3 py-3"><Skeleton className="h-4 w-full max-w-[100px]" /></td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8">
                    <EmptyState
                      icon={<IconPackage className="h-5 w-5" />}
                      title="No shipments match your filters"
                      description="Try clearing your search criteria or syncing open NDRs from the Overview page."
                      action={activeFilterCount > 0 ? <button onClick={clearFilters} className="btn-secondary text-xs">Clear filters</button> : null}
                    />
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.awb} className="group transition-colors duration-100 hover:bg-indigo-50/35">
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Link
                        to={`/shipments/${r.awb}`}
                        className="inline-block rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-indigo-700 transition group-hover:bg-indigo-100"
                      >
                        {r.awb}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <Monogram name={r.customerName} size="sm" />
                        <div className="min-w-0 max-w-[145px]">
                          <div className="truncate font-semibold text-slate-900">{r.customerName}</div>
                          <div className="truncate text-[10px] text-slate-400">{r.city} · {r.pincode}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-700">{r.brand}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-600">{formatReason(r.reasonCode)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-800">₹{r.codAmount}</td>
                    <td className="whitespace-nowrap px-3 py-2.5"><LanguagePill code={r.language} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={r.outcome} />
                        {r.conversationStatus && r.conversationStatus !== r.outcome && r.conversationStatus !== 'NOT_STARTED' && (
                          <span className="pl-1 text-[10px] text-slate-400">{r.conversationStatus.replace(/_/g, ' ')}</span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/shipments/${r.awb}`}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
                        >
                          Ops
                        </Link>
                        <Link
                          to={`/chat/${r.awb}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                        >
                          <IconChat className="h-3 w-3" />
                          Chat
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Polished Pagination Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <div className="tabular-nums">
            Showing <strong className="font-semibold text-slate-900">{startRow.toLocaleString()}–{endRow.toLocaleString()}</strong> of{' '}
            <strong className="font-semibold text-slate-900">{total.toLocaleString()}</strong> shipments
          </div>
          <div className="flex items-center gap-2">
            <span className="mr-1 tabular-nums text-slate-500">Page {page} of {totalPages}</span>
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Previous
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
