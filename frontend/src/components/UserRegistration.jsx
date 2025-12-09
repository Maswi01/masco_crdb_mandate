import React, { useState } from 'react';
import { UserPlus, Mail, Building2, CheckSquare } from 'lucide-react';
import Swal from 'sweetalert2';
import { createUser } from '../api';

const ALL_PERMISSIONS = [
  { key: 'create_customer', label: 'Create Customer' },
  { key: 'request_direct_debit', label: 'Request Direct Debit' },
  { key: 'liquidate', label: 'Liquidate Mandate' },
  { key: 'view_reports', label: 'View Reports' },
  { key: 'user_registration', label: 'User Registration' },
];

export function UserRegistration() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [branchId, setBranchId] = useState('');
  const [permissions, setPermissions] = useState(['create_customer']);
  const [loading, setLoading] = useState(false);

  const togglePermission = (key) => {
    setPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();

  if (!firstName || !lastName || !email || !branchId) {
      Swal.fire({
        icon: 'warning',
        title: 'Missing information',
        text: 'Please fill in all required fields.',
      });
      return;
    }

    if (!email.includes('@')) {
      Swal.fire({
        icon: 'error',
        title: 'Invalid email',
        text: 'Please enter a valid email address.',
      });
      return;
    }

    if (permissions.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Select permissions',
        text: 'Assign at least one permission to the user.',
      });
      return;
    }

    const payload = {
      first_name: firstName,
      last_name: lastName,
      email,
      branch_id: Number(branchId),
      permissions,
    };

    setLoading(true);
    createUser(payload)
      .then(() => {
        Swal.fire({
          icon: 'success',
          title: 'User registered',
          text: 'User has been registered successfully.',
        });
        setFirstName('');
        setLastName('');
        setEmail('');
        setBranchId('');
        setPermissions(['create_customer']);
      })
      .catch((err) => {
        Swal.fire({
          icon: 'error',
          title: 'Failed to create user',
          text: err.message,
        });
      })
      .finally(() => {
        setLoading(false);
      });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <UserPlus className="w-8 h-8 text-indigo-600" />
        <div>
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">User Registration</h1>
          <p className="text-gray-600 dark:text-gray-400 text-sm">
            Create new CRDB Direct Debit users and assign permissions.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="first_name" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              First Name
            </label>
            <input
              id="first_name"
              name="first_name"
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
              required
            />
          </div>
          <div>
            <label htmlFor="last_name" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              Last Name
            </label>
            <input
              id="last_name"
              name="last_name"
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
              required
            />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="user_email" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
              <input
                id="user_email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border rounded-lg dark:bg-gray-700"
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="branch_id" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              Branch
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
              <input
                id="branch_id"
                name="branch_id"
                type="number"
                autoComplete="off"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border rounded-lg dark:bg-gray-700"
                placeholder="Branch ID"
                required
              />
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="perm_create_customer"
            className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2"
          >
            Permissions
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {ALL_PERMISSIONS.map((perm) => (
              <label
                key={perm.key}
                className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer"
              >
                <input
                  type="checkbox"
                  id={`perm_${perm.key}`}
                  name="permissions"
                  value={perm.key}
                  checked={permissions.includes(perm.key)}
                  onChange={() => togglePermission(perm.key)}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <CheckSquare className="w-3 h-3 text-indigo-500" />
                {perm.label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? 'Creating user...' : 'Create user'}
          </button>
        </div>
      </form>
    </div>
  );
}
