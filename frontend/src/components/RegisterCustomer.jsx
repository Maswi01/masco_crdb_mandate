import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import Swal from 'sweetalert2';
import { createCustomer, updateCustomer, fetchBranches, fetchAccountDetails } from '../api';
import { useApp } from '../context/AppContext';

export function RegisterCustomer() {
  const { setCurrentPage, authToken, user, pageParams } = useApp();
  const isEditMode = !!pageParams?.editCustomer;
  
  const [formData, setFormData] = useState({
    firstName: '',
    middleName: '',
    surname: '',
    checkNumber: '',
    accountNumber: '',
    phoneNumber: '',
    branchId: '',
  });

  const [branches, setBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [accountInfo, setAccountInfo] = useState(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState('');

  // Initialize form with edit data if in edit mode
  useEffect(() => {
    if (isEditMode && pageParams?.editCustomer) {
      const customer = pageParams.editCustomer;
      setFormData({
        firstName: customer.firstName || customer.first_name || '',
        middleName: customer.middleName || customer.middle_name || '',
        surname: customer.surname || '',
        checkNumber: customer.checkNumber || customer.check_number || '',
        accountNumber: customer.accountNumber || customer.account_number || '',
        phoneNumber: customer.phoneNumber || customer.phone_number || customer.phone || '',
        branchId: customer.branchId || customer.branch_id || '',
      });
      // In edit mode, assume account info is already valid
      setAccountInfo({ AccountName: `${customer.firstName || customer.first_name} ${customer.surname}` });
    }
  }, [isEditMode, pageParams]);

  useEffect(() => {
    const load = async () => {
      try {
        setLoadingBranches(true);
        const data = await fetchBranches(authToken);
        const all = data || [];
        // Role-based branch visibility
        const hasAll = user?.has_all_branches === true;
        const allowed = Array.isArray(user?.branch_ids) ? user.branch_ids : [];
        let filtered = all;
        
        if (hasAll) {
          // HQ users see all branches
          filtered = all;
        } else if (allowed.length > 0) {
          // Zonal sees only assigned branches
          filtered = all.filter((b) => allowed.includes(b.id));
        } else if (user?.branchId) {
          // Staff/Branch Manager sees only their single branch
          filtered = all.filter((b) => b.id === user.branchId);
        }
        setBranches(filtered);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load branches', err);
        Swal.fire({ icon: 'error', title: 'Failed to load branches', text: err.message });
      } finally {
        setLoadingBranches(false);
      }
    };
    load();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;

    // In edit mode, only allow changes to specific fields
    if (isEditMode && !['checkNumber', 'phoneNumber', 'branchId'].includes(name)) {
      return;
    }

    // Normalize phone numbers to start with 255 instead of 0
    if (name === 'phoneNumber') {
      // Only allow digits (0-9)
      let normalized = value.replace(/\D/g, '');
      const previousValue = formData.phoneNumber || '';

      // Only add 255 prefix if user is typing, not deleting
      if (normalized.length > previousValue.replace(/\D/g, '').length) {
        // User is typing/adding digits
        if (!normalized.startsWith('255')) {
          // If it starts with 0, replace with 255
          if (normalized.startsWith('0')) {
            normalized = `255${normalized.slice(1)}`;
          } else if (normalized.length > 0) {
            // Any other digit, prepend 255
            normalized = `255${normalized}`;
          } else {
            // Empty, start with 255
            normalized = '255';
          }
        }
      }
      // If user is deleting, keep the number as-is

      setFormData({ ...formData, [name]: normalized });
      return;
    }

    // If account number changes, clear fetched info to prevent mismatch (only in create mode)
    if (name === 'accountNumber' && !isEditMode) {
      setAccountInfo(null);
      setAccountError('');
      setFormData({
        ...formData,
        accountNumber: value,
        firstName: '',
        middleName: '',
        surname: '',
      });
      return;
    }

    setFormData({ ...formData, [name]: value });
  };

  const splitName = (fullName) => {
    const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return { first: '', middle: '', surname: '' };
    if (parts.length === 1) return { first: parts[0], middle: '', surname: '' };
    if (parts.length === 2) return { first: parts[0], middle: '', surname: parts[1] };
    return { first: parts[0], middle: parts.slice(1, -1).join(' '), surname: parts[parts.length - 1] };
  };

  const handleFetchAccount = async () => {
    const acct = formData.accountNumber.trim();
    if (!acct) {
      Swal.fire({ icon: 'warning', title: 'Account number required', text: 'Enter account number then fetch details.' });
      return;
    }

    setAccountLoading(true);
    setAccountError('');
    try {
      const resp = await fetchAccountDetails(acct, authToken);
      // Extract the crdb_response from the API response
      const crdbData = resp.crdb_response || resp;
      
      // Allow joint accounts, just capture the status
      setAccountInfo(crdbData);
      const parts = splitName(crdbData.AccountName);
      setFormData((prev) => ({
        ...prev,
        firstName: parts.first,
        middleName: parts.middle,
        surname: parts.surname,
      }));
      
      // Show info if it's a joint account
      if (crdbData.JointAccount === 'true') {
        Swal.fire({
          icon: 'info',
          title: 'Joint Account Detected',
          text: 'This is a joint account. It will be registered with a "Joint" status indicator.',
          confirmButtonText: 'Understood',
        });
      }
    } catch (err) {
      setAccountInfo(null);
      setAccountError(err?.message || 'Failed to fetch account details');
      Swal.fire({ icon: 'error', title: 'Account lookup failed', text: err?.message || 'Could not fetch account details.' });
    } finally {
      setAccountLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!accountInfo && !isEditMode) {
      Swal.fire({ icon: 'warning', title: 'Fetch account details first', text: 'Use Fetch Details to populate name from CRDB.' });
      return;
    }

    if (!isEditMode && accountInfo?.AccountId && accountInfo.AccountId !== formData.accountNumber) {
      Swal.fire({ icon: 'warning', title: 'Account number changed', text: 'Please refetch details for the new account number before submitting.' });
      return;
    }

    if (!isEditMode && (accountInfo?.Stopped === 'true' || accountInfo?.Closed === 'true' || accountInfo?.Dormant === 'true')) {
      Swal.fire({ icon: 'error', title: 'Account not eligible', text: 'Registration blocked because the account is stopped, closed, or dormant.' });
      return;
    }

    // In edit mode, only require checkNumber, phoneNumber, and branchId
    if (isEditMode) {
      if (!formData.checkNumber || !formData.branchId) {
        Swal.fire({
          icon: 'warning',
          title: 'Missing information',
          text: 'Please fill all required fields (Check Number, Branch).',
        });
        return;
      }
    } else {
      // In create mode, require all fields
      if (!formData.firstName || !formData.surname || !formData.checkNumber || !formData.accountNumber || !formData.branchId) {
        Swal.fire({
          icon: 'warning',
          title: 'Missing information',
          text: 'Please fill all required fields.',
        });
        return;
      }
    }

    // Ensure phone number is normalized to start with 255 and has 9 digits after 255
    let phone = (formData.phoneNumber || '').replace(/\s+/g, '');

    // If it starts with 0, replace leading 0 with 255
    if (phone.startsWith('0')) {
      phone = `255${phone.slice(1)}`;
    }

    // Strip any existing 255 prefix for validation, then reapply
    let rest = phone.startsWith('255') ? phone.slice(3) : phone;
    rest = rest.replace(/\D/g, '');

    if (rest.length !== 9) {
      Swal.fire({
        icon: 'warning',
        title: 'Invalid phone number',
        text: 'Phone number must have exactly 9 digits after 255.',
      });
      return;
    }

    phone = `255${rest}`;

    try {
      if (isEditMode) {
        // Update only editable fields
        const payload = {
          check_number: formData.checkNumber,
          phone_number: phone,
          branch_id: Number(formData.branchId),
        };
        
        const editCustomer = pageParams.editCustomer;
        const customerId = editCustomer.id;
        
        await updateCustomer(customerId, payload, authToken);
        
        Swal.fire({
          icon: 'success',
          title: 'Customer updated',
          text: 'Customer details updated successfully!',
        }).then(() => {
          setCurrentPage('customerList');
        });
      } else {
        // Create new customer
        const payload = {
          first_name: formData.firstName,
          middle_name: formData.middleName,
          surname: formData.surname,
          check_number: formData.checkNumber,
          account_number: formData.accountNumber,
          phone_number: phone,
          branch_id: Number(formData.branchId),
        };

        await createCustomer(payload, authToken);
        Swal.fire({
          icon: 'success',
          title: 'Customer registered',
          text: 'Customer registered successfully!',
        }).then(() => {
          setCurrentPage('customerList');
        });
      }
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: isEditMode ? 'Failed to update customer' : 'Failed to register customer',
        text: err?.message || `An error occurred while ${isEditMode ? 'updating' : 'registering'} the customer.`,
      });
    }
  };

  return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <User className="w-8 h-8 text-indigo-600" />
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">
            {isEditMode ? 'Edit Customer' : 'Register Customer'}
          </h1>
        </div>
        <div className="space-y-4">
          {!isEditMode && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="firstName" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">First Name *</label>
                  <input
                    id="firstName"
                    type="text"
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleChange}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
                  />
                </div>
                <div>
                  <label htmlFor="middleName" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Middle Name</label>
                  <input
                    id="middleName"
                    type="text"
                    name="middleName"
                    value={formData.middleName}
                    onChange={handleChange}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="surname" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Surname *</label>
                  <input
                    id="surname"
                    type="text"
                    name="surname"
                    value={formData.surname}
                    onChange={handleChange}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-4">
                  <label htmlFor="checkNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Check Number *</label>
                  <input
                    id="checkNumber"
                    type="text"
                    name="checkNumber"
                    value={formData.checkNumber}
                    onChange={handleChange}
                    autoComplete="off"
                    spellCheck="false"
                    data-lpignore="true"
                    data-form-type="other"
                    onInput={(e) => e.target.setAttribute('autocomplete', 'off')}
                    onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                    className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
                  />
                </div>
                <div className="md:col-span-5">
                  <label htmlFor="accountNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Account Number *</label>
                  <input
                    id="accountNumber"
                    type="text"
                    name="accountNumber"
                    value={formData.accountNumber}
                    onChange={handleChange}
                    autoComplete="off"
                    spellCheck="false"
                    data-lpignore="true"
                    data-form-type="other"
                    onInput={(e) => e.target.setAttribute('autocomplete', 'off')}
                    onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                    className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
                  />
                </div>
                <div className="md:col-span-3 flex items-end">
                  <button
                    onClick={handleFetchAccount}
                    disabled={accountLoading}
                    className="w-full px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {accountLoading ? 'Fetching...' : 'Fetch Details'}
                  </button>
                </div>
              </div>
              {(accountInfo || accountError) && (
                <div className="flex flex-wrap gap-2.5 items-center">
                  {accountInfo && (
                    <>
                      <span className="px-2.5 py-1 rounded bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 text-xs">Account found</span>
                      {accountInfo.Stopped === 'true' && (
                        <span className="px-2.5 py-1 rounded bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 text-xs">Stopped</span>
                      )}
                      {accountInfo.Closed === 'true' && (
                        <span className="px-2.5 py-1 rounded bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 text-xs">Closed</span>
                      )}
                      {accountInfo.Dormant === 'true' && accountInfo.Stopped !== 'true' && accountInfo.Closed !== 'true' && (
                        <span className="px-2.5 py-1 rounded bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200 text-xs">Dormant</span>
                      )}
                    </>
                  )}
                  {accountError && (
                    <span className="text-xs text-red-600">{accountError}</span>
                  )}
                  {!accountInfo && !accountError && formData.accountNumber && (
                    <span className="text-xs text-gray-500">Changing account number clears fetched details. Fetch again to continue.</span>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="accountDescription" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Account Description</label>
                  <input
                    id="accountDescription"
                    type="text"
                    value={accountInfo?.AccountDescription || ''}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="openDate" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Open Date</label>
                  <input
                    id="openDate"
                    type="text"
                    value={accountInfo?.OpenDate || ''}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="phoneNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Phone Number</label>
                  <input
                    id="phoneNumber"
                    type="tel"
                    name="phoneNumber"
                    inputMode="numeric"
                    readOnly
                    value={formData.phoneNumber}
                    onChange={handleChange}
                    autoComplete="new-password"
                    spellCheck="false"
                    data-lpignore="true"
                    data-form-type="other"
                    onFocus={(e) => {
                      e.target.removeAttribute('readonly');
                      e.target.setAttribute('autocomplete', 'new-password');
                    }}
                    onBlur={(e) => { if (!e.target.value) e.target.setAttribute('readonly', 'readonly'); }}
                    onInput={(e) => {
                      e.target.setAttribute('autocomplete', 'new-password');
                      e.target.setAttribute('data-lpignore', 'true');
                    }}
                    className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
                  />
                </div>
                <div>
                  <label htmlFor="branchId" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Branch *</label>
                  <select
                    id="branchId"
                    name="branchId"
                    value={formData.branchId}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
                  >
                    <option value="" disabled>
                      {loadingBranches ? 'Loading...' : 'Select Branch *'}
                    </option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branch_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}
          
          {isEditMode && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="firstName" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">First Name</label>
                  <input
                    id="firstName"
                    type="text"
                    name="firstName"
                    value={formData.firstName}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="middleName" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Middle Name</label>
                  <input
                    id="middleName"
                    type="text"
                    name="middleName"
                    value={formData.middleName}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="surname" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Surname</label>
                  <input
                    id="surname"
                    type="text"
                    name="surname"
                    value={formData.surname}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="accountNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Account Number</label>
                  <input
                    id="accountNumber"
                    type="text"
                    name="accountNumber"
                    value={formData.accountNumber}
                    readOnly
                    className="w-full px-4 py-2 border rounded-lg bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="checkNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Check Number *</label>
                  <input
                    id="checkNumber"
                    type="text"
                    name="checkNumber"
                    value={formData.checkNumber}
                    onChange={handleChange}
                    autoComplete="off"
                    spellCheck="false"
                    data-lpignore="true"
                    data-form-type="other"
                    onInput={(e) => e.target.setAttribute('autocomplete', 'off')}
                    onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                    className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
                  />
                </div>
                <div>
                  <label htmlFor="phoneNumber" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Phone Number</label>
                  <input
                    id="phoneNumber"
                    type="tel"
                    name="phoneNumber"
                    inputMode="numeric"
                    value={formData.phoneNumber}
                    onChange={handleChange}
                    autoComplete="new-password"
                    spellCheck="false"
                    data-lpignore="true"
                    data-form-type="other"
                    onInput={(e) => {
                      e.target.setAttribute('autocomplete', 'new-password');
                      e.target.setAttribute('data-lpignore', 'true');
                    }}
                    className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="branchId" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Branch *</label>
                  <select
                    id="branchId"
                    name="branchId"
                    value={formData.branchId}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
                  >
                    <option value="" disabled>
                      {loadingBranches ? 'Loading...' : 'Select Branch *'}
                    </option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branch_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}
          
          <div className="flex justify-center">
            <button
              onClick={handleSubmit}
              className="bg-indigo-600 text-white py-2 px-6 rounded-lg font-semibold hover:bg-indigo-700"
            >
              {isEditMode ? 'Update Customer' : 'Register Customer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
