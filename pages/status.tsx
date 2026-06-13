import React, { useState, useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {
  fetchHealth,
  runSelfTest,
  ResolverHealth,
  SelfTestReport,
  SelfTestCheck,
} from '../src/services/resolver';

const STATUS_COLOR: Record<string, string> = {
  ok: 'text-emerald-400 bg-emerald-500/10',
  degraded: 'text-amber-400 bg-amber-500/10',
  broken: 'text-red-400 bg-red-500/10',
  inconclusive: 'text-ink/50 bg-ink/5',
};

const CheckRow: React.FC<{ check: SelfTestCheck }> = ({ check }) => (
  <div className="flex items-start gap-3 py-3 border-b border-ink/[0.05] last:border-0">
    <span className={`mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide shrink-0 ${STATUS_COLOR[check.status] || ''}`}>
      {check.status}
    </span>
    <div className="min-w-0">
      <p className="text-sm text-ink/80 font-medium">
        {check.name}
        {check.auto_healed && <span className="ml-2 text-[11px] text-emerald-400/80">auto-healed</span>}
      </p>
      <p className="text-sm text-ink/50">{check.detail}</p>
      {check.fix && check.status !== 'ok' && check.status !== 'inconclusive' && (
        <p className="text-xs text-amber-400/70 mt-1">Fix: {check.fix}</p>
      )}
    </div>
  </div>
);

const StatusPage: React.FC = () => {
  const [health, setHealth] = useState<ResolverHealth | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [report, setReport] = useState<SelfTestReport | null>(null);
  const [testing, setTesting] = useState(false);

  const loadHealth = async () => {
    try {
      setHealth(await fetchHealth());
      setHealthErr(null);
    } catch (e) {
      setHealthErr(e instanceof Error ? e.message : 'unreachable');
    }
  };

  useEffect(() => {
    loadHealth();
    const t = setInterval(loadHealth, 15000);
    return () => clearInterval(t);
  }, []);

  const selfTest = async () => {
    setTesting(true);
    setReport(null);
    try {
      setReport(await runSelfTest());
    } catch (e) {
      setReport(null);
    } finally {
      setTesting(false);
    }
  };

  const totalsportek = health?.sources?.totalsportek;

  return (
    <>
      <Head>
        <title>lolli • Status</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0B0B0D" />
      </Head>

      <div className="min-h-screen bg-canvas text-ink">
        <header className="sticky top-0 z-50 bg-canvas/80 backdrop-blur-xl border-b border-ink/[0.06]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
            <Link href="/guide" className="flex items-center gap-2 text-ink/60 hover:text-ink transition-colors text-sm">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Guide
            </Link>
            <h1 className="text-sm font-semibold">System Status</h1>
            <div className="w-14" />
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          {/* Service health */}
          <section className="rounded-2xl bg-ink/[0.03] border border-ink/[0.06] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-ink/80">Resolver Service</h2>
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${health?.ok ? STATUS_COLOR.ok : STATUS_COLOR.broken}`}>
                {health?.ok ? 'Online' : healthErr ? 'Unreachable' : '…'}
              </span>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <dt className="text-ink/40">TotalSportek</dt>
                <dd className="text-ink/80 font-medium">{totalsportek?.up ? 'Up' : 'Down'}</dd>
              </div>
              <div>
                <dt className="text-ink/40">Live matches</dt>
                <dd className="text-ink/80 font-medium">{totalsportek?.matches ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-ink/40">Browser pool</dt>
                <dd className="text-ink/80 font-medium">{health?.browser_pool ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-ink/40">Uptime</dt>
                <dd className="text-ink/80 font-medium">
                  {health?.uptime_s != null ? `${Math.floor(health.uptime_s / 60)}m` : '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink/40">Mirror</dt>
                <dd className="text-ink/80 font-medium truncate">{totalsportek?.base || '—'}</dd>
              </div>
            </dl>
          </section>

          {/* Self-test / self-heal diagnostics */}
          <section className="rounded-2xl bg-ink/[0.03] border border-ink/[0.06] p-5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-sm font-semibold text-ink/80">Self-Diagnosis</h2>
              <button
                onClick={selfTest}
                disabled={testing}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 disabled:opacity-50 rounded-xl text-xs font-semibold transition-all duration-200"
              >
                {testing ? 'Running…' : 'Run self-test'}
              </button>
            </div>
            <p className="text-xs text-ink/40 mb-4">
              Probes every failure mode, auto-heals what it can, and pinpoints what needs a fix. Drives a real
              browser, so it can take up to ~90s.
            </p>

            {testing && (
              <div className="flex items-center gap-3 py-6 justify-center text-ink/50 text-sm">
                <div className="w-5 h-5 rounded-full border-2 border-red-500 border-t-transparent animate-spin" />
                Diagnosing the full pipeline…
              </div>
            )}

            {report && (
              <>
                <div className={`mb-3 px-3 py-2 rounded-lg text-sm font-medium ${STATUS_COLOR[report.overall]}`}>
                  Overall: {report.overall.toUpperCase()} {report.healthy ? '' : '— needs attention'}
                </div>
                <div>
                  {report.checks.map((c) => (
                    <CheckRow key={c.name} check={c} />
                  ))}
                </div>
              </>
            )}
          </section>

          <p className="text-center text-xs text-ink/30">
            Ad-free live football • Not affiliated with any broadcaster
          </p>
        </main>
      </div>
    </>
  );
};

export default StatusPage;
