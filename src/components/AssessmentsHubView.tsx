import React, { useState, useEffect } from 'react';
import { BrainCircuit, Code2, Mic, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { AptitudeAssessmentView } from './AptitudeAssessmentView.js';
import { TechnicalAssessmentView } from './TechnicalAssessmentView.js';
import { CommunicationAssessmentView } from './CommunicationAssessmentView.js';
import { PageMasthead } from './ui/Primitives.js';

interface AssessmentsHubViewProps {
  targetCareer?: string;
  onComplete: () => void;
}

type AssessmentType = 'hub' | 'aptitude' | 'technical' | 'communication';

export const AssessmentsHubView: React.FC<AssessmentsHubViewProps> = ({
  targetCareer,
  onComplete
}) => {
  const [activeTest, setActiveTest] = useState<AssessmentType>('hub');
  const [latestScores, setLatestScores] = useState<{
    aptitude?: { score: number; date: string };
    technical?: { score: number; date: string };
    communication?: { score: number; date: string };
  }>({});

  const loadLatest = () => {
    apiFetch('/api/assessments/latest')
      .then((r) => r.json())
      .then((d) => setLatestScores(d.latest || {}))
      .catch(() => {});
  };

  useEffect(() => {
    loadLatest();
  }, []);

  const handleTestFinished = () => {
    loadLatest();
    onComplete();
  };

  if (activeTest !== 'hub') {
    return (
      <div className="space-y-2">
        <div className="px-4 sm:px-8 lg:px-10 pt-6 max-w-5xl mx-auto">
          <button
            type="button"
            onClick={() => setActiveTest('hub')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#FFAB70] hover:text-[#F47732] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to All Assessments
          </button>
        </div>

        {activeTest === 'aptitude' && <AptitudeAssessmentView onComplete={handleTestFinished} />}
        {activeTest === 'technical' && (
          <TechnicalAssessmentView onComplete={handleTestFinished} targetCareer={targetCareer} />
        )}
        {activeTest === 'communication' && <CommunicationAssessmentView onComplete={handleTestFinished} />}
      </div>
    );
  }

  const tests = [
    {
      key: 'aptitude' as const,
      title: 'Aptitude Test',
      icon: BrainCircuit,
      measures: 'Measures problem-solving across quantitative reasoning, logic puzzles, verbal clarity, and data interpretation.',
      format: '12-question timed practice · Filter by topic or difficulty',
      latest: latestScores.aptitude
    },
    {
      key: 'technical' as const,
      title: 'Technical Test',
      icon: Code2,
      measures: 'Role-relevant questions spanning Data & ML, Full-Stack Web, Cloud & DevOps, and Core IT & Databases.',
      format: 'Domain-selected question sets · Aligned to your target role',
      latest: latestScores.technical
    },
    {
      key: 'communication' as const,
      title: 'Communication Test',
      icon: Mic,
      measures: 'Evaluates clarity, STAR story structure, filler words, and speaking pace when recorded aloud.',
      format: '1 interview prompt · Spoken or Written mode',
      latest: latestScores.communication
    }
  ];

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-5xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Skill Verification"
        title="Skills & Practice Assessments"
        description="Complete short structured assessments to benchmark your skills and receive immediate item-by-item explanations. Practice scores support learning planning and do not predict hiring outcomes."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {tests.map((test) => {
          const Icon = test.icon;
          return (
            <div
              key={test.key}
              className="bg-[#432A20] border border-[#684632] hover:border-[#F47732]/65 transition-colors rounded-xl p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#754126] border border-[#F47732]/50 text-[#FFAB70] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>

                <div>
                  <h3 className="text-base font-semibold text-[#FFF0E5]">{test.title}</h3>
                  <p className="text-xs text-[#FFAB70] mt-0.5">{test.format}</p>
                </div>

                <p className="text-sm text-[#D8C2B2] leading-relaxed">{test.measures}</p>
              </div>

              <div className="space-y-3 pt-4 border-t border-[#684632]">
                <div className="text-xs text-[#B99D89] flex items-center justify-between">
                  <span>Last result</span>
                  {test.latest ? (
                    <span className="font-mono ciq-tabular font-semibold text-[#FFAB70]">
                      {test.latest.score}% · {new Date(test.latest.date).toLocaleDateString()}
                    </span>
                  ) : (
                    <span>Not taken yet</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTest(test.key)}
                  className="ciq-btn-primary w-full py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  {test.latest ? 'Retake Test' : 'Start Test'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
