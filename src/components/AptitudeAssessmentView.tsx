import React, { useState, useEffect } from 'react';
import {
  Timer,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Check,
  Shuffle
} from 'lucide-react';
import { AptitudeResult } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import { InlineNotice, LoadingPanel } from './ui/Primitives.js';

interface QuestionClient {
  id: string;
  category: string;
  question: string;
  options: string[];
  difficulty: string;
}

interface AptitudeAssessmentViewProps {
  onComplete: () => void;
}

export const AptitudeAssessmentView: React.FC<AptitudeAssessmentViewProps> = ({ onComplete }) => {
  const [questions, setQuestions] = useState<QuestionClient[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isTestActive, setIsTestActive] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [results, setResults] = useState<AptitudeResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchQuestions = async (cat = categoryFilter, diff = difficultyFilter) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        category: cat,
        difficulty: diff,
        count: '12'
      });
      const res = await apiFetch(`/api/assessments/aptitude/questions?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setQuestions(data.questions || []);
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not load aptitude questions.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestions(categoryFilter, difficultyFilter);
  }, [categoryFilter, difficultyFilter]);

  useEffect(() => {
    let interval: any = null;
    if (isTestActive && !results) {
      interval = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isTestActive, results]);

  const handleStartTest = () => {
    setIsTestActive(true);
    setElapsedSeconds(0);
    setSelectedAnswers({});
    setCurrentIndex(0);
    setResults(null);
  };

  const handleRetakeNewDraw = async () => {
    setResults(null);
    setIsTestActive(false);
    setSelectedAnswers({});
    setCurrentIndex(0);
    await fetchQuestions(categoryFilter, difficultyFilter);
  };

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex
    }));
  };

  const handleSubmitTest = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/assessments/aptitude/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: selectedAnswers,
          questionIds: questions.map((q) => q.id),
          timeSpentSeconds: elapsedSeconds
        })
      });
      if (!res.ok) throw new Error(`Submission failed (HTTP ${res.status})`);
      const data = await res.json();
      setResults(data.result);
      setIsTestActive(false);
      onComplete();
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not submit test.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remaining = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remaining.toString().padStart(2, '0')}`;
  };

  const currentQ = questions[currentIndex];
  const answeredCount = Object.keys(selectedAnswers).length;

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-gradient-to-br from-[#432A20] via-[#4D3023] to-[#593522] border border-[#684632] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-[#FFF0E5] tracking-tight">Aptitude Test</h2>
          <p className="text-sm text-[#D8C2B2] mt-0.5">
            Practice quantitative reasoning, logical deduction, verbal clarity, and data interpretation.
          </p>
        </div>

        {isTestActive && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#261912] border border-[#684632] text-[#FFF0E5] font-mono ciq-tabular text-xs font-semibold shrink-0">
            <Timer className="w-4 h-4 text-[#F47732]" />
            <span>Time: {formatTimer(elapsedSeconds)}</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <LoadingPanel message="Sampling questions..." />
      ) : errorMsg ? (
        <InlineNotice tone="error">{errorMsg}</InlineNotice>
      ) : !isTestActive && !results ? (
        <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-6">
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[#FFF0E5]">Configure Practice Session</h3>
            <p className="text-sm text-[#D8C2B2] leading-relaxed">
              This session draws <strong className="text-[#FFAB70]">{questions.length} questions</strong> matching your selected topic and difficulty filters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#FFF0E5] mb-1.5">Topic Focus</label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="ciq-input w-full px-3 py-2"
              >
                <option value="all">Balanced Mix (All 4 Categories)</option>
                <option value="quantitative">Quantitative Reasoning</option>
                <option value="logical">Logical Deduction</option>
                <option value="verbal">Verbal Clarity</option>
                <option value="data_interpretation">Data Interpretation</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#FFF0E5] mb-1.5">Difficulty Level</label>
              <select
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
                className="ciq-input w-full px-3 py-2"
              >
                <option value="all">Mixed Difficulty (Easy, Medium, Hard)</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#684632]">
            <button
              type="button"
              onClick={() => fetchQuestions(categoryFilter, difficultyFilter)}
              className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#F47732]" /> Reshuffle Set
            </button>

            <button
              type="button"
              onClick={handleStartTest}
              disabled={questions.length === 0}
              className="ciq-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <span>Start Aptitude Test ({questions.length} Qs)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : isTestActive && currentQ ? (
        <div className="space-y-5">
          <div className="bg-[#432A20] border border-[#684632] rounded-xl p-4 space-y-3">
            <div className="flex justify-between items-center text-xs text-[#D8C2B2]">
              <span className="font-semibold text-[#FFF0E5]">
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span className="font-mono ciq-tabular text-[#FFAB70]">
                {answeredCount} / {questions.length} answered
              </span>
            </div>

            <div className="w-full h-2 bg-[#261912] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#F47732] transition-all duration-200"
                style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {questions.map((q, idx) => {
                const isAnswered = selectedAnswers[q.id] !== undefined;
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-7 h-7 rounded text-xs font-mono font-semibold flex items-center justify-center border transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-[#F47732] text-[#20120B] border-[#F47732]'
                        : isAnswered
                        ? 'bg-[#754126] text-[#FFAB70] border-[#F47732]/50'
                        : 'bg-[#261912] text-[#D8C2B2] border-[#684632] hover:border-[#875C42]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
            <div className="text-xs text-[#FFAB70] capitalize font-medium">
              {currentQ.category.replace('_', ' ')} · {currentQ.difficulty}
            </div>

            <h3 className="text-base font-semibold text-[#FFF0E5] leading-relaxed">{currentQ.question}</h3>

            <div className="space-y-2.5">
              {currentQ.options.map((opt, optIdx) => {
                const isSelected = selectedAnswers[currentQ.id] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => handleSelectOption(currentQ.id, optIdx)}
                    className={`w-full p-3.5 rounded-lg border text-sm text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#754126] border-[#F47732] text-[#FFF0E5] font-semibold'
                        : 'bg-[#261912] border-[#684632] hover:bg-[#593522]/70 text-[#FFF0E5]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded border flex items-center justify-center text-xs font-mono font-semibold shrink-0 ${
                          isSelected
                            ? 'border-[#F47732] bg-[#F47732] text-[#20120B]'
                            : 'border-[#684632] bg-[#432A20] text-[#FFAB70]'
                        }`}
                      >
                        {String.fromCharCode(65 + optIdx)}
                      </span>
                      <span>{opt}</span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#FFAB70]" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#684632] flex justify-between items-center">
              <button
                type="button"
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                disabled={currentIndex === 0}
                className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Previous
              </button>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                  className="ciq-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Next <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmitTest}
                  disabled={isSubmitting}
                  className="ciq-btn-primary px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmitting ? 'Scoring...' : 'Submit Answers'}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : results ? (
        <div className="space-y-6">
          <div className="bg-[#593522] border border-[#F47732]/65 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#4FD19B] font-semibold">Saved to your assessment history</div>
              <h3 className="text-xl font-semibold text-[#FFF0E5] mt-0.5">Your Aptitude Test Results</h3>
              <p className="text-sm text-[#D8C2B2] mt-1">
                You answered {results.correctCount} out of {results.totalQuestions} questions correctly in{' '}
                {formatTimer(results.timeSpentSeconds)}.
              </p>
            </div>

            <div className="text-left sm:text-right shrink-0 px-4 py-2.5 rounded-lg bg-[#261912] border border-[#684632]">
              <div className="text-[11px] uppercase tracking-wider text-[#B99D89]">Score</div>
              <div className="text-3xl font-semibold text-[#F47732] font-mono ciq-tabular">
                {results.overallScore}%
              </div>
            </div>
          </div>

          <div className="bg-[#432A20] border border-[#684632] rounded-xl divide-y divide-[#684632]">
            {Object.entries(results.categoryBreakdown).map(([cat, stats]) => (
              <div key={cat} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-[180px]">
                  <span className="text-sm font-semibold text-[#FFF0E5] capitalize">
                    {cat.replace('_', ' ')}
                  </span>
                  <div className="text-xs text-[#B99D89]">
                    {stats.correct} of {stats.total} correct
                  </div>
                </div>
                <div className="flex-1 max-w-md flex items-center gap-3">
                  <div className="flex-1 h-2 bg-[#261912] rounded-full overflow-hidden">
                    <div
                      className={`h-full ${stats.accuracy >= 60 ? 'bg-[#F47732]' : 'bg-[#FFAB70]'}`}
                      style={{ width: `${stats.accuracy}%` }}
                    />
                  </div>
                  <span className="font-mono ciq-tabular text-xs font-semibold text-[#FFAB70] w-10 text-right">
                    {stats.accuracy}%
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <h4 className="text-base font-semibold text-[#FFF0E5] pb-2 border-b border-[#684632]">
              Answer Explanations
            </h4>
            <div className="divide-y divide-[#684632]">
              {results.itemReview.map((item, idx) => (
                <div key={item.id} className="py-4 first:pt-1 last:pb-1 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[#FFF0E5]">
                      Q{idx + 1}. {item.question}
                    </span>
                    <span
                      className={`text-xs font-semibold shrink-0 inline-flex items-center gap-1 ${
                        item.isCorrect ? 'text-[#4FD19B]' : 'text-[#FF847C]'
                      }`}
                    >
                      {item.isCorrect ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {item.isCorrect ? 'Correct' : 'Incorrect'}
                    </span>
                  </div>

                  <div className="text-xs text-[#D8C2B2]">
                    Your answer:{' '}
                    <span className="font-medium text-[#FFF0E5]">
                      {item.selectedAnswerIndex !== null ? item.options[item.selectedAnswerIndex] : 'Skipped'}
                    </span>{' '}
                    · Correct answer:{' '}
                    <span className="font-medium text-[#4FD19B]">{item.options[item.correctAnswerIndex]}</span>
                  </div>

                  <p className="text-xs text-[#D8C2B2] bg-[#261912] border border-[#684632] p-3 rounded-lg">
                    {item.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRetakeNewDraw}
              className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#F47732]" /> Draw New Question Set
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
