import React, { useEffect, useState } from 'react';
import { api, getOperatorHeaders } from '../api';
import { IconLock, IconShield, IconSliders } from '../components/Icons';
import { EmptyState, LanguagePill, Monogram, PageHeader, Skeleton } from '../components/ui';

const ACTION_LABELS = {
  reattempt: 'Re-attempt',
  address_update: 'Address Update',
  prepaid: 'Prepaid Switch',
  rto: 'RTO Confirm',
  opt_out: 'STOP Opt-Out',
};

export default function BrandsPage() {
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingBrand, setSavingBrand] = useState('');
  const [notice, setNotice] = useState(null);

  const load = () => {
    setLoading(true);
    api
      .get('/api/brands')
      .then((res) => setBrands(res.data.brands || []))
      .catch(() => setNotice({ type: 'err', text: 'Could not load brand configurations from backend.' }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const updateTone = async (brand, tone) => {
    setNotice(null);
    setSavingBrand(brand.brand);
    try {
      await api.put(
        `/api/brands/${encodeURIComponent(brand.brand)}`,
        { ...brand, tone },
        { headers: getOperatorHeaders() }
      );
      setNotice({ type: 'ok', text: `Updated ${brand.brand} tone to "${tone}".` });
      load();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err.response?.data?.error || 'Operator auth required to edit brand configs (save OPERATOR_API_KEY on any Shipment Detail page).',
      });
    } finally {
      setSavingBrand('');
    }
  };

  return (
    <div className="animate-page space-y-6">
      <PageHeader
        title="Brand Configuration"
        subtitle="Manage tone, supported languages, and permitted recovery actions per brand. Discounts are permanently locked off."
        badge={`${brands.length} brands`}
        actions={
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
            <IconShield className="h-3.5 w-3.5" />
            Policy Lock: Zero Discounts
          </div>
        }
      />

      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-xs font-semibold opacity-70 hover:opacity-100">Dismiss</button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="saas-card space-y-4 p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-11 w-11 rounded-xl" />
                  <Skeleton className="h-5 w-32" />
                </div>
                <Skeleton className="h-9 w-28 rounded-xl" />
              </div>
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : brands.length === 0 ? (
        <EmptyState
          icon={<IconSliders className="h-5 w-5" />}
          title="No brand configs available"
          description="Verify the backend connection to load default brand profiles."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {brands.map((b) => (
            <div key={b.brand} className="saas-card saas-card-hover flex flex-col justify-between p-5">
              <div>
                {/* Header row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Monogram name={b.brand} size="lg" />
                    <div className="min-w-0">
                      <h2 className="truncate text-[15px] font-bold tracking-tight text-slate-900">{b.brand}</h2>
                      <div className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/70">
                        <IconLock className="h-2.5 w-2.5 shrink-0" />
                        Discounts locked
                      </div>
                    </div>
                  </div>

                  <div className="w-[128px] shrink-0">
                    <label className="mb-1 block text-right text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Tone
                    </label>
                    <select
                      value={b.tone}
                      disabled={savingBrand === b.brand}
                      onChange={(e) => updateTone(b, e.target.value)}
                      className="saas-select w-full py-1.5 text-xs capitalize disabled:opacity-50"
                    >
                      <option value="warm">Warm</option>
                      <option value="friendly">Friendly</option>
                      <option value="professional">Professional</option>
                      <option value="concise">Concise</option>
                    </select>
                  </div>
                </div>

                {/* Controls matrix */}
                <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Supported Languages
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(b.supportedLanguages || []).map((lang) => (
                        <LanguagePill key={lang} code={lang} full />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Allowed Actions
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(b.allowedActions || []).map((action) => (
                        <span
                          key={action}
                          className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-inset ring-slate-200/70"
                        >
                          {ACTION_LABELS[action] || action}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Brand instruction callout */}
              {b.customInstructions && (
                <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                  <span className="font-semibold text-slate-500">Agent instruction: </span>
                  {b.customInstructions}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
