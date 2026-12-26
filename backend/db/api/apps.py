import os
import sys
from django.apps import AppConfig
from django.db import connections
from django.db.utils import OperationalError


class ApiConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'api'

    def ready(self):
        # Evita que se ejecute dos veces por el auto-reload de Django
        if os.environ.get('RUN_MAIN') != 'true' and 'runserver' in sys.argv:
            return

        if 'runserver' in sys.argv:
            db_conn = connections['default']
            try:
                db_conn.cursor()  # Fuerza una conexión real a la DB
                host = db_conn.settings_dict.get('HOST')
                print(f"\n✅ [DB] Conectado exitosamente a: {host}\n")
            except OperationalError as e:
                print(f"\n❌ [DB] Error de conexión con la base de datos: {e}\n")
