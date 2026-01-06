import React, { useEffect, useState } from 'react';
import { Activity, Server, Plus, Eye, EyeOff } from 'lucide-react';
import Swal from 'sweetalert2';
import { useApp } from '../context/AppContext';
import { fetchIpsecStatus, fetchIpsecTunnels, restartIpsec, updateIpsecTunnel, fetchIpsecTunnelLogs } from '../api';

function healthClasses(health) {
  if (health === 'green') return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
  if (health === 'yellow') return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
  if (health === 'red') return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
  return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
}

const TUNNEL_GROUP_OVERRIDES_KEY = 'ipsecTunnelGroupOverrides';

function applyGroupOverrides(groups) {
  try {
    const raw = localStorage.getItem(TUNNEL_GROUP_OVERRIDES_KEY);
    if (!raw) return groups;
    const overrides = JSON.parse(raw);
    if (!overrides || typeof overrides !== 'object') return groups;

    const idToGroup = {};
    const newGroups = groups.map((g) => {
      const clone = { ...g, tunnels: [] };
      idToGroup[g.id] = clone;
      return clone;
    });

    groups.forEach((g) => {
      (g.tunnels || []).forEach((tunnel) => {
        const key = tunnel.id || tunnel.name;
        const targetId = overrides[key] || g.id;
        const targetGroup = idToGroup[targetId] || idToGroup[g.id] || newGroups[0];
        if (targetGroup) {
          targetGroup.tunnels.push(tunnel);
        }
      });
    });

    return newGroups;
  } catch {
    return groups;
  }
}

export function IpsecTunnels() {
  const { user, authToken } = useApp();
  const [tunnelGroups, setTunnelGroups] = useState([]);
  const [backendStatus, setBackendStatus] = useState({ output: '', error: '' });
  const [loading, setLoading] = useState(false);

  const [showNewTunnel, setShowNewTunnel] = useState(false);
  const [newTunnel, setNewTunnel] = useState({
    groupId: '',
    name: '',
    localGateway: '',
    remoteGateway: '',
    localSubnets: '',
    remoteSubnets: '',
    ikeVersion: 'IKEv2',
    encryption: '',
  });

  const [editing, setEditing] = useState(null); // { tunnelKey, groupId, name, localGateway, remoteGateway, localSubnets, remoteSubnets, localId, remoteId, psk, restartAfterSave }
  const [showPsk, setShowPsk] = useState(false);

  const canView = Array.isArray(user?.permissions) && user.permissions.some((p) => p === 'ipsec.view' || p === 'ipsec.manage' || p === 'system.manage');

  useEffect(() => {
    if (!canView) return;

    const load = async () => {
      try {
        setLoading(true);
        const [tunnels, raw] = await Promise.all([
          fetchIpsecTunnels(authToken).catch((err) => ({ error: err.message })),
          fetchIpsecStatus(authToken).catch((err) => ({ error: err.message })),
        ]);

        if (Array.isArray(tunnels) && !tunnels.error) {
          setTunnelGroups(applyGroupOverrides(tunnels));
        }

        if (raw && !raw.error) {
          setBackendStatus({ output: raw.output || raw.Output || '', error: '' });
        } else if (raw && raw.error) {
          setBackendStatus({ output: '', error: raw.error });
        }
      } catch (err) {
        setBackendStatus({ output: '', error: err.message || 'Unable to load ipsec status.' });
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [canView]);

  if (!canView) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-4">IPSec Tunnels</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          You do not have permission to view IPsec tunnel configuration.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Activity className="w-7 h-7 text-indigo-600" />
          <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">IPSec Tunnels</h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-500 dark:text-gray-400 hidden sm:inline">
            Grouped by environment: UAT and LIVE tunnels only
          </span>
          <button
            type="button"
            onClick={() => setShowNewTunnel((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-indigo-600 text-indigo-600 text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-900"
          >
            <Plus className="w-3 h-3" /> {showNewTunnel ? 'Close' : 'New Tunnel'}
          </button>
        </div>
      </div>

        {editing && (
          <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-4 space-y-3 border border-indigo-200 dark:border-indigo-800">
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 text-sm flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-600" />
              Edit Tunnel Configuration
            </h2>
            <p className="text-[11px] text-gray-600 dark:text-gray-400">
              Update environment group, gateways, subnets, IDs and (optionally) the PSK for this tunnel. Changes are
              written to the backend <code className="font-mono">ipsec.conf</code> and <code className="font-mono">ipsec.secrets</code> files. Restart
              IPsec after saving to apply them.
            </p>
            <form
              className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editing.groupId) return;

                const key = editing.tunnelKey;
                try {
                  const raw = localStorage.getItem(TUNNEL_GROUP_OVERRIDES_KEY) || '{}';
                  const overrides = JSON.parse(raw);
                  overrides[key] = editing.groupId;
                  localStorage.setItem(TUNNEL_GROUP_OVERRIDES_KEY, JSON.stringify(overrides));
                } catch {
                  // ignore storage errors
                }

                const localSubnetsArr = editing.localSubnets
                  ? editing.localSubnets.split(',').map((s) => s.trim()).filter(Boolean)
                  : [];
                const remoteSubnetsArr = editing.remoteSubnets
                  ? editing.remoteSubnets.split(',').map((s) => s.trim()).filter(Boolean)
                  : [];

                try {
                  await updateIpsecTunnel({
                    name: editing.name,
                    local_gateway: editing.localGateway || '',
                    remote_gateway: editing.remoteGateway || '',
                    local_subnets: localSubnetsArr,
                    remote_subnets: remoteSubnetsArr,
                    local_id: editing.localId || '',
                    remote_id: editing.remoteId || '',
                    psk: editing.psk || '',
                  }, authToken);

                  if (editing.restartAfterSave) {
                    await restartIpsec(authToken);
                    Swal.fire({
                      icon: 'success',
                      title: 'Tunnel updated & IPsec restarted',
                      text: 'Configuration saved and IPsec service restarted.',
                    });
                  } else {
                    Swal.fire({
                      icon: 'success',
                      title: 'Tunnel updated',
                      text: 'Configuration saved. Restart IPsec to apply changes.',
                    });
                  }

                  const updated = await fetchIpsecTunnels(authToken).catch(() => null);
                  if (Array.isArray(updated) && !updated.error) {
                    setTunnelGroups(applyGroupOverrides(updated));
                  }

                  setEditing(null);
                } catch (err) {
                  Swal.fire({
                    icon: 'error',
                    title: 'Update failed',
                    text: err.message || 'Unable to update tunnel configuration.',
                  });
                }
              }}
            >
              <div className="md:col-span-2">
                <p className="text-[11px] text-gray-700 dark:text-gray-300 mb-1">
                  Tunnel: <span className="font-semibold">{editing.name}</span>
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Environment Group</label>
                <select
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                  value={editing.groupId}
                  onChange={(e) => setEditing((prev) => ({ ...prev, groupId: e.target.value }))}
                >
                  <option value="">Select group</option>
                  {tunnelGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Local Gateway</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                  value={editing.localGateway || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, localGateway: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Remote Gateway</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                  value={editing.remoteGateway || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, remoteGateway: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Local Subnets (comma separated)</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                  value={editing.localSubnets || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, localSubnets: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Remote Subnets (comma separated)</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                  value={editing.remoteSubnets || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, remoteSubnets: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Local ID</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                  value={editing.localId || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, localId: e.target.value }))}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Remote ID</label>
                <input
                  className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                  value={editing.remoteId || ''}
                  onChange={(e) => setEditing((prev) => ({ ...prev, remoteId: e.target.value }))}
                />
              </div>
              <div className="md:col-span-2 flex items-center gap-2 mt-1">
                <input
                  id="restart-after-save"
                  type="checkbox"
                  className="h-3 w-3 text-indigo-600 border-gray-300 rounded"
                  checked={!!editing.restartAfterSave}
                  onChange={(e) => setEditing((prev) => ({ ...prev, restartAfterSave: e.target.checked }))}
                />
                <label htmlFor="restart-after-save" className="text-[11px] text-gray-700 dark:text-gray-300">
                  Restart IPsec after save
                </label>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Pre-Shared Key (PSK)</label>
                <div className="flex items-center gap-2">
                  <input
                    type={showPsk ? 'text' : 'password'}
                    className="flex-1 px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                    placeholder="Leave blank to keep existing secret"
                    value={editing.psk || ''}
                    onChange={(e) => setEditing((prev) => ({ ...prev, psk: e.target.value }))}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPsk((v) => !v)}
                    className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                    aria-label={showPsk ? 'Hide PSK' : 'Show PSK'}
                  >
                    {showPsk ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                </div>
              </div>
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setShowPsk(false);
                  }}
                  className="px-4 py-1.5 rounded-md border border-gray-300 dark:border-gray-600 text-xs font-semibold hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  Save
                </button>
              </div>
            </form>
          </section>
        )}

      {showNewTunnel && (
        <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-4 space-y-3">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 text-sm flex items-center gap-2">
            <Server className="w-4 h-4 text-indigo-600" />
            Create New Tunnel (metadata only)
          </h2>
          <p className="text-[11px] text-gray-600 dark:text-gray-400">
            This defines how the tunnel appears in this dashboard (name, gateways, subnets). It does not apply
            strongSwan configuration automatically.
          </p>
          <form
            className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTunnel.groupId || !newTunnel.name) return;
              setTunnelGroups((prev) =>
                prev.map((g) =>
                  g.id === newTunnel.groupId
                    ? {
                        ...g,
                        tunnels: [
                          ...(g.tunnels || []),
                          {
                            id: `${Date.now()}`,
                            name: newTunnel.name,
                            ikeVersion: newTunnel.ikeVersion,
                            localGateway: newTunnel.localGateway,
                            remoteGateway: newTunnel.remoteGateway,
                            localSubnets: newTunnel.localSubnets
                              ? newTunnel.localSubnets.split(',').map((s) => s.trim())
                              : [],
                            remoteSubnets: newTunnel.remoteSubnets
                              ? newTunnel.remoteSubnets.split(',').map((s) => s.trim())
                              : [],
                            phase1: 'UNKNOWN',
                            phase2: 'UNKNOWN',
                            trafficOut: '0B',
                            trafficIn: '0B',
                            lastEstablished: 'n/a',
                            uptime: 'n/a',
                            health: 'yellow',
                          },
                        ],
                      }
                    : g,
                ),
              );
              setShowNewTunnel(false);
            }}
          >
            <div>
              <label className="block font-medium mb-1">Service Group</label>
              <select
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                value={newTunnel.groupId}
                onChange={(e) => setNewTunnel((t) => ({ ...t, groupId: e.target.value }))}
              >
                <option value="">Select service</option>
                {tunnelGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Tunnel Name</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                value={newTunnel.name}
                onChange={(e) => setNewTunnel((t) => ({ ...t, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Local Gateway</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                value={newTunnel.localGateway}
                onChange={(e) => setNewTunnel((t) => ({ ...t, localGateway: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Remote Gateway</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                value={newTunnel.remoteGateway}
                onChange={(e) => setNewTunnel((t) => ({ ...t, remoteGateway: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Local Subnets (comma separated)</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                value={newTunnel.localSubnets}
                onChange={(e) => setNewTunnel((t) => ({ ...t, localSubnets: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Remote Subnets (comma separated)</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                value={newTunnel.remoteSubnets}
                onChange={(e) => setNewTunnel((t) => ({ ...t, remoteSubnets: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">IKE Version</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900"
                value={newTunnel.ikeVersion}
                onChange={(e) => setNewTunnel((t) => ({ ...t, ikeVersion: e.target.value }))}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Encryption (notes)</label>
              <input
                className="w-full px-2 py-1.5 border rounded-md bg-white dark:bg-gray-900 text-[11px]"
                value={newTunnel.encryption}
                onChange={(e) => setNewTunnel((t) => ({ ...t, encryption: e.target.value }))}
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Add Tunnel
              </button>
            </div>
          </form>
        </section>
      )}

      {tunnelGroups.map((group) => (
        <section key={group.id} className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-600" />
              <h2 className="font-semibold text-gray-900 dark:text-gray-100">{group.name}</h2>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {(group.tunnels?.length ?? 0)} tunnel{(group.tunnels?.length ?? 0) === 1 ? '' : 's'}
            </span>
          </div>

          {!group.tunnels || group.tunnels.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              No tunnels defined for this service yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(group.tunnels || []).map((tunnel) => (
                <article
                  key={tunnel.id}
                  className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 bg-gray-50 dark:bg-gray-900 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-sm">
                        {tunnel.name}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {(tunnel.ikeVersion || tunnel.ike_version) || 'IKE'} • Tunnel Name
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${healthClasses(
                        tunnel.health,
                      )}`}
                    >
                      <span
                        className={`inline-block w-2 h-2 rounded-full ${
                          tunnel.health === 'green'
                            ? 'bg-green-500'
                            : tunnel.health === 'yellow'
                            ? 'bg-yellow-400'
                            : tunnel.health === 'red'
                            ? 'bg-red-500'
                            : 'bg-gray-400'
                        }`}
                      />
                      {tunnel.state || (tunnel.health === 'green' ? 'Connected' : tunnel.health === 'red' ? 'Down' : 'Unknown')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Gateways</p>
                      <p>Local: {tunnel.localGateway || tunnel.local_gateway}</p>
                      <p>Remote: {tunnel.remoteGateway || tunnel.remote_gateway}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Subnets</p>
                      <p>Local: {(tunnel.localSubnets || tunnel.local_subnets || []).join(', ')}</p>
                      <p>Remote: {(tunnel.remoteSubnets || tunnel.remote_subnets || []).join(', ')}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Phase 1</p>
                      <p>{tunnel.phase1 || tunnel.phase1_status}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Phase 2</p>
                      <p>{tunnel.phase2 || tunnel.phase2_status}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                      <span className="font-semibold text-gray-800 dark:text-gray-100">Traffic:</span>
                      <span>{(tunnel.trafficOut || tunnel.bytes_out || '0B')} ↑</span>
                      <span>{(tunnel.trafficIn || tunnel.bytes_in || '0B')} ↓</span>
                      <span className="text-gray-500 dark:text-gray-400">Last established: {tunnel.lastEstablished || tunnel.last_established || 'n/a'}</span>
                      <span className="text-gray-500 dark:text-gray-400">Uptime: {tunnel.uptime}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Config & Secrets</p>
                      <p>
                        Local ID: {tunnel.localId || tunnel.local_id || 'unknown'}
                      </p>
                      <p>
                        Remote Gateway (setting): {tunnel.remoteGateway || tunnel.remote_gateway || 'unknown'}
                      </p>
                    </div>
                    <div>
                      <p>
                        <span className="font-semibold">PSK:</span>{' '}
                        {tunnel.pskPresent || tunnel.psk_present
                          ? '•••••••• (configured)'
                          : 'not set'}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-gray-200 dark:border-gray-700 mt-1">
                    <div className="space-x-2 text-[11px]">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await restartIpsec(authToken);
                            Swal.fire({
                              icon: res.ok ? 'success' : 'warning',
                              title: 'IPsec restart triggered',
                              text: res.output || 'Restart command issued on backend.',
                            });
                          } catch (err) {
                            Swal.fire({
                              icon: 'error',
                              title: 'IPsec restart failed',
                              text: err.message || 'Unable to restart IPsec.',
                            });
                          }
                        }}
                        className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                      >
                        Restart
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await fetchIpsecTunnelLogs(tunnel.name, authToken);
                            const output = res.output || res.Output || '';
                            Swal.fire({
                              icon: res.ok ? 'info' : 'warning',
                              title: `Logs for ${tunnel.name}`,
                              text: output || 'No log lines found for this tunnel.',
                              width: 800,
                            });
                          } catch (err) {
                            Swal.fire({
                              icon: 'error',
                              title: 'Failed to load logs',
                              text: err.message || 'Unable to fetch tunnel logs from backend.',
                            });
                          }
                        }}
                        className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                      >
                        View Logs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tunnelKey = tunnel.id || tunnel.name;
                          const localSubnetsStr = (tunnel.localSubnets || tunnel.local_subnets || []).join(', ');
                          const remoteSubnetsStr = (tunnel.remoteSubnets || tunnel.remote_subnets || []).join(', ');
                          setEditing({
                            tunnelKey,
                            groupId: group.id,
                            name: tunnel.name,
                            localGateway: tunnel.localGateway || tunnel.local_gateway || '',
                            remoteGateway: tunnel.remoteGateway || tunnel.remote_gateway || '',
                            localSubnets: localSubnetsStr,
                            remoteSubnets: remoteSubnetsStr,
                            localId: tunnel.localId || tunnel.local_id || '',
                            remoteId: tunnel.remoteId || tunnel.remote_id || '',
                            psk: tunnel.psk || '',
                            restartAfterSave: false,
                          });
                          try {
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          } catch (e) {
                            // ignore if window is not available
                          }
                        }}
                        className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                      >
                        Edit
                      </button>
                    </div>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400">
                      Health: {tunnel.health.toUpperCase()}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ))}

      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Activity className="w-4 h-4 text-indigo-600" />
          Backend ipsec status (raw)
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          This is the raw output from <code className="font-mono">ipsec status</code> on the backend host, for debugging.
        </p>
        {loading && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Loading ipsec status...</p>
        )}
        {backendStatus.error && (
          <p className="text-xs text-red-500">{backendStatus.error}</p>
        )}
        {backendStatus.output && (
          <pre className="text-xs whitespace-pre-wrap bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 max-h-64 overflow-auto">
            {backendStatus.output}
          </pre>
        )}
      </section>
    </div>
  );
}
