from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.routers import (
    admin,
    auth,
    checklist,
    doctors,
    emergency,
    feverlogs,
    forecasts,
    geo,
    health,
    health_profile,
    homecare,
    hospital_staff,
    hospitals,
    lab_reports,
    triage,
    users,
)
from app.services import forecast_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    forecast_scheduler.start(app)
    try:
        yield
    finally:
        await forecast_scheduler.stop()


app = FastAPI(title="MosquitoCare BD API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.status_code, "message": exc.detail}},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"error": {"code": 500, "message": "Internal server error"}},
    )


app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
app.include_router(users.router, prefix="/api/v1")
app.include_router(hospitals.router, prefix="/api/v1")
app.include_router(doctors.router, prefix="/api/v1")
app.include_router(hospital_staff.router, prefix="/api/v1")
app.include_router(triage.router, prefix="/api/v1")
app.include_router(homecare.router, prefix="/api/v1")
app.include_router(checklist.router, prefix="/api/v1")
app.include_router(feverlogs.router, prefix="/api/v1")
app.include_router(health_profile.router, prefix="/api/v1")
app.include_router(lab_reports.router, prefix="/api/v1")
app.include_router(emergency.router, prefix="/api/v1")
app.include_router(geo.router, prefix="/api/v1")
app.include_router(forecasts.router, prefix="/api/v1")
