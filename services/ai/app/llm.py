"""Optional second stage for AI-03: a small local language model through Ollama.

Off unless OLLAMA_URL is set (for example http://127.0.0.1:11434). It is asked only
when the lexicon could not decide, it runs with temperature 0 and a 4 second timeout,
and its answer must fit a strict schema: one of the 8 trade slugs (or null) and skill
slugs that belong to that trade. Anything else, any error or any timeout is ignored
silently and the lexicon answer stands. Phone numbers, e-mail addresses and long
digit runs are removed before the text leaves this function. Advisory only.
"""

from __future__ import annotations

import http.client
import json
import os
import re
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, ValidationError

Trade = Literal[
    'electrician', 'plumber', 'carpenter', 'painter', 'ac-technician', 'appliance-technician', 'mechanic', 'mason'
]
TIMEOUT_SECONDS = 4.0
DEFAULT_MODEL = 'qwen2.5:3b'

EMAIL = re.compile(r'[\w.+-]+@[\w-]+(\.[\w-]+)+')
DIGITS = re.compile(r'(?:\+?\d[\d\s-]{4,}\d)')


class Answer(BaseModel):
    model_config = ConfigDict(extra='forbid')
    trade: Trade | None
    skills: list[str] = Field(default_factory=list, max_length=4)


def redact(text: str) -> str:
    """Strips contact details: the model needs the problem, not who has it."""
    return DIGITS.sub('#', EMAIL.sub('#', text))


def configured() -> bool:
    return bool(os.environ.get('OLLAMA_URL', '').strip())


def model_name() -> str:
    return (os.environ.get('OLLAMA_MODEL') or DEFAULT_MODEL).strip()[:40]


def suggest(text: str, skills_by_trade: dict[str, tuple[str, ...]]) -> Answer | None:
    """Returns a validated answer, or None for any failure (the caller keeps the lexicon result)."""
    target = urlsplit(os.environ.get('OLLAMA_URL', '').strip())
    if target.scheme not in ('http', 'https') or not target.hostname:
        return None
    trades = ', '.join(sorted(skills_by_trade))
    schema = {
        'type': 'object',
        'additionalProperties': False,
        'required': ['trade', 'skills'],
        'properties': {
            'trade': {'enum': [*sorted(skills_by_trade), None]},
            'skills': {'type': 'array', 'maxItems': 4, 'items': {'enum': sorted({s for v in skills_by_trade.values() for s in v})}},
        },
    }
    body = {
        'model': model_name(),
        'stream': False,
        'format': schema,
        'options': {'temperature': 0},
        'messages': [
            {
                'role': 'system',
                'content': 'You classify a household repair problem from India, written in English, Hinglish, Hindi or '
                f'Marathi, into exactly one service trade from this list: {trades}. A water motor or pump that does not '
                'lift water is plumber. Reply only with JSON that matches the schema. Use null for trade if none fits.',
            },
            {'role': 'user', 'content': redact(text)[:600]},
        ],
    }
    connection_class = http.client.HTTPSConnection if target.scheme == 'https' else http.client.HTTPConnection
    connection = connection_class(target.hostname, target.port, timeout=TIMEOUT_SECONDS)
    try:
        path = target.path.rstrip('/') + '/api/chat'
        connection.request('POST', path, json.dumps(body).encode('utf-8'), {'Content-Type': 'application/json'})
        response = connection.getresponse()
        if response.status != 200:
            return None
        payload = json.loads(response.read().decode('utf-8'))
        answer = Answer.model_validate_json(payload['message']['content'])
    except (OSError, ValueError, KeyError, TypeError, ValidationError, http.client.HTTPException):
        return None
    finally:
        connection.close()
    if answer.trade is None:
        return answer
    allowed = skills_by_trade.get(answer.trade, ())
    if any(skill not in allowed for skill in answer.skills):
        return None
    return answer


# ---------- help assistant rewording (Phase F) ----------
LANGUAGE_NAMES = {'en': 'English', 'hi': 'Hindi (Devanagari script)', 'mr': 'Marathi (Devanagari script)'}
NUMBER = re.compile(r'\d+')


def _numbers(text: str) -> list[str]:
    return sorted(NUMBER.findall(text))


def rephrase(text: str, locale: str) -> str | None:
    """Rewords a fixed help answer more naturally, or returns None.

    Only the fixed answer is sent (never the user's question), at temperature 0 with the
    same 4 second limit. The result must keep exactly the same numbers and stay near the
    original length; the API checks it again before showing it, labelled as reworded.
    """
    target = urlsplit(os.environ.get('OLLAMA_URL', '').strip())
    if target.scheme not in ('http', 'https') or not target.hostname or locale not in LANGUAGE_NAMES:
        return None
    body = {
        'model': model_name(),
        'stream': False,
        'options': {'temperature': 0},
        'messages': [
            {
                'role': 'system',
                'content': f'Rewrite the help text in friendly, simple {LANGUAGE_NAMES[locale]}. Keep every fact, '
                'step, name and number exactly. Do not add advice, numbers, links, contact details or new facts. '
                'Reply with the rewritten text only.',
            },
            {'role': 'user', 'content': text[:1200]},
        ],
    }
    connection_class = http.client.HTTPSConnection if target.scheme == 'https' else http.client.HTTPConnection
    connection = connection_class(target.hostname, target.port, timeout=TIMEOUT_SECONDS)
    try:
        path = target.path.rstrip('/') + '/api/chat'
        connection.request('POST', path, json.dumps(body).encode('utf-8'), {'Content-Type': 'application/json'})
        response = connection.getresponse()
        if response.status != 200:
            return None
        out = str(json.loads(response.read().decode('utf-8'))['message']['content']).strip()
    except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException):
        return None
    finally:
        connection.close()
    if not out or not 0.5 * len(text) <= len(out) <= 1.6 * len(text) or _numbers(out) != _numbers(text):
        return None
    return out
