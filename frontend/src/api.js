// Base URL for backend API.
// In production, prefer setting VITE_API_BASE_URL to your real backend URL.
// Fallback is same-origin (""), so requests go to /api/... via nginx.

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

function getAuthHeaders(authToken) {
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  return headers;
}

async function handleResponse(response) {
  if (!response.ok) {
    // Auto-logout on 401 so UI returns to login screen
    if (response.status === 401) {
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
      localStorage.removeItem('currentPage');
      window.location.href = '/';
      throw new Error('Session expired. Please login again.');
    }
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return null;
}

export async function apiLogin(email, password) {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse(res);
}

export async function fetchCustomers(authToken, { page, pageSize, search } = {}) {
  const params = new URLSearchParams();
  if (page) params.append('page', page);
  if (pageSize) params.append('page_size', pageSize);
  if (search) params.append('search', search);
  const url = `${API_BASE_URL}/api/customers${params.toString() ? '?' + params.toString() : ''}`;
  const res = await fetch(url, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function createCustomer(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateCustomer(customerId, payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/customers/${customerId}`, {
    method: 'PUT',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchAccountDetails(accountNumber, authToken) {
  const encoded = encodeURIComponent(accountNumber);
  const res = await fetch(`${API_BASE_URL}/api/crdb/account-details/${encoded}`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchBranches(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function createBranch(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchMandates(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchPayments(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/payments`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function createMandate(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function liquidateMandate(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/mandates/liquidate`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// Users management APIs
export async function fetchUsers(authToken, { page, pageSize, search } = {}) {
  const params = new URLSearchParams();
  if (page) params.append('page', page);
  if (pageSize) params.append('page_size', pageSize);
  if (search) params.append('search', search);
  const url = `${API_BASE_URL}/api/users${params.toString() ? '?' + params.toString() : ''}`;
  const res = await fetch(url, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function createUser(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateUser(id, payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateUserStatus(id, status, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/status`, {
    method: 'PATCH',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify({ status }),
  });
  return handleResponse(res);
}

export async function resetUserPassword(id, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/reset-password`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function updateUserPermissions(id, permissions, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/permissions`, {
    method: 'PATCH',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify({ permissions }),
  });
  return handleResponse(res);
}

export async function changePassword(currentPassword, newPassword, token) {
  const res = await fetch(`${API_BASE_URL}/api/auth/change-password`, {
    method: 'POST',
    headers: getAuthHeaders(token),
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  return handleResponse(res);
}

export async function fetchSystemStatus(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/status`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchServiceStatus(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/service-status`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchIpsecStatus(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-status`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function restartBackend(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/backend-restart`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function restartIpsec(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-restart`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function updateIpsecTunnel(payload, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel/update`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deployBackend(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-backend`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function deployFrontend(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-frontend`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function runTerminalCommand(command, authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/terminal`, {
    method: 'POST',
    headers: getAuthHeaders(authToken),
    body: JSON.stringify({ command }),
  });
  return handleResponse(res);
}

export async function fetchIpsecTunnels(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnels`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchIpsecTunnelLogs(name, authToken) {
  const params = new URLSearchParams({ name });
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel-logs?${params.toString()}`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchCrdbCalls(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}

export async function fetchRecentCrdbCallbacks(authToken) {
  const res = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {
    headers: getAuthHeaders(authToken),
  });
  return handleResponse(res);
}
