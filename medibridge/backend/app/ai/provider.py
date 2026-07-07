"""Provider abstraction layer (SRS §3) + fallback router (SRS §2, FR-109).

- AIProviderService is the interface (Interface Segregation kept honest: three
  cohesive AI capabilities, nothing else).
- GroqGeminiProviderService: MVP wiring (Groq chat+Whisper, Gemini vision).
- ClaudeProviderService: launch wiring, same interface (Liskov substitutable).
- MockProviderService: fully offline, keyword-driven tool orchestration, so the
  whole system runs and is testable with zero API keys.
- FallbackChainProvider: tries providers in order; exhaustion degrades to a
  retryable state, never a silent failure.

Model identifiers live in config, not here (SRS §7 deprecation risk).
"""
from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Sequence
from urllib import error as urlerror
from urllib import request as urlrequest

from .tools import ToolCallRecord, ToolRegistry

MEDICAL_SYSTEM_PROMPT = (
    "You are the MediBridge AI Health Companion. You are not a doctor and never "
    "claim diagnostic authority. For ANY urgency verdict, lab interpretation, "
    "collapse risk, or drug indication you MUST call the corresponding tool and "
    "only discuss what the tool returned. Ask clarifying questions to gather "
    "better input before calling a tool. Always end safety-relevant responses "
    "with: 'This is guidance, not a diagnosis — please consult a doctor.' "
    "Reply in the patient's language (Bangla or English)."
)


@dataclass(frozen=True)
class ChatResponse:
    text: str
    tool_calls: tuple[ToolCallRecord, ...] = field(default=())
    provider_used: str = "unknown"
    usage: dict = field(default_factory=dict)  # {"tokens_used": int, "response_time_ms": int}


class ProviderUnavailableError(RuntimeError):
    """Rate-limited, misconfigured, or unreachable — try the next provider."""


class AIProviderService(ABC):
    name: str = "abstract"

    @abstractmethod
    def chat_with_tools(self, messages: list[dict], tools: ToolRegistry,
                        patient_context_id: str) -> ChatResponse: ...

    @abstractmethod
    def transcribe_audio(self, audio_bytes: bytes, language: str = "bn") -> str: ...

    @abstractmethod
    def extract_structured_from_image(self, image_bytes: bytes, schema: dict) -> dict: ...

    @abstractmethod
    def compose_from_structured(self, purpose: str, facts: dict) -> str:
        """Narrate ONLY the given structured facts (SRS §4.5 constraint)."""


# --------------------------------------------------------------------------
# HTTP helper (stdlib-only so the project has no hard httpx dependency here)
# --------------------------------------------------------------------------
class CircuitBreaker:
    """SRS v6.1 §3: 5 consecutive failures -> 30s cooldown per provider."""

    def __init__(self, threshold: int = 5, cooldown_s: float = 30.0):
        self._threshold, self._cooldown = threshold, cooldown_s
        self._failures, self._opened_at = 0, 0.0

    def check(self) -> None:
        import time
        if self._failures >= self._threshold:
            if time.monotonic() - self._opened_at < self._cooldown:
                raise ProviderUnavailableError("circuit open — cooling down")
            self._failures = 0  # half-open: allow a probe

    def record(self, ok: bool) -> None:
        import time
        if ok:
            self._failures = 0
        else:
            self._failures += 1
            if self._failures >= self._threshold:
                self._opened_at = time.monotonic()


def _with_resilience(breaker: CircuitBreaker, fn, *args, **kwargs):
    """SRS v6.1 §2: exponential backoff 1s/2s/4s/8s, max 3 retries, then raise."""
    import time
    breaker.check()
    delays = (1, 2, 4)  # sleep before retries 1..3; 8s cap documented, unreached at max 3
    last: Exception | None = None
    for attempt in range(4):
        try:
            result = fn(*args, **kwargs)
            breaker.record(True)
            return result
        except ProviderUnavailableError as exc:
            breaker.record(False)
            last = exc
            if attempt < 3:
                time.sleep(delays[attempt])
    raise last  # type: ignore[misc]


def _post_json(url: str, payload: dict, headers: dict, timeout: int = 30) -> dict:
    req = urlrequest.Request(
        url, data=json.dumps(payload).encode(), method="POST",
        headers={"Content-Type": "application/json", **headers},
    )
    try:
        with urlrequest.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode())
    except (urlerror.URLError, urlerror.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
        raise ProviderUnavailableError(str(exc)) from exc


def _post_multipart(url: str, fields: dict[str, str], file_field: str,
                    filename: str, file_bytes: bytes, headers: dict,
                    timeout: int = 30) -> dict:
    """Minimal multipart/form-data POST (stdlib only) for Whisper uploads."""
    import uuid as _uuid
    boundary = f"----medibridge{_uuid.uuid4().hex}"
    body = b""
    for key, value in fields.items():
        body += (f"--{boundary}\r\nContent-Disposition: form-data; "
                 f"name=\"{key}\"\r\n\r\n{value}\r\n").encode()
    body += (f"--{boundary}\r\nContent-Disposition: form-data; "
             f"name=\"{file_field}\"; filename=\"{filename}\"\r\n"
             f"Content-Type: application/octet-stream\r\n\r\n").encode()
    body += file_bytes + f"\r\n--{boundary}--\r\n".encode()
    req = urlrequest.Request(url, data=body, method="POST", headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}", **headers})
    try:
        with urlrequest.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode())
    except (urlerror.URLError, urlerror.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
        raise ProviderUnavailableError(str(exc)) from exc


def _post_multipart(url: str, fields: dict, file_field: str, filename: str,
                    file_bytes: bytes, headers: dict, timeout: int = 30) -> dict:
    import uuid as _uuid
    boundary = _uuid.uuid4().hex
    parts = []
    for key, value in fields.items():
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{key}\"\r\n\r\n{value}\r\n".encode())
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"{file_field}\"; filename=\"{filename}\"\r\n"
        f"Content-Type: application/octet-stream\r\n\r\n".encode() + file_bytes + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    body = b"".join(parts)
    req = urlrequest.Request(url, data=body, method="POST", headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}", **headers})
    try:
        with urlrequest.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode())
    except (urlerror.URLError, urlerror.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
        raise ProviderUnavailableError(str(exc)) from exc


# --------------------------------------------------------------------------
# MVP provider: Groq (chat + Whisper) and Gemini (vision)
# --------------------------------------------------------------------------
class GroqGeminiProviderService(AIProviderService):
    name = "groq_gemini"

    def __init__(self, groq_api_key: str, gemini_api_key: str,
                 groq_model: str, gemini_model: str, max_tool_rounds: int = 4):
        if not groq_api_key:
            raise ProviderUnavailableError("GROQ_API_KEY not configured")
        self._groq_key = groq_api_key
        self._gemini_key = gemini_api_key
        self._groq_model = groq_model
        self._gemini_model = gemini_model
        self._max_rounds = max_tool_rounds
        self._breaker = CircuitBreaker()

    def _call(self, fn, *args, **kwargs):
        return _with_resilience(self._breaker, fn, *args, **kwargs)

    def chat_with_tools(self, messages, tools, patient_context_id):
        openai_tools = [
            {"type": "function",
             "function": {"name": s["name"], "description": s["description"],
                          "parameters": s["input_schema"]}}
            for s in tools.specs()
        ]
        convo = [{"role": "system", "content": MEDICAL_SYSTEM_PROMPT}, *messages]
        records: list[ToolCallRecord] = []

        for _ in range(self._max_rounds):
            data = self._call(_post_json, 
                "https://api.groq.com/openai/v1/chat/completions",
                {"model": self._groq_model, "messages": convo, "tools": openai_tools},
                {"Authorization": f"Bearer {self._groq_key}"},
            )
            choice = (data.get("choices") or [{}])[0]
            msg = choice.get("message", {})
            calls = msg.get("tool_calls") or []
            if not calls:
                return ChatResponse(msg.get("content") or "", tuple(records), self.name)
            convo.append(msg)
            for call in calls:
                fn = call.get("function", {})
                try:
                    args = json.loads(fn.get("arguments") or "{}")
                except json.JSONDecodeError:
                    args = {}
                record = tools.execute(fn.get("name", ""), args)
                records.append(record)
                convo.append({"role": "tool", "tool_call_id": call.get("id"),
                              "content": json.dumps(record.result)})
        return ChatResponse("I need a moment — please try again shortly.", tuple(records), self.name)

    def transcribe_audio(self, audio_bytes, language="bn"):
        data = self._call(_post_multipart, 
            "https://api.groq.com/openai/v1/audio/transcriptions",
            {"model": "whisper-large-v3", "language": language},
            "file", "symptoms.webm", audio_bytes,
            {"Authorization": f"Bearer {self._groq_key}"},
        )
        text = data.get("text")
        if not text:
            raise ProviderUnavailableError("Whisper returned no text")
        return text

    def compose_from_structured(self, purpose, facts):
        data = self._call(_post_json, 
            "https://api.groq.com/openai/v1/chat/completions",
            {"model": self._groq_model, "messages": [
                {"role": "system", "content": MEDICAL_SYSTEM_PROMPT},
                {"role": "user", "content":
                    f"Purpose: {purpose}. Write a short, clear narration using ONLY these "
                    f"structured facts, no additions: {json.dumps(facts)}"}]},
            {"Authorization": f"Bearer {self._groq_key}"},
        )
        return (data.get("choices") or [{}])[0].get("message", {}).get("content", "")

    def extract_structured_from_image(self, image_bytes, schema):
        if not self._gemini_key:
            raise ProviderUnavailableError("GEMINI_API_KEY not configured")
        import base64
        data = self._call(_post_json, 
            f"https://generativelanguage.googleapis.com/v1beta/models/{self._gemini_model}:generateContent",
            {"contents": [{"parts": [
                {"text": "Extract the following schema as strict JSON only, no prose: "
                         + json.dumps(schema)},
                {"inline_data": {"mime_type": "image/jpeg",
                                 "data": base64.b64encode(image_bytes).decode()}},
            ]}]},
            {"x-goog-api-key": self._gemini_key},
        )
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(re.sub(r"```json|```", "", text).strip())
        except (KeyError, IndexError, json.JSONDecodeError) as exc:
            raise ProviderUnavailableError(f"Gemini returned unparseable extraction: {exc}") from exc


# --------------------------------------------------------------------------
# Launch provider: Claude API (same interface — config-swap only, SRS §6 s18)
# --------------------------------------------------------------------------
class ClaudeProviderService(AIProviderService):
    name = "claude"

    def __init__(self, api_key: str, model: str, max_tool_rounds: int = 4):
        if not api_key:
            raise ProviderUnavailableError("ANTHROPIC_API_KEY not configured")
        self._key = api_key
        self._model = model
        self._max_rounds = max_tool_rounds
        self._breaker = CircuitBreaker()

    def _call(self, fn, *args, **kwargs):
        return _with_resilience(self._breaker, fn, *args, **kwargs)

    def chat_with_tools(self, messages, tools, patient_context_id):
        convo = list(messages)
        records: list[ToolCallRecord] = []
        for _ in range(self._max_rounds):
            data = self._call(_post_json, 
                "https://api.anthropic.com/v1/messages",
                {"model": self._model, "max_tokens": 1024,
                 "system": MEDICAL_SYSTEM_PROMPT,
                 "messages": convo, "tools": tools.specs()},
                {"x-api-key": self._key, "anthropic-version": "2023-06-01"},
            )
            blocks = data.get("content", [])
            tool_blocks = [b for b in blocks if b.get("type") == "tool_use"]
            text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
            if not tool_blocks:
                return ChatResponse(text, tuple(records), self.name)
            convo.append({"role": "assistant", "content": blocks})
            results = []
            for block in tool_blocks:
                record = tools.execute(block.get("name", ""), block.get("input", {}))
                records.append(record)
                results.append({"type": "tool_result", "tool_use_id": block.get("id"),
                                "content": json.dumps(record.result)})
            convo.append({"role": "user", "content": results})
        return ChatResponse("I need a moment — please try again shortly.", tuple(records), self.name)

    def transcribe_audio(self, audio_bytes, language="bn"):
        raise ProviderUnavailableError("Claude audio input not enabled")

    def compose_from_structured(self, purpose, facts):
        data = self._call(_post_json, 
            "https://api.anthropic.com/v1/messages",
            {"model": self._model, "max_tokens": 700, "system": MEDICAL_SYSTEM_PROMPT,
             "messages": [{"role": "user", "content":
                 f"Purpose: {purpose}. Write a short, clear narration using ONLY these "
                 f"structured facts, no additions: {json.dumps(facts)}"}]},
            {"x-api-key": self._key, "anthropic-version": "2023-06-01"},
        )
        return "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")

    def extract_structured_from_image(self, image_bytes, schema):
        import base64
        data = self._call(_post_json, 
            "https://api.anthropic.com/v1/messages",
            {"model": self._model, "max_tokens": 1024,
             "messages": [{"role": "user", "content": [
                 {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                              "data": base64.b64encode(image_bytes).decode()}},
                 {"type": "text", "text": "Extract this schema as strict JSON only: " + json.dumps(schema)},
             ]}]},
            {"x-api-key": self._key, "anthropic-version": "2023-06-01"},
        )
        try:
            text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
            return json.loads(re.sub(r"```json|```", "", text).strip())
        except (json.JSONDecodeError, KeyError) as exc:
            raise ProviderUnavailableError(f"Claude returned unparseable extraction: {exc}") from exc


# --------------------------------------------------------------------------
# Offline provider: keyword-driven orchestration for demos and tests
# --------------------------------------------------------------------------
# --------------------------------------------------------------------------
# Fallback tier 3: OpenRouter (SRS v6.1 §2 — chain Groq -> Gemini -> OpenRouter)
# --------------------------------------------------------------------------
class OpenRouterProviderService(AIProviderService):
    """OpenAI-compatible chat endpoint over many models. Free tier ~1k req/mo.
    Text-only tier: vision/audio are not routed here, so those raise and the
    chain falls through to the offline demo path (FR-109)."""
    name = "openrouter"

    def __init__(self, api_key: str, model: str, max_tool_rounds: int = 4):
        if not api_key:
            raise ProviderUnavailableError("OPENROUTER_API_KEY not configured")
        self._key = api_key
        self._model = model
        self._max_rounds = max_tool_rounds
        self._breaker = CircuitBreaker()

    def _call(self, fn, *args, **kwargs):
        return _with_resilience(self._breaker, fn, *args, **kwargs)

    def _chat(self, payload: dict) -> dict:
        return self._call(_post_json,
            "https://openrouter.ai/api/v1/chat/completions", payload,
            {"Authorization": f"Bearer {self._key}",
             "HTTP-Referer": "https://medibridge.example",
             "X-Title": "MediBridge AI"})

    def chat_with_tools(self, messages, tools, patient_context_id):
        import time
        started = time.monotonic()
        tool_specs = [{"type": "function", "function": {
            "name": t.name, "description": t.description, "parameters": t.parameters}}
            for t in tools.specs()]
        convo = [{"role": "system", "content": MEDICAL_SYSTEM_PROMPT}, *messages]
        records: list[ToolCallRecord] = []
        tokens = 0
        for _ in range(self._max_rounds):
            data = self._chat({"model": self._model, "messages": convo,
                               "tools": tool_specs, "tool_choice": "auto"})
            tokens += (data.get("usage") or {}).get("total_tokens", 0)
            msg = (data.get("choices") or [{}])[0].get("message", {})
            calls = msg.get("tool_calls") or []
            if not calls:
                elapsed = int((time.monotonic() - started) * 1000)
                return ChatResponse(msg.get("content") or "", tuple(records), self.name,
                                    {"tokens_used": tokens, "response_time_ms": elapsed})
            convo.append(msg)
            for call in calls:
                fn = call.get("function", {})
                args = json.loads(fn.get("arguments") or "{}")
                record = tools.execute(fn.get("name", ""), args)
                records.append(record)
                convo.append({"role": "tool", "tool_call_id": call.get("id", ""),
                              "content": json.dumps(record.result)})
        raise ProviderUnavailableError("tool loop exceeded max rounds")

    def transcribe_audio(self, audio_bytes, language="bn"):
        raise ProviderUnavailableError("OpenRouter free tier: text only")

    def extract_structured_from_image(self, image_bytes, schema):
        raise ProviderUnavailableError("OpenRouter free tier: text only")

    def compose_from_structured(self, purpose, facts):
        data = self._chat({"model": self._model, "messages": [
            {"role": "system", "content": MEDICAL_SYSTEM_PROMPT},
            {"role": "user", "content":
                f"Purpose: {purpose}. Write a short, clear narration using ONLY these "
                f"structured facts, no additions: {json.dumps(facts)}"}]})
        return (data.get("choices") or [{}])[0].get("message", {}).get("content", "")


_VERDICT_ADVICE = {
    "red": "This matches an emergency pattern. Please go to the nearest hospital emergency department now, or call 999 — don't wait.",
    "orange": "This should be seen by a doctor within the next few hours. Please don't put it off until tomorrow.",
    "yellow": "This is worth a doctor visit within the next day or two. Keep an eye on it and come back if anything worsens.",
    "green": "This looks manageable with rest and self-care for now. See a doctor if it persists or gets worse.",
}

CRISIS_RESPONSE = (
    "I'm really glad you told me, and I want you to talk to a person who can help right now. "
    "In Bangladesh you can call Kaan Pete Roi at 09612-119911 (emotional support helpline), "
    "or the national emergency number 999. If you can, please also reach out to someone you "
    "trust nearby. You deserve support, and this app is not enough for this moment."
)


class MockProviderService(AIProviderService):
    """Deterministic offline Companion with real conversational behavior:
    bilingual extraction, negation, duration parsing, multi-turn memory, and
    one clarifying question when it would change the verdict. Same contract as
    live LLMs: gather input, call the deterministic tool, narrate tool output."""
    name = "mock_offline"

    def chat_with_tools(self, messages, tools, patient_context_id):
        from .nlu import clarifying_question, extract

        parsed = extract(messages)

        if parsed.crisis:
            record = tools.execute("calculate_triage", {"symptoms": ["suicidal_thoughts"]})
            return ChatResponse(CRISIS_RESPONSE, (record,), self.name)

        if not parsed.symptoms:
            return ChatResponse(
                "I'd like to understand better. Tell me your main symptom — for example "
                "fever, pain, breathing trouble, stomach issues — and since when. "
                "আপনি বাংলায়ও লিখতে পারেন।",
                (), self.name,
            )

        user_turns = sum(1 for m in messages if m.get("role") == "user")
        question = clarifying_question(parsed)
        if question and user_turns < 2:
            return ChatResponse(question, (), self.name)

        args = {"symptoms": sorted(parsed.symptoms),
                "history": sorted(parsed.history),
                "duration_hours": parsed.duration_hours}
        if parsed.age is not None:
            args["age"] = parsed.age
        record = tools.execute("calculate_triage", args)
        verdict = record.result.get("verdict", "green")
        facts = "; ".join(record.result.get("explanation_facts", []))
        readable = ", ".join(s.replace("_", " ") for s in sorted(parsed.symptoms))
        reply = (
            f"Thank you for the details. Based on everything you've shared ({readable}"
            + (f", ongoing about {int(parsed.duration_hours)} hours" if parsed.duration_hours else "")
            + f"), the triage assessment is {verdict.upper()}. {_VERDICT_ADVICE[verdict]} "
            f"Reason: {facts}. "
            "This is guidance, not a diagnosis — please consult a doctor."
        )
        return ChatResponse(reply, (record,), self.name)

    def transcribe_audio(self, audio_bytes, language="bn"):
        return ("[Demo Mode] Voice received. Live transcription uses Groq-hosted Whisper "
                "— connects instantly once an API key is funded. For now, please type your symptoms.")

    def extract_structured_from_image(self, image_bytes, schema):
        # Clearly-labeled sample extraction so the confirm-flow is demonstrable (audit J-4).
        if "medicines" in schema.get("properties", {}):
            return {"demo_mode": True, "medicines": [
                {"name": "paracetamol", "dosage": "500 mg", "frequency": "1+1+1 after meals"},
                {"name": "omeprazole", "dosage": "20 mg", "frequency": "1+0+0 before breakfast"},
            ]}
        return {"demo_mode": True, "values": {"glucose_fasting": 128, "hemoglobin": 11.2,
                                              "potassium": 4.4, "creatinine": 1.1}}

    def compose_from_structured(self, purpose, facts):
        lines = [f"{k.replace('_', ' ').capitalize()}: {v}" for k, v in facts.items()]
        return f"{purpose}.\n" + "\n".join(lines)


# --------------------------------------------------------------------------
# Fallback chain (SRS §2 fallback, FR-109)
# --------------------------------------------------------------------------
class AllProvidersExhaustedError(RuntimeError):
    """Every provider failed. Callers must surface retry/manual-entry, not blank UI."""


class FallbackChainProvider(AIProviderService):
    name = "fallback_chain"

    def __init__(self, providers: Sequence[AIProviderService]):
        if not providers:
            raise ValueError("Fallback chain needs at least one provider")
        self._providers = list(providers)

    def _try_each(self, fn_name: str, *args, **kwargs):
        errors: list[str] = []
        for provider in self._providers:
            try:
                return getattr(provider, fn_name)(*args, **kwargs)
            except ProviderUnavailableError as exc:
                errors.append(f"{provider.name}: {exc}")
        raise AllProvidersExhaustedError("; ".join(errors))

    def chat_with_tools(self, messages, tools, patient_context_id):
        return self._try_each("chat_with_tools", messages, tools, patient_context_id)

    def transcribe_audio(self, audio_bytes, language="bn"):
        return self._try_each("transcribe_audio", audio_bytes, language)

    def extract_structured_from_image(self, image_bytes, schema):
        return self._try_each("extract_structured_from_image", image_bytes, schema)

    def compose_from_structured(self, purpose, facts):
        return self._try_each("compose_from_structured", purpose, facts)
