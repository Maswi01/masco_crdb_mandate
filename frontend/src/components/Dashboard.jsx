import React, { useEffect, useMemo, useState } from 'react';
import { FileText, CheckCircle, DollarSign, TrendingUp, PieChart, XCircle, Clock, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchMandates, fetchPayments } from '../api';

export function Dashboard() {
  useApp(); // currently theme not used visually but keeps hook in place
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
        console.error('Failed to load dashboard data', err);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const mandateStats = useMemo(() => {
    const paidTotals = new Map();
    payments.forEach((p) => {
      if (p.status !== 'Successful') return;
      const key = p.mandateId || p.mandate_id; // depending on backend shape
      const prev = paidTotals.get(key) || 0;
      paidTotals.set(key, prev + Number(p.amount || 0));
    });

    return {
      active: mandates.filter((m) => m.status === 'Active').length,
      waiting: mandates.filter((m) => m.status === 'Waiting Approval').length,
      rejected: mandates.filter((m) => m.status === 'Rejected').length,
      cancelled: mandates.filter((m) => m.status === 'Cancelled').length,
      fullyPaid: mandates.filter((m) => {
        const key = m.id;
        const paid = paidTotals.get(key) || 0;
        const total = Number(m.totalAmount || 0);
        return total > 0 && paid >= total;
      }).length,
    };
  }, [mandates, payments]);

  const paymentStats = useMemo(
    () => ({
      successful: payments.filter((p) => p.status === 'Successful').length,
      insufficient: payments.filter((p) => p.status === 'Insufficient Amount').length,
      failed: payments.filter((p) => p.status === 'Failed').length,
      defaulters: payments.filter((p) => p.status === 'Defaulter').length,
    }),
    [payments]
  );

  const totalCollected = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'Successful')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Dashboard</h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1">Overview of mandates and collections</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Total Mandates</p>
              <p className="text-2xl font-bold text-gray-800 dark:text-gray-100 mt-1">{mandates.length}</p>
            </div>
            <FileText className="w-10 h-10 text-indigo-600" />
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Active Mandates</p>
              <p className="text-2xl font-bold text-green-600 mt-1">{mandateStats.active}</p>
            </div>
            <CheckCircle className="w-10 h-10 text-green-600" />
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Total Payments</p>
		      <p className="text-2xl font-bold text-gray-800 dark:text-gray-100 mt-1">{payments.length}</p>
            </div>
            <DollarSign className="w-10 h-10 text-blue-600" />
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Total Collected</p>
              <p className="text-2xl font-bold text-gray-800 dark:text-gray-100 mt-1">
                TZS {totalCollected.toLocaleString()}
              </p>
            </div>
            <TrendingUp className="w-10 h-10 text-green-600" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center gap-2">
            <PieChart className="w-5 h-5" />
            Mandate Status Distribution
          </h2>
          <div className="space-y-4">
            {[
              { label: 'Active', count: mandateStats.active, color: 'bg-green-500' },
              { label: 'Waiting Approval', count: mandateStats.waiting, color: 'bg-yellow-500' },
              { label: 'Rejected', count: mandateStats.rejected, color: 'bg-red-500' },
              { label: 'Cancelled', count: mandateStats.cancelled, color: 'bg-gray-500' },
              { label: 'Fully Paid', count: mandateStats.fullyPaid, color: 'bg-emerald-500' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 ${item.color} rounded`} />
                  <span className="text-gray-700 dark:text-gray-300">{item.label}</span>
                </div>
                <span className="font-semibold text-gray-800 dark:text-gray-100">{item.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5" />
            Payment Status Distribution
          </h2>
          <div className="space-y-4">
            {[
              { label: 'Successful', count: paymentStats.successful, icon: CheckCircle, color: 'text-green-500' },
              { label: 'Insufficient Amount', count: paymentStats.insufficient, icon: Clock, color: 'text-yellow-500' },
              { label: 'Failed', count: paymentStats.failed, icon: XCircle, color: 'text-red-500' },
              { label: 'Defaulters', count: paymentStats.defaulters, icon: AlertCircle, color: 'text-orange-500' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${item.color}`} />
                    <span className="text-gray-700 dark:text-gray-300">{item.label}</span>
                  </div>
                  <span className="font-semibold text-gray-800 dark:text-gray-100">{item.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">Recent Mandates</h2>
          <div className="space-y-3">
            {mandates.slice(0, 5).map((mandate) => (
              <div
                key={mandate.id}
                className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded"
              >
                <div>
                  <p className="font-medium text-gray-800 dark:text-gray-100">
                    {mandate.customer_name || mandate.customerName || 'Customer'}
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {mandate.check_number || mandate.checkNumber || ''}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded text-xs font-semibold ${
                    mandate.status === 'Active'
                      ? 'bg-green-100 text-green-700'
                      : mandate.status === 'Waiting Approval'
                      ? 'bg-yellow-100 text-yellow-700'
                      : mandate.status === 'Rejected'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {mandate.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">Recent Payments</h2>
          <div className="space-y-3">
            {payments.slice(0, 5).map((payment) => (
              <div
                key={payment.id}
                className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded"
              >
                <div>
                  <p className="font-medium text-gray-800 dark:text-gray-100">
                    TZS {parseInt(payment.amount, 10).toLocaleString()}
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">{payment.date}</p>
                </div>
                <span
                  className={`px-3 py-1 rounded text-xs font-semibold ${
                    payment.status === 'Successful'
                      ? 'bg-green-100 text-green-700'
                      : payment.status === 'Insufficient Amount'
                      ? 'bg-yellow-100 text-yellow-700'
                      : payment.status === 'Failed'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-orange-100 text-orange-700'
                  }`}
                >
                  {payment.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
