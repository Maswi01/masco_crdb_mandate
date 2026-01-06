import React, { useEffect, useState } from 'react';
import { Mail, Building2, ArrowLeft } from 'lucide-react';
import Swal from 'sweetalert2';
import { createUser, fetchBranches } from '../api';
import { useApp } from '../context/AppContext';

export function UserRegistration() {
  const { authToken, setCurrentPage } = useApp();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        setLoadingOptions(true);
        const data = await fetchBranches(authToken);
        setBranches(data || []);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load branches for user registration', err);
      }
      setLoadingOptions(false);
    };
    loadOptions();
  }, [authToken]);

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

    const payload = {
      first_name: firstName,
      last_name: lastName,
      email,
      branch_id: Number(branchId),
    };

    setLoading(true);
    createUser(payload, authToken)
      .then(() => {
        Swal.fire({
          icon: 'success',
          title: 'User registered',
          text: 'User has been registered successfully.',
          timer: 1500,
          showConfirmButton: false,
        });
        setFirstName('');
        setLastName('');
        setEmail('');
        setBranchId('');
        setTimeout(() => setCurrentPage('usersManagement'), 1600);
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
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setCurrentPage('usersManagement')}
          className="inline-flex items-center gap-2 px-3 py-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Users
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Register New User</h1>
        <p className="text-gray-600 dark:text-gray-400 text-sm mt-2">
          Create a new user account. Assign roles after registration.
        </p>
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
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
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
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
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
                className="w-full pl-9 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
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
              <select
                id="branch_id"
                name="branch_id"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                required
              >
                <option value="">Select branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.branch_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setCurrentPage('usersManagement')}
            className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 text-sm font-semibold hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed hover:bg-indigo-700"
          >
            {loading ? 'Creating user...' : 'Create user'}
          </button>
        </div>
      </form>
    </div>
  );
}
