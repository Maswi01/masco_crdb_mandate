import React, { createContext, useContext } from 'react';

export const AppContext = createContext(null);

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppContext.Provider');
  return ctx;
};

export const hasPermission = (user, permission) => {
  if (!user || !user.permissions) return false;
  return user.permissions.includes(permission);
};

export const hasAnyPermission = (user, permissions) => {
  if (!user || !user.permissions) return false;
  return permissions.some(p => user.permissions.includes(p));
};

export const hasAllBranches = (user) => {
  return user?.has_all_branches === true;
};

export const hasAccessToBranch = (user, branchId) => {
  if (!user) return false;
  if (user.has_all_branches) return true;
  return user.branch_ids?.includes(branchId) || false;
};
