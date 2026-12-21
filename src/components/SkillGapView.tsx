import React, { useState, useEffect } from 'react';
import { SkillGapItem } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import {
  CheckCircle2,
  AlertCircle,
  Search,
  TrendingUp,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import { InlineNotice, LoadingPanel, PageMasthead } from './ui/Primitives.js';
import { formatOccupationProvenance, formatSkillGapReason } from '../lib/uiHelpers.js';

interface SkillGapViewProps {
  initialTarget?: string;
  onNavigateToRoadmap?: (targetCode: string) => void;
}

export const SkillGapView: React.FC<SkillGapViewProps> = ({
  initialTarget = '15-2051.01',
  onNavigateToRoadmap
}) => {
  const [targetCode, setTargetCode] = useState(initialTarget);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllMissing, setShowAllMissing] = useState(false);
  const [occupationOptions, setOccupationOptions] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [gapData, setGapData] = useState<{
    occupation: { title: string; code: string; datasetSource: string; description: string; sourceUri?: string };
    strongSkills: SkillGapItem[];
    moderateSkills: SkillGapItem[];
    missingSkills: SkillGapItem[];
    totalRequiredCount: number;
    gapCoveragePercent: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchSkillGap = async (code: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setShowAllMissing(false);
    try {
      const res = await apiFetch(`/api/career/skill-gap?target=${encodeURIComponent(code)}`);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      setGapData(data);
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not load skill gap details.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      const q = searchQuery.trim();
      apiFetch(`/api/occupations/list?limit=30${q ? `&q=${encodeURIComponent(q)}` : ''}`)
        .then((r) => r.json())
        .then((d) => setOccupationOptions(d.occupations || []))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    setTargetCode(initialTarget);
  }, [initialTarget]);

  useEffect(() => {
    fetchSkillGap(targetCode);
  }, [targetCode]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setTargetCode(searchQuery.trim());
    }
  };

  const visibleMissing = gapData
    ? showAllMissing
      ? gapData.missingSkills
      : gapData.missingSkills.slice(0, 10)
    : [];

  const provenance = gapData
    ? formatOccupationProvenance(gapData.occupation.datasetSource, gapData.occupation.code)
    : null;

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-5xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Competency Benchmarking"
        title="Skill Gap Analysis"
        description="Compare your current skills against the competencies expected for your target career."
        footer={
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#D8C2B2]">Popular roles:</span>
              {[
                { code: '15-2051.01', label: 'Business Intelligence Analyst' },
                { code: '15-2051.00', label: 'Data Scientist' },
                { code: '15-1252.00', label: 'Software Developer' }
              ].map((role) => (
                <button
                  key={role.code}
                  type="button"
                  onClick={() => setTargetCode(role.code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    targetCode === role.code
                      ? 'bg-[#F47732] text-[#20120B] border-[#F47732]'
                      : 'bg-[#261912] text-[#FFF0E5] border-[#684632] hover:border-[#F47732]/60'
                  }`}
                >
                  {role.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <input
                type="text"
                list="skillgap-occupations"
                placeholder="Search any occupation..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="ciq-input px-3 py-1.5 text-xs w-60"
              />
              <datalist id="skillgap-occupations">
                {occupationOptions.map((o) => (
                  <option key={o.id} value={o.title} />
                ))}
              </datalist>
              <button
                type="submit"
                className="ciq-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                Check
              </button>
            </form>
          </div>
        }
      />

      {isLoading ? (
        <LoadingPanel message="Checking your skills against this career..." />
      ) : errorMsg ? (
        <InlineNotice tone="error">{errorMsg}</InlineNotice>
      ) : gapData ? (
        <>
          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#D8C2B2]">
                  <span>{provenance?.standardLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono ciq-tabular text-[#FFAB70]">{provenance?.codeLabel}</span>
                  {provenance?.referenceUrl && (
                    <a
                      href={provenance.referenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#F47732] hover:text-[#FFAB70] hover:underline font-medium"
                    >
                      Official Profile <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <h3 className="text-xl font-semibold text-[#FFF0E5] mt-0.5">{gapData.occupation.title}</h3>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right px-3.5 py-2 rounded-lg bg-[#261912] border border-[#684632]">
                  <div className="text-[11px] uppercase tracking-wider text-[#B99D89]">Skills Covered</div>
                  <div className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular">
                    {gapData.gapCoveragePercent}%
                  </div>
                </div>
                {onNavigateToRoadmap && (
                  <button
                    type="button"
                    onClick={() => onNavigateToRoadmap(gapData.occupation.code)}
                    className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    Learning Roadmap <ArrowRight className="w-3.5 h-3.5 text-[#F47732]" />
                  </button>
                )}
              </div>
            </div>

            <p className="text-sm text-[#D8C2B2] leading-relaxed">{gapData.occupation.description}</p>

            <div className="space-y-2.5 pt-4 border-t border-[#684632]">
              <div className="flex flex-wrap justify-between gap-3 text-xs text-[#D8C2B2] ciq-tabular">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#4FD19B] inline-block" aria-hidden="true" />
                  Already have: <strong className="text-[#FFF0E5]">{gapData.strongSkills.length}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#FFAB70] inline-block" aria-hidden="true" />
                  To improve: <strong className="text-[#FFF0E5]">{gapData.moderateSkills.length}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E65D25] inline-block" aria-hidden="true" />
                  Missing: <strong className="text-[#F47732]">{gapData.missingSkills.length}</strong>
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#261912] border border-[#684632] rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-[#4FD19B]"
                  style={{ width: `${(gapData.strongSkills.length / Math.max(1, gapData.totalRequiredCount)) * 100}%` }}
                />
                <div
                  className="h-full bg-[#FFAB70]"
                  style={{ width: `${(gapData.moderateSkills.length / Math.max(1, gapData.totalRequiredCount)) * 100}%` }}
                />
                <div
                  className="h-full bg-[#E65D25]"
                  style={{ width: `${(gapData.missingSkills.length / Math.max(1, gapData.totalRequiredCount)) * 100}%` }}
                />
              </div>
            </div>
          </section>

          <section className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#F47732]" />
                Skills I Am Missing ({gapData.missingSkills.length})
              </h3>
              {gapData.missingSkills.length > 10 && (
                <button
                  type="button"
                  onClick={() => setShowAllMissing((prev) => !prev)}
                  className="text-xs font-semibold text-[#FFAB70] hover:text-[#F47732] hover:underline cursor-pointer"
                >
                  {showAllMissing
                    ? 'Show top 10 priorities'
                    : `Show all ${gapData.missingSkills.length} skills`}
                </button>
              )}
            </div>

            {gapData.missingSkills.length === 0 ? (
              <p className="text-sm text-[#D8C2B2]">
                {gapData.totalRequiredCount === 0
                  ? 'This occupation entry does not include a structured skill list in the dataset. Try selecting an O*NET role above.'
                  : 'You already cover the main listed skills for this career.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#684632] text-xs text-[#B99D89]">
                      <th className="py-2 pr-4 font-semibold">Skill</th>
                      <th className="py-2 pr-4 font-semibold">Priority</th>
                      <th className="py-2 font-semibold">Relevance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#684632]">
                    {visibleMissing.map((item, idx) => (
                      <tr key={idx} className="hover:bg-[#432A20]/60">
                        <td className="py-2.5 pr-4 font-medium text-[#FFF0E5]">{item.skillName}</td>
                        <td className="py-2.5 pr-4 text-xs whitespace-nowrap">
                          <span
                            className={
                              item.importance === 'critical'
                                ? 'text-[#FFAB70] font-semibold'
                                : 'text-[#D8C2B2] font-medium capitalize'
                            }
                          >
                            {item.importance === 'critical' ? 'High priority' : `${item.importance} priority`}
                          </span>
                          {item.importanceScore != null && (
                            <span className="ml-1.5 font-mono ciq-tabular text-[#B99D89]">
                              ({item.importanceScore.toFixed(1)}/5)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-xs text-[#D8C2B2]">
                          {formatSkillGapReason(item.reason)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2 pb-2 border-b border-[#684632]">
                <CheckCircle2 className="w-4 h-4 text-[#4FD19B]" />
                Skills I Already Have ({gapData.strongSkills.length})
              </h3>
              {gapData.strongSkills.length === 0 ? (
                <p className="text-sm text-[#B99D89]">No matching technical skills on your profile yet.</p>
              ) : (
                <ul className="divide-y divide-[#684632] text-sm">
                  {gapData.strongSkills.map((item, idx) => (
                    <li key={idx} className="py-2.5 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-[#FFF0E5]">{item.skillName}</div>
                        {item.evidenceSources && item.evidenceSources.length > 0 && (
                          <div className="text-xs text-[#B99D89] mt-0.5">
                            {item.evidenceSources[0]}
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          item.evidenceTier === 'verified' || item.evidenceTier === 'corroborated'
                            ? 'text-[#4FD19B]'
                            : 'text-[#D8C2B2]'
                        }`}
                      >
                        {item.evidenceTier === 'verified'
                          ? 'Verified'
                          : item.evidenceTier === 'corroborated'
                          ? 'Evidenced'
                          : 'Listed'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2 pb-2 border-b border-[#684632]">
                <TrendingUp className="w-4 h-4 text-[#FFAB70]" />
                Skills I Need to Improve ({gapData.moderateSkills.length})
              </h3>
              {gapData.moderateSkills.length === 0 ? (
                <p className="text-sm text-[#B99D89]">No partially matched skills for this role.</p>
              ) : (
                <ul className="divide-y divide-[#684632] text-sm">
                  {gapData.moderateSkills.map((item, idx) => (
                    <li key={idx} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-[#FFF0E5]">{item.skillName}</span>
                      <span className="text-xs text-[#FFAB70] font-semibold">Strengthen</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
};
