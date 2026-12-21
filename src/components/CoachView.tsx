import React, { useState, useEffect } from 'react';
import { UserProfile, ChatMessageRecord } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import { Send, Bot, User, Trash2, ShieldCheck } from 'lucide-react';

interface CoachViewProps {
  profile: UserProfile;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  citations?: string[];
  fallbackUsed?: boolean;
  timestamp: string;
}

function renderInlineTokens(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#FFAB70]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[#261912] border border-[#684632] text-[#FFAB70] font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[#F47732] font-semibold leading-relaxed" aria-hidden="true">
                •
              </span>
              <span className="flex-1">{renderInlineTokens(bulletMatch[1])}</span>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        return <p key={idx}>{renderInlineTokens(line)}</p>;
      })}
    </div>
  );
}

export const CoachView: React.FC<CoachViewProps> = ({ profile }) => {
  const defaultGreeting: ChatMessage = {
    id: 'init_1',
    sender: 'assistant',
    text: `Hello${profile.name ? ` ${profile.name}` : ''}. I am your CareerIQ Assistant. Ask me about your career matches, skill gaps, career transitions, or what to learn next.`,
    timestamp: 'Ready'
  };

  const [messages, setMessages] = useState<ChatMessage[]>([defaultGreeting]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const samplePrompts = [
    'Which career matches my current skills best?',
    'What skill should I learn next and why?',
    'How can I prepare for my target career?',
    'What kind of project would strengthen my profile?'
  ];

  useEffect(() => {
    apiFetch('/api/gemini/history')
      .then((r) => r.json())
      .then((d) => {
        const saved: ChatMessageRecord[] = d.messages || [];
        if (saved.length > 0) {
          setMessages(
            saved.map((m) => ({
              id: m.id,
              sender: m.role,
              text: m.content,
              citations: m.citations,
              fallbackUsed: m.fallbackUsed,
              timestamp: new Date(m.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleClearChat = async () => {
    try {
      await apiFetch('/api/gemini/history', { method: 'DELETE' });
      setMessages([defaultGreeting]);
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputPrompt).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputPrompt('');
    setIsLoading(true);

    try {
      const response = await apiFetch('/api/gemini/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text, topic: 'career_guidance' })
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'The assistant could not respond right now.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `asst_${Date.now()}`,
          sender: 'assistant',
          text: data.reply,
          citations: data.citations || [],
          fallbackUsed: Boolean(data.fallbackUsed),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'assistant',
          text: err.message || 'Unable to connect to the assistant right now.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-6 max-w-5xl mx-auto min-h-[540px] lg:h-[calc(100vh-4.5rem)] flex flex-col space-y-4">
      <div className="bg-gradient-to-br from-[#432A20] via-[#4D3023] to-[#593522] border border-[#684632] rounded-xl p-5 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#FFAB70]">
            Grounded Career Guidance
          </div>
          <h2 className="text-lg font-semibold text-[#FFF0E5] mt-0.5">AI Career Assistant</h2>
          <p className="text-xs text-[#D8C2B2] mt-0.5">
            Personalized advice grounded in your saved profile, skills, and target career standards.
          </p>
        </div>

        <button
          type="button"
          onClick={handleClearChat}
          className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5 text-[#FFAB70]" />
          Clear History
        </button>
      </div>

      {/* Wrapping starter prompts */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {samplePrompts.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => handleSendMessage(p)}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-lg border border-[#684632] bg-[#432A20] hover:border-[#F47732] hover:bg-[#593522] text-xs font-medium text-[#FFF0E5] transition-colors cursor-pointer text-left"
          >
            {p}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-[280px] overflow-y-auto bg-[#261912] border border-[#684632] rounded-xl p-5 space-y-5">
        {messages.map((m) => {
          const isUser = m.sender === 'user';
          return (
            <div
              key={m.id}
              className={`flex gap-3 max-w-2xl ${isUser ? 'ml-auto justify-end' : 'mr-auto justify-start'}`}
            >
              {!isUser && (
                <div className="w-8 h-8 rounded-lg bg-[#754126] border border-[#F47732]/50 text-[#FFAB70] flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`p-3.5 rounded-xl text-sm leading-relaxed space-y-2 ${
                  isUser
                    ? 'bg-[#754126] border border-[#F47732] text-[#FFF0E5]'
                    : 'bg-[#432A20] border border-[#684632] text-[#FFF0E5]'
                }`}
              >
                <div className="whitespace-pre-line">{renderFormattedText(m.text)}</div>

                {!isUser && m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 border-t border-[#684632] text-[11px] text-[#D8C2B2]">
                    {m.citations.slice(0, 4).map((cit, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-[#4FD19B]" />
                        {cit}
                      </span>
                    ))}
                  </div>
                )}

                <div
                  className={`text-[11px] flex items-center justify-between gap-3 ${
                    isUser ? 'text-[#FFAB70] justify-end' : 'text-[#B99D89]'
                  }`}
                >
                  <span className="font-mono ciq-tabular">{m.timestamp}</span>
                  {!isUser && m.fallbackUsed && (
                    <span className="text-[10px] font-mono text-[#B99D89]">
                      Grounded deterministic fallback
                    </span>
                  )}
                </div>
              </div>

              {isUser && (
                <div className="w-8 h-8 rounded-lg bg-[#F47732] text-[#20120B] flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex gap-3 max-w-md mr-auto">
            <div className="w-8 h-8 rounded-lg bg-[#754126] border border-[#F47732]/50 text-[#FFAB70] flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="p-3.5 rounded-xl bg-[#432A20] border border-[#684632] text-sm text-[#D8C2B2]">
              Preparing a grounded response...
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="flex gap-2.5 shrink-0"
      >
        <input
          type="text"
          placeholder="Ask a question about your career options or next steps..."
          value={inputPrompt}
          onChange={(e) => setInputPrompt(e.target.value)}
          disabled={isLoading}
          className="ciq-input flex-1 px-4 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={isLoading || !inputPrompt.trim()}
          className="ciq-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
};
