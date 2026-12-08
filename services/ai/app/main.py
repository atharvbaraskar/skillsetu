from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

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
            {'id': 'AI-03', 'name': 'Problem-to-trade understanding', 'version': MODEL_VERSION, 'status': 'baseline'},
        ]
    }


@app.post('/v1/classify')
def classify_problem(request: ProblemRequest) -> dict:
    """Suggests a trade, skills, urgency and safety guidance. Advisory only."""
    return classify(request.text)
