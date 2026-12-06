from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal['ok'] = 'ok'
    service: Literal['ai'] = 'ai'
    phase: Literal[1] = 1


app = FastAPI(title='SkillSetu Brain', version='0.1.0')


@app.get('/health', response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()
