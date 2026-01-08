import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import Swal from 'sweetalert2';
import { createCustomer, fetchBranches } from '../api';
import { useApp } from '../context/AppContext';

export function RegisterCustomer() {
  const { setCurrentPage, authToken, user } = useApp();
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

    // Normalize phone numbers to start with 255 instead of 0
    if (name === 'phoneNumber') {
      let normalized = value.replace(/\s+/g, '');

      // If it starts with 0, replace leading 0 with 255
      if (normalized.startsWith('0')) {
        normalized = `255${normalized.slice(1)}`;
      }

      setFormData({ ...formData, [name]: normalized });
      return;
    }

    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async () => {
    if (!formData.firstName || !formData.surname || !formData.checkNumber || !formData.accountNumber || !formData.branchId) {
      Swal.fire({
        icon: 'warning',
        title: 'Missing information',
        text: 'Please fill all required fields.',
      });
      return;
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

    const payload = {
      first_name: formData.firstName,
      middle_name: formData.middleName,
      surname: formData.surname,
      check_number: formData.checkNumber,
      account_number: formData.accountNumber,
      phone_number: phone,
      branch_id: Number(formData.branchId),
    };

    try {
      await createCustomer(payload, authToken);
      Swal.fire({
        icon: 'success',
        title: 'Customer registered',
        text: 'Customer registered successfully!',
      }).then(() => {
        setCurrentPage('customerList');
      });
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Failed to register customer',
        text: err?.message || 'An error occurred while registering the customer.',
      });
    }
  };

  return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <User className="w-8 h-8 text-indigo-600" />
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Register Customer</h1>
        </div>
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              id="firstName"
              type="text"
              name="firstName"
              value={formData.firstName}
              onChange={handleChange}
              placeholder="First Name *"
              className="px-4 py-2 border rounded-lg dark:bg-gray-700"
            />
            <input
              id="middleName"
              type="text"
              name="middleName"
              value={formData.middleName}
              onChange={handleChange}
              placeholder="Middle Name"
              className="px-4 py-2 border rounded-lg dark:bg-gray-700"
            />
            <input
              id="surname"
              type="text"
              name="surname"
              value={formData.surname}
              onChange={handleChange}
              placeholder="Surname *"
              className="px-4 py-2 border rounded-lg dark:bg-gray-700"
            />
          </div>
          <input
            id="checkNumber"
            type="text"
            name="checkNumber"
            value={formData.checkNumber}
            onChange={handleChange}
            placeholder="Check Number *"
            className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
          />
          <input
            id="accountNumber"
            type="text"
            name="accountNumber"
            value={formData.accountNumber}
            onChange={handleChange}
            placeholder="Account Number *"
            className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
          />
          <input
            id="phoneNumber"
            type="text"
            name="phoneNumber"
            value={formData.phoneNumber}
            onChange={handleChange}
            placeholder="Phone Number"
            className="w-full px-4 py-2 border rounded-lg dark:bg-gray-700"
          />
          <select
            id="branchId"
            name="branchId"
            value={formData.branchId}
            onChange={handleChange}
            className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700"
          >
            <option value="" disabled>
              {loadingBranches ? 'Loading branches...' : 'Select Branch *'}
            </option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.branch_name}
              </option>
            ))}
          </select>
          <button
            onClick={handleSubmit}
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-semibold hover:bg-indigo-700"
          >
            Register Customer
          </button>
        </div>
      </div>
    </div>
  );
}
