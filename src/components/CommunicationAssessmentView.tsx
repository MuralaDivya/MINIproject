import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Square,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MessageSquareQuote,
  Keyboard
} from 'lucide-react';
import { CommunicationAnalysisResult, CommunicationPrompt } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import { InlineNotice } from './ui/Primitives.js';

interface CommunicationAssessmentViewProps {
  onComplete: () => void;
}

const FALLBACK_PROMPTS: CommunicationPrompt[] = [
  {
    id: 'comm_star_01',
    title: 'Problem-Solving Story (STAR)',
    category: 'behavioral',
    prompt:
      'Tell me about a challenging project or technical problem you worked on. What was the situation, what steps did you take, and what was the result?',
    targetDurationSeconds: 120
  }
];

export const CommunicationAssessmentView: React.FC<CommunicationAssessmentViewProps> = ({ onComplete }) => {
  const [prompts, setPrompts] = useState<CommunicationPrompt[]>(FALLBACK_PROMPTS);
  const [selectedPromptId, setSelectedPromptId] = useState('comm_star_01');
  const [inputMode, setInputMode] = useState<'typed' | 'voice'>('typed');
  const [transcript, setTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [results, setResults] = useState<CommunicationAnalysisResult | null>(null);
  const [speechApiSupported, setSpeechApiSupported] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const timerIntervalRef = useRef<any>(null);

  useEffect(() => {
    apiFetch('/api/assessments/communication/prompts')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.prompts) && d.prompts.length > 0) {
          setPrompts(d.prompts);
          setSelectedPromptId(d.prompts[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event: any) => {
          let currentTranscript = '';
          for (let i = 0; i < event.results.length; i++) {
            currentTranscript += event.results[i][0].transcript + ' ';
          }
          setTranscript(currentTranscript.trim());
        };

        recognition.onerror = (event: any) => {
          if (event.error === 'not-allowed') {
            setErrorMsg('Microphone permission was denied. Switched to written mode so you can type your answer.');
            setInputMode('typed');
          }
          setIsRecording(false);
        };

        recognitionRef.current = recognition;
      } catch {
        setSpeechApiSupported(false);
      }
    } else {
      setSpeechApiSupported(false);
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      clearInterval(timerIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (isRecording) {
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(timerIntervalRef.current);
    }
    return () => clearInterval(timerIntervalRef.current);
  }, [isRecording]);

  const handleStartRecording = () => {
    setErrorMsg(null);
    setResults(null);
    setInputMode('voice');
    if (!transcript) setRecordingSeconds(0);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch {
        setIsRecording(true);
      }
    } else {
      setErrorMsg('Browser speech recognition is unavailable here. Switched to written mode.');
      setInputMode('typed');
    }
  };

  const handleStopRecording = () => {
    setIsRecording(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
  };

  const handleAnalyze = async () => {
    if (transcript.trim().length < 20) {
      setErrorMsg('Please speak or write at least 20 characters so we can evaluate your answer.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const payload: Record<string, any> = {
        transcript,
        promptId: selectedPromptId,
        inputMode
      };
      if (inputMode === 'voice') {
        payload.durationSeconds = Math.max(10, recordingSeconds || 30);
      }

      const res = await apiFetch('/api/assessments/communication/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.details || 'Could not analyze response.');
      }

      setResults(data.result);
      onComplete();
    } catch (e: any) {
      setErrorMsg(e.message || 'Communication analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  };

  const currentPrompt = prompts.find((p) => p.id === selectedPromptId) || prompts[0];

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-gradient-to-br from-[#432A20] via-[#4D3023] to-[#593522] border border-[#684632] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#FFAB70]">
            <MessageSquareQuote className="w-3.5 h-3.5 text-[#F47732]" />
            <span>Structured Interview Readiness</span>
          </div>
          <h2 className="text-2xl font-semibold text-[#FFF0E5] tracking-tight">Communication Test</h2>
          <p className="text-sm text-[#D8C2B2]">
            Choose Written Mode (STAR structure, vocabulary & clarity) or Spoken Mode (also measures speaking pace).
          </p>
        </div>

        {isRecording && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#522521] border border-[#FF847C]/45 text-[#FF847C] font-mono ciq-tabular text-xs font-semibold shrink-0">
            Recording · {formatTimer(recordingSeconds)}
          </div>
        )}
      </div>

      <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#FFAB70]">
          1. Choose an Interview Question
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {prompts.map((p) => {
            const active = selectedPromptId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPromptId(p.id);
                  setResults(null);
                }}
                className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#754126] border-[#F47732]'
                    : 'bg-[#261912] border-[#684632] hover:bg-[#593522]/70'
                }`}
              >
                <div className="text-sm font-semibold text-[#FFF0E5]">{p.title}</div>
                <div className="text-xs text-[#FFAB70] mt-1 font-mono ciq-tabular">
                  Suggested length: ~{p.targetDurationSeconds}s
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-4 rounded-lg bg-[#261912] border border-[#684632] flex items-start gap-3">
          <MessageSquareQuote className="w-5 h-5 text-[#F47732] shrink-0 mt-0.5" />
          <div className="text-sm text-[#FFF0E5] leading-relaxed">
            <span className="font-semibold text-[#FFAB70] block mb-0.5">Question:</span>
            "{currentPrompt.prompt}"
          </div>
        </div>
      </section>

      <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#684632]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#261912] border border-[#684632] p-1">
              <button
                type="button"
                onClick={() => {
                  if (isRecording) handleStopRecording();
                  setInputMode('typed');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  inputMode === 'typed'
                    ? 'bg-[#F47732] text-[#20120B]'
                    : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                Written Mode
              </button>
              <button
                type="button"
                disabled={!speechApiSupported}
                onClick={() => setInputMode('voice')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap ${
                  inputMode === 'voice'
                    ? 'bg-[#F47732] text-[#20120B]'
                    : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                Spoken Mode
              </button>
            </div>

            {inputMode === 'voice' && (
              <>
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    disabled={!speechApiSupported}
                    className="ciq-btn-ink px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5 text-[#F47732]" />
                    Start Mic
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D94A4A] hover:bg-[#B83838] text-[#FFF0E5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-white" />
                    Stop Mic
                  </button>
                )}
                <span className="text-xs text-[#FFAB70] font-mono ciq-tabular">
                  {formatTimer(recordingSeconds)}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isAnalyzing || transcript.trim().length < 20}
            className="ciq-btn-primary px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking Response...
              </>
            ) : (
              'Submit Response'
            )}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs text-[#D8C2B2]">
            <span className="font-semibold text-[#FFF0E5]">
              {inputMode === 'voice' ? 'Spoken Transcript' : 'Written Interview Response'}
            </span>
            <span className="font-mono ciq-tabular text-[#FFAB70]">
              {transcript.trim().split(/\s+/).filter(Boolean).length} words
            </span>
          </div>
          <textarea
            rows={5}
            placeholder={
              inputMode === 'voice'
                ? 'Click "Start Mic" to speak your answer aloud...'
                : 'Write or paste your structured interview response here (WPM is omitted for typed answers)...'
            }
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            className="ciq-input w-full p-3.5 text-sm leading-relaxed"
          />
        </div>

        {errorMsg && <InlineNotice tone="error">{errorMsg}</InlineNotice>}
      </section>

      {results && (
        <div className="space-y-5">
          <div className="bg-[#593522] border border-[#F47732]/65 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#4FD19B] font-semibold">Saved to your assessment history</div>
              <h3 className="text-xl font-semibold text-[#FFF0E5] mt-0.5">
                Communication Feedback ({results.inputMode === 'voice' ? 'Spoken Mode' : 'Written Mode'})
              </h3>
              <p className="text-sm text-[#D8C2B2] mt-1">
                Evaluated across {results.wordCount} words.
              </p>
            </div>
            <div className="text-left sm:text-right shrink-0 px-4 py-2.5 rounded-lg bg-[#261912] border border-[#684632]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B99D89]">
                Overall Score
              </div>
              <div className="text-3xl font-semibold text-[#F47732] font-mono ciq-tabular">
                {results.overallScore}%
              </div>
            </div>
          </div>

          <div className="bg-[#261912] border border-[#684632] rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#684632] text-sm">
            <div className="p-4">
              <div className="text-xs text-[#B99D89]">Speaking Pace</div>
              <div className="text-lg font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1">
                {results.wordsPerMinute != null ? `${results.wordsPerMinute} WPM` : 'N/A'}
              </div>
              <div className="text-xs text-[#FFAB70] capitalize mt-0.5">
                {results.inputMode === 'typed'
                  ? 'Written mode'
                  : results.wpmAssessment.replace(/_/g, ' ')}
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#B99D89]">Filler Words</div>
              <div className="text-lg font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1">
                {results.fillerWordDensity}%
              </div>
              <div className="text-xs text-[#D8C2B2] mt-0.5">
                {results.fillerWordsCount} detected
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#B99D89]">STAR Structure</div>
              <div className="text-lg font-semibold text-[#F47732] font-mono ciq-tabular mt-1">
                {results.structureStarScore}%
              </div>
              <div className="text-xs text-[#D8C2B2] mt-0.5">Situation · Action · Result</div>
            </div>

            <div className="p-4">
              <div className="text-xs text-[#B99D89]">Clarity & Relevance</div>
              <div className="text-lg font-semibold text-[#FFAB70] font-mono ciq-tabular mt-1">
                {results.contentRelevanceScore}%
              </div>
              <div className="text-xs text-[#D8C2B2] mt-0.5">Answer focus</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-[#432A20] border border-[#684632] rounded-xl p-5 space-y-2.5">
              <h4 className="text-sm font-semibold text-[#FFF0E5] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#4FD19B]" /> What Worked Well
              </h4>
              <ul className="space-y-1.5 text-sm text-[#D8C2B2] list-disc pl-5">
                {results.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>

            <div className="bg-[#432A20] border border-[#684632] rounded-xl p-5 space-y-2.5">
              <h4 className="text-sm font-semibold text-[#FFF0E5] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#FFAB70]" /> Suggestions to Improve
              </h4>
              <ul className="space-y-1.5 text-sm text-[#D8C2B2] list-disc pl-5">
                {results.actionableCoachingTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="bg-[#261912] border border-[#684632] rounded-xl p-4 text-sm text-[#D8C2B2] leading-relaxed">
            <span className="font-semibold text-[#FFAB70]">Summary: </span>
            {results.evidenceSummary}
          </div>
        </div>
      )}
    </div>
  );
};
