import React, { useState, useEffect } from 'react';
import {
  AuthUser,
  DatasetIngestionReport,
  KnowledgeGraphStats,
  BlackboardExecutionTrace
} from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import { formatIngestionSuccessMessage } from '../lib/uiHelpers.js';
import {
  Database,
  RefreshCw,
  Users,
  Cpu,
  Network,
  Activity,
  ShieldCheck
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  PageMasthead,
  SectionHeader,
  InlineNotice,
  LoadingPanel
} from './ui/Primitives.js';

interface AdminViewProps {
  onOpenSystemEvaluation?: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onOpenSystemEvaluation }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [ingestionReports, setIngestionReports] = useState<DatasetIngestionReport[]>([]);
  const [kgStats, setKgStats] = useState<KnowledgeGraphStats | null>(null);
  const [mlStatus, setMlStatus] = useState<any>(null);
  const [traces, setTraces] = useState<BlackboardExecutionTrace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isIngesting, setIsIngesting] = useState(false);
  const [isRetraining, setIsRetraining] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/admin/overview');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Access denied (HTTP ${res.status})`);
      }
      setUsers(data.users || []);
      setIngestionReports(data.ingestionReports || []);
      setKgStats(data.kgStats || null);
      setMlStatus(data.mlStatus || null);
      setTraces(data.traces || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not load governance dashboard.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleReingest = async () => {
    setIsIngesting(true);
    setActionMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/admin/ingest', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Re-ingestion failed');
      }
      setActionMsg(formatIngestionSuccessMessage(data));
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err.message || 'Dataset re-ingestion failed.');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleRetrainMl = async () => {
    setIsRetraining(true);
    setActionMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/admin/retrain-ml', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Retraining failed');
      const logregMetrics = data.metrics?.logreg ?? data.metrics;
      const acc =
        logregMetrics?.accuracy != null ? `${(logregMetrics.accuracy * 100).toFixed(1)}%` : 'N/A';
      const f1 = logregMetrics?.macroF1 != null ? logregMetrics.macroF1.toFixed(3) : 'N/A';
      setActionMsg(
        `Retrained ${data.version || 'ML model'} (Held-out Test Accuracy: ${acc}, Macro-F1: ${f1}).`
      );
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err.message || 'Model retraining failed.');
    } finally {
      setIsRetraining(false);
    }
  };

  const latestDatasetChartData = Array.from(
    ingestionReports.reduce((map, r) => {
      if (!map.has(r.datasetName)) {
        map.set(r.datasetName, {
          name: r.datasetName.replace(/\s*\(.*?\)\s*/g, '').trim(),
          processed: r.processedRecords,
          rejected: r.rejectedRecords
        });
      }
      return map;
    }, new Map<string, { name: string; processed: number; rejected: number }>())
  ).map(([, v]) => v);

  const localAcc =
    mlStatus?.localTypeScriptMl?.metrics?.logreg?.accuracy ??
    mlStatus?.localTypeScriptMl?.metrics?.accuracy;
  const localF1 =
    mlStatus?.localTypeScriptMl?.metrics?.logreg?.macroF1 ??
    mlStatus?.localTypeScriptMl?.metrics?.macroF1;

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Platform Administration"
        title="Admin Governance & Platform Operations"
        description="Manage registered accounts, verify O*NET and ESCO dataset ingestion reports, inspect Knowledge Graph coverage, and retrain local ML classifiers."
        actions={
          <>
            {onOpenSystemEvaluation && (
              <button
                type="button"
                onClick={onOpenSystemEvaluation}
                className="ciq-btn-ink px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[#F47732]" />
                Evaluation & Logs
              </button>
            )}
            <button
              type="button"
              onClick={handleReingest}
              disabled={isIngesting || isLoading}
              className="ciq-btn-ink px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Database
                className={`w-3.5 h-3.5 text-[#FFAB70] ${isIngesting ? 'animate-pulse' : ''}`}
              />
              {isIngesting ? 'Ingesting...' : 'Re-ingest Datasets'}
            </button>
            <button
              type="button"
              onClick={handleRetrainMl}
              disabled={isRetraining || isLoading}
              className="ciq-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Cpu className={`w-3.5 h-3.5 ${isRetraining ? 'animate-spin' : ''}`} />
              {isRetraining ? 'Training...' : 'Retrain ML Model'}
            </button>
            <button
              type="button"
              onClick={loadOverview}
              disabled={isLoading}
              className="ciq-btn-ink p-2 rounded-lg text-[#D8C2B2] hover:text-[#FFF0E5] cursor-pointer"
              aria-label="Refresh admin overview"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </>
        }
      />

      {actionMsg && <InlineNotice tone="success">{actionMsg}</InlineNotice>}
      {errorMsg && <InlineNotice tone="error">{errorMsg}</InlineNotice>}

      {isLoading ? (
        <LoadingPanel message="Loading governance overview..." />
      ) : (
        <>
          <section className="bg-[#261912] border border-[#684632] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#684632]">
            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#F47732]" />
                Registered Accounts
              </div>
              <div className="text-2xl font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1.5">
                {users.length}
              </div>
              <div className="text-xs text-[#D8C2B2] mt-1 font-mono ciq-tabular">
                {users.filter((u) => u.role === 'ADMIN').length} ADMIN ·{' '}
                {users.filter((u) => u.role === 'USER').length} USER
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89] flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-[#FFAB70]" />
                Knowledge Graph
              </div>
              <div className="text-2xl font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1.5">
                {kgStats?.totalNodes ?? 0} nodes
              </div>
              <div className="text-xs text-[#D8C2B2] mt-1 font-mono ciq-tabular">
                {kgStats?.totalEdges ?? 0} edges · {kgStats?.crosswalksCount ?? 0} crosswalks
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Local ML Classifier
              </div>
              <div className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular mt-1.5">
                {localAcc != null ? `${(localAcc * 100).toFixed(1)}%` : 'Inactive'}
              </div>
              <div className="text-xs text-[#D8C2B2] mt-1 font-mono ciq-tabular">
                Macro-F1: {localF1 != null ? localF1.toFixed(3) : 'N/A'}
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Optional Python ML
              </div>
              <div className="text-sm font-semibold text-[#FFF0E5] mt-2">
                {mlStatus?.pythonMlService?.configured
                  ? mlStatus?.pythonMlService?.reachable
                    ? 'Connected'
                    : 'Offline (TS Fallback Active)'
                  : 'Not Configured (TS Active)'}
              </div>
              <div className="text-xs text-[#D8C2B2] mt-1">
                {mlStatus?.pythonMlService?.configured
                  ? 'Zero-downtime hybrid inference'
                  : 'Built-in TypeScript TF-IDF + LogReg'}
              </div>
            </div>
          </section>

          {latestDatasetChartData.length > 0 && (
            <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
              <SectionHeader
                title="Dataset Record Ingestion Overview"
                subtitle="Latest validated records vs. rejected malformed rows per source."
                action={
                  <div className="flex items-center gap-4 text-xs text-[#D8C2B2]">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs bg-[#F47732] inline-block"
                        aria-hidden="true"
                      />
                      Processed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs bg-[#FF847C] inline-block"
                        aria-hidden="true"
                      />
                      Rejected
                    </span>
                  </div>
                }
              />

              <div className="h-56 w-full pt-1">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={latestDatasetChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#684632" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#D8C2B2' }}
                      axisLine={{ stroke: '#684632' }}
                      tickLine={false}
                    />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={205}
                      tick={{ fontSize: 11, fill: '#FFF0E5' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(244, 119, 50, 0.08)' }}
                      contentStyle={{
                        backgroundColor: '#261912',
                        borderColor: '#684632',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#FFF0E5'
                      }}
                    />
                    <Bar
                      dataKey="processed"
                      name="Processed"
                      fill="#F47732"
                      barSize={14}
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="rejected"
                      name="Rejected"
                      fill="#FF847C"
                      barSize={14}
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <SectionHeader
              title={`User Accounts (${users.length})`}
              subtitle="Role assignments, redacted AI consent state, and registration timestamps."
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#684632] text-[#B99D89]">
                    <th className="py-2.5 pr-4 font-semibold">Name</th>
                    <th className="py-2.5 pr-4 font-semibold">Email</th>
                    <th className="py-2.5 pr-4 font-semibold">Role</th>
                    <th className="py-2.5 pr-4 font-semibold">AI PII Consent</th>
                    <th className="py-2.5 font-semibold">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#684632]">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-[#593522]/60">
                      <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">{u.name}</td>
                      <td className="py-2.5 pr-4 text-[#D8C2B2]">{u.email}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                            u.role === 'ADMIN' ? 'text-[#F47732]' : 'text-[#D8C2B2]'
                          }`}
                        >
                          {u.role === 'ADMIN' && <ShieldCheck className="w-3 h-3" />}
                          {u.role}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-[#D8C2B2]">
                        {u.piiConsentAi ? 'Enabled (redacted)' : 'Local only'}
                      </td>
                      <td className="py-2.5 text-[#B99D89] font-mono ciq-tabular">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <SectionHeader
              title="Dataset Ingestion & Validation Reports"
              subtitle="Per-source counts of accepted, rejected, and deduplicated records."
            />
            {ingestionReports.length === 0 ? (
              <p className="text-xs text-[#B99D89]">No ingestion reports logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#684632] text-[#B99D89]">
                      <th className="py-2.5 pr-4 font-semibold">Dataset</th>
                      <th className="py-2.5 px-3 font-semibold">Input</th>
                      <th className="py-2.5 px-3 font-semibold">Processed</th>
                      <th className="py-2.5 px-3 font-semibold">Rejected</th>
                      <th className="py-2.5 px-3 font-semibold">Duplicates</th>
                      <th className="py-2.5 px-3 font-semibold">Relations</th>
                      <th className="py-2.5 pl-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#684632] font-mono ciq-tabular">
                    {ingestionReports.slice(0, 10).map((r) => (
                      <tr key={r.id} className="hover:bg-[#593522]/60">
                        <td className="py-2.5 pr-4 font-sans font-semibold text-[#FFF0E5]">
                          {r.datasetName}
                        </td>
                        <td className="py-2.5 px-3 text-[#FFF0E5]">{r.inputRecords}</td>
                        <td className="py-2.5 px-3 text-[#F47732] font-semibold">
                          {r.processedRecords}
                        </td>
                        <td className="py-2.5 px-3 text-[#FF847C]">{r.rejectedRecords}</td>
                        <td className="py-2.5 px-3 text-[#D8C2B2]">{r.duplicateRecords}</td>
                        <td className="py-2.5 px-3 text-[#FFF0E5]">{r.relationshipsCount}</td>
                        <td className="py-2.5 pl-3 text-[#B99D89]">
                          {new Date(r.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <SectionHeader
              title="Recent Multi-Agent Critic Traces"
              subtitle="Audited Blackboard orchestration workflows and claim grounding counts."
            />
            {traces.length === 0 ? (
              <p className="text-xs text-[#B99D89]">No Blackboard execution traces logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#684632] text-[#B99D89]">
                      <th className="py-2.5 pr-4 font-semibold">Workflow</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 pr-4 font-semibold">Agent Pipeline</th>
                      <th className="py-2.5 pr-4 font-semibold">Critic Claims</th>
                      <th className="py-2.5 pr-4 font-semibold">Latency</th>
                      <th className="py-2.5 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#684632]">
                    {traces.slice(0, 10).map((t) => (
                      <tr key={t.traceId} className="hover:bg-[#593522]/60">
                        <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">{t.workflow}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`font-mono text-[11px] font-semibold uppercase ${
                              t.status === 'completed' ? 'text-[#4FD19B]' : 'text-[#FFAB70]'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono ciq-tabular text-[#FFF0E5]">
                          {t.steps.length}
                        </td>
                        <td className="py-2.5 pr-4 font-mono ciq-tabular text-[#FFF0E5]">
                          {t.criticReport.checkedClaims} checked ·{' '}
                          {t.criticReport.unsupportedClaims.length} flagged
                        </td>
                        <td className="py-2.5 pr-4 font-mono ciq-tabular text-[#D8C2B2]">
                          {t.totalDurationMs} ms
                        </td>
                        <td className="py-2.5 text-[#B99D89] font-mono ciq-tabular">
                          {new Date(t.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
