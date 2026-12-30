from django.core.cache import cache
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient

from . import crypto
from .models import Category, Entry, EntryLine, Subcategory, UserProfile

PASSWORD = "Una-clave-larga-123"


def raw(sql, params=()):
    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        return cursor.fetchall() if cursor.description else []


class EncryptionTest(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def register(self, email="ana@example.com"):
        response = self.client.post("/api/auth/register/", {"name": "Ana Privada", "email": email, "password": PASSWORD}, format="json")
        self.assertEqual(response.status_code, 201)

    def add_category(self, name="Secreta"):
        response = self.client.post("/api/categories/", {"name": name, "subcategoryName": "Oculta"}, format="json")
        self.assertEqual(response.status_code, 201)

    def test_la_base_no_guarda_texto_plano(self):
        self.register()
        self.add_category()
        stored = str(raw("SELECT key, name FROM api_category") + raw("SELECT key, name FROM api_subcategory")
                     + raw("SELECT full_name, base_currency FROM api_userprofile") + raw("SELECT first_name FROM auth_user"))
        for secret in ("Secreta", "secreta", "Oculta", "Ana Privada", "USD"):
            self.assertNotIn(secret, stored)
        session = self.client.get("/api/auth/session/")
        self.assertEqual(session.data["user"]["name"], "Ana Privada")

    def test_no_permite_nombres_repetidos(self):
        self.register()
        self.add_category()
        response = self.client.post("/api/categories/", {"name": "Secreta", "subcategoryName": "Otra"}, format="json")
        self.assertEqual(response.status_code, 409)

    def test_montos_cifrados_y_busqueda(self):
        self.register()
        self.add_category()
        user = UserProfile.objects.only("user").get().user
        row = UserProfile.objects.only("wrapped_key", "key_salt").get()
        token = crypto.set_data_key(crypto.unwrap_data_key(row.wrapped_key, row.key_salt, PASSWORD))
        try:
            category = Category.objects.get(user=user)
            sub = Subcategory.objects.get(category=category)
            for day, amount, notes in (("2026-01-01", "500.00", "cena privada"), ("2026-01-02", "20.00", "bus")):
                entry = Entry.objects.create(user=user, entry_date=day, currency="USD", total=amount, notes=notes)
                EntryLine.objects.create(entry=entry, category=category, subcategory=sub, income=amount)
        finally:
            crypto.reset_data_key(token)
        stored = str(raw("SELECT total, currency, notes, rates FROM api_entry"))
        for secret in ("500.00", "USD", "cena"):
            self.assertNotIn(secret, stored)
        found = self.client.get("/api/entries/search/", {"q": "CENA"})
        self.assertEqual([item["total"] for item in found.data["entries"]], ["500.00"])
        ordered = self.client.get("/api/entries/search/", {"sort": "lowest", "max": "1000"})
        self.assertEqual([item["total"] for item in ordered.data["entries"]], ["20.00", "500.00"])

    def test_migra_datos_antiguos_al_iniciar_sesion(self):
        from django.contrib.auth import get_user_model
        user = get_user_model().objects.create_user(username="old", email="old@example.com", password=PASSWORD, first_name="Nombre Viejo")
        raw("INSERT INTO api_category (user_id, key, name, color, is_default, created_at) "
            "VALUES (%s, 'food', 'Food', '#000000', %s, '2026-01-01 00:00:00')", [user.pk, True])
        response = self.client.post("/api/auth/login/", {"email": "old@example.com", "password": PASSWORD}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["name"], "Nombre Viejo")
        self.assertNotIn("Food", str(raw("SELECT key, name FROM api_category")))
        categories = self.client.get("/api/categories/").data["categories"]
        self.assertEqual((categories[0]["key"], categories[0]["name"]), ("food", "Food"))

    def test_otro_origen_no_puede_modificar(self):
        self.register()
        response = self.client.post("/api/categories/", {"name": "Intrusa", "subcategoryName": "X1"},
                                    format="json", HTTP_ORIGIN="https://sitio-malo.example")
        self.assertEqual(response.status_code, 403)

    def test_json_que_no_es_objeto(self):
        self.register()
        response = self.client.post("/api/categories/", [1, 2], format="json")
        self.assertEqual(response.status_code, 400)
