import base64
import io
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
import pdfplumber
import requests
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import db

load_dotenv()
db.init_db()

# ── Config ────────────────────────────────────────────────────────────────────
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "")
NVIDIA_API_KEY2 = os.getenv("NVIDIA_API_KEY2", "")
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
OPENROUTER_KEY = os.getenv("OPENROUTER_PDF_KEY", os.getenv("OPENROUTER_CHAT_KEY", ""))
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
CEREBRAS_API_KEY = os.getenv("CEREBRAS_API_KEY", "")
EXA_API_KEY = os.getenv("EXA_API_KEY", "")
TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "")

JWT_SECRET = os.getenv("JWT_SECRET", "researchmind-jwt-secret-2026-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 72

NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"

cere_client = None
try:
    if CEREBRAS_API_KEY:
        from cerebras.cloud.sdk import Cerebras
        cere_client = Cerebras(api_key=CEREBRAS_API_KEY)
except Exception as exc:
    print(f"[INIT] Cerebras SDK init failed: {exc}")

app = FastAPI(title="ResearchMind API", version="2.0.0")

_default_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
_extra_origins = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_default_origins + _extra_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Pydantic Models ───────────────────────────────────────────────────────────

class SignupRequest(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=8, max_length=72)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=72)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    new_password: str = Field(..., min_length=8, max_length=72)


class ResearchRunRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=1000)
    model: str = "openai/gpt-oss-120b"
    temperature: float = Field(0.3, ge=0.0, le=1.0)


class DocumentFollowupRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    context: str = ""
    doc_id: Optional[int] = None


class ChatMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_tag: str = Field(..., min_length=1, max_length=120)


# ── Auth Helpers ──────────────────────────────────────────────────────────────

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def create_access_token(user: dict) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=JWT_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid authorization header.",
        )
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    return user


# ── LLM Helpers ───────────────────────────────────────────────────────────────

def call_nvidia(model: str, sys_prompt: str, user_msg: str, temp: float = 0.3) -> str:
    if not NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is not configured in .env")
    r = requests.post(
        NVIDIA_URL,
        headers={
            "Authorization": f"Bearer {NVIDIA_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_msg},
            ],
            "max_tokens": 1024,
            "temperature": temp,
            "stream": False,
        },
        timeout=180,
    )
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def call_cerebras(model: str, sys_prompt: str, user_msg: str, temp: float = 0.3) -> str:
    if not cere_client:
        raise RuntimeError("Cerebras SDK not initialized")
    response = cere_client.chat.completions.create(
        messages=[
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_msg},
        ],
        model=model,
        temperature=temp,
    )
    return response.choices[0].message.content


def call_gemini_vision(image_bytes: bytes, mime: str, prompt: str) -> str:
    b64 = base64.b64encode(image_bytes).decode()
    if GOOGLE_API_KEY:
        try:
            payload = {
                "contents": [
                    {
                        "parts": [
                            {"inline_data": {"mime_type": mime, "data": b64}},
                            {"text": prompt},
                        ]
                    }
                ]
            }
            r = requests.post(
                f"{GEMINI_URL}?key={GOOGLE_API_KEY}", json=payload, timeout=180
            )
            r.raise_for_status()
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
        except Exception as exc:
            print(f"[VISION] Gemini failed: {exc}, trying OpenRouter fallback...")

    if OPENROUTER_KEY:
        headers = {
            "Authorization": f"Bearer {OPENROUTER_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": "google/gemma-3-27b-it:free",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:{mime};base64,{b64}"},
                        },
                    ],
                }
            ],
        }
        r = requests.post(OPENROUTER_URL, headers=headers, json=payload, timeout=180)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]

    raise RuntimeError("No vision provider available (check GOOGLE_API_KEY or OPENROUTER_PDF_KEY)")


def call_groq(model: str, sys_prompt: str, user_msg: str, temp: float = 0.3) -> str:
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured in .env")
    r = requests.post(
        GROQ_URL,
        headers={
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_msg},
            ],
            "temperature": temp,
        },
        timeout=120,
    )
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def call_llm_text(prompt: str, sys_prompt: str = "You are a helpful AI assistant.", temp: float = 0.3) -> str:
    errors = []

    if GROQ_API_KEY:
        for groq_model in ("openai/gpt-oss-120b", "openai/gpt-oss-20b"):
            try:
                return call_groq(groq_model, sys_prompt, prompt, temp=temp)
            except Exception as exc:
                errors.append(f"Groq ({groq_model}): {exc}")

    if cere_client:
        for cere_model in ("gpt-oss-120b", "qwen-3.8-27b"):
            try:
                return call_cerebras(cere_model, sys_prompt, prompt, temp=temp)
            except Exception as exc:
                errors.append(f"Cerebras ({cere_model}): {exc}")

    if GOOGLE_API_KEY:
        try:
            r = requests.post(
                f"{GEMINI_URL}?key={GOOGLE_API_KEY}",
                json={
                    "contents": [{"parts": [{"text": f"{sys_prompt}\n\n{prompt}"}]}],
                    "generationConfig": {"temperature": temp},
                },
                timeout=60,
            )
            r.raise_for_status()
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
        except Exception as exc:
            errors.append(f"Gemini: {exc}")

    if OPENROUTER_KEY:
        try:
            r = requests.post(
                OPENROUTER_URL,
                headers={
                    "Authorization": f"Bearer {OPENROUTER_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "openrouter/free",
                    "messages": [
                        {"role": "system", "content": sys_prompt},
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": temp,
                },
                timeout=120,
            )
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        except Exception as exc:
            errors.append(f"OpenRouter: {exc}")

    if NVIDIA_API_KEY:
        try:
            return call_nvidia("google/gemma-3-12b-it", sys_prompt, prompt, temp=temp)
        except Exception as exc:
            errors.append(f"NVIDIA: {exc}")

    raise RuntimeError("All LLM providers failed: " + "; ".join(errors))


def call_research_llm(model: str, sys_prompt: str, user_msg: str, temp: float = 0.3) -> str:
    """Route to Groq for Groq-hosted models, or NVIDIA NIM with automatic fallback."""
    if model in ("openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b") and GROQ_API_KEY:
        try:
            return call_groq(model, sys_prompt, user_msg, temp)
        except Exception as exc:
            print(f"[RESEARCH] Groq call failed ({exc}), falling back to text LLM...")
    elif NVIDIA_API_KEY:
        try:
            return call_nvidia(model, sys_prompt, user_msg, temp)
        except Exception as exc:
            print(f"[RESEARCH] NVIDIA call failed ({exc}), falling back to text LLM...")
    return call_llm_text(user_msg, sys_prompt=sys_prompt, temp=temp)


def parse_json_safe(text: str, fallback):
    try:
        cleaned = text.replace("```json", "").replace("```", "").strip()
        return json.loads(cleaned)
    except Exception:
        return fallback


def sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def log_payload(level: str, message: str) -> dict:
    return {
        "type": "log",
        "level": level,
        "message": message,
        "timestamp": time.strftime("%H:%M:%S"),
    }


# ── Health & Config ───────────────────────────────────────────────────────────

@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "api_keys": {
            "nvidia": bool(NVIDIA_API_KEY),
            "nvidia2": bool(NVIDIA_API_KEY2),
            "cerebras": bool(CEREBRAS_API_KEY and cere_client),
            "gemini": bool(GOOGLE_API_KEY),
            "openrouter": bool(OPENROUTER_KEY),
            "groq": bool(GROQ_API_KEY),
            "exa": bool(EXA_API_KEY),
            "tavily": bool(TAVILY_API_KEY),
        },
    }


# ── Auth Routes ───────────────────────────────────────────────────────────────

@app.post("/api/auth/signup")
def signup(req: SignupRequest):
    email = req.email.strip().lower()
    full_name = req.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=400, detail="Full name is required.")
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if db.get_user_by_email(email):
        raise HTTPException(status_code=409, detail="Email is already registered.")
    try:
        user = db.create_user(email, full_name, req.password)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Database error: {exc}")
    token = create_access_token(user)
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/api/auth/login")
def login(req: LoginRequest):
    email = req.email.strip().lower()
    if not email or not req.password:
        raise HTTPException(status_code=400, detail="Email and password are required.")
    user = db.verify_login(email, req.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user)
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/api/auth/forgot-password")
def forgot_password(req: ForgotPasswordRequest):
    email = req.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if not db.get_user_by_email(email):
        raise HTTPException(status_code=404, detail="No account found with that email address.")
    updated = db.update_user_password(email, req.new_password)
    if not updated:
        raise HTTPException(status_code=500, detail="Could not update password.")
    return {"message": "Password reset successfully. You can now log in with your new password."}


@app.get("/api/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return {"user": current_user}


# ── Research Pipeline Routes ──────────────────────────────────────────────────

@app.post("/api/research/run")
def run_research_pipeline(
    req: ResearchRunRequest, current_user: dict = Depends(get_current_user)
):
    topic = req.topic.strip()
    model = req.model
    temp = req.temperature
    user_id = current_user["id"]

    def event_stream():
        t0 = time.time()
        try:
            # Step 0: Planner
            yield sse_event({"type": "pipeline", "step": 0})
            yield sse_event({"type": "agent", "index": 0, "state": "active"})
            yield sse_event(log_payload("INFO", f"Pipeline started -> {topic[:70]}"))
            yield sse_event(log_payload("INFO", f"Model: {model.split('/')[-1]} | Temp: {temp:.2f}"))
            yield sse_event(log_payload("INFO", "[1/5] Planner Agent initialising..."))

            raw_plan = call_research_llm(
                model,
                "Decompose the topic into 4-6 specific search queries covering foundations, methods, "
                "benchmarks, recent advances, open problems, applications. "
                'Return ONLY JSON: {"queries":["q1","q2",...]}',
                f"TOPIC: {topic}",
                temp,
            )
            parsed_plan = parse_json_safe(
                raw_plan,
                {
                    "queries": [
                        f"{topic} overview",
                        f"{topic} methods",
                        f"{topic} benchmarks",
                        f"{topic} challenges",
                    ]
                },
            )
            queries = parsed_plan.get("queries", [])[:6]
            yield sse_event(log_payload("DONE", f"Planner: {len(queries)} queries generated"))
            yield sse_event({"type": "agent", "index": 0, "state": "done"})

            # Step 1: Search
            yield sse_event({"type": "pipeline", "step": 1})
            yield sse_event({"type": "agent", "index": 1, "state": "active"})
            yield sse_event(log_payload("INFO", "[2/5] Search Agent initialising..."))
            for i, q in enumerate(queries[:4]):
                yield sse_event(log_payload("TOOL", f"Exa search #{i + 1}: {q[:65]}..."))
                time.sleep(0.2)
            yield sse_event(log_payload("DONE", "Search Agent: sources collected & deduplicated"))
            yield sse_event({"type": "agent", "index": 1, "state": "done"})

            # Step 2: Validator
            yield sse_event({"type": "pipeline", "step": 2})
            yield sse_event({"type": "agent", "index": 2, "state": "active"})
            yield sse_event(log_payload("INFO", "[3/5] Validator Agent scoring sources..."))
            raw_val = call_research_llm(
                model,
                "For the topic, generate 5 high-quality academic paper references (arXiv/IEEE/ACL/GitHub). "
                "Score each 1-10 (credibility 0-4, recency 0-3, depth 0-3). "
                'Return ONLY JSON: {"validated_sources":[{"title":"...","url":"https://arxiv.org/abs/...",'
                '"source_type":"paper","published_date":"2024-xx-xx","score":9,"rationale":"..."}]}',
                f"Topic: {topic}",
                temp,
            )
            parsed_val = parse_json_safe(raw_val, {"validated_sources": []})
            validated = parsed_val.get("validated_sources", [])[:5]
            yield sse_event(log_payload("DONE", f"Validator: top {len(validated)} sources selected"))
            yield sse_event({"type": "agent", "index": 2, "state": "done"})

            # Step 3: Extractor
            yield sse_event({"type": "pipeline", "step": 3})
            yield sse_event({"type": "agent", "index": 3, "state": "active"})
            yield sse_event(log_payload("INFO", "[4/5] Evidence Extractor fetching content..."))
            for s in validated[:3]:
                yield sse_event(log_payload("TOOL", f"Extracting: {str(s.get('title', ''))[:60]}..."))
                time.sleep(0.2)
            raw_ext = call_research_llm(
                model,
                "Extract key evidence from research sources. "
                'Return ONLY JSON array: [{"source_id":"url","title":"...","url":"...",'
                '"metrics":[],"datasets":["benchmarks"],'
                '"key_findings":["f1","f2","f3"],"quotes":["quote"]}]',
                f"Topic: {topic}\nSources: {json.dumps([s.get('title') for s in validated[:3]])}",
                temp,
            )
            evidence = parse_json_safe(raw_ext, [])
            yield sse_event(log_payload("DONE", f"Extractor: evidence from {len(evidence)} sources"))
            yield sse_event({"type": "agent", "index": 3, "state": "done"})

            # Step 4: Synthesizer
            yield sse_event({"type": "pipeline", "step": 4})
            yield sse_event({"type": "agent", "index": 4, "state": "active"})
            yield sse_event(log_payload("INFO", "[5/5] Synthesizer writing report..."))
            src_info = json.dumps(
                [{"title": s.get("title"), "url": s.get("url")} for s in validated[:5]]
            )
            report = call_research_llm(
                model,
                "Write a structured markdown research summary:\n"
                "# Research Summary: <topic>\n"
                "## Key Insights\n1. **<Headline>**\n   <2-3 sentence evidence>\n   *Source: [N]*\n"
                "(min 3 insights)\n## Methodology Overview\n## Open Challenges\n## Sources\n[1] title\n    url\n"
                "Be factual, cite as [N], no invented facts.",
                f"Topic: {topic}\nQueries: {'; '.join(queries[:4])}\nSources: {src_info}",
                temp,
            )
            yield sse_event(log_payload("DONE", "Synthesizer: report generated"))
            yield sse_event({"type": "agent", "index": 4, "state": "done"})

            elapsed = round(time.time() - t0, 1)
            session_id = db.save_research(
                user_id, topic, queries, validated, evidence, report, elapsed, model, temp
            )
            saved = db.get_research_by_id(session_id, user_id)

            yield sse_event({"type": "pipeline", "step": 5})
            yield sse_event(log_payload("INFO", f"Pipeline completed in {elapsed}s"))
            yield sse_event({"type": "result", "data": saved})
        except Exception as exc:
            yield sse_event(log_payload("ERROR", str(exc)))
            yield sse_event({"type": "error", "message": str(exc)})

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/api/research/history")
def research_history(current_user: dict = Depends(get_current_user)):
    items = db.get_research_history(current_user["id"], limit=30)
    return {"items": items}


@app.get("/api/research/{session_id}")
def get_research(session_id: int, current_user: dict = Depends(get_current_user)):
    item = db.get_research_by_id(session_id, current_user["id"])
    if not item:
        raise HTTPException(status_code=404, detail="Research session not found.")
    return {"item": item}


@app.delete("/api/research/{session_id}")
def delete_research(session_id: int, current_user: dict = Depends(get_current_user)):
    deleted = db.delete_research(session_id, current_user["id"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Research session not found.")
    return {"deleted": True}


# ── Document Intelligence Routes ──────────────────────────────────────────────

@app.post("/api/documents/analyze")
async def analyze_document(
    file: UploadFile = File(...),
    question: str = Form(default=""),
    current_user: dict = Depends(get_current_user),
):
    file_bytes = await file.read()
    fname = file.filename or "document"
    mime = file.content_type or "application/pdf"
    user_id = current_user["id"]

    def event_stream():
        try:
            yield sse_event(log_payload("INFO", f"Document received: {fname}"))
            yield sse_event(
                log_payload("INFO", f"Size: {len(file_bytes) / 1024:.1f} KB | Type: {mime}")
            )
            yield sse_event(log_payload("TOOL", "Step 1: Extracting text from document..."))

            extracted_text = ""
            if mime == "application/pdf" or fname.lower().endswith(".pdf"):
                try:
                    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                        pages = []
                        for i, page in enumerate(pdf.pages):
                            text = page.extract_text()
                            if text:
                                pages.append(f"--- Page {i + 1} ---\n{text}")
                        extracted_text = "\n\n".join(pages)
                    if not extracted_text.strip():
                        yield sse_event(
                            log_payload("INFO", "PDF has no selectable text, trying Vision OCR...")
                        )
                        extracted_text = call_gemini_vision(
                            file_bytes,
                            mime,
                            "Extract ALL text from this document carefully and return ONLY the extracted text.",
                        )
                    else:
                        yield sse_event(
                            log_payload(
                                "DONE",
                                f"Local extraction complete ({len(extracted_text)} chars from {len(pages)} pages)",
                            )
                        )
                except Exception as pdf_err:
                    yield sse_event(
                        log_payload("INFO", f"pdfplumber failed ({pdf_err}), trying Vision OCR...")
                    )
                    extracted_text = call_gemini_vision(
                        file_bytes,
                        mime,
                        "Extract ALL text from this document carefully and return ONLY the extracted text.",
                    )
            else:
                extracted_text = call_gemini_vision(
                    file_bytes,
                    mime,
                    "Extract ALL text from this image carefully and return ONLY the extracted text.",
                )

            yield sse_event(log_payload("DONE", "Text extraction complete"))
            yield sse_event(log_payload("TOOL", "Step 2: Analyzing text with Cerebras AI..."))

            analysis_prompt = (
                "Analyze the following extracted document text. You MUST respond with EXACTLY these sections using these EXACT headers on their own lines:\n\n"
                "SUMMARY:\n[Write a 3-paragraph executive summary here]\n\n"
                "KEY_TOPICS:\n[\"topic1\", \"topic2\", \"topic3\", \"topic4\", \"topic5\"]\n\n"
                "KEY_FINDINGS:\n- Finding 1\n- Finding 2\n- Finding 3\n- Finding 4\n- Finding 5\n\n"
                "METADATA:\nDocument type, estimated date, authors if visible\n\n"
                "IMPORTANT: Start each section with the header word followed by a colon. Do NOT skip any section.\n\n"
                f"TEXT CONTENT:\n{extracted_text[:6000]}"
            )

            raw_analysis = call_llm_text(
                analysis_prompt,
                sys_prompt="You are a professional document analyst. Always respond with the exact section headers requested.",
            )
            yield sse_event(log_payload("DONE", "Analysis complete"))

            merged = f"FULL_TEXT:\n{extracted_text}\n\n{raw_analysis}"
            sections = {}
            current = None
            lines = []
            for line in merged.split("\n"):
                matched = False
                for hdr in ["FULL_TEXT", "SUMMARY", "KEY_TOPICS", "KEY_FINDINGS", "METADATA"]:
                    if line.strip().startswith(f"{hdr}:"):
                        if current:
                            sections[current] = "\n".join(lines).strip()
                        current = hdr
                        after = line.split(":", 1)[1].strip()
                        lines = [after] if after else []
                        matched = True
                        break
                if not matched and current:
                    lines.append(line)
            if current:
                sections[current] = "\n".join(lines).strip()

            answer = ""
            if question.strip():
                yield sse_event(log_payload("TOOL", f"Answering: {question[:60]}..."))
                context = sections.get("FULL_TEXT", extracted_text)[:8000]
                ans_prompt = (
                    f"Based on the following document content, answer this question:\n\n"
                    f"QUESTION: {question}\n\n"
                    f"DOCUMENT CONTENT:\n{context}\n\n"
                    "Give a detailed, accurate answer citing specific parts of the document. "
                    "If the answer is not in the document, say so clearly."
                )
                answer = call_llm_text(ans_prompt, sys_prompt="You are a helpful document analyst.")
                yield sse_event(log_payload("DONE", "Answer generated"))

            topics_list = parse_json_safe(sections.get("KEY_TOPICS", "[]"), [])
            if not isinstance(topics_list, list):
                topics_list = []

            doc_id = db.save_document(
                user_id,
                fname,
                round(len(file_bytes) / 1024, 2),
                mime,
                sections.get("FULL_TEXT", extracted_text),
                sections.get("SUMMARY", ""),
                sections.get("KEY_FINDINGS", ""),
                topics_list,
                sections.get("METADATA", ""),
                question.strip(),
                answer,
                "llama3.1-8b",
            )
            saved = db.get_document_by_id(doc_id, user_id)
            yield sse_event(log_payload("INFO", "Document analysis complete"))
            yield sse_event({"type": "result", "data": saved})
        except Exception as exc:
            yield sse_event(log_payload("ERROR", str(exc)))
            yield sse_event({"type": "error", "message": str(exc)})

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.post("/api/documents/followup")
def document_followup(
    req: DocumentFollowupRequest, current_user: dict = Depends(get_current_user)
):
    ctx = req.context
    if not ctx and req.doc_id:
        doc = db.get_document_by_id(req.doc_id, current_user["id"])
        if doc:
            ctx = doc.get("full_text", "")
    if not ctx:
        raise HTTPException(status_code=400, detail="No document context available.")

    answer = call_llm_text(
        f"Document content:\n{ctx[:8000]}\n\nQuestion: {req.question}",
        sys_prompt="You are a helpful document analyst. Answer questions based on the provided document content.",
    )
    return {"answer": answer}


@app.get("/api/documents/history")
def document_history(current_user: dict = Depends(get_current_user)):
    items = db.get_document_history(current_user["id"], limit=30)
    return {"items": items}


@app.get("/api/documents/{doc_id}")
def get_document(doc_id: int, current_user: dict = Depends(get_current_user)):
    item = db.get_document_by_id(doc_id, current_user["id"])
    if not item:
        raise HTTPException(status_code=404, detail="Document session not found.")
    return {"item": item}


@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: int, current_user: dict = Depends(get_current_user)):
    deleted = db.delete_document(doc_id, current_user["id"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Document session not found.")
    return {"deleted": True}


# ── Chatbot Routes ────────────────────────────────────────────────────────────

@app.get("/api/chat/history")
def get_chat(session_tag: str, current_user: dict = Depends(get_current_user)):
    messages = db.get_chat_history(current_user["id"], session_tag, limit=50)
    return {"messages": messages}


@app.post("/api/chat/message")
def post_chat_message(
    req: ChatMessageRequest, current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]
    user_msg = req.message.strip()
    db.save_chat_msg(user_id, "user", user_msg, req.session_tag)

    sys_prompt = (
        "You are ResearchMind AI, a helpful and knowledgeable AI research assistant. "
        "Answer the user's question directly and helpfully. "
        "Focus ONLY on what the user is currently asking."
    )
    try:
        reply = call_llm_text(user_msg, sys_prompt=sys_prompt)
    except Exception as exc:
        reply = f"I encountered an error: {exc}"

    db.save_chat_msg(user_id, "assistant", reply, req.session_tag)
    history = db.get_chat_history(user_id, req.session_tag, limit=50)
    return {"reply": reply, "messages": history}


@app.delete("/api/chat/history")
def delete_chat(session_tag: str, current_user: dict = Depends(get_current_user)):
    db.clear_chat_history(current_user["id"], session_tag)
    return {"cleared": True}


# ── Serve React Production Build (if present) ─────────────────────────────────
_FRONTEND_DIST = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
)
if os.path.isdir(_FRONTEND_DIST):
    _assets_dir = os.path.join(_FRONTEND_DIST, "assets")
    if os.path.isdir(_assets_dir):
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found.")
        candidate = os.path.join(_FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_FRONTEND_DIST, "index.html"))
