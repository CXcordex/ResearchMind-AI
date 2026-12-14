# ResearchMind — Multi-Agent AI Research Platform

ResearchMind is a full-stack **React + FastAPI + SQLite** AI research platform featuring a 5-agent Topic Research pipeline, a Document Intelligence Studio for PDFs and images, persistent SQLite session history, and a floating ResearchMind AI assistant.

---

## Features

- **Authentication & User Accounts**: Sign up, Log in, and Password Reset backed by SQLite (`users` table), `bcrypt` password hashing, and JWT bearer tokens.
- **5-Agent Topic Research Pipeline**:
  1. **Research Strategist (Planner)** — decomposes a topic into targeted search queries.
  2. **Source Finder (Search)** — gathers and deduplicates candidate sources.
  3. **Quality Evaluator (Validator)** — scores and ranks references (`1–10`).
  4. **Evidence Extractor (Extractor)** — extracts metrics, datasets, and key findings.
  5. **Research Writer (Synthesizer)** — compiles a structured Markdown research report with citations.
  - Streams live progress, agent status updates, and execution logs over Server-Sent Events (SSE).
- **Document Intelligence Studio**:
  - Upload PDFs or images (`PDF`, `PNG`, `JPG`, `JPEG`, `WEBP`, `TIFF`, `BMP`).
  - Extracts text locally via `pdfplumber` with Vision OCR fallback (`Gemini Vision` / `OpenRouter`).
  - Generates an executive summary, key findings, topic tags, metadata, and answers initial or follow-up questions.
- **Persistent History & AI Chatbot**:
  - Browse, reopen, and delete saved `research_sessions` and `document_sessions`.
  - Floating **ResearchMind AI** assistant with per-session chat history stored in SQLite.

---

## Tech Stack

- **Frontend**: React 19, Vite, Lucide Icons, `react-markdown`
- **Backend**: FastAPI, Uvicorn, PyJWT, `pdfplumber`, `passlib[bcrypt]`
- **Database**: SQLite (`research_store.db` with WAL mode & foreign keys)
- **LLM & Vision Providers**: Groq, Cerebras, Google Gemini, OpenRouter, NVIDIA NIM (with automatic fallback routing)

---

## Local Development Setup

### 1. Clone the repository
```bash
git clone <your-github-repo-url>
cd "Multi ai research agent"
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your API keys (never commit `.env` to Git):
```bash
cp .env.example .env
```
At minimum, set `GROQ_API_KEY` (or another supported LLM provider key) and `JWT_SECRET`.

### 3. Install Python backend dependencies
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 4. Install React frontend dependencies
```powershell
cd frontend
npm install
cd ..
```

### 5. Run the application
You can launch both servers together on Windows using:
```powershell
.\start_app.ps1
```
Or run them in two separate terminals:
```powershell
# Terminal 1 — FastAPI Backend (http://127.0.0.1:8000)
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — React Frontend (http://localhost:5173)
cd frontend
npm run dev
```

---

## Deployment Guide

### Option A: Render (Backend) + Vercel (Frontend)

#### 1. Deploy the FastAPI Backend on Render
1. Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repository.
2. Configure the service:
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
3. Add **Environment Variables** in Render:
   - `GROQ_API_KEY` (and any other provider keys: `GOOGLE_API_KEY`, `NVIDIA_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_PDF_KEY`)
   - `JWT_SECRET` (generate a strong random string)
   - `ALLOWED_ORIGINS` = `https://your-frontend.vercel.app` (update after deploying Vercel)
   - `DB_PATH` = `/var/data/research_store.db` (if you attach a Render Persistent Disk mounted at `/var/data` so SQLite data persists across deploys)

#### 2. Deploy the React Frontend on Vercel
1. Import the same GitHub repository on [Vercel](https://vercel.com).
2. Set the **Root Directory** to `frontend`.
3. Configure build settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add **Environment Variable** in Vercel:
   - `VITE_API_URL` = `https://your-backend.onrender.com`
5. Deploy, then copy your Vercel URL into Render's `ALLOWED_ORIGINS` environment variable and redeploy the backend.

---

## Project Structure

```text
├── backend/
│   ├── __init__.py
│   └── main.py              # FastAPI app, JWT auth, SSE pipelines, document & chat APIs
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── api.js           # API client, token storage, SSE stream parser
│       ├── App.jsx
│       ├── index.css
│       └── components/      # AuthPage, Sidebar, TopicResearch, DocumentStudio, HistoryView, Chatbot
├── db.py                    # SQLite schema & CRUD helpers
├── requirements.txt         # Python dependencies
├── .env.example             # Template for environment variables (no secrets)
├── .gitignore
└── start_app.ps1            # Windows local dev launcher
```
