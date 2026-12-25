import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, getOperatorHeaders } from '../api';
import { getSocket } from '../socket';

export default function ShipmentDetailPage() {
  const { awb } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opKey, setOpKey] = useState(sessionStorage.getItem('dellivery_operator_key') || '');
  const [opName, setOpName] = useState(sessionStorage.getItem('dellivery_operator_name') || 'ops-agent');
  const [replyText, setReplyText] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    api
      .get(`/api/shipments/${encodeURIComponent(awb)}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load shipment details.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    const socket = getSocket();
    socket.emit('join:awb', awb);
    socket.emit('join:ops');
    const handler = (payload) => {
      if (!payload?.awb || payload.awb === awb) load();
    };
    socket.on('ops:update', handler);
    socket.on('chat:message', handler);
    return () => {
      socket.off('ops:update', handler);
      socket.off('chat:message', handler);
    };
  }, [awb]);

  const saveOpCreds = () => {
    sessionStorage.setItem('dellivery_operator_key', opKey);
    sessionStorage.setItem('dellivery_operator_name', opName);
    setActionMsg('Operator credentials saved for this browser tab.');
  };

  const handleTakeover = async () => {
    if (!data?.conversation?._id) return;
    setActionMsg('');
    try {
      await api.post(`/api/conversations/${data.conversation._id}/takeover`, {}, { headers: getOperatorHeaders() });
      setActionMsg('Human takeover activated — AI paused.');
      load();
    } catch (err) {
      setActionMsg(err.response?.data?.error || 'Takeover failed.');
    }
  };

  const handleResume = async () => {
    if (!data?.conversation?._id) return;
    setActionMsg('');
    try {
      await api.post(`/api/conversations/${data.conversation._id}/resume`, {}, { headers: getOperatorHeaders() });
      setActionMsg('AI automation resumed.');
      load();
    } catch (err) {
      setActionMsg(err.response?.data?.error || 'Resume failed.');
    }
  };

  const handleOperatorReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !data?.conversation?._id) return;
    try {
      await api.post(
        `/api/conversations/${data.conversation._id}/operator-message`,
        { text: replyText },
        { headers: getOperatorHeaders() }
      );
      setReplyText('');
      setActionMsg('Operator reply sent.');
      load();
    } catch (err) {
      setActionMsg(err.response?.data?.error || 'Failed to send reply.');
    }
  };

  if (loading) return <div className="text-sm text-slate-500">Loading shipment {awb}...</div>;
  if (error) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  if (!data) return null;

  const { shipment, conversation, messages, timeline, tmsOperations } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to="/shipments" className="text-xs text-indigo-600 hover:underline">← Back to Shipments</Link>
          <h1 className="mt-1 font-mono text-2xl font-bold text-slate-900">{shipment.awb}</h1>
          <p className="text-sm text-slate-500">{shipment.brand} · {shipment.reasonCode} · ₹{shipment.codAmount} ({shipment.paymentMode})</p>
        </div>
        <div className="flex gap-2">
          <Link to={`/chat/${shipment.awb}`} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Open Customer Chat
          </Link>
        </div>
      </div>

      {/* Operator Auth Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <span className="font-medium text-slate-700">Operator Auth:</span>
        <input
          type="text"
          value={opName}
          onChange={(e) => setOpName(e.target.value)}
          placeholder="Operator name"
          className="rounded border border-slate-300 px-2 py-1"
        />
        <input
          type="password"
          value={opKey}
          onChange={(e) => setOpKey(e.target.value)}
          placeholder="OPERATOR_API_KEY"
          className="rounded border border-slate-300 px-2 py-1"
        />
        <button onClick={saveOpCreds} className="rounded bg-slate-800 px-3 py-1 text-white">Save</button>
        {conversation && (
          <>
            <button onClick={handleTakeover} className="rounded bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700">
              Take Over
            </button>
            <button onClick={handleResume} className="rounded bg-indigo-600 px-3 py-1 font-medium text-white hover:bg-indigo-700">
              Resume AI
            </button>
          </>
        )}
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">{actionMsg}</div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Chat History */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Conversation History</h2>
            <span className="text-xs text-slate-500">
              {conversation ? `${conversation.status} · ${conversation.outcome} · ${conversation.language.toUpperCase()}` : 'Not started'}
            </span>
          </div>

          <div className="max-h-96 space-y-3 overflow-y-auto rounded-lg bg-slate-50 p-3">
            {messages.length === 0 ? (
              <div className="text-sm text-slate-500">No messages yet.</div>
            ) : (
              messages.map((m) => (
                <div
                  key={m._id}
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                    m.sender === 'customer'
                      ? 'mr-auto bg-white text-slate-900 shadow-sm'
                      : m.sender === 'operator'
                        ? 'ml-auto bg-amber-100 text-amber-950'
                        : 'ml-auto bg-indigo-600 text-white'
                  }`}
                >
                  <div className="mb-0.5 text-[10px] font-semibold uppercase opacity-75">
                    {m.sender} {m.aiMeta?.provider ? `(${m.aiMeta.provider})` : ''}
                  </div>
                  <div>{m.text}</div>
                </div>
              ))
            )}
          </div>

          {conversation && (
            <form onSubmit={handleOperatorReply} className="mt-3 flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Send manual operator message..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700">
                Send
              </button>
            </form>
          )}
        </div>

        {/* Timeline & TMS Write-back */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">TMS Write-Back Operations</h2>
            {tmsOperations.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No TMS write operations recorded yet.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {tmsOperations.map((op) => (
                  <li key={op._id} className="rounded border border-slate-100 bg-slate-50 p-2">
                    <div className="flex justify-between font-semibold">
                      <span>{op.action}</span>
                      <span className={op.status === 'SUCCEEDED' ? 'text-emerald-700' : 'text-amber-700'}>{op.status}</span>
                    </div>
                    <div className="mt-1 break-all font-mono text-[10px] text-slate-500">Key: {op.idempotencyKey}</div>
                    <div className="text-[10px] text-slate-500">Attempts: {op.attempts} · Reconciled: {String(op.reconciledFromState)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Per-Shipment Timeline</h2>
            {timeline.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No events logged yet.</p>
            ) : (
              <ol className="mt-3 space-y-2 border-l-2 border-indigo-200 pl-3 text-xs">
                {timeline.map((ev) => (
                  <li key={ev._id}>
                    <div className="font-semibold text-slate-900">{ev.event}</div>
                    <div className="text-slate-600">{ev.detail}</div>
                    <div className="text-[10px] text-slate-400">{ev.actor} · {new Date(ev.occurredAt).toLocaleString()}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
