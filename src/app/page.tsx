'use client';

import { useState } from 'react';

type SimulationResult = {
  minResourceFee?: string;
  latestLedger?: number;
  result?: { hasReturnValue: boolean } | null;
};

const MAX_CLIENT_XDR_LENGTH = 15_000;

export default function Home() {
  const [xdr, setXdr] = useState('');
  const [network, setNetwork] = useState<'testnet' | 'futurenet'>('testnet');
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

  return (
    <main className="page">
      <div className="masthead">
        <h1>Soroban Tx Inspector</h1>
        <p>
          Paste a signed or unsigned transaction envelope and see its simulated fee and resource
          cost before it ever touches mainnet. Nothing here is signed or submitted \u2014 this only
          simulates.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <label className="field-label" htmlFor="xdr">
          Transaction envelope (base64 XDR)
        </label>
        <textarea
          id="xdr"
          value={xdr}
          onChange={(e) => setXdr(e.target.value)}
          placeholder="AAAAAgAAAAB..."
          spellCheck={false}
        />
        <div className="controls-row">
          <select value={network} onChange={(e) => setNetwork(e.target.value as 'testnet' | 'futurenet')}>
            <option value="testnet">Testnet</option>
            <option value="futurenet">Futurenet</option>
          </select>
          <button type="submit" disabled={loading}>
            {loading ? 'Simulating\u2026' : 'Simulate'}
          </button>
        </div>
        <p className="hint">
          This tool never asks for a secret key and never signs or submits anything. It only reads
          an existing envelope and asks the network what it would cost to run.
        </p>
      </form>

      {error && <div className="error-banner">{error}</div>}

      {result && (
        <div className="receipt">
          <div className="receipt-row">
            <span className="label">Min resource fee</span>
            <span>{result.minResourceFee ?? '\u2014'} stroops</span>
          </div>
          <div className="receipt-row">
            <span className="label">Latest ledger</span>
            <span>{result.latestLedger ?? '\u2014'}</span>
          </div>
          <div className="receipt-row">
            <span className="label">Returns a value</span>
            <span>{result.result?.hasReturnValue ? 'Yes' : 'No'}</span>
          </div>
        </div>
      )}
    </main>
  );
}
