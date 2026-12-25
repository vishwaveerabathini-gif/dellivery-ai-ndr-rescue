import React, { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api } from './api';
import OverviewPage from './pages/OverviewPage';
import ShipmentsPage from './pages/ShipmentsPage';
import ShipmentDetailPage from './pages/ShipmentDetailPage';
import CustomerChatPage from './pages/CustomerChatPage';
import BrandsPage from './pages/BrandsPage';

const NAV = [
  { to: '/', label: 'Overview & Metrics' },
  { to: '/shipments', label: 'NDR Shipments' },
  { to: '/chat', label: 'Customer Chat' },
  { to: '/brands', label: 'Brand Config' },
];

export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    api.get('/api/health').then((r) => setHealth(r.data)).catch(() => setHealth({ status: 'unreachable' }));
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="text-lg font-bold tracking-tight text-slate-900">Dellivery AI</div>
          <div className="text-xs text-slate-500">NDR Recovery & Rescue Ops</div>
        </div>
        <nav className="flex-1 space-y-1 p-4">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
          <div className="flex items-center justify-between">
            <span>Database</span>
            <span className={health?.db === 'connected' ? 'font-medium text-emerald-600' : 'font-medium text-amber-600'}>
              {health?.db || 'checking...'}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>TMS</span>
            <span className={health?.tmsConfigured ? 'font-medium text-emerald-600' : 'font-medium text-red-600'}>
              {health?.tmsConfigured ? 'configured' : 'missing'}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>LLM</span>
            <span className={health?.llmConfigured ? 'font-medium text-emerald-600' : 'font-medium text-amber-600'}>
              {health?.llmConfigured ? health.llmProvider : 'unconfigured'}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <span className="font-bold text-slate-900">Dellivery AI</span>
          <div className="flex gap-2 text-xs">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className="text-indigo-600 hover:underline">
                {n.label.split(' ')[0]}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">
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
