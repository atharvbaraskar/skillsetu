from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.documents import (
    MAX_BYTES,
    SIGNATURE_VERSION,
    THRESHOLDS,
    DocumentError,
    decode_signature,
    signature_distance,
)
from app.documents import METHOD_VERSION as DOC_VERSION
from app.documents import analyze as analyze_document
from app.problem import MODEL_VERSION, classify


class HealthResponse(BaseModel):
    status: Literal['ok'] = 'ok'
    service: Literal['ai'] = 'ai'
    phase: Literal[1] = 1


class ProblemRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    text: str = Field(min_length=2, max_length=600)


class SignatureCandidate(BaseModel):
    model_config = {'extra': 'forbid'}
    id: str = Field(min_length=1, max_length=64)
    data: str = Field(min_length=8, max_length=40_000)


class CompareRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    version: Literal['card-sig-1']
    data: str = Field(min_length=8, max_length=40_000)
    candidates: list[SignatureCandidate] = Field(max_length=500)


app = FastAPI(title='SkillSetu Brain', version='0.2.0')


@app.get('/health', response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()


@app.get('/v1/models')
def models() -> dict:
    """Lists the advisory modules this service runs and their versions."""
    return {
        'modules': [
            {'id': 'AI-01', 'name': 'Document authenticity screening', 'version': DOC_VERSION, 'status': 'advisory'},
            {'id': 'AI-03', 'name': 'Problem-to-trade understanding', 'version': MODEL_VERSION, 'status': 'baseline'},
        ]
    }


@app.post('/v1/classify')
def classify_problem(request: ProblemRequest) -> dict:
    """Suggests a trade, skills, urgency and safety guidance. Advisory only."""
    return classify(request.text)


@app.post('/v1/documents/analyze')
async def documents_analyze(request: Request) -> dict:
    """AI-01: screens an identity or certificate image (raw JPEG or PNG bytes). Advisory only;
    called by the API over the internal network after the virus scan. Nothing is stored here."""
    if int(request.headers.get('content-length') or 0) > MAX_BYTES:
        raise HTTPException(413, 'file_size')
    body = await request.body()
    try:
        return await run_in_threadpool(analyze_document, body)
    except DocumentError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post('/v1/documents/compare')
def documents_compare(request: CompareRequest) -> dict:
    """AI-01 near-duplicate check: distance from one card signature to other workers' card
    signatures (supplied by the API, which owns the evidence). Advisory only."""
    try:
        mine = decode_signature(request.data)
        rows = [(c.id, signature_distance(mine, decode_signature(c.data))) for c in request.candidates]
    except (DocumentError, ValueError) as exc:
        raise HTTPException(422, 'bad_signature') from exc
    limit = THRESHOLDS['near_duplicate_distance']
    matches = sorted(({'id': i, 'distance': round(d, 3)} for i, d in rows if d <= limit), key=lambda m: m['distance'])
    return {'version': SIGNATURE_VERSION, 'limit': limit, 'matches': matches, 'compared': len(rows), 'advisory': True}
