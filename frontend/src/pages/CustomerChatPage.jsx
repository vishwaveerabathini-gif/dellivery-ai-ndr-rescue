import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';
import {
  IconChat,
  IconClock,
  IconMapPin,
  IconPackage,
  IconSearch,
  IconSend,
  IconShield,
  IconSparkle,
  IconUser,
} from '../components/Icons';
import { formatReason, LanguagePill, Monogram, PageHeader, Skeleton, StatusBadge } from '../components/ui';

function InfoRow({ label, value, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-xs">
      <span className="text-slate-500">{label}</span>
      <span className={`text-right font-semibold text-slate-800 ${mono ? 'font-mono text-[11px]' : ''}`}>{value || '—'}</span>
    </div>
  );
}

export default function CustomerChatPage() {
  const { awb: routeAwb } = useParams();
  const navigate = useNavigate();
  const [awbInput, setAwbInput] = useState(routeAwb || '');
  const [shipment, setShipment] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadChat = async (awb) => {
    if (!awb) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.post(`/api/chat/${encodeURIComponent(awb)}/start`);
      setShipment(res.data.shipment);
      setConversation(res.data.conversation);
      setMessages(res.data.messages || []);
    } catch (err) {
      setError(err.response?.data?.error || `Could not open chat for AWB ${awb}.`);
      setShipment(null);
      setConversation(null);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (routeAwb) {
      setAwbInput(routeAwb);
      loadChat(routeAwb);
      const socket = getSocket();
      socket.emit('join:awb', routeAwb);
      const onMsg = (msg) => {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      };
      socket.on('chat:message', onMsg);
      return () => socket.off('chat:message', onMsg);
    } else {
      setShipment(null);
      setConversation(null);
      setMessages([]);
    }
  }, [routeAwb]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleOpenAwb = (e) => {
    e.preventDefault();
    if (awbInput.trim()) navigate(`/chat/${awbInput.trim()}`);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim() || !routeAwb || sending) return;
    setSending(true);
    setError('');
    const outgoing = text.trim();
    setText('');
    try {
      const res = await api.post(`/api/chat/${encodeURIComponent(routeAwb)}/messages`, { text: outgoing });
      setShipment(res.data.shipment);
      setConversation(res.data.conversation);
      setMessages(res.data.messages || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="animate-page space-y-5">
      <PageHeader
        title="Customer Delivery Chat"
        subtitle="Multilingual recovery messaging supporting English, Hindi, Hinglish, and Tamil."
        actions={
          <form onSubmit={handleOpenAwb} className="flex items-center gap-2">
            <div className="relative">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={awbInput}
                onChange={(e) => setAwbInput(e.target.value)}
                placeholder="Enter AWB number…"
                className="saas-input w-56 pl-9 font-mono text-xs"
              />
            </div>
            <button type="submit" className="btn-primary">
              Open Chat
            </button>
          </form>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {/* Modern Two-Panel Enterprise Messaging Workspace */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Main Messaging Surface */}
        <div className="saas-card flex h-[600px] min-w-0 flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5">
            <div className="flex items-center gap-3">
              {shipment ? (
                <Monogram name={shipment.brand} size="md" />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <IconChat className="h-4 w-4" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {shipment ? `${shipment.brand} · ${shipment.customerFirstName}` : 'Dellivery AI Messaging'}
                  </span>
                  {shipment && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Active
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {shipment ? (
                    <span className="font-mono text-[11px]">{shipment.awb}</span>
                  ) : (
                    'Select an AWB from the queue or search above'
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {conversation && <LanguagePill code={conversation.language} />}
              {conversation && <StatusBadge status={conversation.outcome} />}
            </div>
          </div>

          {/* Message Canvas */}
          <div
            className="flex-1 space-y-4 overflow-y-auto px-5 py-6"
            style={{
              backgroundColor: '#F8FAFC',
              backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            {loading && (
              <div className="space-y-4">
                <Skeleton className="h-14 w-3/4 rounded-2xl" />
                <Skeleton className="ml-auto h-12 w-1/2 rounded-2xl" />
                <Skeleton className="h-14 w-2/3 rounded-2xl" />
              </div>
            )}

            {!loading && !shipment && (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200/80">
                  <IconSparkle className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900">Ready to rescue a COD delivery</h2>
                <p className="mt-1.5 max-w-md text-sm text-slate-500">
                  Enter any AWB number above or pick a shipment from the NDR Queue to open its live multilingual AI conversation.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">English</span>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">हिन्दी</span>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">Hinglish</span>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">தமிழ்</span>
                </div>
                <Link to="/shipments" className="btn-secondary mt-6 text-xs">
                  Browse NDR Shipments
                </Link>
              </div>
            )}

            {!loading && shipment && messages.length === 0 && (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No messages yet in this conversation.
              </div>
            )}

            {!loading &&
              messages.map((m) => {
                const isCustomer = m.sender === 'customer';
                const isOperator = m.sender === 'operator';
                return (
                  <div
                    key={m._id || `${m.sender}-${m.createdAt}-${m.text.slice(0, 8)}`}
                    className={`animate-msg flex items-end gap-2.5 ${isCustomer ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isCustomer && (
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold shadow-sm ${
                          isOperator ? 'bg-amber-100 text-amber-800' : 'bg-indigo-600 text-white'
                        }`}
                      >
                        {isOperator ? 'OP' : 'AI'}
                      </div>
                    )}

                    <div className={`max-w-[76%] ${isCustomer ? 'items-end' : 'items-start'} flex flex-col`}>
                      <div
                        className={`rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed transition-shadow ${
                          isCustomer
                            ? 'rounded-br-md bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-sm'
                            : isOperator
                              ? 'rounded-bl-md border border-amber-200/90 bg-amber-50 text-amber-950 shadow-sm'
                              : 'rounded-bl-md border border-slate-200/90 bg-white text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{m.text}</div>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-slate-400">
                        <span>{isCustomer ? 'Customer' : isOperator ? 'Ops Agent' : 'Dellivery AI'}</span>
                        {m.createdAt && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">
                              {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {isCustomer && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-600">
                        <IconUser className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </div>
                );
              })}

            {sending && (
              <div className="animate-msg flex items-end gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-[10px] font-bold text-white shadow-sm">
                  AI
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-slate-200/90 bg-white px-4 py-3 shadow-sm">
                  <span className="typing-dot h-2 w-2 rounded-full bg-indigo-500" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-indigo-500" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-indigo-500" />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form onSubmit={handleSend} className="border-t border-slate-200/80 bg-white p-3.5">
            {conversation?.optedOut && (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                <IconShield className="h-3.5 w-3.5" />
                Customer opted out (STOP honored). Automated messaging is permanently disabled.
              </div>
            )}
            <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 pl-4 transition focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15">
              <input
                type="text"
                disabled={!shipment || conversation?.optedOut || sending}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  !shipment
                    ? 'Open a shipment first…'
                    : conversation?.optedOut
                      ? 'Messaging disabled (opted out)'
                      : 'Reply in English, Hindi, Hinglish, or Tamil…'
                }
                className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!shipment || conversation?.optedOut || sending || !text.trim()}
                className="btn-primary rounded-xl px-4 py-2 text-xs"
              >
                <IconSend className="h-3.5 w-3.5" />
                Send
              </button>
            </div>
          </form>
        </div>

        {/* Customer & Shipment Context Panel */}
        <aside className="min-w-0 space-y-4">
          <div className="saas-card p-5">
            <div className="mb-3 flex items-center gap-2">
              <IconUser className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Customer & Shipment</h2>
            </div>

            {!shipment ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Shipment details, order items, and delivery slot status will appear here once a chat is opened.
              </p>
            ) : (
              <>
                <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <Monogram name={shipment.customerFirstName} size="md" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{shipment.customerFirstName}</div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <IconMapPin className="h-3 w-3" />
                      {shipment.city} · {shipment.pincode}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  <InfoRow label="AWB Number" value={shipment.awb} mono />
                  <InfoRow label="Brand" value={shipment.brand} />
                  <InfoRow label="NDR Reason" value={formatReason(shipment.reasonCode)} />
                  <InfoRow label="Order Value" value={`₹${shipment.codAmount} (${shipment.paymentMode})`} />
                  <InfoRow label="TMS Status" value={shipment.status} />
                  <InfoRow label="Language" value={conversation?.language?.toUpperCase()} />
                  {shipment.nextAttempt?.date && (
                    <InfoRow
                      label="Next Attempt"
                      value={`${shipment.nextAttempt.date} (${shipment.nextAttempt.slot || 'TBD'})`}
                    />
                  )}
                </div>

                {shipment.courierRemark && (
                  <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 text-xs text-amber-900">
                    <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">Courier Remark</div>
                    {shipment.courierRemark}
                  </div>
                )}

                {Array.isArray(shipment.items) && shipment.items.length > 0 && (
                  <div className="mt-4">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <IconPackage className="h-3.5 w-3.5" />
                      Items ({shipment.items.length})
                    </div>
                    <ul className="space-y-1.5">
                      {shipment.items.map((item, idx) => (
                        <li key={`${item.sku || idx}`} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                          <span className="font-medium text-slate-700">{item.name}</span>
                          <span className="tabular-nums text-slate-400">×{item.qty}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-5 flex gap-2">
                  <Link to={`/shipments/${shipment.awb}`} className="btn-secondary w-full text-xs">
                    <IconClock className="h-3.5 w-3.5" />
                    Inspect Timeline & Ops
                  </Link>
                </div>
              </>
            )}
          </div>

          <div className="saas-card p-5">
            <div className="mb-2 flex items-center gap-2">
              <IconShield className="h-4 w-4 text-emerald-600" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Active Guardrails</h3>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-500">
              <li>• PII masked before all LLM prompts</li>
              <li>• Discounts & refunds strictly blocked</li>
              <li>• Instant STOP opt-out across all languages</li>
              <li>• IST dates only · Sundays excluded</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
