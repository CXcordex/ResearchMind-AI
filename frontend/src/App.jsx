import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, getToken, resetSessionTag, setToken } from './api';
import AuthPage from './components/AuthPage';
import Chatbot from './components/Chatbot';
import DocumentStudio from './components/DocumentStudio';
import HistoryView from './components/HistoryView';
import Sidebar from './components/Sidebar';
import TopicResearch from './components/TopicResearch';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [mode, setMode] = useState('topic'); // 'topic' | 'pdf' | 'history'
  const [model, setModel] = useState('openai/gpt-oss-120b');
  const [temperature, setTemperature] = useState(0.3);
  const [agentStates, setAgentStates] = useState(['idle', 'idle', 'idle', 'idle', 'idle']);
  const [apiKeys, setApiKeys] = useState({});
  const [activeResearch, setActiveResearch] = useState(null);
  const [activeDoc, setActiveDoc] = useState(null);

  useEffect(() => {
    api.getHealth().then((h) => setApiKeys(h.api_keys || {})).catch(() => {});

    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }

    api
      .getMe()
      .then((res) => setUser(res.user))
      .catch(() => {
        setToken('');
        setUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLogout = () => {
    setToken('');
    resetSessionTag();
    setUser(null);
    setActiveResearch(null);
    setActiveDoc(null);
  };

  if (checkingAuth) {
    return (
      <div className="auth-page">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--text-dim)' }}>
          <Loader2 size={20} className="spin" />
          <span>Loading ResearchMind…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={(u) => setUser(u)} />;
  }

  return (
    <div>
      {/* Top Header */}
      <header className="app-topbar">
        <div className="topbar-left">
          <div className="topbar-logo-icon">🧠</div>
          <div>
            <div className="topbar-title">ResearchMind</div>
            <div className="topbar-sub">MULTI-AGENT AI RESEARCH · NVIDIA NIM + GOOGLE GEMINI</div>
          </div>
        </div>
      </header>

      <div className="app-body">
        <Sidebar
          mode={mode}
          setMode={setMode}
          model={model}
          setModel={setModel}
          temperature={temperature}
          setTemperature={setTemperature}
          agentStates={agentStates}
          apiKeys={apiKeys}
          user={user}
          onLogout={handleLogout}
        />

        <main className="app-main">
          {mode === 'topic' && (
            <TopicResearch
              model={model}
              temperature={temperature}
              setAgentStates={setAgentStates}
              activeResult={activeResearch}
              setActiveResult={setActiveResearch}
            />
          )}

          {mode === 'pdf' && (
            <DocumentStudio activeDoc={activeDoc} setActiveDoc={setActiveDoc} />
          )}

          {mode === 'history' && (
            <HistoryView
              onOpenResearch={(item) => {
                setActiveResearch(item);
                setMode('topic');
              }}
              onOpenDocument={(doc) => {
                setActiveDoc(doc);
                setMode('pdf');
              }}
            />
          )}
        </main>
      </div>

      <Chatbot />
    </div>
  );
}
