import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Trash2, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api, getOrCreateSessionTag } from '../api';

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sessionTag] = useState(() => getOrCreateSessionTag());
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    api
      .getChatHistory(sessionTag)
      .then((res) => setMessages(res.messages || []))
      .catch(() => {});
  }, [open, sessionTag]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setSending(true);
    try {
      const res = await api.sendChatMessage(text, sessionTag);
      setMessages(res.messages || []);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Error: ${err.message}` },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    try {
      await api.clearChatHistory(sessionTag);
      setMessages([]);
    } catch {
      // Ignore
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-fab"
        onClick={() => setOpen((v) => !v)}
        aria-label="Toggle ResearchMind AI Assistant"
      >
        🧠
      </button>

      {open && (
        <div className="chat-window">
          <div className="chat-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ fontSize: '1.25rem' }}>🧠</span>
              <div>
                <div style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1rem' }}>
                  ResearchMind AI
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>
                  Persistent Assistant
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={handleClear}
                title="Clear chat history"
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: 'none',
                  color: 'var(--text-dim)',
                  borderRadius: '8px',
                  width: 30,
                  height: 30,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: 'none',
                  color: 'var(--text)',
                  borderRadius: '8px',
                  width: 30,
                  height: 30,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="chat-messages">
            {messages.length === 0 && (
              <div className="chat-bubble assistant">
                👋 Hi! I&apos;m <strong>ResearchMind AI</strong>. Ask me anything about your research!
              </div>
            )}
            {messages.map((m, idx) => (
              <div key={idx} className={`chat-bubble ${m.role}`}>
                {m.role === 'assistant' ? (
                  <div className="markdown-body">
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                  </div>
                ) : (
                  m.content
                )}
              </div>
            ))}
            {sending && (
              <div className="chat-bubble assistant" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Loader2 size={14} className="spin" /> Thinking…
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form className="chat-input-bar" onSubmit={handleSend}>
            <input
              type="text"
              className="input-box"
              placeholder="Ask anything about the research..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              style={{ padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={sending || !input.trim()}
              style={{ width: 'auto', padding: '0.55rem 0.9rem' }}
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
