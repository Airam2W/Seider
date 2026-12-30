"""Desbloqueo de la clave de datos al registrarse o iniciar sesión."""
from django.db import transaction

from . import crypto
from .models import Category, Entry, EntryLine, Receipt, Subcategory, UserProfile


def unlock_data_key(user, password):
    """Devuelve la clave del usuario y la deja activa. La primera vez cifra sus datos antiguos."""
    with transaction.atomic():
        # only(): no cargar campos cifrados antes de tener la clave.
        row = (UserProfile.objects.select_for_update()
               .only("id", "wrapped_key", "key_salt").filter(user=user).first())
        if row and row.wrapped_key:
            data_key = crypto.unwrap_data_key(row.wrapped_key, row.key_salt, password)
            crypto.set_data_key(data_key)
            return data_key

        data_key = crypto.new_data_key()
        crypto.set_data_key(data_key)
        wrapped, salt = crypto.wrap_data_key(data_key, password)
        if row is None:
            UserProfile.objects.create(user=user, wrapped_key=wrapped, key_salt=salt)
        else:
            UserProfile.objects.filter(pk=row.pk).update(wrapped_key=wrapped, key_salt=salt)
        _encrypt_existing_data(user)
        return data_key


def _resave(queryset, fields):
    for item in queryset.iterator(chunk_size=50):
        item.save(update_fields=fields)


def _encrypt_existing_data(user):
    profile = UserProfile.objects.get(user=user)
    profile.full_name = profile.full_name or user.first_name
    profile.save(update_fields=["full_name", "base_currency"])
    if user.first_name:
        user.first_name = ""
        user.save(update_fields=["first_name"])
    _resave(Category.objects.filter(user=user), ["key", "name"])
    _resave(Subcategory.objects.filter(category__user=user), ["key", "name"])
    _resave(Entry.objects.filter(user=user), ["currency", "total", "notes", "rates"])
    _resave(EntryLine.objects.filter(entry__user=user), ["income", "expense"])
    _resave(Receipt.objects.filter(entry__user=user), ["filename", "data"])
