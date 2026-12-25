import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';

const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'];
const OUTCOMES = ['PENDING', 'RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED', 'RTO_CONFIRMED', 'HUMAN_TAKEOVER', 'OPTED_OUT'];
const LANGUAGES = ['en', 'hi', 'hinglish', 'ta'];

const BADGE = {
  RETRY_SCHEDULED: 'bg-emerald-100 text-emerald-800',
  ADDRESS_UPDATED: 'bg-emerald-100 text-emerald-800',
  PREPAID_SELECTED: 'bg-emerald-100 text-emerald-800',
  RTO_CONFIRMED: 'bg-rose-100 text-rose-800',
  HUMAN_TAKEOVER: 'bg-amber-100 text-amber-800',
  OPTED_OUT: 'bg-slate-200 text-slate-700',
  PENDING: 'bg-indigo-100 text-indigo-800',
};

export default function ShipmentsPage() {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', reason: '', outcome: '', language: '', date: '' });

  const loadShipments = (p = page) => {
    setLoading(true);
    setError('');
    const params = { page: p, limit: 25 };
    Object.entries(filters).forEach(([k, v]) => {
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
    loadShipments(page);
    const socket = getSocket();
    socket.emit('join:ops');
    const handler = () => loadShipments(page);
    socket.on('ops:update', handler);
    return () => socket.off('ops:update', handler);
  }, [page, filters.reason, filters.outcome, filters.language, filters.date]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    loadShipments(1);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">NDR Shipments</h1>
        <p className="text-sm text-slate-500">{total} matching shipments from MongoDB.</p>
      </div>

      <form onSubmit={handleSearch} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-6">
        <input
          type="text"
          placeholder="Search AWB or customer..."
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-2"
        />
        <select value={filters.reason} onChange={(e) => { setPage(1); setFilters({ ...filters, reason: e.target.value }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All Reasons</option>
          {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={filters.outcome} onChange={(e) => { setPage(1); setFilters({ ...filters, outcome: e.target.value }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All Outcomes</option>
          {OUTCOMES.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <select value={filters.language} onChange={(e) => { setPage(1); setFilters({ ...filters, language: e.target.value }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All Languages</option>
          {LANGUAGES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
        </select>
        <div className="flex gap-2">
          <input
            type="date"
            value={filters.date}
            onChange={(e) => { setPage(1); setFilters({ ...filters, date: e.target.value }); }}
            className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white">Go</button>
        </div>
      </form>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">AWB</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Brand</th>
              <th className="px-4 py-3">NDR Reason</th>
              <th className="px-4 py-3">Lang</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Outcome</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-500">Loading shipments...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-500">No shipments found. Import dataset or sync from TMS.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.awb} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                    <Link to={`/shipments/${r.awb}`} className="hover:underline">{r.awb}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{r.customerName}</div>
                    <div className="text-xs text-slate-400">{r.city} ({r.pincode})</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.brand}</td>
                  <td className="px-4 py-3 text-xs text-slate-700">{r.reasonCode}</td>
                  <td className="px-4 py-3 text-xs uppercase text-slate-600">{r.language}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{r.conversationStatus}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[r.outcome] || 'bg-slate-100 text-slate-700'}`}>
                      {r.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-3 space-x-2 text-xs">
                    <Link to={`/shipments/${r.awb}`} className="font-medium text-indigo-600 hover:underline">Ops</Link>
                    <Link to={`/chat/${r.awb}`} className="font-medium text-emerald-600 hover:underline">Chat</Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-600">
        <span>Page {page} of {totalPages}</span>
        <div className="space-x-2">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-40">Prev</button>
          <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>
    </div>
  );
}
