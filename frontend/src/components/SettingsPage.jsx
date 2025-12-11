import React, { useEffect, useState } from 'react';
import { Sun, Moon, User as UserIcon, Lock, SlidersHorizontal } from 'lucide-react';
import Swal from 'sweetalert2';
import { useApp } from '../context/AppContext';

export function SettingsPage() {
  const { theme, toggleTheme, user } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // Developer / CRDB integration settings
  const [partnerId, setPartnerId] = useState('');
  const [hashingSalt, setHashingSalt] = useState('');
  const [simbankingEp, setSimbankingEp] = useState('');
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [showDeveloper, setShowDeveloper] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();

    if (!currentPassword || !newPassword || !confirmPassword) {
      Swal.fire({
        icon: 'warning',
        title: 'Missing information',
        text: 'Please fill out all password fields.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      Swal.fire({
        icon: 'error',
        title: 'Password mismatch',
        text: 'New password and confirmation do not match.',
      });
      return;
    }

    setLoading(true);
    // Mock API call
    setTimeout(() => {
      setLoading(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Swal.fire({
        icon: 'success',
        title: 'Password changed',
        text: 'Your password has been updated (mock).',
      });
    }, 900);
  };

  // Load current settings from backend
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        setSettingsLoading(true);
        const res = await fetch('http://localhost:8080/api/settings', {
          credentials: 'include',
          // Mark as private-network request for Chrome local network access rules
          targetAddressSpace: 'private',
        });
        if (!res.ok) return;
        const data = await res.json();
        const map = {};
        data.forEach((s) => {
          map[s.key] = s.value;
        });
        setPartnerId(map.CRDB_PARTNER_ID || '');
        setHashingSalt(map.CRDB_HASHING_SALT || '');
        setSimbankingEp(map.SIMBANKING_EP || '');
      } catch (err) {
        // Silent for now; user can still edit manually
      } finally {
        setSettingsLoading(false);
      }
    };

    fetchSettings();
  }, []);

  const handleSaveCrdbSettings = async (e) => {
    e.preventDefault();

    if (!partnerId || !hashingSalt || !simbankingEp) {
      Swal.fire({
        icon: 'warning',
        title: 'Missing information',
        text: 'Please fill PartnerId, HASHING_SALT, and Simbanking endpoint.',
      });
      return;
    }

    try {
      setSettingsLoading(true);
      const res = await fetch('http://localhost:8080/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        targetAddressSpace: 'private',
        body: JSON.stringify([
          { key: 'CRDB_PARTNER_ID', value: partnerId },
          { key: 'CRDB_HASHING_SALT', value: hashingSalt },
          { key: 'SIMBANKING_EP', value: simbankingEp },
        ]),
      });

      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || 'Failed to save settings');
      }

      Swal.fire({
        icon: 'success',
        title: 'Settings saved',
        text: 'CRDB integration settings have been updated.',
      });

      // Clear fields after successful update to encourage reloading from backend summary
      setPartnerId('');
      setHashingSalt('');
      setSimbankingEp('');
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Save failed',
        text: err.message || 'Unable to save settings.',
      });
    } finally {
      setSettingsLoading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Settings</h1>

      {/* Profile summary */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 flex items-start gap-4">
        <div className="w-12 h-12 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xl font-semibold">
          {user?.name?.[0] || 'U'}
        </div>
        <div className="flex-1">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <UserIcon className="w-4 h-4" />
            Profile
          </h2>
          <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">{user?.name || 'Current User'}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="px-3 py-2 rounded-lg bg-gray-800 text-white text-xs flex items-center gap-2"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </section>

      {/* Change password form */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Lock className="w-4 h-4 text-indigo-600" />
          <h2 className="font-semibold text-gray-900 dark:text-gray-100">Change Password</h2>
        </div>
        <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">
          Update your password regularly to keep your profile secure.
        </p>
        <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
          <div>
            <label
              htmlFor="current_password"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              Current Password
            </label>
            <input
              id="current_password"
              name="current_password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
            />
          </div>
          <div>
            <label
              htmlFor="new_password"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              New Password
            </label>
            <input
              id="new_password"
              name="new_password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
            />
          </div>
          <div>
            <label
              htmlFor="confirm_password"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              Confirm New Password
            </label>
            <input
              id="confirm_password"
              name="confirm_password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>

  {/* CRDB config summary tile */}
  <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          CRDB Integration Summary
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          These are the values currently used when generating checksums and calling the Simbanking endpoint.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 bg-gray-50 dark:bg-gray-900">
            <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">PartnerId</p>
            <p className="break-all text-gray-700 dark:text-gray-300">
              {partnerId || <span className="italic text-gray-400">Not set</span>}
            </p>
          </div>
          <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 bg-gray-50 dark:bg-gray-900">
            <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">HASHING_SALT</p>
            <p className="break-all text-gray-700 dark:text-gray-300 line-clamp-3">
              {hashingSalt || <span className="italic text-gray-400">Not set</span>}
            </p>
          </div>
          <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 bg-gray-50 dark:bg-gray-900">
            <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">SIMBANKING_EP</p>
            <p className="break-all text-gray-700 dark:text-gray-300">
              {simbankingEp || <span className="italic text-gray-400">Not set</span>}
            </p>
          </div>
        </div>
      </section>

      {/* Developer / CRDB Integration Settings */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <h2 className="font-semibold text-gray-900 dark:text-gray-100">Developer Settings</h2>
        </div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Configure CRDB integration values used when sending direct debit mandates.
          </p>
          <button
            type="button"
            onClick={() => setShowDeveloper((v) => !v)}
            className="text-xs px-3 py-1 rounded-full border border-indigo-600 text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900"
          >
            {showDeveloper ? 'Hide' : 'Show'} form
          </button>
        </div>

        {showDeveloper && (
        <form onSubmit={handleSaveCrdbSettings} className="space-y-4 max-w-xl">
          <div>
            <label
              htmlFor="crdb_partner_id"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              PartnerId
            </label>
            <input
              id="crdb_partner_id"
              name="crdb_partner_id"
              type="text"
              value={partnerId}
              onChange={(e) => setPartnerId(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
              autoComplete="off"
            />
          </div>
          <div>
            <label
              htmlFor="crdb_hashing_salt"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              HASHING_SALT
            </label>
            <textarea
              id="crdb_hashing_salt"
              name="crdb_hashing_salt"
              rows={3}
              value={hashingSalt}
              onChange={(e) => setHashingSalt(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700 text-xs font-mono"
            />
          </div>
          <div>
            <label
              htmlFor="simbanking_ep"
              className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
            >
              Simbanking Endpoint (SIMBANKING_EP)
            </label>
            <input
              id="simbanking_ep"
              name="simbanking_ep"
              type="text"
              value={simbankingEp}
              onChange={(e) => setSimbankingEp(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700 text-xs font-mono"
              placeholder="http://172.17.158.252:3030"
            />
          </div>
          <button
            type="submit"
            disabled={settingsLoading}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {settingsLoading ? 'Saving...' : 'Save Developer Settings'}
          </button>
        </form>
        )}
      </section>
    </div>
  );
}

