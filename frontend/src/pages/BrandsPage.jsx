import React, { useEffect, useState } from 'react';
import { api, getOperatorHeaders } from '../api';

export default function BrandsPage() {
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    api
      .get('/api/brands')
      .then((res) => setBrands(res.data.brands || []))
      .catch(() => setMsg('Could not load brand configs.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const updateTone = async (brand, tone) => {
    setMsg('');
    try {
      await api.put(`/api/brands/${encodeURIComponent(brand.brand)}`, { ...brand, tone }, { headers: getOperatorHeaders() });
      setMsg(`Updated ${brand.brand} tone to "${tone}".`);
      load();
    } catch (err) {
      setMsg(err.response?.data?.error || 'Operator auth required to edit brand configs (set key on any Shipment Detail page).');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Brand Configuration (G2)</h1>
        <p className="text-sm text-slate-500">Per-brand tone, languages, and allowed actions. Discounts are permanently disabled by policy.</p>
      </div>

      {msg && <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">{msg}</div>}

      {loading ? (
        <div className="text-sm text-slate-500">Loading brand configs...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {brands.map((b) => (
            <div key={b.brand} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">{b.brand}</h2>
                <select
                  value={b.tone}
                  onChange={(e) => updateTone(b, e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="warm">warm</option>
                  <option value="friendly">friendly</option>
                  <option value="professional">professional</option>
                  <option value="concise">concise</option>
                </select>
              </div>
              <div className="mt-2 text-xs text-slate-600">
                <div><strong>Languages:</strong> {(b.supportedLanguages || []).join(', ')}</div>
                <div><strong>Allowed Actions:</strong> {(b.allowedActions || []).join(', ')}</div>
                <div><strong>Discounts Allowed:</strong> <span className="text-rose-600 font-semibold">false (policy locked)</span></div>
                {b.customInstructions && <div className="mt-1 italic text-slate-500">{b.customInstructions}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
