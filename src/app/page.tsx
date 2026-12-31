'use client';

import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import type { DragEvent, ClipboardEvent, ChangeEvent } from 'react';
import type { Network } from '@/lib/validation';
import { decodeEnvelope, type DecodedEnvelope } from '@/lib/envelope';
import { formatFee, formatStroopsAsXlm, getSimulationErrorHint } from '@/lib/presentation';
import { SAMPLE_TESTNET_XDR } from '@/lib/samples';

type SimulationResult = {
  minResourceFee?: string;
  inclusionFeeEstimate?: string;
  totalFeeEstimate?: string;
  feeEstimateError?: string;
  latestLedger?: number;
  resourceUsage?: {
    cpuInstructions: number;
    diskReadBytes: number;
    writeBytes: number;
  };
  resourceLimits?: {
    cpuInstructions: string;
    diskReadBytes: number;
    writeBytes: number;
  };
  resourceLimitsError?: string;
  footprint?: {
    readOnly: Array<{ xdr: string; json: unknown }>;
    readWrite: Array<{ xdr: string; json: unknown }>;
  };
  authEntries?: unknown[];
  authSigners?: Array<{
    credentialType: string;
    authorizingAddress: string | null;
    signers: Array<{ address: string; signed: boolean }>;
    signatureExpirationLedger: number | null;
  }>;
  rawResponse?: unknown;
  signatureCount?: number;
  result?: { hasReturnValue: boolean } | null;
};

type RecentSimulation = {
  hash: string;
  snippet: string;
  network: Network;
  time: string;
};

const MAX_CLIENT_XDR_LENGTH = 15_000;
const MAX_RAW_XDR_INPUT_LENGTH = 30_000;
const HISTORY_STORAGE_KEY = 'soroban-tx-inspector-history';
const HISTORY_STORAGE_ERROR = '__history_storage_unavailable__';
const EMPTY_HISTORY = '[]';
const NETWORKS: Network[] = ['testnet', 'futurenet', 'mainnet'];
const NETWORK_NAMES: Record<Network, string> = {
  testnet: 'Testnet',
  futurenet: 'Futurenet',
  mainnet: 'Mainnet',
};

function cleanXdrInput(value: string): string {
  let cleaned = value.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.replace(/\s+/g, '');
}

function shorten(value: string): string {
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

function formatStroopInteger(value: string): string {
  return new Intl.NumberFormat().format(BigInt(value));
}

function BudgetBar({
  label,
  used,
  limit,
  unit,
}: {
  label: string;
  used: number;
  limit: string | number | undefined;
  unit: string;
}) {
  const max = limit === undefined ? undefined : Number(limit);
  const validMax = max !== undefined && Number.isFinite(max) && max > 0;
  const percentage = validMax ? Math.min((used / max) * 100, 100) : undefined;

  return (
    <div className="budget">
      <div className="budget-heading">
        <span>{label}</span>
        <span>
          {formatNumber(used)} / {validMax ? `${formatNumber(max)} ${unit}` : 'limit unavailable'}
        </span>
      </div>
      {validMax && (
        <progress
          aria-label={`${label} budget usage`}
          className={percentage !== undefined && percentage >= 80 ? 'near-limit' : ''}
          max={max}
          value={used}
        />
      )}
      {percentage !== undefined && <p className="budget-caption">{percentage.toFixed(1)}% of the current transaction limit</p>}
    </div>
  );
}

function formatRecentHistory(value: unknown): RecentSimulation[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (item): item is RecentSimulation =>
      typeof item === 'object' &&
      item !== null &&
      'hash' in item &&
      typeof item.hash === 'string' &&
      'snippet' in item &&
      typeof item.snippet === 'string' &&
      'network' in item &&
      (NETWORKS as string[]).includes(String(item.network)) &&
      'time' in item &&
      typeof item.time === 'string',
  );
}

function subscribeToHistory(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('soroban-history-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('soroban-history-change', callback);
  };
}

function getHistorySnapshot(): string {
  try {
    return localStorage.getItem(HISTORY_STORAGE_KEY) ?? EMPTY_HISTORY;
  } catch {
    return HISTORY_STORAGE_ERROR;
  }
}

export default function Home() {
  const [xdr, setXdr] = useState('');
  const [network, setNetwork] = useState<Network>('testnet');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'footprint' | 'raw'>('overview');
  const historySnapshot = useSyncExternalStore(
    subscribeToHistory,
    getHistorySnapshot,
    () => EMPTY_HISTORY,
  );
  const historyState = useMemo(() => {
    if (historySnapshot === HISTORY_STORAGE_ERROR) {
      return { items: [], error: 'Recent history is unavailable in this browser.' };
    }
    try {
      return { items: formatRecentHistory(JSON.parse(historySnapshot)), error: null };
    } catch {
      return { items: [], error: 'Recent history data could not be read.' };
    }
  }, [historySnapshot]);
  const history = historyState.items;
  const [historyWriteError, setHistoryWriteError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const decoded: DecodedEnvelope | null = useMemo(() => {
    if (!xdr.trim()) {
      return null;
    }
    const normalizedXdr = cleanXdrInput(xdr);
    if (normalizedXdr.length > MAX_CLIENT_XDR_LENGTH) {
      return null;
    }
    try {
      return decodeEnvelope(normalizedXdr, network);
    } catch {
      return null;
    }
  }, [xdr, network]);

  async function saveHistory(input: string, selectedNetwork: Network) {
    try {
      const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      const hash = Array.from(new Uint8Array(hashBuffer), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      const item: RecentSimulation = {
        hash,
        snippet: `${input.slice(0, 16)}…${input.slice(-8)}`,
        network: selectedNetwork,
        time: new Date().toISOString(),
      };
      const next = [item, ...history.filter((entry) => entry.hash !== hash)].slice(0, 5);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('soroban-history-change'));
      setHistoryWriteError(null);
    } catch {
      setHistoryWriteError('Could not save recent history in this browser.');
    }
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(`${label} copied.`);
    } catch {
      setCopyMessage(`Could not copy ${label.toLowerCase()}; select and copy it manually.`);
    }
  }

  async function runSimulation(selectedNetwork: Network = network) {
    const normalizedXdr = cleanXdrInput(xdr);
    setError(null);
    setResult(null);
    setActiveTab('overview');

    if (normalizedXdr.length === 0) {
      setError('Paste a transaction envelope (base64 XDR) first.');
      return;
    }
    if (normalizedXdr.length > MAX_CLIENT_XDR_LENGTH) {
      setError('That XDR is too long to be a single transaction envelope.');
      return;
    }

    setXdr(normalizedXdr);
    setNetwork(selectedNetwork);
    setLoading(true);
    try {
      const response = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xdr: normalizedXdr, network: selectedNetwork }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? 'Simulation failed.');
        return;
      }
      setResult(data.result);
      await saveHistory(normalizedXdr, selectedNetwork);
    } catch {
      setError('Could not reach the simulator. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text');
    if (pasted.length > MAX_RAW_XDR_INPUT_LENGTH) {
      setResult(null);
      setError('That pasted text is too large to be a single transaction envelope.');
      return;
    }
    const normalizedXdr = cleanXdrInput(pasted);
    if (normalizedXdr.length > MAX_CLIENT_XDR_LENGTH) {
      setResult(null);
      setError('That XDR is too long to be a single transaction envelope.');
      return;
    }
    setXdr(normalizedXdr);
    setError(null);
    setResult(null);
  }

  async function loadFile(file: File) {
    if (!/\.(xdr|txt)$/i.test(file.name)) {
      setResult(null);
      setError('Choose a .xdr or .txt file.');
      return;
    }
    if (file.size > MAX_CLIENT_XDR_LENGTH) {
      setResult(null);
      setError('That file is too large to be a single transaction envelope.');
      return;
    }
    try {
      const normalizedXdr = cleanXdrInput(await file.text());
      if (normalizedXdr.length > MAX_CLIENT_XDR_LENGTH) {
        setResult(null);
        setError('That XDR is too long to be a single transaction envelope.');
        return;
      }
      setXdr(normalizedXdr);
      setError(null);
      setResult(null);
    } catch {
      setResult(null);
      setError('Could not read the selected XDR file.');
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) {
      void loadFile(file);
    }
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      void loadFile(file);
    }
    event.target.value = '';
  }

  function copyReport() {
    if (!result) {
      return;
    }
    const report = [
      `## Soroban simulation (${NETWORK_NAMES[network]})`,
      `- Estimated total fee: ${result.totalFeeEstimate ? formatFee(result.totalFeeEstimate) : 'Unavailable'}`,
      `- Minimum resource fee: ${result.minResourceFee ? formatFee(result.minResourceFee) : 'Unavailable'}`,
      `- Recent P50 inclusion fee: ${result.inclusionFeeEstimate ? formatFee(result.inclusionFeeEstimate) : 'Unavailable'}`,
      `- CPU instructions: ${result.resourceUsage?.cpuInstructions ?? 'Unavailable'}`,
      `- Ledger read bytes: ${result.resourceUsage?.diskReadBytes ?? 'Unavailable'}`,
      `- Ledger write bytes: ${result.resourceUsage?.writeBytes ?? 'Unavailable'}`,
      `- Latest ledger: ${result.latestLedger ?? 'Unavailable'}`,
      `- Returns a value: ${result.result?.hasReturnValue ? 'Yes' : 'No'}`,
      '',
      'Read-only simulation; this tool did not sign or submit the transaction.',
    ].join('\n');
    void copyText(report, 'Report');
  }

  const errorHint = error ? getSimulationErrorHint(error) : null;
  const rawJson = result ? JSON.stringify(result.rawResponse, null, 2) ?? 'No raw RPC response.' : '';
  const requiredAuth = result?.authEntries ?? [];
  const authSigners = result?.authSigners ?? [];

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Soroban Tx Inspector home">
          <span className="brand-mark">ST</span>
          <span>Soroban Tx Inspector</span>
        </Link>
        <span className="trust-pill">100% Read-Only <span aria-hidden="true">•</span> Zero Key Access</span>
        <a
          className="github-link"
          href="https://github.com/CodeMayor/soroban-tx-inspector"
          target="_blank"
          rel="noreferrer"
        >
          GitHub <span aria-hidden="true">↗</span>
        </a>
      </header>

      <div className="workspace">
        <section className="workspace-column input-column" aria-labelledby="input-heading">
          <div className="section-heading">
            <p className="eyebrow">Transaction workspace</p>
            <h1 id="input-heading">Inspect before you sign</h1>
            <p>Decode a Soroban envelope locally, then simulate it against a Stellar RPC network.</p>
          </div>

          <form
            className="panel input-panel"
            onSubmit={(event) => {
              event.preventDefault();
              void runSimulation();
            }}
          >
            <div className="field-header">
              <label className="field-label" htmlFor="xdr">
                Transaction envelope <span>(base64 XDR)</span>
              </label>
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setXdr(SAMPLE_TESTNET_XDR);
                  setNetwork('testnet');
                  setError(null);
                  setResult(null);
                }}
              >
                Load Testnet sample
              </button>
            </div>

            <div className="drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
              <textarea
                id="xdr"
                value={xdr}
                onChange={(event) => {
                  if (event.target.value.length > MAX_RAW_XDR_INPUT_LENGTH) {
                    setResult(null);
                    setError('That input is too large to be a single transaction envelope.');
                    return;
                  }
                  setXdr(event.target.value);
                  setResult(null);
                  setError(null);
                }}
                onPaste={handlePaste}
                placeholder="Paste or drop a .xdr file here…"
                spellCheck={false}
              />
              <label className="file-picker">
                Choose .xdr file
                <input accept=".xdr,.txt,text/plain" type="file" onChange={handleFileSelection} />
              </label>
            </div>

            <div className="controls-row">
              <label className="sr-only" htmlFor="network">
                Simulation network
              </label>
              <select
                id="network"
                value={network}
                onChange={(event) => {
                  setNetwork(event.target.value as Network);
                  setResult(null);
                  setError(null);
                }}
              >
                <option value="testnet">Testnet</option>
                <option value="futurenet">Futurenet</option>
                <option value="mainnet">Mainnet</option>
              </select>
              <button className="primary-button" type="submit" disabled={loading}>
                {loading ? 'Simulating…' : 'Simulate transaction'}
              </button>
            </div>

            <p className="hint">
              Nothing is signed or submitted. Transaction XDR is sent to this app and forwarded to
              the selected public RPC provider for simulation.
            </p>
            <p className="hint privacy-note">
              The RPC provider receives the XDR and this server&apos;s request metadata, not your
              browser IP. User-entered custom RPC URLs are not enabled.
            </p>

            {error && (
              <div className="error-card" role="alert">
                <p>{error}</p>
                {errorHint && <p className="error-hint">{errorHint}</p>}
                {errorHint?.includes('selected network') && (
                  <div className="network-retry">
                    {NETWORKS.filter((candidate) => candidate !== network).map((candidate) => (
                      <button
                        className="text-button"
                        key={candidate}
                        type="button"
                        disabled={loading}
                        onClick={() => void runSimulation(candidate)}
                      >
                        Try on {NETWORK_NAMES[candidate]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>

          <details className="history-panel">
            <summary>Recent simulations <span>({history.length}/5)</span></summary>
            <p className="history-disclosure">Only XDR hashes and short snippets are stored in this browser; the full XDR is not saved.</p>
            {(historyState.error || historyWriteError) && (
              <p className="error-hint">{historyState.error ?? historyWriteError}</p>
            )}
            {history.length === 0 ? (
              <p className="empty-state">Successful simulations will appear here.</p>
            ) : (
              <ul className="history-list">
                {history.map((item) => (
                  <li key={item.hash}>
                    <span className="history-snippet">{item.snippet}</span>
                    <span>{NETWORK_NAMES[item.network]}</span>
                    <code title={item.hash}>SHA-256 {item.hash.slice(0, 12)}…</code>
                  </li>
                ))}
              </ul>
            )}
          </details>
        </section>

        <section className="workspace-column results-column" aria-labelledby="results-heading">
          <div className="section-heading result-heading">
            <p className="eyebrow">Live inspection</p>
            <h2 id="results-heading">Envelope & simulation</h2>
          </div>

          <div className="panel envelope-panel">
            <div className="card-heading">
              <h3>Decoded envelope</h3>
              {decoded && (
                <span className={`signature-badge ${decoded.signatureCount === 0 ? 'unsigned' : 'signed'}`}>
                  {decoded.signatureCount === 0
                    ? 'Unsigned'
                    : `${decoded.signatureCount} signature${decoded.signatureCount === 1 ? '' : 's'}`}
                </span>
              )}
            </div>
            {!xdr.trim() ? (
              <p className="empty-state">Paste XDR to see a local, pre-simulation preview.</p>
            ) : !decoded ? (
              <p className="empty-state">Could not decode this envelope for {NETWORK_NAMES[network]}.</p>
            ) : (
              <>
                <div className="summary-pills">
                  <span>{decoded.envelopeType}</span>
                  <span className="account-pill">
                    Source <code title={decoded.sourceAccount}>{shorten(decoded.sourceAccount)}</code>
                    <button
                      aria-label="Copy source account"
                      className="icon-button"
                      type="button"
                      onClick={() => void copyText(decoded.sourceAccount, 'Source account')}
                    >
                      Copy
                    </button>
                  </span>
                  <span>Sequence <code>{decoded.sequenceNumber}</code></span>
                </div>
                {decoded.operations.length === 0 ? (
                  <p className="empty-state">This envelope contains no operations.</p>
                ) : (
                  <div className="operation-list">
                    {decoded.operations.map((operation, index) => (
                      <article className="operation-card" key={`${operation.operationType}-${index}`}>
                        <p className="operation-title">
                          Operation {index + 1} <span>{operation.operationType}</span>
                        </p>
                        {operation.contractId && (
                          <dl className="key-value-list">
                            <div><dt>Contract ID</dt><dd><code>{operation.contractId}</code></dd></div>
                            <div><dt>Function</dt><dd><code>{operation.functionName}</code></dd></div>
                            {operation.args?.map((argument) => (
                              <div key={argument.name}>
                                <dt>{argument.name}</dt>
                                <dd><code>{argument.value}</code></dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </article>
                    ))}
                  </div>
                )}
                <p className="receipt-note">
                  Invocation arguments are decoded from XDR. Argument names are inferred only for
                  a three-argument <code>transfer</code>; other argument labels reflect position.
                </p>
              </>
            )}
          </div>

          <div className="panel simulation-panel">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Network simulation</p>
                <h3>Results</h3>
              </div>
              {result && <span className="ledger-pill">Ledger {result.latestLedger ?? '—'}</span>}
            </div>

            {!result ? (
              <p className="empty-state">
                {loading ? 'Waiting for the network simulation…' : 'Run a simulation to inspect fees, budgets, footprint, and authorization.'}
              </p>
            ) : (
              <>
                <div className="tab-list" role="tablist" aria-label="Simulation result views">
                  <button
                    aria-selected={activeTab === 'overview'}
                    className={activeTab === 'overview' ? 'tab active' : 'tab'}
                    id="tab-overview"
                    role="tab"
                    type="button"
                    onClick={() => setActiveTab('overview')}
                  >
                    Overview & Fees
                  </button>
                  <button
                    aria-selected={activeTab === 'footprint'}
                    className={activeTab === 'footprint' ? 'tab active' : 'tab'}
                    id="tab-footprint"
                    role="tab"
                    type="button"
                    onClick={() => setActiveTab('footprint')}
                  >
                    Footprint & Auth
                  </button>
                  <button
                    aria-selected={activeTab === 'raw'}
                    className={activeTab === 'raw' ? 'tab active' : 'tab'}
                    id="tab-raw"
                    role="tab"
                    type="button"
                    onClick={() => setActiveTab('raw')}
                  >
                    Raw RPC JSON
                  </button>
                </div>

                {activeTab === 'overview' && (
                  <div aria-labelledby="tab-overview" className="tab-content" role="tabpanel">
                    <article className="hero-cost-card">
                      <p>Estimated total fee</p>
                      <strong>
                        {result.totalFeeEstimate !== undefined
                          ? `${formatStroopsAsXlm(result.totalFeeEstimate)} XLM`
                          : 'Unavailable'}
                      </strong>
                      <span>
                        {result.totalFeeEstimate !== undefined
                          ? `${formatStroopInteger(result.totalFeeEstimate)} stroops`
                          : 'Recent fee estimate unavailable'}
                      </span>
                    </article>

                    <div className="fee-cards">
                      <article className="metric-card">
                        <span>Recent P50 inclusion fee</span>
                        <strong>{result.inclusionFeeEstimate ? formatFee(result.inclusionFeeEstimate) : 'Unavailable'}</strong>
                      </article>
                      <article className="metric-card">
                        <span>Minimum resource fee</span>
                        <strong>{result.minResourceFee ? formatFee(result.minResourceFee) : 'Unavailable'}</strong>
                      </article>
                    </div>
                    {result.feeEstimateError && <p className="receipt-note">{result.feeEstimateError}</p>}

                    <article className="resource-card">
                      <div className="card-heading">
                        <h4>Resource budget</h4>
                        <span>Current network transaction limits</span>
                      </div>
                      <BudgetBar
                        label="CPU instructions"
                        used={result.resourceUsage?.cpuInstructions ?? 0}
                        limit={result.resourceLimits?.cpuInstructions}
                        unit="instructions"
                      />
                      <BudgetBar
                        label="Ledger read bytes"
                        used={result.resourceUsage?.diskReadBytes ?? 0}
                        limit={result.resourceLimits?.diskReadBytes}
                        unit="bytes"
                      />
                      <BudgetBar
                        label="Ledger write bytes"
                        used={result.resourceUsage?.writeBytes ?? 0}
                        limit={result.resourceLimits?.writeBytes}
                        unit="bytes"
                      />
                      {result.resourceLimitsError && <p className="receipt-note">{result.resourceLimitsError}</p>}
                      <p className="receipt-note">Stellar RPC exposes ledger byte budgets, not VM memory usage.</p>
                    </article>

                    <div className="result-actions">
                      <span>Returns a value: <strong>{result.result?.hasReturnValue ? 'Yes' : 'No'}</strong></span>
                      <button className="secondary-button" type="button" onClick={copyReport}>
                        Copy report
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'footprint' && (
                  <div aria-labelledby="tab-footprint" className="tab-content" role="tabpanel">
                    <div className="footprint-columns">
                      <article className="resource-card">
                        <h4>Read-only ledger keys ({result.footprint?.readOnly.length ?? 0})</h4>
                        <FootprintEntries entries={result.footprint?.readOnly ?? []} />
                      </article>
                      <article className="resource-card">
                        <h4>Read-write ledger keys ({result.footprint?.readWrite.length ?? 0})</h4>
                        <FootprintEntries entries={result.footprint?.readWrite ?? []} />
                      </article>
                    </div>
                    <article className="resource-card auth-card">
                      <h4>Required authorization entries ({requiredAuth.length})</h4>
                      {requiredAuth.length === 0 ? (
                        <p className="empty-state">The simulation returned no authorization entries.</p>
                      ) : (
                        <>
                          <ul className="auth-signer-list">
                            {authSigners.map((entry, index) => (
                              <li key={`${entry.authorizingAddress ?? 'source'}-${index}`}>
                                <strong>{entry.authorizingAddress ?? 'Source account credential'}</strong>
                                <span>{entry.credentialType}</span>
                                {entry.signers.map((signer) => (
                                  <code key={signer.address}>
                                    {signer.address} — {signer.signed ? 'signature present' : 'signature required'}
                                  </code>
                                ))}
                                {entry.signatureExpirationLedger !== null && (
                                  <small>Signature expiration ledger: {entry.signatureExpirationLedger}</small>
                                )}
                              </li>
                            ))}
                          </ul>
                          <details className="raw-auth">
                            <summary>Raw authorization entries</summary>
                            <pre>{JSON.stringify(requiredAuth, null, 2)}</pre>
                          </details>
                        </>
                      )}
                    </article>
                  </div>
                )}

                {activeTab === 'raw' && (
                  <div aria-labelledby="tab-raw" className="tab-content" role="tabpanel">
                    <div className="raw-heading">
                      <p>Parsed simulation response from the Soroban RPC.</p>
                      <button className="secondary-button" type="button" onClick={() => void copyText(rawJson, 'Raw JSON')}>
                        Copy JSON
                      </button>
                    </div>
                    <details className="raw-output" open>
                      <summary>Full response</summary>
                      <pre className="raw-json"><HighlightedJson value={rawJson} /></pre>
                    </details>
                  </div>
                )}
              </>
            )}
          </div>
          {copyMessage && <p aria-live="polite" className="copy-feedback">{copyMessage}</p>}
        </section>
      </div>
    </main>
  );
}

function FootprintEntries({ entries }: { entries: Array<{ xdr: string; json: unknown }> }) {
  if (entries.length === 0) {
    return <p className="empty-state">No ledger keys reported.</p>;
  }
  return (
    <ul className="footprint-list">
      {entries.map((entry) => (
        <li key={entry.xdr}>
          <details>
            <summary><code>{entry.xdr.slice(0, 24)}…</code></summary>
            <pre>{JSON.stringify(entry.json, null, 2)}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
}

function HighlightedJson({ value }: { value: string }) {
  const tokenPattern =
    /("(?:\\.|[^"\\])*"\s*:)|("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
  const output = [];
  let lastIndex = 0;

  for (const match of value.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    output.push(value.slice(lastIndex, index));
    const token = match[0];
    const className = match[1]
      ? 'json-key'
      : match[2]
        ? 'json-string'
        : match[3]
          ? 'json-number'
          : 'json-literal';
    output.push(<span className={className} key={`${index}-${token}`}>{token}</span>);
    lastIndex = index + token.length;
  }
  output.push(value.slice(lastIndex));
  return output;
}
