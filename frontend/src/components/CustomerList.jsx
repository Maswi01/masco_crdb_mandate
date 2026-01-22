import React, { useEffect, useState, useMemo } from 'react';
import { Users, Phone, Building2, CreditCard, UserPlus, Search, Edit, Trash2, RefreshCw } from 'lucide-react';
import { fetchCustomers, fetchBranches, fetchAccountDetails } from '../api';
import { useApp } from '../context/AppContext';
import Swal from 'sweetalert2';

export function CustomerList() {
  const { setCurrentPage, user, authToken, getViewState, updateViewState } = useApp();
  const [showRegistration, setShowRegistration] = useState(false);
  const viewState = getViewState('customers');
  const { search = '', page = 1, pageSize = 20, branchFilter = 'all' } = viewState;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState({ data: [], page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [branches, setBranches] = useState([]);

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

  // Load branches for filtering
  useEffect(() => {
    let mounted = true;
    const loadBranches = async () => {
      try {
        const data = await fetchBranches(authToken);
        if (!mounted) return;
        setBranches(data || []);
      } catch (err) {
        console.error('Failed to load branches', err);
      }
    };
    loadBranches();
    return () => {
      mounted = false;
    };
  }, [authToken]);

  const userBranchName = user?.branchName || user?.branch_name || user?.branch;
  const userHasAllBranches = user?.has_all_branches === true;
  const userBranchIds = Array.isArray(user?.branch_ids) ? user.branch_ids : [];

  // Determine allowed branch names based on user's access
  const allowedBranchNames = useMemo(() => {
    if (userHasAllBranches) return null; // null = unrestricted
    if (userBranchIds.length > 0) {
      const idToName = new Map();
      (branches || []).forEach((b) => {
        const name = b.branch_name || b.branchName || b.branch;
        if (name) idToName.set(String(b.id), name.toString());
      });
      const names = userBranchIds
        .map((id) => idToName.get(String(id)))
        .filter(Boolean);
      return new Set(names);
    }
    if (userBranchName) return new Set([userBranchName.toString()]);
    return new Set();
  }, [branches, userHasAllBranches, userBranchIds, userBranchName]);

  // Branch options for dropdown
  const branchOptions = useMemo(() => {
    const names = (branches || [])
      .map((b) => (b.branch_name || b.branchName || b.branch || '').toString())
      .filter(Boolean);
    let all = Array.from(new Set(names)).sort();

    // If restricted, keep only allowed branch names
    if (allowedBranchNames instanceof Set) {
      all = all.filter((b) => allowedBranchNames.has(b));
    }

    return all;
  }, [branches, allowedBranchNames]);

  // Filter visible customers by branch and user access
  const visibleCustomers = useMemo(() => {
    const data = response.data || [];
    return data.filter((c) => {
      const custBranchName = (c.branchName || c.branch_name || c.branch || '').toString();
      
      // Check user access
      if (userHasAllBranches) {
        // User can see all branches; apply UI filter
        return branchFilter === 'all' || custBranchName === branchFilter;
      } else if (userBranchIds.length > 0) {
        // Zonal: only show customers from allowed branches
        const isAllowed = allowedBranchNames === null || (allowedBranchNames instanceof Set && allowedBranchNames.has(custBranchName));
        return isAllowed && (branchFilter === 'all' || custBranchName === branchFilter);
      } else if (userBranchName) {
        // Single branch user
        return custBranchName === userBranchName && (branchFilter === 'all' || branchFilter === userBranchName);
      }
      
      return true;
    });
  }, [response.data, userHasAllBranches, userBranchIds, userBranchName, branchFilter, allowedBranchNames]);

  const handleEdit = (customer) => {
    // Navigate to edit page or show edit modal
    Swal.fire({
      icon: 'info',
      title: 'Edit Customer',
      text: `Edit functionality for ${customer.firstName || customer.first_name} ${customer.surname} coming soon.`,
    });
  };

  const handleDelete = (customer) => {
    Swal.fire({
      icon: 'warning',
      title: 'Delete Customer',
      text: `Delete functionality for ${customer.firstName || customer.first_name} ${customer.surname} coming soon.`,
      confirmButtonText: 'OK',
    });
  };

  const handleFetchStatus = async (customer) => {
    const accountNumber = customer.accountNumber || customer.account_number;
    if (!accountNumber) {
      Swal.fire({ icon: 'error', title: 'Error', text: 'Account number not found.' });
      return;
    }

    try {
      const resp = await fetchAccountDetails(accountNumber, authToken);
      const crdbData = resp.crdb_response || resp;
      
      Swal.fire({
        icon: 'info',
        title: 'Account Status',
        html: `
          <div class="text-left text-sm">
            <p><strong>Account:</strong> ${crdbData.AccountName || 'N/A'}</p>
            <p><strong>Status:</strong> 
              ${crdbData.Dormant === 'true' ? '<span style="color:orange;">Dormant</span>' : ''}
              ${crdbData.Stopped === 'true' ? '<span style="color:red;">Stopped</span>' : ''}
              ${crdbData.Closed === 'true' ? '<span style="color:red;">Closed</span>' : ''}
              ${crdbData.Dormant !== 'true' && crdbData.Stopped !== 'true' && crdbData.Closed !== 'true' ? '<span style="color:green;">Active</span>' : ''}
            </p>
            <p><strong>Currency:</strong> ${crdbData.CurrencyCode || 'N/A'}</p>
            <p><strong>Branch:</strong> ${crdbData.BranchSortCode || 'N/A'}</p>
          </div>
        `,
        confirmButtonText: 'Close',
      });
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Failed to fetch status',
        text: err?.message || 'Could not retrieve current account status.',
      });
    }
  };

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

      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="customerlist_search" className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
            Search
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              id="customerlist_search"
              name="searchCustomers"
              type="text"
              value={search}
              onChange={(e) => updateViewState('customers', { search: e.target.value, page: 1 })}
              autoComplete="off"
              spellCheck="false"
              onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
              className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700"
              placeholder="Search by name, account, check or phone"
            />
          </div>
        </div>
        
        {(userHasAllBranches || userBranchIds.length > 0) && (
          <div className="min-w-[180px]">
            <label htmlFor="customerlist_branch_filter" className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
              Branch
            </label>
            <select
              id="customerlist_branch_filter"
              name="branchFilter"
              value={branchFilter}
              onChange={(e) => updateViewState('customers', { branchFilter: e.target.value, page: 1 })}
              className="w-full px-3 py-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700"
            >
              <option value="all">All branches</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        )}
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
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">Actions</th>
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
                <td className="px-6 py-4 text-sm">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEdit(c)}
                      className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-gray-700 rounded"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(c)}
                      className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-gray-700 rounded"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleFetchStatus(c)}
                      className="p-1 text-green-600 hover:bg-green-50 dark:hover:bg-gray-700 rounded"
                      title="Fetch Current Status"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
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
