import React, { useEffect, useState } from 'react';
import { Users, Mail, Building2, Lock, Unlock, RefreshCw, UserPlus } from 'lucide-react';
import { UserRegistration } from './UserRegistration';
import Swal from 'sweetalert2';
import { fetchUsers, updateUserStatus, resetUserPassword } from '../api';

export function UsersManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const data = await fetchUsers();
        setUsers(data || []);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to load users', err);
        Swal.fire({ icon: 'error', title: 'Failed to load users', text: err.message });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const toggleStatus = async (user) => {
    const newStatus = user.status === 'Active' ? 'Blocked' : 'Active';

    const confirm = await Swal.fire({
      icon: 'question',
      title: `${newStatus === 'Active' ? 'Unblock' : 'Block'} user`,
      text: `Are you sure you want to set ${user.firstName} ${user.lastName} as ${newStatus}?`,
      showCancelButton: true,
      confirmButtonText: 'Yes, continue',
    });

    if (!confirm.isConfirmed) return;
    try {
      await updateUserStatus(user.id, newStatus);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, status: newStatus } : u))
      );
      Swal.fire({
        icon: 'success',
        title: 'Status updated',
        text: `${user.firstName} ${user.lastName} is now ${newStatus}.`,
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Failed to update status', text: err.message });
    }
  };

  const resetPassword = async (user) => {
    const confirm = await Swal.fire({
      icon: 'warning',
      title: 'Reset password',
      text: `Reset password for ${user.email}?`,
      showCancelButton: true,
      confirmButtonText: 'Yes, reset',
    });

    if (!confirm.isConfirmed) return;
    try {
      const res = await resetUserPassword(user.id);
      Swal.fire({
        icon: 'success',
        title: 'Password reset',
        text:
          res?.temporary_password
            ? `Temporary password: ${res.temporary_password}`
            : 'Password has been reset.',
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Failed to reset password', text: err.message });
    }
  };

  const statusBadge = (status) => {
    if (status === 'Active')
      return 'bg-green-100 text-green-700';
    if (status === 'Blocked')
      return 'bg-red-100 text-red-700';
    return 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Users className="w-8 h-8 text-indigo-600" />
          <div>
            <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Users Management</h1>
            <p className="text-gray-600 dark:text-gray-400 text-sm">
              View and manage CRDB Direct Debit users.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowRegistration((v) => !v)}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
        >
          <UserPlus className="w-4 h-4" />
          {showRegistration ? 'Close registration' : 'Register new user'}
        </button>
      </div>

      {showRegistration && (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
          <UserRegistration />
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="bg-gray-50 dark:bg-gray-700">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                User
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                Branch
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                Permissions
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                Status
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                Created
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {loading && (
              <tr>
                <td colSpan={6} className="px-6 py-4 text-center text-sm text-gray-500">
                  Loading users...
                </td>
              </tr>
            )}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-4 text-center text-sm text-gray-500">
                  No users found.
                </td>
              </tr>
            )}
            {!loading &&
              users.map((user) => (
              <tr key={user.id}>
                <td className="px-6 py-4 text-sm">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-gray-900 dark:text-gray-100">
                      {(user.firstName || user.first_name || '').trim()} {(user.lastName || user.last_name || '').trim()}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
                      <Mail className="w-3 h-3" />
                      {user.email}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-4 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-200">
                    <Building2 className="w-3 h-3" />
                    {user.branch || user.branch_name}
                  </span>
                </td>
                <td className="px-6 py-4 text-xs text-gray-700 dark:text-gray-200 max-w-xs">
                  {(user.permissions || []).join(', ')}
                </td>
                <td className="px-6 py-4 text-sm">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${statusBadge(
                      user.status
                    )}`}
                  >
                    {user.status}
                  </span>
                </td>
                <td className="px-6 py-4 text-xs text-gray-600 dark:text-gray-300">
                  <div>{user.createdAt || user.created_at}</div>
                  <div className="text-[11px] text-gray-500">by {user.createdBy || user.created_by}</div>
                </td>
                <td className="px-6 py-4 text-right text-sm">
                  <div className="inline-flex gap-2">
                    <button
                      type="button"
                      onClick={() => toggleStatus(user)}
                      className="px-3 py-1 rounded-lg border text-xs flex items-center gap-1 dark:border-gray-600"
                    >
                      {user.status === 'Active' ? (
                        <>
                          <Lock className="w-3 h-3" /> Block
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3 h-3" /> Unblock
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => resetPassword(user)}
                      className="px-3 py-1 rounded-lg border text-xs flex items-center gap-1 dark:border-gray-600"
                    >
                      <RefreshCw className="w-3 h-3" /> Reset
                    </button>
                  </div>
                </td>
              </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

