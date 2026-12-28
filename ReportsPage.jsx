import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Download, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { currentMonthYM } from '../utils/format';

const REPORTS = [
  { key: 'active_customers', label: 'Active Customers' },
  { key: 'vacant_rooms', label: 'Vacant Rooms' },
  { key: 'monthly_collection', label: 'Monthly Fee Collection' },
  { key: 'pending_payments', label: 'Pending Payments' },
  { key: 'joining_history', label: 'Joining History' },
  { key: 'checkout_history', label: 'Checkout History' },
];

export default function ReportsPage() {
  const toast = useToast();
  const [selected, setSelected] = useState('active_customers');
  const [month, setMonth] = useState(currentMonthYM());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = selected === 'monthly_collection' ? `?billing_month=${month}` : '';
      const res = await api.get(`/api/reports/${selected}${qs}`);
      setReport(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [selected, month]);

  const handleExport = async (fmt) => {
    setExporting(fmt);
    try {
      const qs = new URLSearchParams({ format: fmt });
      if (selected === 'monthly_collection') qs.set('billing_month', month);
      const ext = fmt === 'excel' ? 'xlsx' : fmt;
      await api.download(`/api/reports/${selected}/export?${qs.toString()}`, `${selected}.${ext}`);
      toast.success(`Exported ${fmt.toUpperCase()} report.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Export Center"
        subtitle="Preview real-time operational reports and export to Excel, CSV, or PDF"
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => handleExport('csv')} disabled={Boolean(exporting)} className="btn-secondary">
              {exporting === 'csv' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Export CSV
            </button>
            <button onClick={() => handleExport('excel')} disabled={Boolean(exporting)} className="btn-secondary text-emerald-700 dark:text-emerald-300">
              {exporting === 'excel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Export Excel
            </button>
            <button onClick={() => handleExport('pdf')} disabled={Boolean(exporting)} className="btn-primary">
              {exporting === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Export PDF
            </button>
          </div>
        }
      />

      {/* Report Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {REPORTS.map((r) => (
          <button
            key={r.key}
            onClick={() => setSelected(r.key)}
            className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-all ${
              selected === r.key
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {r.label}
          </button>
        ))}
        {selected === 'monthly_collection' && (
          <input type="month" className="input !w-auto !py-2 ml-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <Spinner label="Generating report preview..." />
      ) : report ? (
        <div className="space-y-4">
          {/* Summary Pills */}
          <div className="flex flex-wrap gap-3">
            {report.summary.map((s) => (
              <div key={s.label} className="card px-4 py-3 flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{s.label}</span>
                <span className="text-base font-extrabold text-brand-700 dark:text-brand-300">{s.value}</span>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{report.title}</h2>
              <span className="text-xs font-semibold text-slate-500">{report.count} row(s)</span>
            </div>
            {report.rows.length === 0 ? (
              <EmptyState icon={FileSpreadsheet} title="No records for this report" description="Try adding data or selecting a different billing month." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      {report.headers.map((h) => (
                        <th key={h} className="table-th">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {report.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="table-td whitespace-nowrap">{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
