import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';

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
    }
  }, [routeAwb]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customer Delivery Chat</h1>
          <p className="text-sm text-slate-500">Supports English, Hindi, Hinglish, and Tamil.</p>
        </div>
        <form onSubmit={handleOpenAwb} className="flex gap-2">
          <input
            type="text"
            value={awbInput}
            onChange={(e) => setAwbInput(e.target.value)}
            placeholder="Enter AWB number..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Open
          </button>
        </form>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#efeae2] shadow-sm">
        {/* WhatsApp-style header */}
        <div className="flex items-center justify-between bg-[#075e54] px-4 py-3 text-white">
          <div>
            <div className="font-semibold">{shipment ? `${shipment.brand} Support (${shipment.awb})` : 'Dellivery AI'}</div>
            <div className="text-xs text-emerald-100">
              {shipment ? `${shipment.reasonCode} · ₹${shipment.codAmount} ${shipment.paymentMode} · ${shipment.city}` : 'Enter an AWB above to start a conversation'}
            </div>
          </div>
          {conversation && (
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs">{conversation.outcome}</span>
          )}
        </div>

        {/* Messages */}
        <div className="h-[460px] space-y-2.5 overflow-y-auto p-4">
          {loading && <div className="text-center text-sm text-slate-600">Loading conversation...</div>}
          {!loading && messages.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-600">Enter an AWB number to load or start delivery recovery chat.</div>
          )}
          {messages.map((m) => (
            <div key={m._id || Math.random()} className={`flex ${m.sender === 'customer' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                  m.sender === 'customer'
                    ? 'rounded-tr-sm bg-[#d9fdd3] text-slate-900'
                    : m.sender === 'operator'
                      ? 'rounded-tl-sm bg-amber-100 text-amber-950'
                      : 'rounded-tl-sm bg-white text-slate-900'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                <div className="mt-1 text-right text-[10px] text-slate-500">
                  {m.sender === 'operator' ? 'Support Agent · ' : ''}
                  {m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                </div>
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-white px-4 py-2 text-xs italic text-slate-500 shadow-sm">Typing...</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 bg-[#f0f2f5] p-3">
          <input
            type="text"
            disabled={!shipment || conversation?.optedOut || sending}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={conversation?.optedOut ? 'You have opted out of automated messages.' : 'Type in English, Hindi, Hinglish, or Tamil...'}
            className="flex-1 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm focus:border-emerald-600 focus:outline-none disabled:bg-slate-100"
          />
          <button
            type="submit"
            disabled={!shipment || conversation?.optedOut || sending}
            className="rounded-full bg-[#075e54] px-5 py-2 text-sm font-medium text-white hover:bg-[#064e46] disabled:opacity-40"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
