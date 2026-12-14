import os
import tempfile

_tmp = tempfile.mkdtemp()
# TEST_DATABASE_URL runs the suite on Postgres (CI). It drops every table: never point it at real data.
os.environ.update(DATABASE_URL=os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db"), SCHEDULER_ENABLED="false", ANTHROPIC_API_KEY="", GEMINI_API_KEY="", TAVILY_API_KEY="",
                  ENV="development", EXPO_PUSH_ENABLED="false")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    engine.dispose()  # a failed request must not leave a connection holding table locks
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c
