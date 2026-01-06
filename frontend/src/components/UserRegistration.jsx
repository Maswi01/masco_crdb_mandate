import React, { useEffect, useState } from 'react';
import { UserPlus, Mail, Building2, CheckSquare, Loader2, Shield } from 'lucide-react';
import Swal from 'sweetalert2';
import { createUser, fetchBranches } from '../api';
import { API_BASE_URL } from '../api';
import { useApp } from '../context/AppContext';

export function UserRegistration() {
  const { authToken } = useApp();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [roles, setRoles] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        setLoadingOptions(true);
        const data = await fetchBranches(authToken);
        setBranches(data || []);

        const permRes = await fetch(`${API_BASE_URL}/api/permissions`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (permRes.ok) {
          const permData = await permRes.json();
          const normalized = (permData || []).map((p) => ({
            code: `${p.resource}.${p.action}`,
            name: p.name,
            description: p.description,
            resource: p.resource,
            action: p.action,
          }));
          setAvailablePermissions(normalized);
        }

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

    // Allow either roles or explicit permissions; reject if neither chosen
    if (permissions.length === 0 && selectedRoles.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Select access',
        text: 'Choose at least one role or permission.',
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
    createUser(payload, authToken)
      .then(async (res) => {
        const newUserId = res?.id;

        // If roles selected, assign them after user creation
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
        });
        setFirstName('');
        setLastName('');
        setEmail('');
        setBranchId('');
        setPermissions([]);
        setSelectedRoles([]);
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
              <select
                id="branch_id"
                name="branch_id"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border rounded-lg dark:bg-gray-700"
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
            {roles.length > 0 && (
              <span className="text-[11px] text-gray-500">Assign roles; permissions auto-apply on login</span>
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

        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="perm_create_customer"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200"
            >
              Permissions
            </label>
            {loadingOptions && (
              <div className="inline-flex items-center gap-2 text-xs text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading options...
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {availablePermissions.map((perm) => (
              <label
                key={perm.code}
                className="inline-flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer border border-gray-200 dark:border-gray-700 rounded-lg p-2 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <input
                  type="checkbox"
                  id={`perm_${perm.code}`}
                  name="permissions"
                  value={perm.code}
                  checked={permissions.includes(perm.code)}
                  onChange={() => togglePermission(perm.code)}
                  className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div className="flex flex-col">
                  <span className="font-medium">{perm.name || perm.code}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{perm.description}</span>
                  <span className="text-[11px] text-gray-500">{perm.resource}.{perm.action}</span>
                </div>
              </label>
            ))}
            {!loadingOptions && availablePermissions.length === 0 && (
              <div className="text-sm text-gray-600 dark:text-gray-300">No permissions available.</div>
            )}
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
