import { FileText, History, LogOut, Microscope } from 'lucide-react';

const MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'mistralai/mistral-large-4-1t-a52b',
  'google/gemma-3-12b-it',
  'moonshotai/kimi-k3.1-pro',
];

const AGENTS = [
  { icon: '📋', name: 'Research Strategist', role: 'Planner Agent', active: 'Planning queries…', done: 'Queries generated' },
  { icon: '🔍', name: 'Source Finder', role: 'Search Agent', active: 'Searching sources…', done: 'Sources collected' },
  { icon: '✅', name: 'Quality Evaluator', role: 'Validator Agent', active: 'Scoring sources…', done: 'Sources validated' },
  { icon: '📊', name: 'Evidence Extractor', role: 'Extractor Agent', active: 'Extracting evidence…', done: 'Evidence extracted' },
  { icon: '✍️', name: 'Research Writer', role: 'Synthesizer Agent', active: 'Writing report…', done: 'Report complete' },
];

function getTempMeta(val) {
  if (val <= 0.3) return { zone: 'cold', label: 'Precise & factual', color: '#60a5fa' };
  if (val <= 0.6) return { zone: 'warm', label: 'Balanced', color: '#7ab890' };
  return { zone: 'hot', label: 'Creative & risky', color: '#f87171' };
}

export default function Sidebar({
  mode,
  setMode,
  model,
  setModel,
  temperature,
  setTemperature,
  agentStates,
  apiKeys,
  user,
  onLogout,
}) {
  const { zone, label, color } = getTempMeta(temperature);

  return (
    <aside className="app-sidebar">
      {/* Mode Switcher */}
      <div className="sb-section">
        <div className="sb-title">Research Mode</div>
        <div className="mode-grid">
          <button
            type="button"
            className={`mode-btn ${mode === 'topic' ? 'active' : ''}`}
            onClick={() => setMode('topic')}
          >
            <Microscope size={18} />
            <span>Topic</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${mode === 'pdf' ? 'active' : ''}`}
            onClick={() => setMode('pdf')}
          >
            <FileText size={18} />
            <span>Document</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${mode === 'history' ? 'active' : ''}`}
            onClick={() => setMode('history')}
          >
            <History size={18} />
            <span>History</span>
          </button>
        </div>
      </div>

      {/* Model Settings */}
      <div className="sb-section">
        <div className="sb-title">Model Settings</div>
        <select
          className="input-box"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          style={{ fontSize: '0.8rem', padding: '0.55rem 0.7rem', marginBottom: '0.9rem' }}
        >
          {MODELS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Temperature</span>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color }}>{label}</span>
        </div>

        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={temperature}
          onChange={(e) => setTemperature(parseFloat(e.target.value))}
          style={{ width: '100%', accentColor: color, cursor: 'pointer' }}
        />

        <div style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.3rem', fontWeight: 700, color, marginTop: '0.2rem' }}>
          {temperature.toFixed(2)}
        </div>

        <div className="temp-zones">
          <div className={`temp-zone-card cold ${zone === 'cold' ? 'active' : ''}`}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#60a5fa' }}>0–0.3</div>
            <div style={{ fontSize: '0.64rem', color: '#93c5fd' }}>Precise</div>
          </div>
          <div className={`temp-zone-card warm ${zone === 'warm' ? 'active' : ''}`}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#7ab890' }}>0.3–0.6</div>
            <div style={{ fontSize: '0.64rem', color: '#5a9870' }}>Balanced</div>
          </div>
          <div className={`temp-zone-card hot ${zone === 'hot' ? 'active' : ''}`}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#f87171' }}>0.6–1.0</div>
            <div style={{ fontSize: '0.64rem', color: '#fca5a5' }}>Creative</div>
          </div>
        </div>
      </div>

      {/* Agent Status */}
      <div className="sb-section">
        <div className="sb-title">Agent Status</div>
        {AGENTS.map((ag, idx) => {
          const st = agentStates[idx] || 'idle';
          const statusLabel = st === 'active' ? ag.active : st === 'done' ? ag.done : st === 'error' ? 'Error' : 'Idle';
          return (
            <div key={ag.name} className={`agent-card ${st}`}>
              <span style={{ fontSize: '1.1rem', width: 24, textAlign: 'center' }}>{ag.icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: st === 'done' ? '#86efac' : st === 'active' ? '#c7d2fe' : 'var(--text)' }}>
                  {ag.name}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>
                  {ag.role} · {statusLabel}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* API Status */}
      <div className="sb-section">
        <div className="sb-title">API Status</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          {[
            ['NVIDIA', apiKeys?.nvidia],
            ['Cerebras', apiKeys?.cerebras],
            ['Gemini', apiKeys?.gemini],
            ['OpenRouter', apiKeys?.openrouter],
            ['Groq', apiKeys?.groq],
          ].map(([labelKey, ok]) => (
            <span
              key={labelKey}
              style={{
                fontSize: '0.68rem',
                padding: '3px 8px',
                borderRadius: '999px',
                background: ok ? 'rgba(74, 154, 106, 0.14)' : 'rgba(200, 100, 100, 0.12)',
                color: ok ? '#86efac' : '#fca5a5',
                border: `1px solid ${ok ? 'rgba(74, 154, 106, 0.35)' : 'rgba(200, 100, 100, 0.3)'}`,
              }}
            >
              {ok ? '●' : '○'} {labelKey}
            </span>
          ))}
        </div>
      </div>

      {/* User & Logout */}
      <div className="sb-section" style={{ marginTop: 'auto', borderBottom: 'none' }}>
        <div style={{ fontSize: '0.64rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          Signed in as
        </div>
        <div style={{ fontSize: '0.84rem', fontWeight: 600, marginTop: '0.2rem' }}>{user?.full_name}</div>
        <div style={{ fontSize: '0.74rem', color: 'var(--muted)', wordBreak: 'break-all', marginBottom: '0.8rem' }}>
          {user?.email}
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={onLogout}
          style={{ width: '100%' }}
        >
          <LogOut size={15} />
          Log Out
        </button>
      </div>
    </aside>
  );
}
