import React, { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api } from './api';
import { IconChat, IconLogo, IconOverview, IconPackage, IconSliders } from './components/Icons';
import OverviewPage from './pages/OverviewPage';
import ShipmentsPage from './pages/ShipmentsPage';
import ShipmentDetailPage from './pages/ShipmentDetailPage';
import CustomerChatPage from './pages/CustomerChatPage';
import BrandsPage from './pages/BrandsPage';

const NAV = [
  { to: '/', label: 'Overview', sub: 'Analytics & KPIs', icon: IconOverview },
  { to: '/shipments', label: 'NDR Shipments', sub: 'Queue & timeline', icon: IconPackage },
  { to: '/chat', label: 'Customer Chat', sub: 'Multilingual inbox', icon: IconChat },
  { to: '/brands', label: 'Brand Config', sub: 'Tone & guardrails', icon: IconSliders },
];

function StatusDot({ state }) {
  const cls =
    state === 'ok'
      ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]'
      : state === 'warn'
        ? 'bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.18)]'
        : 'bg-rose-500 shadow-[0_0_0_3px_rgba(244,63,94,0.18)]';
  return <span className={`inline-block h-2 w-2 rounded-full ${cls}`} />;
}

export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    api
      .get('/api/health')
      .then((r) => setHealth(r.data))
      .catch(() => setHealth({ status: 'unreachable' }));
  }, []);

  const dbState = health?.db === 'connected' ? 'ok' : health ? 'warn' : 'warn';
  const tmsState = health?.tmsConfigured ? 'ok' : health ? 'bad' : 'warn';
  const llmState = health?.llmConfigured ? 'ok' : 'warn';

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Refined Enterprise Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-slate-200/80 bg-white md:flex">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
            <IconLogo className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold tracking-tight text-slate-900">Dellivery AI</div>
            <div className="truncate text-[11px] font-medium text-slate-400">NDR Rescue Console</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Workspace</div>
          {NAV.map(({ to, label, sub, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-150 ${
                  isActive
                    ? 'bg-indigo-50/90 font-semibold text-indigo-700'
                    : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-600" />
                  )}
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      isActive ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate leading-tight">{label}</div>
                    <div className={`truncate text-[10px] ${isActive ? 'text-indigo-500/80' : 'text-slate-400'}`}>{sub}</div>
                  </div>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="m-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs">
          <div className="mb-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">System Health</div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Database</span>
              <span className="flex items-center gap-2 font-medium text-slate-800">
                <StatusDot state={dbState} />
                {health?.db || 'checking'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">TMS API</span>
              <span className="flex items-center gap-2 font-medium text-slate-800">
                <StatusDot state={tmsState} />
                {health?.tmsConfigured ? 'live' : 'missing'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">LLM Engine</span>
              <span className="flex items-center gap-2 font-medium capitalize text-slate-800">
                <StatusDot state={llmState} />
                {health?.llmConfigured ? health.llmProvider : 'offline'}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Mobile Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                <IconLogo className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold tracking-tight text-slate-900">Dellivery AI</span>
            </div>
            <StatusDot state={dbState} />
          </div>
          <div className="flex gap-1 overflow-x-auto px-3 pb-2.5">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                {label.split(' ')[0]}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/shipments" element={<ShipmentsPage />} />
            <Route path="/shipments/:awb" element={<ShipmentDetailPage />} />
            <Route path="/chat" element={<CustomerChatPage />} />
            <Route path="/chat/:awb" element={<CustomerChatPage />} />
            <Route path="/brands" element={<BrandsPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
