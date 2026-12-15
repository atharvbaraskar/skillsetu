from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from app.documents import MAX_BYTES, METHOD_VERSION as DOC_VERSION, DocumentError, analyze as analyze_document
from app.problem import MODEL_VERSION, classify


class HealthResponse(BaseModel):
    status: Literal['ok'] = 'ok'
    service: Literal['ai'] = 'ai'
    phase: Literal[1] = 1


class ProblemRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    text: str = Field(min_length=2, max_length=600)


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
        return analyze_document(body)
    except DocumentError as exc:
        raise HTTPException(422, str(exc)) from exc
