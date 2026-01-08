import React, { useEffect, useMemo, useState } from 'react';
import { Users, Phone, Building2, CreditCard, UserPlus, Search } from 'lucide-react';
import { fetchCustomers } from '../api';
import { useApp } from '../context/AppContext';

export function CustomerList() {
  const { setCurrentPage, user, authToken } = useApp();
  const [showRegistration, setShowRegistration] = useState(false);
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await fetchCustomers(authToken);
        if (!mounted) return;
        setCustomers(data || []);
      } catch (err) {
        console.error(err);
        if (mounted) setError('Failed to load customers');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [authToken]);

  const userBranchName = user?.branchName || user?.branch_name || user?.branch;
  const userHasAllBranches = user?.has_all_branches === true;
  const userBranchIds = Array.isArray(user?.branch_ids) ? user.branch_ids : [];

  const visibleCustomers = useMemo(() => {
    if (!customers) return [];
    
    // If user has all branches access, show all customers
    if (userHasAllBranches) return customers;

    // If user has specific branch IDs, filter by those
    if (userBranchIds.length > 0) {
      return customers.filter((c) => {
        const custBranchId = c.branch_id || c.branchId;
        return custBranchId && userBranchIds.includes(custBranchId);
      });
    }

    // Fallback: filter by branch name (for backwards compatibility)
    if (userBranchName) {
      return customers.filter((c) => {
        const branch = c.branchName || c.branch_name || c.branch;
        return branch === userBranchName;
      });
    }

    return customers;
  }, [customers, userHasAllBranches, userBranchIds, userBranchName]);

  const filteredCustomers = useMemo(() => {
    const term = search.toLowerCase();
    if (!term) return visibleCustomers;

    return visibleCustomers.filter((c) => {
      const firstName = c.firstName || c.first_name;
      const middleName = c.middleName || c.middle_name;
      const surname = c.surname;
      const name = [firstName, middleName, surname].filter(Boolean).join(' ').toLowerCase();
      const account = (c.accountNumber || c.account_number || '').toLowerCase();
      const check = (c.checkNumber || c.check_number || '').toLowerCase();
      const phone = (c.phoneNumber || c.phone_number || c.phone || '').toLowerCase();
      return (
        name.includes(term) ||
        account.includes(term) ||
        check.includes(term) ||
        phone.includes(term)
      );
    });
  }, [search, visibleCustomers]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Users className="w-8 h-8 text-indigo-600" />
          <div>
            <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Customers</h1>
            <p className="text-gray-600 dark:text-gray-400 text-sm">List and register mandate customers.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCurrentPage('registerCustomer')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
        >
          <UserPlus className="w-4 h-4" />
          {showRegistration ? 'Hide registration' : 'Register customer'}
        </button>
      </div>

      <div className="flex justify-end">
        <div className="relative w-full md:w-72">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400">
            <Search className="w-4 h-4" />
          </span>
          <input
            id="customerlist_search"
            name="customerlist_search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700"
            placeholder="Search by name, account, check or phone"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
        {loading && (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">Loading customers...</div>
        )}
        {error && !loading && (
          <div className="p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
        )}
        <table className="w-full min-w-[900px]">
          <thead className="bg-gray-50 dark:bg-gray-700">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">S/N</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Customer</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Account</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Branch</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Check Number</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Phone</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {filteredCustomers.map((c, index) => (
              <tr key={c.id}>
                <td className="px-4 py-4 text-sm text-gray-700 dark:text-gray-200">{index + 1}</td>
                <td className="px-6 py-4 text-sm">
                  <div className="font-semibold text-gray-900 dark:text-gray-100">
                    {(c.firstName || c.first_name) && `${c.firstName || c.first_name} `}
                    {(c.middleName || c.middle_name) && `${c.middleName || c.middle_name} `}
                    {c.surname}
                  </div>
                </td>
                <td className="px-6 py-4 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-200">
                    <CreditCard className="w-3 h-3" />
                    {c.accountNumber || c.account_number}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-200">
                    <Building2 className="w-3 h-3" />
                    {c.branchName || c.branch_name || c.branch}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm">{c.checkNumber || c.check_number}</td>
                <td className="px-6 py-4 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-200">
                    <Phone className="w-3 h-3" />
                    {c.phoneNumber || c.phone_number || c.phone}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
