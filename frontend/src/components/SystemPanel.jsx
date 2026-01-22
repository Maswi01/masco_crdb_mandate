import React, { useEffect, useState } from 'react';
import { Activity, Server, SlidersHorizontal } from 'lucide-react';
import Swal from 'sweetalert2';
import { useApp } from '../context/AppContext';
import { API_BASE_URL, fetchSystemStatus, fetchServiceStatus, fetchIpsecStatus, restartBackend, restartIpsec, deployBackend, deployFrontend, fetchCrdbCalls } from '../api';

export function SystemPanel() {
  const { user, authToken, setAuthToken } = useApp();

  const [partnerId, setPartnerId] = useState('');
  const [hashingSalt, setHashingSalt] = useState('');
  const [simbankingEp, setSimbankingEp] = useState('');
  const [accountDetailsEp, setAccountDetailsEp] = useState('');
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [bearerToken, setBearerToken] = useState(authToken || '');
  const [showDeveloper, setShowDeveloper] = useState(false);

  const [systemStatus, setSystemStatus] = useState(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState('');

  const [serviceStatus, setServiceStatus] = useState(null);
  const [serviceError, setServiceError] = useState('');
  const [ipsecStatus, setIpsecStatus] = useState(null);
  const [ipsecError, setIpsecError] = useState('');

  const [crdbOutbound, setCrdbOutbound] = useState([]);
  const [crdbCallbacks, setCrdbCallbacks] = useState([]);
  const [crdbError, setCrdbError] = useState('');
  const [crdbLoading, setCrdbLoading] = useState(false);

  const [accountLookupInput, setAccountLookupInput] = useState('');
  const [accountLookupResult, setAccountLookupResult] = useState(null);
  const [accountLookupLoading, setAccountLookupLoading] = useState(false);
  const [accountLookupError, setAccountLookupError] = useState('');

  const [opsLogs, setOpsLogs] = useState([]);

  const canManageDeveloperSettings = Array.isArray(user?.permissions) && user.permissions.some((p) => p === 'system.read' || p === 'settings.read');

  // Load current CRDB settings from backend
  useEffect(() => {
    if (!canManageDeveloperSettings) return;

    const fetchSettings = async () => {
      try {
        setSettingsLoading(true);
        const res = await fetch(`${API_BASE_URL}/api/settings`, {
          headers: { 'Authorization': `Bearer ${authToken}` },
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
        setAccountDetailsEp(map.CRDB_ACCOUNT_DETAILS_EP || '');
      } catch (err) {
        // Silent for now; user can still edit manually
      } finally {
        setSettingsLoading(false);
      }
    };

    fetchSettings();
  }, [canManageDeveloperSettings]);

  useEffect(() => {
    if (!canManageDeveloperSettings) return;

    const loadStatus = async () => {
      try {
        setSystemLoading(true);
        setSystemError('');
        const data = await fetchSystemStatus(authToken);
        setSystemStatus(data);
      } catch (err) {
        setSystemError(err.message || 'Unable to load backend status');
      } finally {
        setSystemLoading(false);
      }
    };

    loadStatus();
  }, [canManageDeveloperSettings]);

  useEffect(() => {
    if (!canManageDeveloperSettings) return;

    const loadDetailStatus = async () => {
      try {
        setCrdbLoading(true);
        const [svc, ipsec, crdb] = await Promise.all([
          fetchServiceStatus(authToken).catch((err) => ({ error: err.message })),
          fetchIpsecStatus(authToken).catch((err) => ({ error: err.message })),
          fetchCrdbCalls(authToken).catch((err) => ({ error: err.message })),
        ]);

        if (svc && !svc.error) {
          setServiceStatus(svc);
          setServiceError('');
        } else if (svc && svc.error) {
          setServiceError(svc.error);
        }

        if (ipsec && !ipsec.error) {
          setIpsecStatus(ipsec);
          setIpsecError('');
        } else if (ipsec && ipsec.error) {
          setIpsecError(ipsec.error);
        }

        // Debug log for crdb and its shape
        // eslint-disable-next-line no-console
        console.log('fetchCrdbCalls() result:', crdb);
        if (crdb && typeof crdb === 'object' && !crdb.error) {
          setCrdbOutbound(Array.isArray(crdb.outbound) ? crdb.outbound : []);
          setCrdbCallbacks(Array.isArray(crdb.callbacks) ? crdb.callbacks : []);
          setCrdbError('');
        } else if (crdb && crdb.error) {
          setCrdbError(crdb.error);
          setCrdbOutbound([]);
          setCrdbCallbacks([]);
        } else {
          setCrdbOutbound([]);
          setCrdbCallbacks([]);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Error loading CRDB status:', err);
      } finally {
        setCrdbLoading(false);
      }
    };

    loadDetailStatus();
  }, [canManageDeveloperSettings]);

  const handleSaveCrdbSettings = async (e) => {
    e.preventDefault();

    if (!partnerId || !hashingSalt || !simbankingEp || !accountDetailsEp) {
      Swal.fire({
        icon: 'warning',
        title: 'Missing information',
        text: 'Please fill PartnerId, HASHING_SALT, Simbanking endpoint, and Account Details endpoint.',
      });
      return;
    }

    setAuthToken(bearerToken);

    try {
      setSettingsLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([
          { key: 'CRDB_PARTNER_ID', value: partnerId },
          { key: 'CRDB_HASHING_SALT', value: hashingSalt },
          { key: 'SIMBANKING_EP', value: simbankingEp },
          { key: 'CRDB_ACCOUNT_DETAILS_EP', value: accountDetailsEp },
        ]),
      });

      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || 'Failed to save settings');
      }

      Swal.fire({
        icon: 'success',
        title: 'Settings saved',
        text: 'Integration settings have been updated.',
      });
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

  const handleRestartBackend = async () => {
    try {
      const res = await restartBackend(authToken);
      Swal.fire({
        icon: res.ok ? 'success' : 'warning',
        title: 'Backend restart triggered',
        text: 'Restart command issued. See System Command Output for details.',
      });
      // Refresh status after restart
      const data = await fetchSystemStatus(authToken);
      setSystemStatus(data);
      const svc = await fetchServiceStatus(authToken);
      setServiceStatus(svc);
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Backend restart',
          ok: res.ok,
          output: res.output || '',
          error: res.error || '',
        },
      ]);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Backend restart failed',
        text: err.message || 'Unable to restart backend.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Backend restart',
          ok: false,
          output: '',
          error: err.message || 'Unable to restart backend.',
        },
      ]);
    }
  };

  const handleRestartIpsec = async () => {
    try {
      const res = await restartIpsec(authToken);
      Swal.fire({
        icon: res.ok ? 'success' : 'warning',
        title: 'IPsec restart triggered',
        text: 'Restart command issued. See System Command Output for details.',
      });
      const ipsec = await fetchIpsecStatus(authToken);
      setIpsecStatus(ipsec);
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'IPsec restart',
          ok: res.ok,
          output: res.output || '',
          error: res.error || '',
        },
      ]);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'IPsec restart failed',
        text: err.message || 'Unable to restart IPsec.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'IPsec restart',
          ok: false,
          output: '',
          error: err.message || 'Unable to restart IPsec.',
        },
      ]);
    }
  };

  const handleDeployBackend = async () => {
    try {
      const res = await deployBackend(authToken);
      Swal.fire({
        icon: res.ok ? 'success' : 'warning',
        title: 'Backend deploy triggered',
        text: 'Deploy command issued. See System Command Output for details.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Backend deploy',
          ok: res.ok,
          output: res.output || '',
          error: res.error || '',
        },
      ]);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Deploy failed',
        text: err.message || 'Unable to deploy backend.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Backend deploy',
          ok: false,
          output: '',
          error: err.message || 'Unable to deploy backend.',
        },
      ]);
    }
  };

  const handleDeployFrontend = async () => {
    try {
      const res = await deployFrontend(authToken);
      Swal.fire({
        icon: res.ok ? 'success' : 'warning',
        title: 'Frontend deploy triggered',
        text: 'Deploy command issued. See System Command Output for details.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Frontend deploy',
          ok: res.ok,
          output: res.output || '',
          error: res.error || '',
        },
      ]);
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Deploy failed',
        text: err.message || 'Unable to deploy frontend.',
      });
      setOpsLogs((prev) => [
        ...prev,
        {
          time: new Date().toISOString(),
          action: 'Frontend deploy',
          ok: false,
          output: '',
          error: err.message || 'Unable to deploy frontend.',
        },
      ]);
    }
  };

  const handleAccountLookup = async () => {
    if (!accountLookupInput.trim()) {
      setAccountLookupError('Please enter an account number');
      return;
    }

    setAccountLookupLoading(true);
    setAccountLookupError('');
    setAccountLookupResult(null);

    try {
      const encoded = encodeURIComponent(accountLookupInput);
      const res = await fetch(`${API_BASE_URL}/api/crdb/account-details/${encoded}`, {
        headers: { 'Authorization': `Bearer ${authToken}` },
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      
      // Fetch the logged curl command from system logs
      let curl = '';
      try {
        const logsRes = await fetch(`${API_BASE_URL}/api/system/crdb-calls`, {
          headers: { 'Authorization': `Bearer ${authToken}` },
        });
        if (logsRes.ok) {
          const logsData = await logsRes.json();
          console.log('CRDB Calls logs:', logsData);
          // Find the most recent account details call for this account
          if (logsData.outbound && Array.isArray(logsData.outbound)) {
            const accountCall = logsData.outbound.find(entry =>
              entry.url && entry.url.includes(accountLookupInput)
            );
            console.log('Found account call:', accountCall);
            if (accountCall && accountCall.curl) {
              curl = accountCall.curl;
            }
          }
        }
      } catch (err) {
        // If we can't fetch logs, we'll just use the settings endpoint
        console.log('Could not fetch logs:', err);
      }

      // Fallback: if no curl found in logs, construct from accountDetailsEp setting
      if (!curl && accountDetailsEp) {
        curl = `curl -X GET "${accountDetailsEp}${encodeURIComponent(accountLookupInput)}" \\
  -H "Accept: application/json" \\
  -H "Authorization: Bearer ${authToken}" \\
  -H "RequestId: [generated-uuid]" \\
  -H "Channel: IB" \\
  -H "AppId: IB-MOB" \\
  -H "AppVersion: 1.0.0"`;
      }

      setAccountLookupResult({
        curl: curl || 'cURL command not yet logged (check backend logs)',
        response: JSON.stringify(data, null, 2),
        timestamp: new Date().toLocaleString(),
      });
    } catch (err) {
      setAccountLookupError(err.message || 'Failed to lookup account details');
    } finally {
      setAccountLookupLoading(false);
    }
  };

  if (!canManageDeveloperSettings) {
    return (
      <div className="max-w-3xl">
        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-4">System Panel</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          You do not have permission to access the backend control center.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
        <Server className="w-7 h-7 text-indigo-600" />
        System Status
      </h1>

      {/* High-level system status backed by /api/system/status */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 flex items-center gap-4">
        <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center">
          <Activity className="w-5 h-5 text-green-600" />
        </div>
        <div>
          <h2 className="font-semibold text-gray-900 dark:text-gray-100">System Status</h2>
          {systemLoading && (
            <p className="text-xs text-gray-600 dark:text-gray-400">Loading backend status...</p>
          )}
          {!systemLoading && systemError && (
            <p className="text-xs text-red-500">{systemError}</p>
          )}
          {!systemLoading && !systemError && systemStatus && (
            <div className="mt-1 text-xs text-gray-600 dark:text-gray-400 space-y-1">
              <p>
                <span className="font-semibold text-gray-800 dark:text-gray-100">State:</span>{' '}
                {systemStatus.status} (v{systemStatus.version})
              </p>
              <p>
                <span className="font-semibold text-gray-800 dark:text-gray-100">Uptime:</span>{' '}
                {Math.floor(systemStatus.uptime_sec)}s
              </p>
              <p>
                <span className="font-semibold text-gray-800 dark:text-gray-100">Server time:</span>{' '}
                {systemStatus.server_time}
              </p>
              <p>
                <span className="font-semibold text-gray-800 dark:text-gray-100">Runtime:</span>{' '}
                {systemStatus.go_version} on {systemStatus.os}/{systemStatus.arch}
              </p>
            </div>
          )}
        </div>
          </section>

          {/* CRDB config summary */}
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

      {/* System command outputs (restart/deploy logs) */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-600" />
          System Command Output
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Live output from backend/IPsec restarts and deploy commands triggered in this panel.
        </p>
        {opsLogs.length === 0 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">No commands run in this session yet.</p>
        )}
        {opsLogs.length > 0 && (
          <div className="space-y-2 max-h-64 overflow-auto text-xs">
            {[...opsLogs].reverse().map((entry, idx) => (
              <article
                key={idx}
                className="border border-gray-200 dark:border-gray-700 rounded-lg p-2 bg-gray-50 dark:bg-gray-900 space-y-1"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-gray-800 dark:text-gray-100">
                    {entry.action}
                  </span>
                  <span className="text-[10px] text-gray-500 dark:text-gray-400">{entry.time}</span>
                </div>
                <div className="text-[11px] text-gray-600 dark:text-gray-300">
                  Status:{' '}
                  <span className={entry.ok ? 'text-green-600' : 'text-red-500'}>
                    {entry.ok ? 'OK' : 'Error'}
                  </span>
                </div>
                {(entry.output || entry.error) && (
                  <pre className="text-[11px] whitespace-pre-wrap font-mono bg-gray-100 dark:bg-black/40 border border-gray-200 dark:border-gray-700 rounded-md p-2">
                    {entry.output || entry.error}
                  </pre>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Backend service / terminal status */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-600" />
          Backend Service Status
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Raw output from <code className="font-mono">systemctl status crdb-backend.service</code>.
        </p>
        <div className="flex gap-2 mt-1">
          <button
            type="button"
            onClick={handleRestartBackend}
            className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
          >
            Restart Backend
          </button>
          <button
            type="button"
            onClick={handleDeployBackend}
            className="px-3 py-1.5 rounded-md bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
          >
            Deploy Backend
          </button>
          <button
            type="button"
            onClick={handleDeployFrontend}
            className="px-3 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            Deploy Frontend
          </button>
        </div>
        {serviceError && (
          <p className="text-xs text-red-500">{serviceError}</p>
        )}
        {serviceStatus && (
          <pre className="text-xs whitespace-pre-wrap bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 max-h-64 overflow-auto">
            {serviceStatus.output || serviceStatus.Output}
          </pre>
        )}
      </section>

      {/* Recent CRDB direct debit requests (curl examples) */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-600" />
          Recent CRDB Direct Debit Requests
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Most recent outbound requests to the CRDB Simbanking mandate API, with both
          ready-to-run <code className="font-mono ml-1">curl</code> commands and their responses.
        </p>
        {crdbLoading && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Loading recent CRDB calls...</p>
        )}
        {crdbError && (
          <p className="text-xs text-red-500">{crdbError}</p>
        )}
        {!crdbError && crdbOutbound.length === 0 && !crdbLoading && (
          <p className="text-xs text-gray-500 dark:text-gray-400">No CRDB calls recorded in this backend instance yet.</p>
        )}
        {crdbOutbound.length > 0 && (
          <React.Fragment>
            {(() => {
              // Extra debug output for troubleshooting
              // eslint-disable-next-line no-console
              console.log('crdbOutbound debug:', crdbOutbound);
              if (crdbOutbound.some(e => !('curl' in e))) {
                // eslint-disable-next-line no-console
                console.warn('Some crdbOutbound entries missing curl field:', crdbOutbound);
              }
              return null;
            })()}
            <div className="space-y-3 max-h-64 overflow-auto text-xs">
              {crdbOutbound.map((entry, idx) => (
                <article
                  key={idx}
                  className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 bg-gray-50 dark:bg-gray-900 space-y-1"
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-semibold text-gray-800 dark:text-gray-100 truncate max-w-xs">
                      {entry.url}
                    </span>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      {new Date(entry.time).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-600 dark:text-gray-300">
                    <span className="font-semibold">Checksum:</span> {entry.checksum}
                  </div>
                  <div className="text-[11px] text-gray-600 dark:text-gray-300 flex flex-wrap gap-2">
                    <span>
                      <span className="font-semibold">HTTP:</span>{' '}
                      {entry.http_status ?? entry.HTTPStatus ?? 0}
                    </span>
                    <span>
                      <span className="font-semibold">CRDB:</span>{' '}
                      {entry.crdb_code ?? entry.CRDBCode ?? 0} {entry.crdb_message && `- ${entry.crdb_message}`}
                    </span>
                  </div>
                  <pre className="text-[11px] whitespace-pre-wrap font-mono bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 rounded-md p-2">
                    {entry.curl || entry.Curl || '[no curl command recorded]'}
                  </pre>
                  {entry.raw_response && (
                    <pre className="text-[11px] whitespace-pre-wrap font-mono bg-gray-900/60 dark:bg-black/40 border border-gray-700 rounded-md p-2">
                      {entry.raw_response}
                    </pre>
                  )}
                </article>
              ))}
            </div>
          </React.Fragment>
        )}
      </section>

      {/* Account Details Lookup */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-600" />
          Account Details Lookup
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Manually query CRDB for account details. Shows curl command and response.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={accountLookupInput}
            onChange={(e) => setAccountLookupInput(e.target.value)}
            placeholder="Enter account number..."
            className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
            onKeyDown={(e) => e.key === 'Enter' && handleAccountLookup()}
          />
          <button
            type="button"
            onClick={handleAccountLookup}
            disabled={accountLookupLoading}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:opacity-60 text-sm"
          >
            {accountLookupLoading ? 'Looking up...' : 'Lookup'}
          </button>
        </div>

        {accountLookupError && (
          <p className="text-xs text-red-500">{accountLookupError}</p>
        )}

        {accountLookupResult && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">
                Requested at {accountLookupResult.timestamp}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(accountLookupResult.curl);
                  alert('cURL command copied to clipboard');
                }}
                className="text-xs px-2 py-1 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded hover:bg-gray-300 dark:hover:bg-gray-600"
              >
                Copy cURL
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">cURL Command:</p>
              <pre className="text-[11px] whitespace-pre-wrap font-mono bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 rounded-md p-2 overflow-x-auto">
                {accountLookupResult.curl.replace(
                  `Bearer ${authToken}`,
                  'Bearer YOUR_FRESH_TOKEN_HERE'
                )}
              </pre>
              <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                ℹ️ Token shown is short-lived. Replace <code className="bg-gray-200 dark:bg-gray-700 px-1 rounded">YOUR_FRESH_TOKEN_HERE</code> with a fresh token from the system.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Response:</p>
              <pre className="text-[11px] whitespace-pre-wrap font-mono bg-gray-900/60 dark:bg-black/40 border border-gray-700 rounded-md p-2 overflow-x-auto max-h-64">
                {accountLookupResult.response}
              </pre>
            </div>
          </div>
        )}
      </section>

      {/* Recent CRDB Callbacks */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-600" />
          Recent CRDB Callbacks
        </h2>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Most recent inbound callbacks from CRDB for mandates and payments.
        </p>
        {crdbLoading && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Loading recent callbacks...</p>
        )}
        {crdbError && (
          <p className="text-xs text-red-500">{crdbError}</p>
        )}
        {!crdbError && crdbCallbacks.length === 0 && !crdbLoading && (
          <p className="text-xs text-gray-500 dark:text-gray-400">No callbacks recorded yet.</p>
        )}
        {crdbCallbacks.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs border border-gray-200 dark:border-gray-700 rounded-lg">
              <thead>
                <tr className="bg-gray-100 dark:bg-gray-900">
                  <th className="px-2 py-1 text-left">Type</th>
                  <th className="px-2 py-1 text-left">Reference</th>
                  <th className="px-2 py-1 text-left">Status</th>
                  <th className="px-2 py-1 text-left">Amount</th>
                  <th className="px-2 py-1 text-left">Request ID</th>
                  <th className="px-2 py-1 text-left">Updated</th>
                </tr>
              </thead>
              <tbody>
                {crdbCallbacks.map((cb, idx) => (
                  <tr key={idx} className="border-t border-gray-200 dark:border-gray-700">
                    <td className="px-2 py-1">{cb.type}</td>
                    <td className="px-2 py-1">{cb.reference}</td>
                    <td className="px-2 py-1">{cb.status}</td>
                    <td className="px-2 py-1">
                      {/* Show amount for payment callbacks if present */}
                      {cb.type === 'payment' && cb.amount !== undefined ? cb.amount : ''}
                    </td>
                    <td className="px-2 py-1">{cb.requestId}</td>
                    <td className="px-2 py-1">{new Date(cb.updatedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Developer / CRDB + IPsec Integration Settings */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <h2 className="font-semibold text-gray-900 dark:text-gray-100">Developer / CRDB Secrets</h2>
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
                autoComplete="off"
                spellCheck="false"
                onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700"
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
                autoComplete="off"
                spellCheck="false"
                onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700 text-xs font-mono"
                placeholder="http://172.17.158.252:3030"
              />
            </div>
            <div>
              <label
                htmlFor="account_details_ep"
                className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
              >
                Account Details Endpoint (CRDB_ACCOUNT_DETAILS_EP)
              </label>
              <input
                id="account_details_ep"
                name="account_details_ep"
                type="text"
                value={accountDetailsEp}
                onChange={(e) => setAccountDetailsEp(e.target.value)}
                autoComplete="off"
                spellCheck="false"
                onFocus={(e) => e.target.setAttribute('autocomplete', 'off')}
                className="w-full px-3 py-2 border rounded-lg dark:bg-gray-700 text-xs font-mono"
                placeholder="https://pre-prod-esb-wso2am-gw.crdbbank.co.tz/common/account-basic-details/1.0.0/accounts"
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
