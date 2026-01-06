import React, { useEffect, useState } from 'react';
import { Mail, Building2, ArrowLeft, Shield, Loader2 } from 'lucide-react';
import Swal from 'sweetalert2';
import { createUser, fetchBranches } from '../api';
import { API_BASE_URL } from '../api';
import { useApp } from '../context/AppContext';

export function UserRegistration() {
  const { authToken, setCurrentPage } = useApp();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [roles, setRoles] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        setLoadingOptions(true);
        const data = await fetchBranches(authToken);
        setBranches(data || []);

        const roleRes = await fetch(`${API_BASE_URL}/api/roles`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (roleRes.ok) {
          const roleData = await roleRes.json();
          setRoles(roleData || []);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load options for user registration', err);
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
      .then(async (res) => {
        const newUserId = res?.id;
        if (newUserId && selectedRoles.length > 0) {
          await fetch(`${API_BASE_URL}/api/users/${newUserId}/roles`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ role_ids: selectedRoles }),
          });
        }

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
        setSelectedRoles([]);
        setTimeout(() => setCurrentPage('users'), 1600);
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
        <button
          onClick={() => setCurrentPage('users')}
          className="inline-flex items-center gap-2 px-3 py-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Users
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Register New User</h1>
        <p className="text-gray-600 dark:text-gray-400 text-sm mt-2">
          Create a new user account and assign roles.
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

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">Roles</label>
            {loadingOptions && (
              <div className="inline-flex items-center gap-2 text-xs text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading options...
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {roles.map((role) => (
              <label
                key={role.id}
                className="inline-flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer border border-gray-200 dark:border-gray-700 rounded-lg p-2 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <input
                  type="checkbox"
                  id={`role_${role.id}`}
                  value={role.id}
                  checked={selectedRoles.includes(role.id)}
                  onChange={(e) => {
                    const id = role.id;
                    if (e.target.checked) {
                      setSelectedRoles((prev) => [...prev, id]);
                    } else {
                      setSelectedRoles((prev) => prev.filter((r) => r !== id));
                    }
                  }}
                  className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div className="flex flex-col">
                  <span className="font-medium flex items-center gap-1">
                    <Shield className="w-3 h-3 text-indigo-500" /> {role.name}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{role.description}</span>
                  {role.is_system ? (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">System role</span>
                  ) : null}
                </div>
              </label>
            ))}
            {!loadingOptions && roles.length === 0 && (
              <div className="text-sm text-gray-600 dark:text-gray-300">No roles available.</div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setCurrentPage('users')}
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
