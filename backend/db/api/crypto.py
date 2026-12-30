"""Cifrado de los datos de cada usuario.

- Cada usuario tiene una clave de datos (DEK) aleatoria.
- En la base se guarda envuelta con una clave derivada de su contraseña.
- Durante la sesión viaja en la cookie, cifrada con una clave del servidor.
"""
import base64
import hashlib
import hmac
import os
from contextvars import ContextVar

from cryptography.hazmat.primitives.ciphers.aead import AESGCM, AESSIV

PREFIX = "enc:v1:"
BINARY_PREFIX = b"ENCv1:"

_data_key: ContextVar = ContextVar("seider_data_key", default=None)


class DataLocked(RuntimeError):
    """Se intentó leer o escribir datos cifrados sin la clave del usuario."""


def set_data_key(key):
    return _data_key.set(key)


def reset_data_key(token):
    _data_key.reset(token)


def has_data_key():
    return _data_key.get() is not None


def _key():
    key = _data_key.get()
    if key is None:
        raise DataLocked("No hay clave de datos para esta operación.")
    return key


def _b64(data):
    return base64.urlsafe_b64encode(data).decode("ascii")


def _unb64(text):
    return base64.urlsafe_b64decode(text.encode("ascii"))


def _seal(key, data, context):
    nonce = os.urandom(12)
    return nonce + AESGCM(key).encrypt(nonce, data, context)


def _open(key, blob, context):
    return AESGCM(key).decrypt(blob[:12], blob[12:], context)


def encrypt_text(text, context):
    return PREFIX + _b64(_seal(_key(), text.encode("utf-8"), context.encode()))


def decrypt_text(value, context):
    return _open(_key(), _unb64(value[len(PREFIX):]), context.encode()).decode("utf-8")


def _deterministic_key():
    return hmac.new(_key(), b"seider-deterministic", hashlib.sha512).digest()


def encrypt_deterministic(text, context):
    """Mismo texto + mismo usuario = mismo resultado (permite buscar por igualdad)."""
    sealed = AESSIV(_deterministic_key()).encrypt(b"\x01" + text.encode("utf-8"), [context.encode()])
    return PREFIX + _b64(sealed)


def decrypt_deterministic(value, context):
    data = AESSIV(_deterministic_key()).decrypt(_unb64(value[len(PREFIX):]), [context.encode()])
    return data[1:].decode("utf-8")


def encrypt_bytes(data, context):
    return BINARY_PREFIX + _seal(_key(), bytes(data), context.encode())


def decrypt_bytes(value, context):
    return _open(_key(), value[len(BINARY_PREFIX):], context.encode())


def new_data_key():
    return AESGCM.generate_key(bit_length=256)


def _password_key(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32)


def wrap_data_key(data_key, password):
    """Devuelve (clave envuelta, sal) como texto."""
    salt = os.urandom(16)
    return _b64(_seal(_password_key(password, salt), data_key, b"wrap")), _b64(salt)


def unwrap_data_key(wrapped, salt, password):
    return _open(_password_key(password, _unb64(salt)), _unb64(wrapped), b"wrap")


def _session_key(secret):
    return hmac.new(secret.encode(), b"seider-session-data-key", hashlib.sha256).digest()


def seal_for_session(data_key, secret, user_id):
    return _b64(_seal(_session_key(secret), data_key, f"user:{user_id}".encode()))


def open_from_session(sealed, secret, user_id):
    return _open(_session_key(secret), _unb64(sealed), f"user:{user_id}".encode())
