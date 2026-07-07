"""MediBridge AI — FastAPI composition root.

The ONLY place objects are constructed and wired. Swapping AI_PROVIDER touches
only build_provider; nothing else changes (SRS launch criterion).
"""
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .ai.provider import (AIProviderService, ClaudeProviderService,
                          FallbackChainProvider, GroqGeminiProviderService,
                          MockProviderService, OpenRouterProviderService,
                          ProviderUnavailableError)
from .ai.tools import ToolRegistry
from .api.routes import Wiring, build_router
from .core.config import Settings, get_settings
from .domain.collapse_risk import CollapseRiskEngine
from .domain.drug_reference import DrugReferenceService
from .domain.lab_urgency import LabUrgencyEngine
from .domain.triage import TriageEngine
from .persistence.db import make_engine, make_session_factory
from .services.auth import AuthService, seed_demo_accounts
from .services.companion import CompanionService
from .services.donor import DonorService
from .services.records import (RecordsService, TelemedicineService,
                               VerdictAuditService)

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend" / "static"


def build_provider(settings: Settings) -> AIProviderService:
    chain: list[AIProviderService] = []
    wanted = settings.ai_provider

    def try_add(builder):
        try:
            chain.append(builder())
        except ProviderUnavailableError:
            pass

    if wanted in ("groq_gemini", "auto"):
        try_add(lambda: GroqGeminiProviderService(
            settings.groq_api_key, settings.gemini_api_key,
            settings.groq_model, settings.gemini_model))
    if wanted in ("claude", "auto"):
        try_add(lambda: ClaudeProviderService(settings.anthropic_api_key,
                                              settings.claude_model))
    if wanted in ("openrouter", "auto"):
        try_add(lambda: OpenRouterProviderService(settings.openrouter_api_key,
                                                  settings.openrouter_model))
    if wanted in ("mock", "auto") or not chain:
        chain.append(MockProviderService())
    return FallbackChainProvider(chain)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = make_engine(settings.database_url)
    session_factory = make_session_factory(engine)

    triage_engine = TriageEngine()
    lab_engine = LabUrgencyEngine()
    collapse_engine = CollapseRiskEngine()
    drug_service = DrugReferenceService()
    tools = ToolRegistry(triage_engine, lab_engine, collapse_engine, drug_service)
    provider = build_provider(settings)

    wiring = Wiring(
        session_factory=session_factory,
        provider=provider,
        tools=tools,
        triage=triage_engine,
        labs=lab_engine,
        collapse=collapse_engine,
        drugs=drug_service,
        companion=CompanionService(provider, tools),
        auth=AuthService(),
        verdicts=VerdictAuditService(tools),
        records=RecordsService(provider),
        donors=DonorService(),
        telemedicine=TelemedicineService(),
    )

    app = FastAPI(title="MediBridge AI", version="7.0")
    app.include_router(build_router(wiring))

    db = session_factory()
    try:
        seed_demo_accounts(db)
    finally:
        db.close()

    if FRONTEND_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

        @app.middleware("http")
        async def no_cache_static(request, call_next):
            response = await call_next(request)
            if request.url.path.startswith("/static/") or request.url.path == "/":
                response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
                response.headers["Pragma"] = "no-cache"
            return response

        @app.get("/", include_in_schema=False)
        def index():
            return FileResponse(str(FRONTEND_DIR / "index.html"))

    return app


app = create_app()
