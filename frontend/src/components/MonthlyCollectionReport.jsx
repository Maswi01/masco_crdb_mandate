import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { fetchMonthlyCollection, fetchBranches } from '../api';
import { useApp } from '../context/AppContext';

const MONTH_LABELS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

function formatMonthLabel(ym) {
  // ym = "YYYY-MM"
  const [y, m] = ym.split('-');
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${MONTH_LABELS[idx]}-${y}`;
}

function defaultFromMonth() {
  const d = new Date();
  d.setMonth(d.getMonth() - 2);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function defaultToMonth() {
  const d = new Date();
  d.setMonth(d.getMonth() + 9);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatAmount(n) {
  const v = Number(n || 0);
  if (!v) return '';
  return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function MonthlyCollectionReport() {
  const { authToken, user } = useApp();
  const [fromMonth, setFromMonth] = useState(defaultFromMonth());
  const [toMonth, setToMonth] = useState(defaultToMonth());
  const [data, setData] = useState({ months: [], rows: [] });
  const [branches, setBranches] = useState([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const userHasAllBranches = user?.has_all_branches === true;
  const userBranchIds = Array.isArray(user?.branch_ids) ? user.branch_ids : [];
  const userBranchName = (user?.branchName || user?.branch_name || '').toString();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchMonthlyCollection(authToken, { from: fromMonth, to: toMonth });
      setData({ months: res?.months || [], rows: res?.rows || [] });
    } catch (err) {
      setError(err?.message || 'Failed to load monthly collection report');
      setData({ months: [], rows: [] });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const b = await fetchBranches(authToken);
        if (mounted) setBranches(b || []);
      } catch (_err) {
        // ignore
      }
    })();
    return () => { mounted = false; };
  }, [authToken]);

  const allowedBranchNames = useMemo(() => {
    if (userHasAllBranches) return null;
    if (userBranchIds.length > 0) {
      const idToName = new Map();
      (branches || []).forEach((b) => {
        const name = b.branch_name || b.branchName || b.branch;
        if (name) idToName.set(String(b.id), name.toString());
      });
      return new Set(
        userBranchIds.map((id) => idToName.get(String(id))).filter(Boolean),
      );
    }
    if (userBranchName) return new Set([userBranchName]);
    return new Set();
  }, [branches, userHasAllBranches, userBranchIds, userBranchName]);

  const branchOptions = useMemo(() => {
    const names = (branches || [])
      .map((b) => (b.branch_name || b.branchName || b.branch || '').toString())
      .filter(Boolean);
    let all = Array.from(new Set(names)).sort();
    if (allowedBranchNames instanceof Set) {
      all = all.filter((n) => allowedBranchNames.has(n));
    }
    return all;
  }, [branches, allowedBranchNames]);

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return (data.rows || []).filter((row) => {
      const branchName = (row.branch_name || '').toString();
      if (allowedBranchNames instanceof Set && !allowedBranchNames.has(branchName)) {
        return false;
      }
      if (branchFilter !== 'all' && branchName !== branchFilter) return false;
      if (!term) return true;
      return (
        (row.customer_name || '').toLowerCase().includes(term) ||
        (row.check_number || '').toLowerCase().includes(term) ||
        (row.loan_id || '').toLowerCase().includes(term)
      );
    });
  }, [data.rows, allowedBranchNames, branchFilter, searchTerm]);

  const months = data.months || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
            Monthly-wise Collection Report
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Per-customer view of expected installments and actual payments by month.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">From</label>
            <input
              type="month"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">To</label>
            <input
              type="month"
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
            />
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-3 py-1.5 text-sm bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded"
          >
            {loading ? 'Loading…' : 'Apply'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          placeholder="Search by name, check no, loan ID…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 min-w-[260px]"
        />
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
        >
          <option value="all">All branches</option>
          {branchOptions.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto">
          {filteredRows.length} customer{filteredRows.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div className="px-3 py-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded">
          {error}
        </div>
      )}

      <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded bg-white dark:bg-gray-900">
        <table className="text-xs border-collapse min-w-full">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200">
              <th className="px-2 py-2 border border-gray-200 dark:border-gray-700 text-left sticky left-0 bg-gray-50 dark:bg-gray-800 z-10">S/N</th>
              <th className="px-2 py-2 border border-gray-200 dark:border-gray-700 text-left sticky left-10 bg-gray-50 dark:bg-gray-800 z-10 min-w-[180px]">Name</th>
              <th className="px-2 py-2 border border-gray-200 dark:border-gray-700 text-left">Check No</th>
              <th className="px-2 py-2 border border-gray-200 dark:border-gray-700 text-left">Loan ID</th>
              {months.map((m) => (
                <th key={m} colSpan={2} className="px-2 py-2 border border-gray-200 dark:border-gray-700 text-center bg-emerald-100 dark:bg-emerald-900/40">
                  {formatMonthLabel(m)}
                </th>
              ))}
            </tr>
            <tr className="bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200">
              <th className="px-2 py-1 border border-gray-200 dark:border-gray-700 sticky left-0 bg-gray-50 dark:bg-gray-800 z-10"></th>
              <th className="px-2 py-1 border border-gray-200 dark:border-gray-700 sticky left-10 bg-gray-50 dark:bg-gray-800 z-10"></th>
              <th className="px-2 py-1 border border-gray-200 dark:border-gray-700"></th>
              <th className="px-2 py-1 border border-gray-200 dark:border-gray-700"></th>
              {months.map((m) => (
                <React.Fragment key={m}>
                  <th className="px-2 py-1 border border-gray-200 dark:border-gray-700 text-center font-semibold bg-emerald-50 dark:bg-emerald-900/20">Paid</th>
                  <th className="px-2 py-1 border border-gray-200 dark:border-gray-700 text-center font-semibold bg-emerald-50 dark:bg-emerald-900/20">Out</th>
                </React.Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 && !loading && (
              <tr>
                <td colSpan={4 + months.length * 2} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">
                  No mandates in this range.
                </td>
              </tr>
            )}
            {filteredRows.map((row, idx) => (
              <tr key={row.mandate_id} className="hover:bg-indigo-50/40 dark:hover:bg-indigo-900/20">
                <td className="px-2 py-1.5 border border-gray-200 dark:border-gray-700 text-center sticky left-0 bg-white dark:bg-gray-900 z-10">{idx + 1}</td>
                <td className="px-2 py-1.5 border border-gray-200 dark:border-gray-700 sticky left-10 bg-white dark:bg-gray-900 z-10 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">
                  {row.customer_name || '-'}
                </td>
                <td className="px-2 py-1.5 border border-gray-200 dark:border-gray-700 whitespace-nowrap text-gray-700 dark:text-gray-200">
                  {row.check_number || '-'}
                </td>
                <td className="px-2 py-1.5 border border-gray-200 dark:border-gray-700 whitespace-nowrap text-gray-700 dark:text-gray-200">
                  {row.loan_id || '-'}
                </td>
                {(row.months || []).map((m) => {
                  const expected = Number(m.expected || 0);
                  const paid = Number(m.paid || 0);
                  const outstanding = Math.max(0, expected - paid);
                  const hasExpected = expected > 0;
                  const fullyPaid = hasExpected && paid >= expected;
                  const partiallyPaid = hasExpected && paid > 0 && paid < expected;
                  const unpaid = hasExpected && paid === 0;

                  return (
                    <React.Fragment key={m.month}>
                      <td className="px-2 py-1.5 border border-gray-200 dark:border-gray-700 text-right whitespace-nowrap font-medium text-gray-900 dark:text-gray-100">
                        {hasExpected ? formatAmount(expected) : ''}
                      </td>
                      <td className={`px-2 py-1.5 border border-gray-200 dark:border-gray-700 text-center whitespace-nowrap ${
                        unpaid ? 'bg-rose-700 text-white font-semibold' :
                        partiallyPaid ? 'bg-rose-600 text-white font-semibold' :
                        fullyPaid ? '' : ''
                      }`}>
                        {fullyPaid ? (
                          <Check className="inline w-4 h-4 text-emerald-600" />
                        ) : partiallyPaid ? (
                          formatAmount(outstanding)
                        ) : unpaid ? (
                          formatAmount(expected)
                        ) : ''}
                      </td>
                    </React.Fragment>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default MonthlyCollectionReport;
