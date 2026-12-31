'use client';

import { useState } from 'react';
import type { Network } from '@/lib/validation';
import { formatFee, getSimulationErrorHint } from '@/lib/presentation';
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
  signatureCount?: number;
  result?: { hasReturnValue: boolean } | null;
};

const MAX_CLIENT_XDR_LENGTH = 15_000;

export default function Home() {
  const [xdr, setXdr] = useState('');
  const [network, setNetwork] = useState<Network>('testnet');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (xdr.trim().length === 0) {
      setError('Paste a transaction envelope (base64 XDR) first.');
      return;
    }
    if (xdr.length > MAX_CLIENT_XDR_LENGTH) {
      setError('That XDR is too long to be a single transaction envelope.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xdr: xdr.trim(), network }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Simulation failed.');
        return;
      }
      setResult(data.result);
    } catch {
      setError('Could not reach the simulator. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  const errorHint = error ? getSimulationErrorHint(error) : null;

  return (
    <main className="page">
      <div className="masthead">
        <h1>Soroban Tx Inspector</h1>
        <p>
          Paste a signed or unsigned transaction envelope to see its simulated fee and resource
          usage before signing or submitting. Nothing is signed or submitted — this only simulates
          against the selected network.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="field-header">
          <label className="field-label" htmlFor="xdr">
            Transaction envelope (base64 XDR)
          </label>
          <button
            className="sample-link"
            type="button"
            onClick={() => {
              setXdr(SAMPLE_TESTNET_XDR);
              setNetwork('testnet');
              setError(null);
              setResult(null);
            }}
          >
            Try a sample Testnet XDR
          </button>
        </div>
        <textarea
          id="xdr"
          value={xdr}
          onChange={(e) => setXdr(e.target.value)}
          placeholder="AAAAAgAAAAB..."
          spellCheck={false}
        />
        <div className="controls-row">
          <select value={network} onChange={(e) => setNetwork(e.target.value as Network)}>
            <option value="testnet">Testnet</option>
            <option value="futurenet">Futurenet</option>
            <option value="mainnet">Mainnet</option>
          </select>
          <button type="submit" disabled={loading}>
            {loading ? 'Simulating\u2026' : 'Simulate'}
          </button>
        </div>
        <p className="hint">
          This tool never asks for a secret key and never signs or submits anything. It only reads
          an existing envelope and asks the network what it would cost to run.
        </p>
        <p className="hint privacy-note">
          The transaction XDR is sent to this app and forwarded to the selected network&apos;s Soroban
          RPC provider for simulation. The RPC provider receives the XDR and this server&apos;s request
          metadata, not your browser IP.
        </p>
      </form>

      {error && (
        <div className="error-banner" role="alert">
          <p>{error}</p>
          {errorHint && <p className="error-hint">{errorHint}</p>}
        </div>
      )}

      {result && (
        <div className="receipt">
          <div className="receipt-row">
            <span className="label">Estimated total fee</span>
            <span>{result.totalFeeEstimate !== undefined ? formatFee(result.totalFeeEstimate) : 'Unavailable'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">Inclusion fee estimate (recent P50)</span>
            <span>
              {result.inclusionFeeEstimate !== undefined ? formatFee(result.inclusionFeeEstimate) : 'Unavailable'}
            </span>
          </div>
          <div className="receipt-row">
            <span className="label">Min resource fee</span>
            <span>{result.minResourceFee !== undefined ? formatFee(result.minResourceFee) : 'Unavailable'}</span>
          </div>
          {result.feeEstimateError && <p className="receipt-note">{result.feeEstimateError}</p>}
          <div className="receipt-row">
            <span className="label">CPU instruction budget</span>
            <span>{result.resourceUsage?.cpuInstructions ?? '—'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">Ledger disk-read byte budget</span>
            <span>{result.resourceUsage?.diskReadBytes ?? '—'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">Ledger write byte budget</span>
            <span>{result.resourceUsage?.writeBytes ?? '—'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">VM memory usage</span>
            <span>Not reported by RPC</span>
          </div>
          <div className="receipt-row">
            <span className="label">Envelope signatures</span>
            <span>
              {result.signatureCount === undefined
                ? '—'
                : result.signatureCount === 0
                  ? 'Unsigned'
                  : `${result.signatureCount} signature${result.signatureCount === 1 ? '' : 's'}`}
            </span>
          </div>
          <div className="receipt-row">
            <span className="label">Latest ledger</span>
            <span>{result.latestLedger ?? '—'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">Returns a value</span>
            <span>{result.result?.hasReturnValue ? 'Yes' : 'No'}</span>
          </div>
          <p className="receipt-note">
            The total combines the minimum resource fee with the recent median Soroban inclusion fee;
            actual fees can vary. Resource data includes ledger I/O byte budgets; Stellar RPC does
            not report VM memory usage.
          </p>
        </div>
      )}
    </main>
  );
}
