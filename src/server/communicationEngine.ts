import {
  generateGeminiText,
  isGeminiConfigured,
  sanitizeGeminiErrorMessage,
  GeminiClientLike
} from './gemini.js';
import { redactPIIForAI } from './resumeParser.js';
import { CommunicationPrompt, CommunicationAnalysisResult } from '../types/index.js';

export const COMMUNICATION_PROMPTS: CommunicationPrompt[] = [
  {
    id: 'comm_star_01',
    title: 'Problem-Solving Story (STAR)',
    category: 'behavioral',
    prompt: 'Tell me about a challenging project or technical problem you worked on. What was the situation, what steps did you take, and what was the result?',
    targetDurationSeconds: 120
  },
  {
    id: 'comm_exec_02',
    title: 'Explain a Technical Topic Simply',
    category: 'technical_explanation',
    prompt: 'Explain a technical idea (such as how a database, API, or machine learning model works) to someone without a technical background using plain language.',
    targetDurationSeconds: 90
  },
  {
    id: 'comm_conflict_03',
    title: 'Working Through a Disagreement',
    category: 'conflict_resolution',
    prompt: 'Describe a time you disagreed with a teammate about how to solve a problem. How did you handle the conversation and move forward?',
    targetDurationSeconds: 120
  }
];

export async function analyzeCommunicationTranscript(
  transcript: string,
  durationSeconds: number | undefined,
  promptId: string,
  inputMode: 'voice' | 'typed' = 'typed',
  allowExternalAi: boolean = true,
  options: { timeoutMs?: number; geminiClient?: GeminiClientLike } = {}
): Promise<CommunicationAnalysisResult> {
  const cleanedText = transcript.trim();
  if (cleanedText.length < 20) {
    throw new Error('Please provide a response of at least 20 characters so it can be evaluated.');
  }

  const words = cleanedText.split(/\s+/).filter((w) => w.length > 0);
  const wordCount = words.length;

  // Compute speaking pace ONLY when genuine voice mode & recording duration exist!
  const isVoice = inputMode === 'voice' && typeof durationSeconds === 'number' && durationSeconds >= 5;
  const effectiveDuration = isVoice ? durationSeconds! : null;
  const wordsPerMinute = isVoice ? Math.round(wordCount / Math.max(0.15, effectiveDuration! / 60)) : null;

  let wpmAssessment: CommunicationAnalysisResult['wpmAssessment'] = 'not_applicable';
  let wpmScore = 0;

  if (isVoice && wordsPerMinute !== null) {
    wpmAssessment = 'optimal';
    wpmScore = 95;
    if (wordsPerMinute < 90) {
      wpmAssessment = 'too_slow';
      wpmScore = 60;
    } else if (wordsPerMinute < 115) {
      wpmAssessment = 'slightly_slow';
      wpmScore = 80;
    } else if (wordsPerMinute > 185) {
      wpmAssessment = 'too_fast';
      wpmScore = 65;
    } else if (wordsPerMinute > 165) {
      wpmAssessment = 'slightly_fast';
      wpmScore = 82;
    }
  }

  // Filler word analysis
  const fillerDict = ['um', 'uh', 'like', 'you know', 'basically', 'actually', 'sort of', 'kind of', 'literally', 'honestly', 'i mean'];
  const lowerTranscript = cleanedText.toLowerCase();
  const detectedFillerWords: Array<{ word: string; count: number }> = [];
  let fillerWordsCount = 0;

  for (const filler of fillerDict) {
    const regex = new RegExp(`\\b${filler}\\b`, 'gi');
    const matches = lowerTranscript.match(regex);
    if (matches && matches.length > 0) {
      detectedFillerWords.push({ word: filler, count: matches.length });
      fillerWordsCount += matches.length;
    }
  }

  const fillerWordDensity = Math.round((fillerWordsCount / Math.max(1, wordCount)) * 1000) / 10;
  const fillerScore = Math.max(40, Math.min(98, Math.round(100 - fillerWordDensity * 6.5)));

  // Lexical diversity (TTR)
  const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))).size;
  const lexicalDiversityTTR = Math.round((uniqueWords / Math.max(1, wordCount)) * 100);

  const selectedPrompt = COMMUNICATION_PROMPTS.find((p) => p.id === promptId) || COMMUNICATION_PROMPTS[0];

  let qualitativeData: any = null;
  let evaluationMethod: 'gemini' | 'deterministic' = 'deterministic';

  if (allowExternalAi && (options.geminiClient || isGeminiConfigured())) {
    const redactedResponse = redactPIIForAI(cleanedText);
    const evaluationPrompt = `You are an Interview Communication Evaluator.
Analyze this ${isVoice ? 'spoken transcript' : 'written interview response'}.

QUESTION:
"${selectedPrompt.prompt}"

CANDIDATE RESPONSE:
"${redactedResponse}"

RETURN ONLY VALID JSON:
{
  "structureStarScore": <number 0-100 checking Situation, Task, Action, and Result clarity>,
  "clarityAndGrammarScore": <number 0-100 checking sentence clarity and grammar>,
  "contentRelevanceScore": <number 0-100 checking how directly the response answers the question>,
  "strengths": ["clear strength 1", "clear strength 2"],
  "weaknesses": ["area to improve 1", "area to improve 2"],
  "actionableCoachingTips": ["practical tip 1", "practical tip 2"],
  "evidenceSummary": "2 plain-English sentences referencing what the candidate actually wrote."
}`;

    try {
      const responseText = await generateGeminiText({
        prompt: evaluationPrompt,
        responseMimeType: 'application/json',
        timeoutMs: options.timeoutMs,
        client: options.geminiClient
      });

      if (responseText) {
        qualitativeData = JSON.parse(responseText.trim());
        evaluationMethod = 'gemini';
      }
    } catch (err: unknown) {
      console.warn(
        'Gemini communication evaluation unavailable, using deterministic scoring:',
        sanitizeGeminiErrorMessage(err)
      );
    }
  }

  if (!qualitativeData) {
    const sentences = cleanedText.split(/[.!?]+/).filter((s) => s.trim().length > 3);
    const hasSituationCue = /\b(when|while|during|project|team|company|university|problem)\b/i.test(lowerTranscript);
    const hasActionCue = /\b(built|created|analyzed|fixed|implemented|led|designed|tested|used|decided)\b/i.test(lowerTranscript);
    const hasResultCue = /\b(result|outcome|improved|reduced|increased|achieved|completed|learned|%|percent)\b/i.test(lowerTranscript);

    const starHits = [hasSituationCue, hasActionCue, hasResultCue].filter(Boolean).length;
    const structureStarScore = Math.min(92, 40 + starHits * 15 + (wordCount >= 40 ? 10 : 0));
    const clarityAndGrammarScore = Math.min(92, 55 + Math.min(20, sentences.length * 5) + (fillerWordDensity < 3 ? 12 : 0));
    const contentRelevanceScore = Math.min(90, 50 + (wordCount >= 35 ? 20 : 8) + starHits * 6);

    qualitativeData = {
      structureStarScore,
      clarityAndGrammarScore,
      contentRelevanceScore,
      strengths: [
        `Shared ${wordCount} words across ${Math.max(1, sentences.length)} sentence(s) (${lexicalDiversityTTR}% vocabulary diversity).`,
        fillerWordsCount === 0
          ? 'Concise phrasing with zero common filler words.'
          : `Detected ${fillerWordsCount} filler phrase(s) (${fillerWordDensity}% of words).`
      ],
      weaknesses: [
        !hasResultCue ? 'Add a clear, measurable outcome at the end of your response.' : 'Add more specifics on trade-offs you evaluated.',
        wordCount < 45 ? 'Expand with brief context so reviewers see the full STAR arc.' : 'Keep transitions crisp between Situation, Action, and Result.'
      ],
      actionableCoachingTips: [
        'Structure answers explicitly: Situation -> Task -> Action -> Result.',
        isVoice ? 'Maintain a steady 125–155 WPM speaking pace.' : 'Use active verbs and quantify impact where accurate.'
      ],
      evidenceSummary: isVoice
        ? `Evaluated spoken transcript (${wordCount} words, ${wordsPerMinute} WPM, ${fillerWordsCount} filler words) using STAR structure metrics.`
        : `Evaluated written response (${wordCount} words, ${lexicalDiversityTTR}% TTR, ${fillerWordsCount} filler phrases) without applying spoken WPM pace metrics.`
    };
  }

  const starScore = qualitativeData.structureStarScore || 70;
  const clarityScore = qualitativeData.clarityAndGrammarScore || 75;
  const relevanceScore = qualitativeData.contentRelevanceScore || 75;

  // Separate composite formulas for Voice (includes speaking pace) vs Typed (structure + clarity + conciseness)
  const overallScore = isVoice
    ? Math.round(
        wpmScore * 0.25 +
          fillerScore * 0.20 +
          starScore * 0.28 +
          ((clarityScore + relevanceScore) / 2) * 0.27
      )
    : Math.round(
        starScore * 0.35 +
          clarityScore * 0.30 +
          relevanceScore * 0.25 +
          fillerScore * 0.10
      );

  return {
    overallScore,
    inputMode: isVoice ? 'voice' : 'typed',
    wordCount,
    durationSeconds: effectiveDuration,
    wordsPerMinute,
    wpmAssessment,
    fillerWordsCount,
    fillerWordDensity,
    detectedFillerWords,
    lexicalDiversityTTR,
    structureStarScore: starScore,
    clarityAndGrammarScore: clarityScore,
    contentRelevanceScore: relevanceScore,
    strengths: qualitativeData.strengths || [],
    weaknesses: qualitativeData.weaknesses || [],
    actionableCoachingTips: qualitativeData.actionableCoachingTips || [],
    evidenceSummary: qualitativeData.evidenceSummary || '',
    evaluationMethod
  };
}
