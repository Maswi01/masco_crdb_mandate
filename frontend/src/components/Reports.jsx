import React, { useEffect, useMemo, useState } from 'react';
import { fetchMandates, fetchPayments } from '../api';

export function Reports() {
  const [activeTab, setActiveTab] = useState('mandates');
  const [mandateFilter, setMandateFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [mandates, setMandates] = useState([]);
  const [payments, setPayments] = useState([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const [m, p] = await Promise.all([fetchMandates(), fetchPayments()]);
        if (!mounted) return;
        setMandates(m || []);
        setPayments(p || []);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load reports data', err);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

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
    const d = new Date(dateStr);
    if (fromDate) {
      const f = new Date(fromDate);
      if (d < f) return false;
    }
    if (toDate) {
      const t = new Date(toDate);
      // include the whole end day
      t.setHours(23, 59, 59, 999);
      if (d > t) return false;
    }
    return true;
  };

  const filteredMandates = useMemo(() => {
    const base =
      mandateFilter === 'all'
        ? mandates
        : mandateFilter === 'Fully Paid'
        ? mandates.filter((m) => isMandateFullyPaid(m))
        : mandates.filter((m) => m.status === mandateFilter);
  return base.filter((m) => withinRange(m.created_at || m.createdAt));
  }, [mandates, mandateFilter, fromDate, toDate, payments]);

  const filteredPayments = useMemo(() => {
    const base =
      paymentFilter === 'all'
        ? payments
        : payments.filter((p) => p.status === paymentFilter);
  return base.filter((p) => withinRange(p.payment_date || p.date));
  }, [payments, paymentFilter, fromDate, toDate]);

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
      Defaulter: 'bg-orange-100 text-orange-700',
    };
    return classes[status] || 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Office Reports</h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1">View back-office mandate and payment performance.</p>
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
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => { setFromDate(''); setToDate(''); }}
            className="ml-auto text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Clear dates
          </button>
        )}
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
          <div className="flex flex-wrap gap-3">
            {['all', 'Active', 'Waiting Approval', 'Rejected', 'Cancelled', 'Fully Paid'].map((f) => (
              <button
                key={f}
                onClick={() => setMandateFilter(f === 'all' ? 'all' : f)}
                className={`px-4 py-2 rounded-lg ${
                  mandateFilter === (f === 'all' ? 'all' : f)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 dark:bg-gray-700'
                }`}
              >
                {f === 'all' ? 'All Mandates' : f}
              </button>
            ))}
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Customer
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Check Number
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Frequency
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Created By
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {filteredMandates.map((mandate) => (
                  <tr key={mandate.id}>
                    <td className="px-6 py-4 text-sm">
                      {mandate.customer_name || mandate.customerName || 'Customer'}
                    </td>
                    <td className="px-6 py-4 text-sm">{mandate.check_number || mandate.checkNumber || ''}</td>
                    <td className="px-6 py-4 text-sm">
                      TZS {Number(mandate.installmentAmount ?? mandate.installment_amount ?? 0).toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {mandate.frequency}{' '}
                      {(mandate.frequencyType || mandate.frequency_type || '').toUpperCase()}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusClass(
                          mandate.status
                        )}`}
                      >
                        {mandate.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm">{mandate.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'payments' && (
        <>
          <div className="flex flex-wrap gap-3">
            {['all', 'Successful', 'Insufficient Amount', 'Failed', 'Defaulter'].map((f) => (
              <button
                key={f}
                onClick={() => setPaymentFilter(f === 'all' ? 'all' : f)}
                className={`px-4 py-2 rounded-lg ${
                  paymentFilter === (f === 'all' ? 'all' : f)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 dark:bg-gray-700'
                }`}
              >
                {f === 'all' ? 'All Payments' : f}
              </button>
            ))}
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Customer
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
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                    Processed By
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {filteredPayments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-6 py-4 text-sm">
                      {payment.customer_name || payment.customerName || 'Customer'}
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
                    <td className="px-6 py-4 text-sm">{payment.processedBy || payment.processed_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
