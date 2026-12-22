from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.security import create_access_token, decode_access_token, hash_password, verify_password


def test_hash_is_bcrypt_and_verifies():
    hashed = hash_password("secret123")
    assert hashed.startswith("$2b$")
    assert verify_password("secret123", hashed)
    assert not verify_password("secret124", hashed)


def test_token_round_trip():
    assert decode_access_token(create_access_token(42)) == 42


def test_token_expires_after_24_hours():
    now = datetime.now(timezone.utc)
    payload = jwt.decode(create_access_token(42, now=now), options={"verify_signature": False})
    assert payload["sub"] == "42"
    assert payload["exp"] == int((now + timedelta(hours=24)).timestamp())


def test_expired_token_is_rejected():
    token = create_access_token(42, now=datetime.now(timezone.utc) - timedelta(hours=25))
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_tampered_token_is_rejected():
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(create_access_token(42) + "x")
