import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Loader2, Microscope, Trash2 } from 'lucide-react';
import { api } from '../api';

export default function HistoryView({ onOpenResearch, onOpenDocument }) {
  const [researchItems, setResearchItems] = useState([]);
  const [docItems, setDocItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subTab, setSubTab] = useState('research');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [rRes, dRes] = await Promise.all([
        api.getResearchHistory(),
        api.getDocumentHistory(),
      ]);
      setResearchItems(rRes.items || []);
      setDocItems(dRes.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleDeleteResearch = async (id) => {
    try {
      await api.deleteResearch(id);
      setResearchItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message || 'Delete failed.');
    }
  };

  const handleDeleteDoc = async (id) => {
    try {
      await api.deleteDocument(id);
      setDocItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message || 'Delete failed.');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.15rem', margin: 0 }}>🗂 Saved Database History</h2>
        <button type="button" className="btn-secondary" onClick={loadAll} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${subTab === 'research' ? 'active' : ''}`}
          onClick={() => setSubTab('research')}
        >
          🔭 Topic Research ({researchItems.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${subTab === 'documents' ? 'active' : ''}`}
          onClick={() => setSubTab('documents')}
        >
          📄 Document Analyses ({docItems.length})
        </button>
      </div>

      {error && <div className="alert-error">⚠ {error}</div>}

      {loading ? (
        <div className="rm-card" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--muted)' }}>
          <Loader2 size={18} className="spin" /> Loading saved sessions…
        </div>
      ) : subTab === 'research' ? (
        researchItems.length === 0 ? (
          <div className="rm-card" style={{ color: 'var(--muted)' }}>
            No saved research sessions yet. Run a Topic Research pipeline to save one.
          </div>
        ) : (
          researchItems.map((item) => (
            <div key={item.id} className="source-card">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <Microscope size={16} color="var(--accent2)" />
                  <span>{item.topic}</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.35rem' }}>
                  Model: {item.model_used || 'N/A'} · Temp: {item.temperature ?? 0.3} · {item.elapsed_sec ?? 0}s ·{' '}
                  {item.created_at}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onOpenResearch(item)}
                >
                  <ExternalLink size={14} /> Open
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleDeleteResearch(item.id)}
                  aria-label="Delete research session"
                  style={{ color: '#fca5a5' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))
        )
      ) : docItems.length === 0 ? (
        <div className="rm-card" style={{ color: 'var(--muted)' }}>
          No saved document analyses yet. Upload a document in Document Studio.
        </div>
      ) : (
        docItems.map((doc) => (
          <div key={doc.id} className="source-card">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                <FileText size={16} color="var(--accent2)" />
                <span>{doc.filename}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.35rem' }}>
                {doc.file_size_kb ? `${doc.file_size_kb} KB · ` : ''}
                {doc.mime_type || 'document'} · {doc.created_at}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onOpenDocument(doc)}
              >
                <ExternalLink size={14} /> Open
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleDeleteDoc(doc.id)}
                aria-label="Delete document session"
                style={{ color: '#fca5a5' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
