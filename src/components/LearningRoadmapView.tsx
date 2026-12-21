import React, { useState, useEffect, useMemo } from 'react';
import { LearningRoadmapItem, LearningRoadmapResponse } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import {
  CheckCircle2,
  Check,
  Circle,
  ExternalLink,
  BookOpen,
  Clock,
  AlertTriangle,
  ArrowRight,
  GitBranch,
  CornerDownRight,
  Compass
} from 'lucide-react';
import { InlineNotice, LoadingPanel, PageMasthead, SectionHeader } from './ui/Primitives.js';
import { classifyLearningResourceType, formatOccupationProvenance } from '../lib/uiHelpers.js';

interface LearningRoadmapViewProps {
  targetCareer?: string;
  onProgressUpdated?: () => void;
}

type StageFilter = 'ALL' | 'Beginner' | 'Intermediate' | 'Advanced';

const STAGE_STYLES: Record<
  LearningRoadmapItem['difficulty'],
  {
    label: string;
    tagClass: string;
    cardSurfaceClass: string;
    subtitle: string;
  }
> = {
  Beginner: {
    label: 'Beginner',
    tagClass: 'bg-[#261912] text-[#FFAB70] border-[#FFAB70]/50',
    cardSurfaceClass: 'bg-[#432A20] border-[#684632] hover:border-[#FFAB70]/55',
    subtitle: 'Foundational Stage'
  },
  Intermediate: {
    label: 'Intermediate',
    tagClass: 'bg-[#754126] text-[#FFF0E5] border-[#F47732]/65',
    cardSurfaceClass: 'bg-[#593522]/85 border-[#684632] hover:border-[#F47732]/70',
    subtitle: 'Applied Stage'
  },
  Advanced: {
    label: 'Advanced',
    tagClass: 'bg-[#E65D25]/25 text-[#FFAB70] border-[#E65D25]',
    cardSurfaceClass: 'bg-[#65402B]/80 border-[#875C42] hover:border-[#E65D25]',
    subtitle: 'Specialized Stage'
  }
};

export const LearningRoadmapView: React.FC<LearningRoadmapViewProps> = ({
  targetCareer = '',
  onProgressUpdated
}) => {
  const [targetInput, setTargetInput] = useState(targetCareer);
  const [roadmap, setRoadmap] = useState<LearningRoadmapResponse | null>(null);
  const [stageFilter, setStageFilter] = useState<StageFilter>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [updatingSkill, setUpdatingSkill] = useState<string | null>(null);

  const loadRoadmap = async (target: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const q = target.trim() ? `?target=${encodeURIComponent(target.trim())}` : '';
      const res = await apiFetch(`/api/roadmap${q}`);
      if (!res.ok) throw new Error('Unable to load learning roadmap.');
      const data = await res.json();
      setRoadmap(data);
      setStageFilter('ALL');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load roadmap.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setTargetInput(targetCareer);
    loadRoadmap(targetCareer);
  }, [targetCareer]);

  const handleToggleCompleted = async (skillName: string, nextCompleted: boolean) => {
    if (!roadmap) return;
    setUpdatingSkill(skillName);
    try {
      const res = await apiFetch('/api/roadmap/progress', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skillName, completed: nextCompleted })
      });
      if (!res.ok) throw new Error('Could not save progress');
      const updatedItems = roadmap.items.map((item) =>
        item.skillName === skillName
          ? {
              ...item,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : undefined
            }
          : item
      );
      setRoadmap({
        ...roadmap,
        items: updatedItems,
        completedCount: updatedItems.filter((i) => i.completed).length
      });
      onProgressUpdated?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not update progress.');
    } finally {
      setUpdatingSkill(null);
    }
  };

  const scrollToStep = (stepId: string) => {
    const el = document.getElementById(`roadmap-step-${stepId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const metrics = useMemo(() => {
    if (!roadmap) {
      return {
        remainingCount: 0,
        progressPct: 0,
        totalHours: 0,
        completedHours: 0,
        remainingHours: 0,
        recommendedNext: null as LearningRoadmapItem | null,
        stageStats: {
          Beginner: { count: 0, hours: 0, completed: 0 },
          Intermediate: { count: 0, hours: 0, completed: 0 },
          Advanced: { count: 0, hours: 0, completed: 0 }
        },
        stepBySkillLower: new Map<string, LearningRoadmapItem>()
      };
    }

    let totalHours = 0;
    let completedHours = 0;
    const stageStats = {
      Beginner: { count: 0, hours: 0, completed: 0 },
      Intermediate: { count: 0, hours: 0, completed: 0 },
      Advanced: { count: 0, hours: 0, completed: 0 }
    };
    const stepBySkillLower = new Map<string, LearningRoadmapItem>();

    for (const item of roadmap.items) {
      const hrs = Number(item.estimatedHours || 0);
      totalHours += hrs;
      if (item.completed) completedHours += hrs;

      const bucket = stageStats[item.difficulty] || stageStats.Intermediate;
      bucket.count += 1;
      bucket.hours += hrs;
      if (item.completed) bucket.completed += 1;

      stepBySkillLower.set(item.skillName.toLowerCase().trim(), item);
    }

    const remainingCount = Math.max(0, roadmap.totalItems - roadmap.completedCount);
    const progressPct =
      roadmap.totalItems > 0
        ? Math.round((roadmap.completedCount / roadmap.totalItems) * 100)
        : 0;
    const remainingHours = Math.max(0, totalHours - completedHours);

    const readyUncompleted = roadmap.items.find(
      (i) => !i.completed && (!i.unmetPrerequisites || i.unmetPrerequisites.length === 0)
    );
    const recommendedNext = readyUncompleted || roadmap.items.find((i) => !i.completed) || null;

    return {
      remainingCount,
      progressPct,
      totalHours,
      completedHours,
      remainingHours,
      recommendedNext,
      stageStats,
      stepBySkillLower
    };
  }, [roadmap]);

  const provenance = roadmap
    ? formatOccupationProvenance(
        roadmap.targetOccupation.datasetSource,
        roadmap.targetOccupation.code
      )
    : null;

  const visibleItems = useMemo(() => {
    if (!roadmap) return [];
    if (stageFilter === 'ALL') return roadmap.items;
    return roadmap.items.filter((i) => i.difficulty === stageFilter);
  }, [roadmap, stageFilter]);

  const activeStages = (['Beginner', 'Intermediate', 'Advanced'] as const).filter(
    (s) => metrics.stageStats[s].count > 0
  );

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Structured Study Plan"
        title="Learning Roadmap"
        description="Prerequisite-ordered skill development timeline tailored to close gaps for your target occupation."
        actions={
          roadmap ? (
            <div className="text-left md:text-right shrink-0 min-w-[185px] px-4 py-3 rounded-lg bg-[#261912]/80 border border-[#684632] space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Overall Progress
              </div>
              <div className="text-lg font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                {roadmap.completedCount} / {roadmap.totalItems} completed
              </div>
              <div className="w-full h-2 bg-[#432A20] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#E65D25] to-[#F47732] transition-all rounded-full"
                  style={{ width: `${metrics.progressPct}%` }}
                />
              </div>
            </div>
          ) : undefined
        }
        footer={
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadRoadmap(targetInput);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                placeholder="Change target role (e.g. Data Analyst, Software Engineer, 15-2051.01)..."
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="ciq-input flex-1 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="ciq-btn-primary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                Update Roadmap
              </button>
            </form>

            {roadmap && provenance && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#D8C2B2]">
                <div>
                  Target career:{' '}
                  <span className="font-semibold text-[#FFF0E5]">
                    {roadmap.targetOccupation.title}
                  </span>{' '}
                  <span className="text-[#875C42]">·</span> {provenance.standardLabel} (
                  <span className="font-mono ciq-tabular text-[#FFAB70]">{provenance.codeLabel}</span>)
                </div>
                {provenance.referenceUrl && (
                  <a
                    href={provenance.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#F47732] hover:text-[#FFAB70] hover:underline"
                  >
                    Official Standard <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        }
      />

      {isLoading ? (
        <LoadingPanel message="Building your personalized learning timeline..." />
      ) : errorMsg ? (
        <InlineNotice tone="error">{errorMsg}</InlineNotice>
      ) : roadmap ? (
        <>
          {/* Progress & Study Hours Ledger */}
          <section className="bg-[#261912] border border-[#684632] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#684632]">
            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Completed Steps
              </div>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular">
                  {roadmap.completedCount}
                </span>
                <span className="text-xs text-[#D8C2B2] font-mono ciq-tabular">
                  of {roadmap.totalItems} ({metrics.progressPct}%)
                </span>
              </div>
              <div className="text-xs text-[#B99D89] mt-1">
                {metrics.completedHours > 0
                  ? `${metrics.completedHours} hrs completed`
                  : 'Mark completed steps below'}
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Remaining Steps
              </div>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-2xl font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                  {metrics.remainingCount}
                </span>
                <span className="text-xs text-[#D8C2B2]">to complete</span>
              </div>
              <div className="text-xs text-[#B99D89] mt-1 truncate">
                {activeStages.length > 0
                  ? activeStages
                      .map((s) => `${metrics.stageStats[s].count} ${s}`)
                      .join(' · ')
                  : 'No active steps'}
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Estimated Study Hours
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1.5">
                <span className="text-xl sm:text-2xl font-semibold text-[#FFAB70] font-mono ciq-tabular whitespace-nowrap">
                  {metrics.totalHours} hrs
                </span>
                <span className="text-xs text-[#D8C2B2] font-mono ciq-tabular">total</span>
              </div>
              <div className="text-xs text-[#B99D89] mt-1 font-mono ciq-tabular">
                {metrics.remainingHours} hrs remaining
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                Recommended Next
              </div>
              {metrics.recommendedNext ? (
                <>
                  <div className="text-sm font-semibold text-[#FFF0E5] mt-1.5 truncate">
                    Step {String(metrics.recommendedNext.order).padStart(2, '0')} ·{' '}
                    {metrics.recommendedNext.skillName}
                  </div>
                  <div className="text-xs text-[#F47732] mt-1 font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setStageFilter('ALL');
                        setTimeout(() => scrollToStep(metrics.recommendedNext!.id), 40);
                      }}
                      className="inline-flex items-center gap-1 hover:text-[#FFAB70] hover:underline cursor-pointer"
                    >
                      Jump to activity <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold text-[#4FD19B] mt-1.5">
                    Roadmap Complete
                  </div>
                  <div className="text-xs text-[#B99D89] mt-1">All listed steps finished</div>
                </>
              )}
            </div>
          </section>

          {roadmap.items.length === 0 ? (
            <div className="bg-[#432A20] border border-[#684632] rounded-xl p-8 text-center text-sm text-[#D8C2B2]">
              No missing skills were found for this occupation based on your current profile. Try
              another target career above.
            </div>
          ) : (
            <>
              {/* Recommended Next Learning Activity Focus */}
              {metrics.recommendedNext && (
                <section className="bg-gradient-to-r from-[#593522] via-[#754126] to-[#593522] border border-[#F47732]/70 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#FFAB70]">
                        <Compass className="w-3.5 h-3.5 text-[#F47732]" />
                        <span>Recommended Next Learning Activity</span>
                        <span className="text-[#875C42]">·</span>
                        <span className="font-mono ciq-tabular">
                          Step {String(metrics.recommendedNext.order).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-semibold text-[#FFF0E5]">
                          {metrics.recommendedNext.skillName}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            STAGE_STYLES[metrics.recommendedNext.difficulty].tagClass
                          }`}
                        >
                          {metrics.recommendedNext.difficulty}
                        </span>
                        <span className="text-xs font-mono ciq-tabular text-[#D8C2B2] inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#F47732]" />
                          ~{metrics.recommendedNext.estimatedHours} hrs
                        </span>
                      </div>
                      <p className="text-sm text-[#D8C2B2] leading-relaxed max-w-3xl">
                        {metrics.recommendedNext.whyItMatters}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {metrics.recommendedNext.resources[0] && (
                        <a
                          href={metrics.recommendedNext.resources[0].url}
                          target="_blank"
                          rel="noreferrer"
                          className="ciq-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Start Learning
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleCompleted(
                            metrics.recommendedNext!.skillName,
                            !metrics.recommendedNext!.completed
                          )
                        }
                        disabled={updatingSkill === metrics.recommendedNext.skillName}
                        className="ciq-btn-ink px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Circle className="w-3.5 h-3.5 text-[#FFAB70]" />
                        Mark Complete
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* Stage Filter & Connected Timeline */}
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <SectionHeader
                    title="Connected Learning Timeline"
                    subtitle="Ordered from prerequisite foundations to role-specific skills."
                  />

                  <div className="flex flex-wrap items-center gap-1.5 bg-[#261912] border border-[#684632] rounded-lg p-1">
                    <button
                      type="button"
                      onClick={() => setStageFilter('ALL')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        stageFilter === 'ALL'
                          ? 'bg-[#F47732] text-[#20120B] font-semibold'
                          : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
                      }`}
                    >
                      All Stages ({roadmap.totalItems})
                    </button>
                    {activeStages.map((stage) => {
                      const st = metrics.stageStats[stage];
                      const active = stageFilter === stage;
                      return (
                        <button
                          key={stage}
                          type="button"
                          onClick={() => setStageFilter(stage)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap font-mono ciq-tabular ${
                            active
                              ? 'bg-[#F47732] text-[#20120B] font-semibold'
                              : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
                          }`}
                        >
                          {stage} ({st.count} · {st.hours}h)
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vertical Timeline Track */}
                <div className="relative space-y-0">
                  {visibleItems.map((item, idx) => {
                    const isLast = idx === visibleItems.length - 1;
                    const firstIndexForStage = visibleItems.findIndex(
                      (candidate) => candidate.difficulty === item.difficulty
                    );
                    const isFirstAppearanceOfStage = firstIndexForStage === idx;
                    const isRecommended = metrics.recommendedNext?.id === item.id;
                    const stageMeta = STAGE_STYLES[item.difficulty];
                    const hasUnmet =
                      !item.completed &&
                      item.unmetPrerequisites &&
                      item.unmetPrerequisites.length > 0;

                    return (
                      <div key={item.id} id={`roadmap-step-${item.id}`} className="relative">
                        {stageFilter === 'ALL' && isFirstAppearanceOfStage && (
                          <div className="flex items-center gap-3 pb-3 pt-3 first:pt-0">
                            <div className="w-9 sm:w-10 flex justify-center shrink-0">
                              <span
                                className={`w-2.5 h-2.5 rounded-xs border ${stageMeta.tagClass}`}
                                aria-hidden="true"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className={`px-2.5 py-0.5 rounded border font-semibold ${stageMeta.tagClass}`}
                              >
                                {stageMeta.label} Stage
                              </span>
                              <span className="text-[#D8C2B2]">
                                {stageMeta.subtitle} · {metrics.stageStats[item.difficulty].count}{' '}
                                {metrics.stageStats[item.difficulty].count === 1 ? 'step' : 'steps'} ·{' '}
                                <span className="font-mono ciq-tabular text-[#FFAB70]">
                                  {metrics.stageStats[item.difficulty].hours} hrs
                                </span>
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="flex items-stretch gap-3 sm:gap-4">
                          {/* Timeline Rail + Node */}
                          <div className="w-9 sm:w-10 shrink-0 flex flex-col items-center">
                            <div
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-mono ciq-tabular font-semibold shrink-0 z-10 transition-colors ${
                                item.completed
                                  ? 'bg-[#E65D25] border-[#F47732] text-[#FFF0E5]'
                                  : isRecommended
                                  ? 'bg-[#F47732] border-[#FFAB70] text-[#20120B] ring-4 ring-[#754126]'
                                  : 'bg-[#261912] border-[#875C42] text-[#FFF0E5]'
                              }`}
                              aria-hidden="true"
                            >
                              {item.completed ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                String(item.order).padStart(2, '0')
                              )}
                            </div>
                            {!isLast && (
                              <div
                                className={`w-0.5 flex-1 min-h-[24px] my-1 rounded-full ${
                                  item.completed ? 'bg-[#F47732]/75' : 'bg-[#684632]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </div>

                          {/* Step Content Panel */}
                          <div className={`flex-1 min-w-0 ${isLast ? 'pb-0' : 'pb-5'}`}>
                            <article
                              className={`rounded-xl border p-5 sm:p-6 transition-colors space-y-4 ${
                                item.completed
                                  ? 'bg-[#3B2319] border-[#F47732]/45'
                                  : isRecommended
                                  ? 'bg-[#593522] border-[#F47732] shadow-[0_2px_10px_rgba(244,119,50,0.16)]'
                                  : stageMeta.cardSurfaceClass
                              }`}
                            >
                              {/* Top Metadata & Completion Action */}
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#B99D89]">
                                    <span className="font-mono font-semibold text-[#F47732]">
                                      Step {String(item.order).padStart(2, '0')}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${stageMeta.tagClass}`}
                                    >
                                      {item.difficulty}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-mono ciq-tabular text-[#D8C2B2]">
                                      <Clock className="w-3.5 h-3.5 text-[#FFAB70]" /> ~
                                      {item.estimatedHours} hrs
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        item.importance === 'critical'
                                          ? 'text-[#FFAB70] font-semibold'
                                          : 'capitalize text-[#D8C2B2]'
                                      }
                                    >
                                      {item.importance === 'critical'
                                        ? 'High priority'
                                        : `${item.importance} priority`}
                                    </span>
                                    {isRecommended && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#F47732] font-semibold">
                                          Recommended next
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  <h3
                                    className={`text-base sm:text-lg font-semibold ${
                                      item.completed
                                        ? 'line-through text-[#B99D89]'
                                        : 'text-[#FFF0E5]'
                                    }`}
                                  >
                                    {item.skillName}
                                  </h3>
                                </div>

                                <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleCompleted(item.skillName, !item.completed)
                                    }
                                    disabled={updatingSkill === item.skillName}
                                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                                      item.completed
                                        ? 'bg-[#754126] border border-[#F47732] text-[#FFF0E5] hover:bg-[#E65D25]'
                                        : isRecommended
                                        ? 'ciq-btn-primary'
                                        : 'ciq-btn-ink'
                                    }`}
                                  >
                                    {item.completed ? (
                                      <>
                                        <CheckCircle2 className="w-4 h-4 text-[#FFAB70]" />
                                        Completed
                                      </>
                                    ) : (
                                      <>
                                        <Circle
                                          className={`w-4 h-4 ${
                                            isRecommended ? 'text-current' : 'text-[#F47732]'
                                          }`}
                                        />
                                        Mark Complete
                                      </>
                                    )}
                                  </button>
                                  {item.completed && item.completedAt && (
                                    <span className="text-[11px] font-mono ciq-tabular text-[#FFAB70]">
                                      Done {new Date(item.completedAt).toLocaleDateString()}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <p className="text-sm text-[#D8C2B2] leading-relaxed">
                                {item.whyItMatters}
                              </p>

                              {/* Visually Connected Prerequisite Dependencies */}
                              {item.prerequisites.length > 0 && (
                                <div
                                  className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
                                    hasUnmet
                                      ? 'bg-[#52341C]/85 border-[#FFAB70]/45'
                                      : 'bg-[#261912]/80 border-[#684632]'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 font-semibold text-[#FFF0E5]">
                                    <GitBranch
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        hasUnmet ? 'text-[#FFAB70]' : 'text-[#F47732]'
                                      }`}
                                    />
                                    <span>Prerequisite Dependencies</span>
                                  </div>

                                  <div className="pl-2 space-y-1">
                                    {item.prerequisites.map((prereq) => {
                                      const isUnmet =
                                        !item.completed &&
                                        item.unmetPrerequisites?.some(
                                          (u) => u.toLowerCase() === prereq.toLowerCase()
                                        );
                                      const linkedStep = metrics.stepBySkillLower.get(
                                        prereq.toLowerCase().trim()
                                      );

                                      return (
                                        <div
                                          key={prereq}
                                          className="flex items-start gap-2 text-xs"
                                        >
                                          <CornerDownRight
                                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                              isUnmet ? 'text-[#FFAB70]' : 'text-[#4FD19B]'
                                            }`}
                                          />
                                          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                            <span
                                              className={
                                                isUnmet
                                                  ? 'font-medium text-[#FFAB70]'
                                                  : 'text-[#D8C2B2]'
                                              }
                                            >
                                              {prereq}
                                            </span>
                                            <span
                                              className={`font-mono text-[11px] shrink-0 ${
                                                isUnmet ? 'text-[#F47732]' : 'text-[#4FD19B]'
                                              }`}
                                            >
                                              {isUnmet ? 'Complete first' : 'Ready'}
                                            </span>
                                            {linkedStep && (
                                              <button
                                                type="button"
                                                onClick={() => scrollToStep(linkedStep.id)}
                                                className="text-[11px] font-mono font-semibold text-[#FFAB70] hover:text-[#F47732] hover:underline cursor-pointer shrink-0"
                                              >
                                                → Step {String(linkedStep.order).padStart(2, '0')}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {hasUnmet && (
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#FFAB70] pt-0.5">
                                      <AlertTriangle className="w-3 h-3 text-[#F47732] shrink-0" />
                                      <span>
                                        Recommended to finish {item.unmetPrerequisites!.join(', ')}{' '}
                                        before starting this step.
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Compact Organized Learning Resources */}
                              {item.resources.length > 0 && (
                                <div className="space-y-2 pt-1">
                                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                                    Verified Learning Resources ({item.resources.length})
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    {item.resources.map((res, rIdx) => {
                                      const resourceType = classifyLearningResourceType(res);
                                      return (
                                        <a
                                          key={rIdx}
                                          href={res.url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#261912] border border-[#684632] hover:border-[#F47732] hover:bg-[#754126]/65 transition-colors"
                                        >
                                          <div className="flex items-start gap-2.5 min-w-0">
                                            <BookOpen className="w-3.5 h-3.5 text-[#F47732] shrink-0 mt-0.5" />
                                            <div className="min-w-0">
                                              <div className="text-xs font-semibold text-[#FFF0E5] group-hover:text-[#FFAB70] truncate">
                                                {res.title}
                                              </div>
                                              <div className="text-[11px] text-[#B99D89] mt-0.5 flex items-center gap-1.5">
                                                <span className="truncate">{res.provider}</span>
                                                <span aria-hidden="true">·</span>
                                                <span className="text-[#FFAB70] font-medium shrink-0">
                                                  {resourceType}
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                          <ExternalLink className="w-3.5 h-3.5 text-[#B99D89] group-hover:text-[#F47732] shrink-0" />
                                        </a>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </article>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
};
