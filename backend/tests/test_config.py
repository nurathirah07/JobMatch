import pytest
from pydantic import ValidationError

from app.config import Settings


@pytest.mark.parametrize("secret", ["", "short-secret"])
def test_jwt_secret_must_be_long(secret):
    with pytest.raises(ValidationError):
        Settings(jwt_secret=secret, _env_file=None)


def test_jwt_secret_of_32_characters_is_accepted():
    assert Settings(jwt_secret="x" * 32, _env_file=None).jwt_secret == "x" * 32
