from django.test import TestCase
from rest_framework.test import APIClient

class HealthCheckTest(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_ejemplo_basico(self):
        # Verifica que la lógica básica funciona
        self.assertEqual(1 + 1, 2)
