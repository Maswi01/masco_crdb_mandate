import React, { useEffect, useState } from 'react';
import { Users, Phone, Building2, CreditCard, UserPlus, Search } from 'lucide-react';
import { fetchCustomers } from '../api';
import { useApp } from '../context/AppContext';

export function CustomerList() {
  const { setCurrentPage, user, authToken, getViewState, updateViewState } = useApp();
  const [showRegistration, setShowRegistration] = useState(false);
  const viewState = getViewState('customers');
  const { search = '', page = 1, pageSize = 20 } = viewState;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState({ data: [], page: 1, page_size: 20, total: 0, total_pages: 1 });

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await fetchCustomers(authToken, { page, pageSize, search });
        if (!mounted) return;
        // Handle both paginated response (with data/page/total) and legacy array response
        if (result && typeof result === 'object') {
          if (Array.isArray(result)) {
            setResponse({ data: result, page: 1, page_size: result.length, total: result.length, total_pages: 1 });
          } else {
            setResponse(result);
          }
        } else {
          setResponse({ data: [], page: 1, page_size: 20, total: 0, total_pages: 1 });
        }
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
  }, [authToken, page, pageSize, search]);

  const userBranchName = user?.branchName || user?.branch_name || user?.branch;
  const userHasAllBranches = user?.has_all_branches === true;
  const userBranchIds = Array.isArray(user?.branch_ids) ? user.branch_ids : [];

  // Filter visible customers by branch
  const visibleCustomers = response.data.filter((c) => {
    if (userHasAllBranches) return true;
    if (userBranchIds.length > 0) {
      const custBranchId = c.branch_id || c.branchId;
      return custBranchId && userBranchIds.includes(custBranchId);
    }
    if (userBranchName) {
      const branch = c.branchName || c.branch_name || c.branch;
      return branch === userBranchName;
    }
    return true;
  });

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
            onChange={(e) => updateViewState('customers', { search: e.target.value, page: 1 })}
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
            {visibleCustomers.map((c, index) => (
              <tr key={c.id}>
                <td className="px-4 py-4 text-sm text-gray-700 dark:text-gray-200">{(page - 1) * pageSize + index + 1}</td>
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

      <div className="flex items-center justify-between py-4">
        <div className="text-sm text-gray-600 dark:text-gray-400">
          {response.total > 0 ? (
            <>
              Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, response.total)} of {response.total} customers
            </>
          ) : (
            'No customers'
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => updateViewState('customers', { page: page - 1 })}
            className="px-3 py-2 text-sm font-medium border rounded-lg disabled:opacity-50 disabled:cursor-not-allowed dark:border-gray-600"
          >
            Previous
          </button>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Page {page} of {response.total_pages}
          </span>
          <button
            type="button"
            disabled={page >= response.total_pages}
            onClick={() => updateViewState('customers', { page: page + 1 })}
            className="px-3 py-2 text-sm font-medium border rounded-lg disabled:opacity-50 disabled:cursor-not-allowed dark:border-gray-600"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
