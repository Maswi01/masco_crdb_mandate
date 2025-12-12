import React, { useEffect, useState } from 'react';
import { Activity, Server } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchIpsecStatus, fetchIpsecTunnels } from '../api';

function healthClasses(health) {
  if (health === 'green') return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
  if (health === 'yellow') return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
  if (health === 'red') return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
  return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
}

export function IpsecTunnels() {
  const { user } = useApp();
  const [tunnelGroups, setTunnelGroups] = useState([]);
  const [backendStatus, setBackendStatus] = useState({ output: '', error: '' });
  const [loading, setLoading] = useState(false);

  const canView = !!user?.permissions?.includes('manage_users');

  useEffect(() => {
    if (!canView) return;

    const load = async () => {
      try {
        setLoading(true);
        const [tunnels, raw] = await Promise.all([
          fetchIpsecTunnels().catch((err) => ({ error: err.message })),
          fetchIpsecStatus().catch((err) => ({ error: err.message })),
        ]);

        if (Array.isArray(tunnels) && !tunnels.error) {
          setTunnelGroups(tunnels);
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
        <span className="text-xs text-gray-500 dark:text-gray-400">
          Grouped by service: Masco Finance / Chogo Credit (UAT & LIVE)
        </span>
      </div>

      {tunnelGroups.map((group) => (
        <section key={group.id} className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-600" />
              <h2 className="font-semibold text-gray-900 dark:text-gray-100">{group.name}</h2>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {group.tunnels.length} tunnel{group.tunnels.length === 1 ? '' : 's'}
            </span>
          </div>

          {group.tunnels.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              No tunnels defined for this service yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {group.tunnels.map((tunnel) => (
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
                        {tunnel.ikeVersion} • Tunnel Name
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
                      {tunnel.state}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Gateways</p>
                      <p>Local: {tunnel.localGateway}</p>
                      <p>Remote: {tunnel.remoteGateway}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Subnets</p>
                      <p>Local: {tunnel.localSubnets.join(', ')}</p>
                      <p>Remote: {tunnel.remoteSubnets.join(', ')}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Phase 1</p>
                      <p>{tunnel.phase1}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-gray-100 mb-0.5">Phase 2</p>
                      <p>{tunnel.phase2}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-700 dark:text-gray-300">
                      <span className="font-semibold text-gray-800 dark:text-gray-100">Traffic:</span>
                      <span>{tunnel.trafficOut} ↑</span>
                      <span>{tunnel.trafficIn} ↓</span>
                      <span className="text-gray-500 dark:text-gray-400">Last established: {tunnel.lastEstablished}</span>
                      <span className="text-gray-500 dark:text-gray-400">Uptime: {tunnel.uptime}</span>
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-gray-200 dark:border-gray-700 mt-1">
                    <div className="space-x-2 text-[11px]">
                      <button className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800">
                        Restart
                      </button>
                      <button className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800">
                        View Logs
                      </button>
                      <button className="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800">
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
