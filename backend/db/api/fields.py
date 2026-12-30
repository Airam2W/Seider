"""Campos que se cifran al guardar y se descifran al leer.

Los valores antiguos sin cifrar se leen tal cual hasta que se migran.
No sirven para filtrar ni ordenar en SQL (excepto EncryptedKeyField con igualdad).
"""
import json
from decimal import Decimal

from django.db import models

from . import crypto


class Locked(str):
    """Texto cifrado leído sin clave (p. ej. al borrar desde el admin)."""


class LockedBytes(bytes):
    pass


class EncryptedTextField(models.TextField):
    encrypt = staticmethod(crypto.encrypt_text)
    decrypt = staticmethod(crypto.decrypt_text)

    def _context(self):
        return f"{self.model._meta.db_table}.{self.column}"

    def serialize_value(self, value):
        return str(value)

    def parse_value(self, text):
        return text

    def from_db_value(self, value, expression, connection):
        if value is None:
            return None
        if not value.startswith(crypto.PREFIX):
            return self.parse_value(value)
        if not crypto.has_data_key():
            return Locked(value)
        return self.parse_value(self.decrypt(value, self._context()))

    def to_python(self, value):
        return value

    def get_prep_value(self, value):
        if value is None:
            return None
        if isinstance(value, Locked):
            return str(value)
        # Las migraciones preparan el valor por defecto sin ningún usuario: no es un
        # dato privado, se guarda tal cual. Cualquier otro valor sigue exigiendo clave.
        if not crypto.has_data_key() and value == self.get_default():
            return "" if value == "" else self.serialize_value(value)
        return self.encrypt(self.serialize_value(value), self._context())


class EncryptedKeyField(EncryptedTextField):
    encrypt = staticmethod(crypto.encrypt_deterministic)
    decrypt = staticmethod(crypto.decrypt_deterministic)


class EncryptedDecimalField(EncryptedTextField):
    def serialize_value(self, value):
        return str(Decimal(str(value)).quantize(Decimal("0.01")))

    def parse_value(self, text):
        return Decimal(text).quantize(Decimal("0.01"))


class EncryptedJSONField(EncryptedTextField):
    def serialize_value(self, value):
        return json.dumps(value)

    def parse_value(self, text):
        return json.loads(text)


class EncryptedBinaryField(models.BinaryField):
    def _context(self):
        return f"{self.model._meta.db_table}.{self.column}"

    def from_db_value(self, value, expression, connection):
        if value is None:
            return None
        value = bytes(value)
        if not value.startswith(crypto.BINARY_PREFIX):
            return value
        if not crypto.has_data_key():
            return LockedBytes(value)
        return crypto.decrypt_bytes(value, self._context())

    def get_prep_value(self, value):
        if value is None or isinstance(value, LockedBytes):
            return value
        return crypto.encrypt_bytes(value, self._context())