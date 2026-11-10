import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _fernet():
    """The key is derived from DJANGO_SECRET_KEY, so the database alone never reveals a secret."""
    key = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(value):
    return _fernet().encrypt(value.encode()).decode() if value else ""


def decrypt_secret(token):
    """The plain value, or "" when nothing is stored or DJANGO_SECRET_KEY changed since it was saved."""
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ""
