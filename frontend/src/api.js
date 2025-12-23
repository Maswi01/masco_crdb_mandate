// Base URL for backend API.
// In production, prefer setting VITE_API_BASE_URL to your real backend URL.
// Fallback is same-origin (""), so requests go to /api/... via nginx.

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

async function handleResponse(response) {
  if (!response.ok) {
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

export async function fetchCustomers() {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {});
  return handleResponse(res);
}

export async function createCustomer(payload) {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchBranches() {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {});
  return handleResponse(res);
}

export async function createBranch(payload) {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchMandates() {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {});
  return handleResponse(res);
}

export async function fetchPayments() {
  const res = await fetch(`${API_BASE_URL}/api/payments`, {});
  return handleResponse(res);
}

export async function createMandate(payload, authToken) {
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function liquidateMandate(payload) {
  // Accept optional authToken as second argument
  let authToken = arguments[1];
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
  const res = await fetch(`${API_BASE_URL}/api/mandates/liquidate`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// Users management APIs
export async function fetchUsers() {
  const res = await fetch(`${API_BASE_URL}/api/users`, {});
  return handleResponse(res);
}

export async function createUser(payload) {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateUserStatus(id, status) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handleResponse(res);
}

export async function resetUserPassword(id) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/reset-password`, {
    method: 'POST',
    headers: {},
  });
  return handleResponse(res);
}

export async function updateUserPermissions(id, permissions) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/permissions`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ permissions }),
  });
  return handleResponse(res);
}

export async function changePassword(currentPassword, newPassword, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE_URL}/api/auth/change-password`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  return handleResponse(res);
}

export async function fetchSystemStatus() {
  const res = await fetch(`${API_BASE_URL}/api/system/status`, {});
  return handleResponse(res);
}

export async function fetchServiceStatus() {
  const res = await fetch(`${API_BASE_URL}/api/system/service-status`, {});
  return handleResponse(res);
}

export async function fetchIpsecStatus() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-status`, {});
  return handleResponse(res);
}

export async function restartBackend() {
  const res = await fetch(`${API_BASE_URL}/api/system/backend-restart`, {
    method: 'POST',
    headers: {},
  });
  return handleResponse(res);
}

export async function restartIpsec() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-restart`, {
    method: 'POST',
    headers: {},
  });
  return handleResponse(res);
}

export async function updateIpsecTunnel(payload) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deployBackend() {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-backend`, {
    method: 'POST',
    headers: {},
  });
  return handleResponse(res);
}

export async function deployFrontend() {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-frontend`, {
    method: 'POST',
    headers: {},
  });
  return handleResponse(res);
}

export async function runTerminalCommand(command) {
  const res = await fetch(`${API_BASE_URL}/api/system/terminal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command }),
  });
  return handleResponse(res);
}

export async function fetchIpsecTunnels() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnels`, {});
  return handleResponse(res);
}

export async function fetchIpsecTunnelLogs(name) {
  const params = new URLSearchParams({ name });
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel-logs?${params.toString()}`, {});
  return handleResponse(res);
}

export async function fetchCrdbCalls() {
  const res = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {});
  return handleResponse(res);
}

export async function fetchRecentCrdbCallbacks() {
  const res = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {});
  return handleResponse(res);
}
