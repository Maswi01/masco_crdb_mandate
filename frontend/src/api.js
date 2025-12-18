// Base URL for backend API.
// In production, prefer setting VITE_API_BASE_URL to your real backend URL.
// Fallback is same-origin (""), so requests go to /api/... via nginx.

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

function getAuthToken() {
  return localStorage.getItem('authToken') || '';
}

function withAuth(headers = {}) {
  const token = getAuthToken();
  if (token) {
    return { ...headers, Authorization: `Bearer ${token}` };
  }
  return headers;
}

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
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function createCustomer(payload) {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchBranches() {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function createBranch(payload) {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchMandates() {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function fetchPayments() {
  const res = await fetch(`${API_BASE_URL}/api/payments`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function createMandate(payload) {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function liquidateMandate(payload) {
  const res = await fetch(`${API_BASE_URL}/api/mandates/liquidate`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// Users management APIs
export async function fetchUsers() {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function createUser(payload) {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateUserStatus(id, status) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/status`, {
    method: 'PATCH',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return handleResponse(res);
}

export async function resetUserPassword(id) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/reset-password`, {
    method: 'POST',
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function updateUserPermissions(id, permissions) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/permissions`, {
    method: 'PATCH',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ permissions }),
  });
  return handleResponse(res);
}

export async function changePassword(currentPassword, newPassword, token) {
  const headers = withAuth({ 'Content-Type': 'application/json' });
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
  const res = await fetch(`${API_BASE_URL}/api/system/status`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function fetchServiceStatus() {
  const res = await fetch(`${API_BASE_URL}/api/system/service-status`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function fetchIpsecStatus() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-status`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function restartBackend() {
  const res = await fetch(`${API_BASE_URL}/api/system/backend-restart`, {
    method: 'POST',
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function restartIpsec() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-restart`, {
    method: 'POST',
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function updateIpsecTunnel(payload) {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel/update`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deployBackend() {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-backend`, {
    method: 'POST',
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function deployFrontend() {
  const res = await fetch(`${API_BASE_URL}/api/system/deploy-frontend`, {
    method: 'POST',
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function runTerminalCommand(command) {
  const res = await fetch(`${API_BASE_URL}/api/system/terminal`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ command }),
  });
  return handleResponse(res);
}

export async function fetchIpsecTunnels() {
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnels`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function fetchIpsecTunnelLogs(name) {
  const params = new URLSearchParams({ name });
  const res = await fetch(`${API_BASE_URL}/api/system/ipsec-tunnel-logs?${params.toString()}`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}

export async function fetchCrdbCalls() {
  const res = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {
    headers: withAuth(),
  });
  return handleResponse(res);
}
