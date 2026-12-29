# Seider Gmail & PDF

Servicio Flask para correo de soporte y reportes financieros.

## Archivos

- `app.py` contiene la aplicación Flask y las rutas.
- `mail_service.py` realiza la entrega mediante Gmail.
- `email_templates.py` contiene las plantillas en los cuatro idiomas.
- `pdf_reports.py` genera los reportes PDF y sus nombres.

## Ejecución local

Desde `backend/gmail`, instala las dependencias con `python -m pip install -r requirements.txt` y ejecuta `python app.py`.

Para Gunicorn se puede usar `gunicorn "app:create_app()"`.

## Rutas

- `GET /health`
- `POST /api/contact`
- `POST /api/reports/email`

Django genera las descargas con el mismo módulo `pdf_reports.py` y envía las solicitudes de correo al servicio Flask.
