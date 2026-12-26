import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, getOperatorHeaders } from '../api';
import { getSocket } from '../socket';
import { IconArrowLeft, IconChat, IconLock, IconSend, IconShield } from '../components/Icons';
import { formatReason, LanguagePill, Monogram, Skeleton, StatusBadge } from '../components/ui';

export default function ShipmentDetailPage() {
  const { awb } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opKey, setOpKey] = useState(sessionStorage.getItem('dellivery_operator_key') || '');
  const [opName, setOpName] = useState(sessionStorage.getItem('dellivery_operator_name') || 'ops-agent');
  const [replyText, setReplyText] = useState('');
  const [actionMsg, setActionMsg] = useState(null);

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
    setActionMsg({ type: 'ok', text: 'Operator credentials saved for this browser session.' });
  };

  const handleTakeover = async () => {
    if (!data?.conversation?._id) return;
    setActionMsg(null);
    try {
      await api.post(`/api/conversations/${data.conversation._id}/takeover`, {}, { headers: getOperatorHeaders() });
      setActionMsg({ type: 'ok', text: 'Human takeover activated — AI automation paused.' });
      load();
    } catch (err) {
      setActionMsg({ type: 'err', text: err.response?.data?.error || 'Takeover failed.' });
    }
  };

  const handleResume = async () => {
    if (!data?.conversation?._id) return;
    setActionMsg(null);
    try {
      await api.post(`/api/conversations/${data.conversation._id}/resume`, {}, { headers: getOperatorHeaders() });
      setActionMsg({ type: 'ok', text: 'AI automation resumed.' });
      load();
    } catch (err) {
      setActionMsg({ type: 'err', text: err.response?.data?.error || 'Resume failed.' });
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
      setActionMsg({ type: 'ok', text: 'Operator reply sent to customer thread.' });
      load();
    } catch (err) {
      setActionMsg({ type: 'err', text: err.response?.data?.error || 'Failed to send reply.' });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-96 rounded-2xl lg:col-span-2" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }
  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>;
  if (!data) return null;

  const { shipment, conversation, messages, timeline, tmsOperations } = data;

  return (
    <div className="animate-page space-y-5">
      {/* Header Card */}
      <div className="saas-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-start gap-4">
          <Monogram name={shipment.brand} size="lg" />
          <div>
            <Link to="/shipments" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">
              <IconArrowLeft className="h-3.5 w-3.5" />
              Back to NDR Queue
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold tracking-tight text-slate-900">{shipment.awb}</h1>
              {conversation && <StatusBadge status={conversation.outcome} />}
              {conversation && <LanguagePill code={conversation.language} full />}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {shipment.brand} · {formatReason(shipment.reasonCode)} · ₹{shipment.codAmount} ({shipment.paymentMode}) · {shipment.address?.city}
            </p>
          </div>
        </div>
        <Link to={`/chat/${shipment.awb}`} className="btn-primary">
          <IconChat className="h-4 w-4" />
          Open Customer Chat
        </Link>
      </div>

      {/* Operator Auth & Takeover Control Strip */}
      <div className="saas-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <IconLock className="h-3.5 w-3.5" />
            Operator Controls
          </span>
          <input
            type="text"
            value={opName}
            onChange={(e) => setOpName(e.target.value)}
            placeholder="Operator name"
            className="saas-input w-36 py-1.5 text-xs"
          />
          <input
            type="password"
            value={opKey}
            onChange={(e) => setOpKey(e.target.value)}
            placeholder="OPERATOR_API_KEY"
            className="saas-input w-44 py-1.5 text-xs"
          />
          <button onClick={saveOpCreds} className="btn-secondary py-1.5 text-xs">Save Session</button>
        </div>

        {conversation && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleTakeover}
              className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-600"
            >
              Take Over
            </button>
            <button onClick={handleResume} className="btn-secondary py-1.5 text-xs text-indigo-700">
              Resume AI
            </button>
          </div>
        )}
      </div>

      {actionMsg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            actionMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Conversation Thread */}
        <div className="saas-card flex flex-col overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Conversation Transcript</h2>
              <p className="text-[11px] text-slate-400">{messages.length} message{messages.length !== 1 ? 's' : ''} recorded</p>
            </div>
            {conversation && <StatusBadge status={conversation.status} />}
          </div>

          <div className="max-h-[430px] flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-5">
            {messages.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">No messages recorded yet.</div>
            ) : (
              messages.map((m) => (
                <div key={m._id} className={`animate-msg flex ${m.sender === 'customer' ? 'justify-start' : 'justify-end'}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed shadow-sm ${
                      m.sender === 'customer'
                        ? 'rounded-tl-sm border border-slate-200/80 bg-white text-slate-800'
                        : m.sender === 'operator'
                          ? 'rounded-tr-sm border border-amber-200 bg-amber-50 text-amber-950'
                          : 'rounded-tr-sm bg-indigo-600 text-white'
                    }`}
                  >
                    <div className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${m.sender === 'agent' ? 'text-indigo-200' : 'text-slate-400'}`}>
                      {m.sender} {m.aiMeta?.provider ? `· ${m.aiMeta.provider}` : ''}
                    </div>
                    <div>{m.text}</div>
                  </div>
                </div>
              ))
            )}
          </div>

          {conversation && (
            <form onSubmit={handleOperatorReply} className="flex gap-2.5 border-t border-slate-100 bg-white p-3.5">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Reply manually as operations agent…"
                className="saas-input flex-1"
              />
              <button type="submit" className="btn-primary px-4">
                <IconSend className="h-4 w-4" />
                Send
              </button>
            </form>
          )}
        </div>

        {/* Right Rail: TMS Ops + Timeline */}
        <div className="space-y-5">
          <div className="saas-card p-5">
            <div className="mb-3.5 flex items-center gap-2">
              <IconShield className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">TMS Write-Back Operations</h2>
            </div>
            {tmsOperations.length === 0 ? (
              <p className="text-xs text-slate-400">No TMS write operations recorded yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {tmsOperations.map((op) => (
                  <li key={op._id} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold capitalize text-slate-900">{op.action.replace(/_/g, ' ')}</span>
                      <StatusBadge status={op.status} />
                    </div>
                    <div className="mt-2 break-all rounded bg-white px-2 py-1 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200/70">
                      {op.idempotencyKey}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                      <span>Attempts: {op.attempts}</span>
                      <span>Reconciled: {String(op.reconciledFromState)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="saas-card p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">Per-Shipment Timeline</h2>
            {timeline.length === 0 ? (
              <p className="text-xs text-slate-400">No events logged yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l-2 border-indigo-100 pl-4 text-xs">
                {timeline.map((ev) => (
                  <li key={ev._id} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-white" />
                    <div className="font-semibold text-slate-900">{ev.event.replace(/_/g, ' ')}</div>
                    <div className="mt-0.5 text-slate-600">{ev.detail}</div>
                    <div className="mt-1 text-[10px] text-slate-400">
                      {ev.actor} · {new Date(ev.occurredAt).toLocaleString()}
                    </div>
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
