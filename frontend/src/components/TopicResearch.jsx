import { useState } from 'react';
import { Download, Loader2, Play } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '../api';

const PIPELINE_STEPS = ['Planner', 'Search', 'Validator', 'Extractor', 'Synthesizer'];

export default function TopicResearch({
  model,
  temperature,
  setAgentStates,
  activeResult,
  setActiveResult,
}) {
  const [topic, setTopic] = useState(activeResult?.topic || '');
  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(-1);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('insights');

  const handleRun = async () => {
    if (!topic.trim() || running) return;
    setError('');
    setRunning(true);
    setLogs([]);
    setActiveStep(0);
    setAgentStates(['idle', 'idle', 'idle', 'idle', 'idle']);
    setActiveResult(null);

    try {
      await api.runResearch(topic.trim(), model, temperature, (ev) => {
        if (ev.type === 'pipeline') {
          setActiveStep(ev.step);
        } else if (ev.type === 'agent') {
          setAgentStates((prev) => {
            const next = [...prev];
            next[ev.index] = ev.state;
            return next;
          });
        } else if (ev.type === 'log') {
          setLogs((prev) => [...prev.slice(-80), ev]);
        } else if (ev.type === 'result') {
          setActiveResult(ev.data);
          setTab('insights');
        } else if (ev.type === 'error') {
          setError(ev.message || 'Pipeline error');
        }
      });
    } catch (err) {
      setError(err.message || 'Failed to run pipeline.');
    } finally {
      setRunning(false);
    }
  };

  const downloadReport = () => {
    if (!activeResult?.report) return;
    const blob = new Blob([activeResult.report], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'research_report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const sources = activeResult?.sources || [];
  const evidence = activeResult?.evidence || [];
  const queries = activeResult?.queries || [];
  const report = activeResult?.report || '';
  const elapsed = activeResult?.elapsed_sec ?? activeResult?.elapsed ?? 0;
  const insightsCount = Math.max(
    report.split('\n').filter((l) => l.includes('**') && l.trim()).length,
    report ? 3 : 0
  );

  const datasets = Array.from(
    new Set(evidence.flatMap((ev) => (Array.isArray(ev?.datasets) ? ev.datasets : [])))
  );

  return (
    <div>
      <h2 style={{ fontSize: '1.15rem', marginTop: 0, marginBottom: '0.85rem' }}>
        🔭 Research Topic
      </h2>

      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <textarea
          className="input-box"
          rows={3}
          placeholder="e.g. retrieval-augmented generation for knowledge-intensive NLP"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          style={{ flex: '1 1 420px', resize: 'vertical' }}
        />
        <button
          type="button"
          className="btn-primary"
          onClick={handleRun}
          disabled={running || !topic.trim()}
          style={{ width: 'auto', minWidth: '175px', padding: '0.9rem 1.3rem' }}
        >
          {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
          {running ? 'Running...' : 'Run Pipeline'}
        </button>
      </div>

      {error && <div className="alert-error">⚠ {error}</div>}

      {/* Pipeline Progress */}
      <h3 style={{ fontSize: '0.95rem', marginTop: '1.5rem', marginBottom: '0.65rem' }}>
        ⚡ Pipeline Progress
      </h3>
      <div className="pip-grid">
        {PIPELINE_STEPS.map((label, idx) => {
          const done = activeStep > idx;
          const active = activeStep === idx && running;
          return (
            <div
              key={label}
              className={`pip-step ${done ? 'done' : active ? 'active' : ''}`}
            >
              {done ? `✓ ${label}` : active ? `⟳ ${label}` : label}
            </div>
          );
        })}
      </div>

      {/* Execution Log */}
      <h3 style={{ fontSize: '0.95rem', marginTop: '1.35rem', marginBottom: '0.65rem' }}>
        🖥 Live Execution Log
      </h3>
      <div className="log-box">
        {logs.length === 0 ? (
          <span style={{ color: 'var(--muted)' }}>Waiting for pipeline to start…</span>
        ) : (
          logs.map((l, idx) => (
            <div key={idx}>
              <span className={`log-${l.level}`}>
                [{l.timestamp}] [{l.level}]
              </span>{' '}
              <span>{l.message}</span>
            </div>
          ))
        )}
      </div>

      {/* Results */}
      {activeResult && (
        <div style={{ marginTop: '2rem', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', marginTop: 0 }}>📊 Research Results</h2>

          <div className="metrics-grid">
            <div className="metric-card">
              <div className="metric-label">⏱ Time</div>
              <div className="metric-val">{elapsed}s</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">📄 Sources</div>
              <div className="metric-val">{sources.length}</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">💡 Insights</div>
              <div className="metric-val">{insightsCount}</div>
            </div>
          </div>

          <div className="tabs-bar">
            {[
              ['insights', '📋 Insights & Report'],
              ['sources', '🔗 Sources'],
              ['queries', '🔎 Queries & Datasets'],
              ['raw', '📄 Raw Markdown'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab-btn ${tab === key ? 'active' : ''}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'insights' && (
            <div className="rm-card markdown-body">
              {report ? (
                <ReactMarkdown>{report}</ReactMarkdown>
              ) : (
                <p style={{ color: 'var(--muted)' }}>No report generated.</p>
              )}
            </div>
          )}

          {tab === 'sources' && (
            <div>
              {sources.length === 0 ? (
                <div className="rm-card" style={{ color: 'var(--muted)' }}>
                  No sources returned.
                </div>
              ) : (
                sources.map((s, idx) => {
                  const sc = Number(s.score || 0);
                  const cls = sc >= 8 ? 'score-high' : sc >= 5 ? 'score-medium' : 'score-low';
                  return (
                    <div key={idx} className="source-card">
                      <div>
                        <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
                          [{idx + 1}] {s.title || 'Untitled'}
                        </div>
                        {s.url && (
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: '0.82rem', color: 'var(--accent2)', wordBreak: 'break-all' }}
                          >
                            {s.url}
                          </a>
                        )}
                        <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: '0.35rem' }}>
                          {s.source_type || 'paper'} · {s.published_date || 'Unknown'} · {s.rationale || ''}
                        </div>
                      </div>
                      <span className={`score-badge ${cls}`}>{sc}/10</span>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'queries' && (
            <div className="rm-card">
              <div style={{ fontWeight: 600, marginBottom: '0.6rem' }}>Generated search queries</div>
              <div style={{ marginBottom: '1.25rem' }}>
                {queries.map((q, idx) => (
                  <span key={idx} className="pill-tag">
                    {q}
                  </span>
                ))}
              </div>

              {datasets.length > 0 && (
                <>
                  <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Datasets found</div>
                  <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-dim)' }}>
                    {datasets.map((d) => (
                      <li key={d}>
                        <code>{d}</code>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {tab === 'raw' && (
            <div className="rm-card">
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={downloadReport}>
                  <Download size={15} />
                  Download report (.md)
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  fontSize: '0.82rem',
                  color: 'var(--text-dim)',
                  background: '#09090d',
                  padding: '1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  overflowX: 'auto',
                }}
              >
                {report}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
