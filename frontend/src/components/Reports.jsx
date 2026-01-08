import React, { useEffect, useMemo, useState } from 'react';
import { fetchMandates, fetchPayments, fetchBranches } from '../api';
import { useApp } from '../context/AppContext';

export function Reports() {
  const { user, authToken } = useApp();
  const [activeTab, setActiveTab] = useState('mandates');
  const [mandateFilter, setMandateFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [mandates, setMandates] = useState([]);
  const [payments, setPayments] = useState([]);
  const [branches, setBranches] = useState([]);
  const loadReportsData = async () => {
    try {
      const [m, p] = await Promise.all([fetchMandates(authToken), fetchPayments(authToken)]);
      setMandates(m || []);
      setPayments(p || []);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Failed to load reports data', err);
    }
  };

  useEffect(() => {
    loadReportsData();
  }, []);

  // Load branches for mapping branch_ids -> branch names (Zonal restriction)
  useEffect(() => {
    let mounted = true;
    const loadBranches = async () => {
      try {
        const data = await fetchBranches(authToken);
        if (!mounted) return;
        setBranches(data || []);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load branches', err);
      }
    };
    loadBranches();
    return () => {
      mounted = false;
    };
  }, [authToken]);

  const userBranchName = (user?.branchName || user?.branch_name || '').toString();
  const userHasAllBranches = user?.has_all_branches === true;
  const userBranchIds = Array.isArray(user?.branch_ids) ? user.branch_ids : [];

  // Resolve allowed branch names based on user's access
  const allowedBranchNames = useMemo(() => {
    if (userHasAllBranches) return null; // null = unrestricted
    if (userBranchIds.length > 0) {
      const idToName = new Map();
      (branches || []).forEach((b) => {
        const name = b.branch_name || b.branchName || b.branch;
        if (name) idToName.set(b.id, name.toString());
      });
      const names = userBranchIds
        .map((id) => idToName.get(id))
        .filter(Boolean);
      return new Set(names);
    }
    if (userBranchName) return new Set([userBranchName.toString()]);
    return new Set();
  }, [branches, userHasAllBranches, userBranchIds, userBranchName]);

  // All branches appearing in mandates or payments, narrowed by allowed list
  const branchOptions = useMemo(() => {
    const names = new Set();
    mandates.forEach((m) => {
      const b = m.branchName || m.branch_name || m.branch;
      if (b) names.add(b);
    });
    payments.forEach((p) => {
      const b = p.branchName || p.branch_name || p.branch;
      if (b) names.add(b);
    });
    let all = Array.from(names).sort();

    // If restricted, keep only allowed branch names
    if (allowedBranchNames instanceof Set) {
      all = all.filter((b) => allowedBranchNames.has(b));
    }

    return all;
  }, [mandates, payments, allowedBranchNames]);

  const isMandateFullyPaid = (mandate) => {
    const total = Number(mandate.totalAmount ?? mandate.total_amount ?? 0);
    if (!total) return false;
    const totalPaid = payments
      .filter((p) => p.status === 'Successful' && Number(p.mandate_id || p.mandateId) === mandate.id)
  .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
    return totalPaid >= total;
  };

  const withinRange = (dateStr) => {
    if (!fromDate && !toDate) return true;
    const d = (dateStr || '').slice(0, 10);
    if (!d) return false;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const filteredMandates = useMemo(() => {
    const base =
      mandateFilter === 'all'
        ? mandates
        : mandateFilter === 'Fully Paid'
        ? mandates.filter((m) => isMandateFullyPaid(m))
        : mandates.filter((m) => m.status === mandateFilter);
    const term = searchTerm.toLowerCase();
    return base.filter((m) => {
      const dateField = m.start_date || m.startDate || m.created_at || m.createdAt;
      if (!withinRange(dateField)) return false;
      
      // Branch filtering: determine if user can see this mandate
      const mandateBranchName = (m.branchName || m.branch_name || m.branch || '').toString();
      let canSeeBranch = false;
      
      const isAllowedByUser =
        allowedBranchNames === null ||
        (allowedBranchNames instanceof Set && allowedBranchNames.has(mandateBranchName));

      if (userHasAllBranches) {
        // User sees all branches; then apply UI branch filter
        canSeeBranch = branchFilter === 'all' || mandateBranchName === branchFilter;
      } else if (userBranchIds.length > 0) {
        // Zonal: allow only assigned branches and then apply UI filter
        canSeeBranch = isAllowedByUser && (branchFilter === 'all' || mandateBranchName === branchFilter);
      } else if (userBranchName) {
        // User sees only their own branch
        canSeeBranch =
          mandateBranchName === userBranchName &&
          (branchFilter === 'all' || branchFilter === userBranchName);
      } else {
        // No branch access
        canSeeBranch = false;
      }
      
      if (!canSeeBranch) return false;
      
      if (!term) return true;
      const name = (m.customer_name || m.customerName || '').toLowerCase();
      const check = (m.check_number || m.checkNumber || '').toLowerCase();
      const branch = (m.branchName || m.branch_name || m.branch || '').toLowerCase();
      return name.includes(term) || check.includes(term) || branch.includes(term);
    });
  }, [mandates, mandateFilter, fromDate, toDate, payments, branchFilter, searchTerm, userHasAllBranches, userBranchIds, userBranchName, allowedBranchNames]);

  const filteredPayments = useMemo(() => {
    const base =
      paymentFilter === 'all'
        ? payments
        : payments.filter((p) => p.status === paymentFilter);
    const term = searchTerm.toLowerCase();
    return base.filter((p) => {
      if (!withinRange(p.payment_date || p.date)) return false;
      
      // Branch filtering: determine if user can see this payment
      const paymentBranchName = (p.branchName || p.branch_name || p.branch || '').toString();
      let canSeeBranch = false;
      
      const isAllowedByUser =
        allowedBranchNames === null ||
        (allowedBranchNames instanceof Set && allowedBranchNames.has(paymentBranchName));

      if (userHasAllBranches) {
        // User sees all branches; then apply UI branch filter
        canSeeBranch = branchFilter === 'all' || paymentBranchName === branchFilter;
      } else if (userBranchIds.length > 0) {
        // Zonal: allow only assigned branches and then apply UI filter
        canSeeBranch = isAllowedByUser && (branchFilter === 'all' || paymentBranchName === branchFilter);
      } else if (userBranchName) {
        // User sees only their own branch
        canSeeBranch =
          paymentBranchName === userBranchName &&
          (branchFilter === 'all' || branchFilter === userBranchName);
      } else {
        // No branch access
        canSeeBranch = false;
      }
      
      if (!canSeeBranch) return false;
      
      if (!term) return true;
      const name = (p.customer_name || p.customerName || '').toLowerCase();
      const check = (p.check_number || p.checkNumber || '').toLowerCase();
      const branch = (p.branchName || p.branch_name || p.branch || '').toLowerCase();
      return name.includes(term) || check.includes(term) || branch.includes(term);
    });
  }, [payments, paymentFilter, fromDate, toDate, branchFilter, searchTerm, userHasAllBranches, userBranchIds, userBranchName, allowedBranchNames]);

  const totalMandateInstallment = useMemo(
    () =>
      filteredMandates.reduce(
        (sum, m) => sum + Number(m.installmentAmount ?? m.installment_amount ?? 0),
        0
      ),
    [filteredMandates]
  );

  const totalMandateTotal = useMemo(
    () =>
      filteredMandates.reduce(
        (sum, m) => sum + Number(m.totalAmount ?? m.total_amount ?? 0),
        0
      ),
    [filteredMandates]
  );

  // Expected collection (up to this month) based on schedule only:
  // sum of one installment for each active mandate in the current filters.
  // This does NOT decrease when payments are made; it represents the target.
  const expectedMonthlyCollection = useMemo(
    () =>
      filteredMandates
        .filter((m) => m.status === 'Active')
        .reduce(
          (sum, m) => sum + Number(m.installmentAmount ?? m.installment_amount ?? 0),
          0
        ),
    [filteredMandates]
  );

  // Collected this month: successful payments within the current calendar month
  const collectedThisMonth = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const monthStart = new Date(year, month, 1);
    const nextMonthStart = new Date(year, month + 1, 1);

    return filteredPayments.reduce((sum, p) => {
      if (p.status !== 'Successful') return sum;
      const dStr = (p.payment_date || p.date || '').slice(0, 10);
      if (!dStr) return sum;
      const d = new Date(dStr);
      if (Number.isNaN(d.getTime())) return sum;
      if (d >= monthStart && d < nextMonthStart) {
        return sum + Number(p.amount ?? 0);
      }
      return sum;
    }, 0);
  }, [filteredPayments]);

  // Per-mandate payment summary for Office Reports (total, paid, remaining)
  const mandatePaymentSummary = useMemo(() => {
    const paidByMandate = {};
    payments.forEach((p) => {
      if (p.status !== 'Successful') return;
      const mid = Number(p.mandate_id ?? p.mandateId);
      if (!mid) return;
      const amount = Number(p.amount ?? 0);
      if (!amount) return;
      paidByMandate[mid] = (paidByMandate[mid] || 0) + amount;
    });

    const summary = {};
    mandates.forEach((m) => {
      const total = Number(m.totalAmount ?? m.total_amount ?? 0);
      const paid = paidByMandate[m.id] || 0;

      // Business rule: cancelled or rejected mandates should not
      // show any outstanding balance in reports, even if they
      // were not fully paid before cancellation/rejection.
      let remaining = 0;
      if (m.status !== 'Cancelled' && m.status !== 'Rejected') {
        remaining = Math.max(total - paid, 0);
      }

      summary[m.id] = { total, paid, remaining };
    });
    return summary;
  }, [mandates, payments]);

  const totalMandatePaid = useMemo(
    () =>
      filteredMandates.reduce((sum, m) => {
        const summary = mandatePaymentSummary[m.id];
        const paid = summary ? summary.paid : 0;
        return sum + Number(paid);
      }, 0),
    [filteredMandates, mandatePaymentSummary]
  );

  const totalMandateRemaining = useMemo(
    () =>
      filteredMandates.reduce((sum, m) => {
        const summary = mandatePaymentSummary[m.id];
        const remaining = summary
          ? summary.remaining
          : Number(m.totalAmount ?? m.total_amount ?? 0);
        return sum + Number(remaining);
      }, 0),
    [filteredMandates, mandatePaymentSummary]
  );

  const totalPaymentAmount = useMemo(
    () => filteredPayments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0),
    [filteredPayments]
  );

  const getStatusClass = (status) => {
    const classes = {
      Active: 'bg-green-100 text-green-700',
      'Waiting Approval': 'bg-yellow-100 text-yellow-700',
  Rejected: 'bg-red-100 text-red-700',
  Cancelled: 'bg-gray-100 text-gray-700',
  'Fully Paid': 'bg-emerald-100 text-emerald-700',
      Successful: 'bg-green-100 text-green-700',
      'Insufficient Amount': 'bg-yellow-100 text-yellow-700',
      Failed: 'bg-red-100 text-red-700',
    };
    return classes[status] || 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="space-y-6 print-office-reports">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Office Reports</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">View back-office mandate and payment performance.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadReportsData}
            className="text-xs md:text-sm px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="text-xs md:text-sm px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Print
          </button>
        </div>
      </div>

      {/* High-level expected vs collected summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
            Expected Collection (Up To This Month)
          </p>
          <p className="mt-2 text-xl font-bold text-gray-800 dark:text-gray-100">
            TZS {expectedMonthlyCollection.toLocaleString()}
          </p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">Collected This Month</p>
          <p className="mt-2 text-xl font-bold text-gray-800 dark:text-gray-100">
            TZS {collectedThisMonth.toLocaleString()}
          </p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
            Expected vs Collected (This Month)
          </p>
          <p className="mt-2 text-xl font-bold text-gray-800 dark:text-gray-100">
            TZS {(expectedMonthlyCollection - collectedThisMonth).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Date range selector */}
      <div className="flex flex-wrap items-end gap-4 bg-white dark:bg-gray-800 rounded-lg shadow px-4 py-3">
        <div>
          <label
            htmlFor="reports_from_date"
            className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1"
          >
            From date
          </label>
          <input
            id="reports_from_date"
            name="reports_from_date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600"
          />
        </div>
        <div>
          <label
            htmlFor="reports_to_date"
            className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1"
          >
            To date
          </label>
          <input
            id="reports_to_date"
            name="reports_to_date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600"
          />
        </div>
        <div>
          <label
            htmlFor="reports_branch_filter"
            className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1"
          >
            Branch
          </label>
          {userHasAllBranches || userBranchIds.length > 0 ? (
            <select
              id="reports_branch_filter"
              name="reports_branch_filter"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600"
            >
              <option value="all">All branches</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          ) : (
            <div className="px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600 bg-gray-50">
              {userBranchName || 'Branch-restricted user'}
            </div>
          )}
        </div>
        <div className="flex-1 min-w-[160px]">
          <label
            htmlFor="reports_search"
            className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1"
          >
            Search (customer, check, branch)
          </label>
          <input
            id="reports_search"
            name="reports_search"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600"
            placeholder="Type to filter mandates and payments"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setFromDate('');
            setToDate('');
            setBranchFilter('all');
            setSearchTerm('');
            setMandateFilter('all');
            setPaymentFilter('all');
          }}
          className="ml-auto text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          Clear filters
        </button>
      </div>

      <div className="flex gap-6 border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setActiveTab('mandates')}
          className={`pb-4 px-2 font-semibold border-b-2 ${
            activeTab === 'mandates' ? 'border-indigo-600 text-indigo-600' : 'border-transparent'
          }`}
        >
          Mandates
        </button>
        <button
          onClick={() => setActiveTab('payments')}
          className={`pb-4 px-2 font-semibold border-b-2 ${
            activeTab === 'payments' ? 'border-indigo-600 text-indigo-600' : 'border-transparent'
          }`}
        >
          Payments
        </button>
      </div>

      {activeTab === 'mandates' && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Status</span>
            <select
              value={mandateFilter}
              onChange={(e) => setMandateFilter(e.target.value)}
              className="text-sm px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100"
            >
              <option value="all">All Mandates</option>
              <option value="Active">Active</option>
              <option value="Waiting Approval">Waiting Approval</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Fully Paid">Fully Paid</option>
            </select>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    S/N
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Customer
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Check Number
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Branch
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Installment
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Total Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Paid Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Balance
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Frequency
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Created At
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {filteredMandates.map((mandate, index) => {
                  // Format created_at as yyyy-MM-dd
                  let createdAt = '';
                  if (mandate.created_at) {
                    if (typeof mandate.created_at === 'string') {
                      createdAt = mandate.created_at.slice(0, 10);
                    } else if (mandate.created_at instanceof Date) {
                      createdAt = mandate.created_at.toISOString().slice(0, 10);
                    } else if (mandate.created_at && mandate.created_at.seconds) {
                      createdAt = new Date(mandate.created_at.seconds * 1000).toISOString().slice(0, 10);
                    }
                  }
                  return (
                    <tr key={mandate.id}>
                      <td className="px-6 py-4 text-sm">{index + 1}</td>
                      <td className="px-6 py-4 text-sm">
                        {mandate.customer_name || mandate.customerName || ''}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {mandate.check_number || mandate.checkNumber || ''}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {mandate.branchName || mandate.branch_name || mandate.branch || ''}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        TZS {Number(mandate.installmentAmount ?? mandate.installment_amount ?? 0).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        TZS {Number(mandate.totalAmount ?? mandate.total_amount ?? 0).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {(() => {
                          const summary = mandatePaymentSummary[mandate.id];
                          const paid = summary ? summary.paid : 0;
                          return `TZS ${Number(paid).toLocaleString()}`;
                        })()}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {(() => {
                          const summary = mandatePaymentSummary[mandate.id];
                          const remaining = summary ? summary.remaining : Number(mandate.totalAmount ?? mandate.total_amount ?? 0);
                          return `TZS ${Number(remaining).toLocaleString()}`;
                        })()}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {mandate.frequency}{' '}
                        {(mandate.frequencyType || mandate.frequency_type || '').toUpperCase()}
                      </td>
                      <td className="px-6 py-4 text-sm">{createdAt}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusClass(
                            mandate.status
                          )}`}
                        >
                          {mandate.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filteredMandates.length > 0 && (
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      Total mandates: {filteredMandates.length}
                    </td>
                    <td className="px-6 py-3" colSpan={3} />
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      TZS {totalMandateInstallment.toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      TZS {totalMandateTotal.toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      TZS {totalMandatePaid.toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      TZS {totalMandateRemaining.toLocaleString()}
                    </td>
                    <td className="px-6 py-3" colSpan={2} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'payments' && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Status</span>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="text-sm px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100"
            >
              <option value="all">All Payments</option>
              <option value="Successful">Successful</option>
              <option value="Insufficient Amount">Insufficient Amount</option>
              <option value="Failed">Failed</option>
            </select>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    S/N
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Customer
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Check Number
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Branch
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {filteredPayments.map((payment, index) => (
                  <tr key={payment.id}>
                    <td className="px-6 py-4 text-sm">{index + 1}</td>
                    <td className="px-6 py-4 text-sm">
                      {payment.customer_name || payment.customerName || 'Customer'}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {payment.check_number || payment.checkNumber || ''}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {payment.branchName || payment.branch_name || payment.branch || ''}
                    </td>
                    <td className="px-6 py-4 text-sm">TZS {Number(payment.amount ?? 0).toLocaleString()}</td>
                    <td className="px-6 py-4 text-sm">{(payment.date || payment.payment_date || '').slice(0, 10)}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusClass(
                          payment.status
                        )}`}
                      >
                        {payment.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {filteredPayments.length > 0 && (
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      Total payments: {filteredPayments.length}
                    </td>
                    <td className="px-6 py-3" colSpan={3} />
                    <td className="px-6 py-3 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      TZS {totalPaymentAmount.toLocaleString()}
                    </td>
                    <td className="px-6 py-3" colSpan={2} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
