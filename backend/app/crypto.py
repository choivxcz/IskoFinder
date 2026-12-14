"""Field-level encryption for sensitive student data (Data Privacy Act: sensitive personal information)."""
import base64
import hashlib
from functools import lru_cache

from cryptography.fernet import Fernet
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from .config import get_settings


@lru_cache
def _fernet() -> Fernet:
    s = get_settings()
    key = s.field_encryption_key
    if not key:
        if not s.is_dev:
            raise RuntimeError("FIELD_ENCRYPTION_KEY must be set outside development")
        # Dev-only derived key so the app runs out of the box.
        key = base64.urlsafe_b64encode(hashlib.sha256(s.secret_key.encode()).digest()).decode()
    return Fernet(key.encode())


class EncryptedString(TypeDecorator):
    """Stores str values encrypted at rest; transparent to the ORM."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return None if value is None else _fernet().encrypt(str(value).encode()).decode()

    def process_result_value(self, value, dialect):
        return None if value is None else _fernet().decrypt(value.encode()).decode()
