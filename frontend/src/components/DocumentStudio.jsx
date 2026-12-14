import { useState } from 'react';
import { Download, FileText, Loader2, Search, Send, Upload } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '../api';

export default function DocumentStudio({ activeDoc, setActiveDoc }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [question, setQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('findings');

  const [followupQ, setFollowupQ] = useState('');
  const [followupAns, setFollowupAns] = useState('');
  const [askingFollowup, setAskingFollowup] = useState(false);

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setError('');
    if (selected.type?.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(selected));
    } else {
      setPreviewUrl('');
    }
  };

  const handleAnalyze = async () => {
    if (!file || analyzing) return;
    setError('');
    setAnalyzing(true);
    setLogs([]);
    setFollowupAns('');
    setActiveDoc(null);

    try {
      await api.analyzeDocument(file, question.trim(), (ev) => {
        if (ev.type === 'log') {
          setLogs((prev) => [...prev.slice(-80), ev]);
        } else if (ev.type === 'result') {
          setActiveDoc(ev.data);
          setTab(ev.data?.answer ? 'qa' : 'findings');
        } else if (ev.type === 'error') {
          setError(ev.message || 'Document analysis failed.');
        }
      });
    } catch (err) {
      setError(err.message || 'Failed to analyze document.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFollowup = async (e) => {
    e.preventDefault();
    if (!followupQ.trim() || !activeDoc || askingFollowup) return;
    setAskingFollowup(true);
    setError('');
    try {
      const res = await api.followupDocument(
        activeDoc.id,
        followupQ.trim(),
        activeDoc.full_text || ''
      );
      setFollowupAns(res.answer || '');
    } catch (err) {
      setError(err.message || 'Failed to answer follow-up question.');
    } finally {
      setAskingFollowup(false);
    }
  };

  const downloadExtractedText = () => {
    if (!activeDoc?.full_text) return;
    const blob = new Blob([activeDoc.full_text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'extracted_text.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const findingsList = (activeDoc?.key_findings || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((l) => l.replace(/^[•\-\d.\s]+/, ''));

  const topicsList = Array.isArray(activeDoc?.key_topics) ? activeDoc.key_topics : [];

  return (
    <div>
      <h2 style={{ fontSize: '1.15rem', marginTop: 0, marginBottom: '0.75rem' }}>
        📂 Document Intelligence Studio
      </h2>
      <div
        className="rm-card"
        style={{
          fontSize: '0.84rem',
          color: 'var(--text-dim)',
          marginBottom: '1.25rem',
          padding: '0.85rem 1rem',
        }}
      >
        Upload any PDF, image, scanned document, or research paper. Local PDF extraction &amp; Gemini Vision OCR
        will extract all text, identify key findings, and let you ask questions about the content.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem' }}>
        {/* Upload box */}
        <div className="rm-card">
          <div style={{ fontWeight: 600, marginBottom: '0.75rem' }}>Upload document</div>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1.5px dashed var(--border-strong)',
              borderRadius: '12px',
              padding: '1.5rem 1rem',
              cursor: 'pointer',
              background: 'var(--bg3)',
              textAlign: 'center',
              gap: '0.5rem',
            }}
          >
            <Upload size={24} color="var(--accent2)" />
            <span style={{ fontSize: '0.86rem', fontWeight: 500 }}>
              {file ? file.name : 'Click to choose PDF or Image'}
            </span>
            <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
              {file ? `${(file.size / 1024).toFixed(1)} KB · Ready for analysis` : 'PDF, PNG, JPG, JPEG, WEBP, TIFF, BMP'}
            </span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.tiff,.bmp"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
          </label>

          {previewUrl && (
            <img
              src={previewUrl}
              alt="Preview"
              style={{
                marginTop: '0.85rem',
                width: '100%',
                maxHeight: '220px',
                objectFit: 'contain',
                borderRadius: '10px',
                border: '1px solid var(--border)',
              }}
            />
          )}
        </div>

        {/* Question + Analyze */}
        <div className="rm-card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.75rem' }}>Ask a question about the document</div>
          <textarea
            className="input-box"
            rows={4}
            placeholder="e.g. What is the main conclusion of this paper? (Optional)"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            style={{ resize: 'vertical', marginBottom: '0.5rem' }}
          />
          <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginBottom: '0.9rem' }}>
            💡 Leave blank to get a full analysis without a specific question
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={handleAnalyze}
            disabled={analyzing || !file}
            style={{ marginTop: 'auto' }}
          >
            {analyzing ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
            {analyzing ? 'Analysing...' : 'Analyse Document'}
          </button>
        </div>
      </div>

      {error && <div className="alert-error">⚠ {error}</div>}

      {/* Analysis Log */}
      <h3 style={{ fontSize: '0.95rem', marginTop: '1.35rem', marginBottom: '0.6rem' }}>
        🖥 Analysis Log
      </h3>
      <div className="log-box">
        {logs.length === 0 ? (
          <span style={{ color: 'var(--muted)' }}>Upload a document to begin analysis…</span>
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

      {/* Document Results */}
      {activeDoc && (
        <div style={{ marginTop: '2rem', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
          <div className="rm-card" style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1.25rem' }}>
            <FileText size={26} color="var(--accent2)" />
            <div>
              <div style={{ fontFamily: 'Syne, sans-serif', fontWeight: 600 }}>{activeDoc.filename}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                {activeDoc.file_size_kb ? `${activeDoc.file_size_kb} KB · ` : ''}Analysis complete
              </div>
            </div>
          </div>

          <div className="tabs-bar">
            {[
              ['findings', '📊 Key Findings'],
              ['summary', '📋 Summary'],
              ['qa', '❓ Q&A'],
              ['ocr', '📝 Extracted Text'],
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

          {tab === 'findings' && (
            <div className="rm-card">
              {activeDoc.metadata_info && (
                <div
                  style={{
                    background: 'rgba(99, 102, 241, 0.1)',
                    border: '1px solid rgba(99, 102, 241, 0.28)',
                    borderRadius: '10px',
                    padding: '0.8rem 1rem',
                    marginBottom: '1.1rem',
                    fontSize: '0.86rem',
                  }}
                >
                  <strong>Metadata:</strong> {activeDoc.metadata_info}
                </div>
              )}

              <div style={{ fontWeight: 600, marginBottom: '0.65rem' }}>Key findings</div>
              {findingsList.length > 0 ? (
                findingsList.map((f, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      gap: '0.75rem',
                      padding: '0.75rem 0.9rem',
                      background: 'var(--bg3)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      marginBottom: '0.55rem',
                      fontSize: '0.86rem',
                      color: 'var(--text-dim)',
                    }}
                  >
                    <span style={{ color: 'var(--accent2)', fontWeight: 700 }}>#{idx + 1}</span>
                    <span>{f}</span>
                  </div>
                ))
              ) : (
                <p style={{ color: 'var(--muted)' }}>No key findings extracted.</p>
              )}

              {topicsList.length > 0 && (
                <div style={{ marginTop: '1rem' }}>
                  <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Main topics</div>
                  {topicsList.map((t, idx) => (
                    <span key={idx} className="pill-tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'summary' && (
            <div className="rm-card markdown-body">
              <ReactMarkdown>{activeDoc.summary || 'No summary available.'}</ReactMarkdown>
            </div>
          )}

          {tab === 'qa' && (
            <div className="rm-card">
              {activeDoc.question && (
                <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.6rem' }}>
                  <strong>Question:</strong> {activeDoc.question}
                </div>
              )}
              {activeDoc.answer ? (
                <div className="markdown-body">
                  <ReactMarkdown>{activeDoc.answer}</ReactMarkdown>
                </div>
              ) : (
                <p style={{ color: 'var(--muted)', margin: 0 }}>
                  No initial question was provided. Ask a follow-up question below.
                </p>
              )}
            </div>
          )}

          {tab === 'ocr' && (
            <div className="rm-card">
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={downloadExtractedText}>
                  <Download size={15} />
                  Download extracted text (.txt)
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  maxHeight: '420px',
                  overflowY: 'auto',
                  fontSize: '0.82rem',
                  color: 'var(--text-dim)',
                  background: '#09090d',
                  padding: '1rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                }}
              >
                {activeDoc.full_text || 'No text extracted.'}
              </pre>
            </div>
          )}

          {/* Follow-up Question */}
          <div style={{ marginTop: '1.5rem' }}>
            <h3 style={{ fontSize: '0.98rem', marginBottom: '0.65rem' }}>💬 Ask a Follow-up Question</h3>
            <form onSubmit={handleFollowup} style={{ display: 'flex', gap: '0.75rem' }}>
              <input
                type="text"
                className="input-box"
                placeholder="Ask another question about this document…"
                value={followupQ}
                onChange={(e) => setFollowupQ(e.target.value)}
              />
              <button
                type="submit"
                className="btn-primary"
                disabled={askingFollowup || !followupQ.trim()}
                style={{ width: 'auto', minWidth: '110px' }}
              >
                {askingFollowup ? <Loader2 size={16} className="spin" /> : <Send size={15} />}
                Ask
              </button>
            </form>
            {followupAns && (
              <div className="rm-card markdown-body" style={{ marginTop: '0.85rem' }}>
                <ReactMarkdown>{followupAns}</ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
