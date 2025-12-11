export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';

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
    // Mark as local/private network access for upcoming Chrome restrictions
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function fetchCustomers() {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function createCustomer(payload) {
  const res = await fetch(`${API_BASE_URL}/api/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function fetchBranches() {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function createBranch(payload) {
  const res = await fetch(`${API_BASE_URL}/api/branches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function fetchMandates() {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function fetchPayments() {
  const res = await fetch(`${API_BASE_URL}/api/payments`, {
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function createMandate(payload) {
  const res = await fetch(`${API_BASE_URL}/api/mandates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function liquidateMandate(payload) {
  const res = await fetch(`${API_BASE_URL}/api/mandates/liquidate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

// Users management APIs
export async function fetchUsers() {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function createUser(payload) {
  const res = await fetch(`${API_BASE_URL}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function updateUserStatus(id, status) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}

export async function resetUserPassword(id) {
  const res = await fetch(`${API_BASE_URL}/api/users/${id}/reset-password`, {
    method: 'POST',
    targetAddressSpace: 'private',
  });
  return handleResponse(res);
}
