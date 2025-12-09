import React, { useEffect, useMemo, useState } from 'react';
import { BarChart2, Users, Search } from 'lucide-react';
import { fetchCustomers, fetchMandates, fetchPayments } from '../api';

export function CustomerReports() {
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [search, setSearch] = useState('');

  const [customers, setCustomers] = useState([]);
  const [mandates, setMandates] = useState([]);
  const [payments, setPayments] = useState([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const [c, m, p] = await Promise.all([
          fetchCustomers(),
          fetchMandates(),
          fetchPayments(),
        ]);
        if (!mounted) return;
        setCustomers(c || []);
        setMandates(m || []);
        setPayments(p || []);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load customer reports data', err);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const customersWithStats = useMemo(() => {
    const term = search.toLowerCase();
    return customers.map((c) => {
      const id = c.id;
      const customerMandates = mandates.filter((m) => m.customer_id === c.id || m.customerId === c.id);
      const customerPayments = payments.filter(
        (p) => p.customer_id === c.id || p.customerId === c.id
      );

      const totalMandates = customerMandates.length;
      const activeMandates = customerMandates.filter((m) => m.status === 'Active').length;
      const totalPaid = customerPayments
        .filter((p) => p.status === 'Successful')
        .reduce((sum, p) => sum + Number(p.amount ?? p.total_amount ?? 0), 0);

      const firstName = c.firstName || c.first_name;
      const middleName = c.middleName || c.middle_name;
      const fullName = [firstName, middleName, c.surname].filter(Boolean).join(' ');

      return {
        ...c,
        id,
        totalMandates,
        activeMandates,
        totalPaid,
        fullName,
        firstName,
        middleName,
        checkNumber: c.checkNumber || c.check_number,
        accountNumber: c.accountNumber || c.account_number,
        phoneNumber: c.phoneNumber || c.phone_number,
        branchName: c.branchName || c.branch_name,
      };
  })
    .filter((c) => {
      if (!term) return true;
      const name = c.fullName.toLowerCase();
      const check = (c.checkNumber || c.check_number || '').toLowerCase();
      const account = (c.accountNumber || c.account_number || '').toLowerCase();
      return name.includes(term) || check.includes(term) || account.includes(term);
    });
  }, [search, customers, mandates, payments]);

  const { selectedCustomer, mandatesForCustomer, paymentsForCustomer } = useMemo(() => {
    if (!selectedCustomerId) {
      return {
        selectedCustomer: null,
        mandatesForCustomer: [],
        paymentsForCustomer: [],
      };
    }
    const id = Number(selectedCustomerId);
    const selectedCustomer = customers.find((c) => c.id === id) || null;
    const mandatesForCustomer = mandates.filter((m) => m.customer_id === id || m.customerId === id);
    const paymentsForCustomer = payments.filter((p) => p.customer_id === id || p.customerId === id);
    return { selectedCustomer, mandatesForCustomer, paymentsForCustomer };
  }, [selectedCustomerId, customers, mandates, payments]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <BarChart2 className="w-8 h-8 text-indigo-600" />
        <div>
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Customer Reports</h1>
          <p className="text-gray-600 dark:text-gray-400 text-sm">
            Mandate and payment overview by customer.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: search + customers list */}
        <div className="lg:col-span-1 space-y-3">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              id="customerreports_search"
              name="customerreports_search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border rounded-lg dark:bg-gray-800 dark:border-gray-700"
              placeholder="Search by customer name, account or check number"
            />
          </div>

          <div className="border rounded-lg dark:border-gray-700 max-h-[420px] overflow-y-auto bg-white dark:bg-gray-900 divide-y dark:divide-gray-800">
            {customersWithStats.length === 0 && (
              <div className="p-4 text-sm text-gray-500 dark:text-gray-400">No customers found.</div>
            )}
            {customersWithStats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCustomerId(String(c.id))}
                className={`w-full text-left p-3 text-sm hover:bg-indigo-50 dark:hover:bg-gray-800 transition flex flex-col gap-1 ${
                  String(selectedCustomerId) === String(c.id)
                    ? 'bg-indigo-50 dark:bg-gray-800 border-l-4 border-indigo-500'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-semibold">
                      {(c.firstName || c.first_name || c.fullName || '?')[0]}
                    </span>
                    <div>
                      <div className="font-semibold text-gray-900 dark:text-gray-100">
                        {c.fullName}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">{c.checkNumber || c.check_number}</div>
                    </div>
                  </div>
                </div>
                <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap gap-2">
                  <span>{c.branchName || c.branch_name}</span>
                  <span>
                    Mandates: {c.totalMandates} / {c.activeMandates}
                  </span>
                </div>
                <div className="text-xs text-gray-700 dark:text-gray-300 flex justify-between">
                  <span>Total paid</span>
                    <span>{Number(c.totalPaid || 0).toLocaleString()}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: detailed view for selected customer */}
        <div className="lg:col-span-2">
          {selectedCustomer ? (
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
                  Customer details
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Mandates and payments for the selected customer.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCustomerId(null)}
              className="text-xs px-3 py-1 rounded-full border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              Clear selection
            </button>
          </div>

          {/* Basic customer info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-gray-700 dark:text-gray-200">
            <div>
              <div className="font-semibold">Customer</div>
              <div>
                {(selectedCustomer.firstName || selectedCustomer.first_name) || ''}{' '}
                {(selectedCustomer.middleName || selectedCustomer.middle_name) || ''}{' '}
                {selectedCustomer.surname}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">{selectedCustomer.checkNumber || selectedCustomer.check_number}</div>
            </div>
            <div>
              <div className="font-semibold">Account & Branch</div>
              <div>{selectedCustomer.accountNumber || selectedCustomer.account_number}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">{selectedCustomer.branchName || selectedCustomer.branch_name}</div>
            </div>
            <div>
              <div className="font-semibold">Contact</div>
              <div>{selectedCustomer.phoneNumber || selectedCustomer.phone_number}</div>
            </div>
          </div>

          {/* Mandates table */}
          <div>
            <h3 className="text-md font-semibold text-gray-800 dark:text-gray-100 mb-3">Mandates</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Installment</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Total Amount</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Frequency</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Period</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {mandatesForCustomer.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2">TZS {Number(m.installmentAmount ?? m.installment_amount ?? 0).toLocaleString()}</td>
                      <td className="px-4 py-2">TZS {Number(m.totalAmount ?? m.total_amount ?? 0).toLocaleString()}</td>
                      <td className="px-4 py-2">
                        {m.frequency}{' '}
                        {(m.frequencyType || m.frequency_type || '').toUpperCase()}
                      </td>
                      <td className="px-4 py-2">
                        {(m.startDate || m.start_date || '').slice(0, 10)} - {(m.endDate || m.end_date || '').slice(0, 10)}
                      </td>
                      <td className="px-4 py-2">{m.status}</td>
                    </tr>
                  ))}
                  {mandatesForCustomer.length === 0 && (
                    <tr>
                      <td className="px-4 py-4 text-center text-xs text-gray-500 dark:text-gray-400" colSpan={5}>
                        No mandates for this customer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payments table */}
          <div>
            <h3 className="text-md font-semibold text-gray-800 dark:text-gray-100 mb-3">Payments</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Amount</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Date</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Status</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Processed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {paymentsForCustomer.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2">TZS {Number(p.amount ?? 0).toLocaleString()}</td>
                      <td className="px-4 py-2">{(p.date || p.payment_date || '').slice(0, 10)}</td>
                      <td className="px-4 py-2">{p.status}</td>
                      <td className="px-4 py-2">{p.processedBy || p.processed_by}</td>
                    </tr>
                  ))}
                  {paymentsForCustomer.length === 0 && (
                    <tr>
                      <td className="px-4 py-4 text-center text-xs text-gray-500 dark:text-gray-400" colSpan={4}>
                        No payments for this customer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 text-sm text-gray-600 dark:text-gray-300">
              Select a customer from the left to view detailed mandates and payments.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
