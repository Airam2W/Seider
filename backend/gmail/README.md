# Seider Gmail & PDF

Servidor Flask independiente para mensajes de soporte y reportes PDF.

## Inicio

Desde `backend/gmail`:

```sh
python -m pip install -r requirements.txt
python server.py
```

El puerto predeterminado es 4000. También se puede iniciar con
`gunicorn server:app` en un entorno compatible con Gunicorn.

## Rutas

- `GET /health` informa si el servidor está activo.
- `POST /api/contact` recibe `name`, `email`, `message` y `language`. El nombre y correo son opcionales. El mensaje requiere 20 caracteres.
- `POST /reports/pdf` recibe un reporte con `title`, `subtitle`, `language` y `sections` (cada sección tiene `heading` y `rows`).
- `POST /api/reports/email` recibe `recipient` y `report` con la misma estructura del PDF.

## Adaptador de envío

Implementa la función `send` de `mail_adapter.py` con tu integración de Gmail. Recibe los argumentos nombrados `to`, `subject`, `text`, `reply_to` y `attachment`. El adjunto contiene bytes PDF o `None`. La función debe lanzar una excepción si el envío falla.

Configura `SEIDER_MAIL_ADAPTER=mail_adapter:send` en el entorno del servidor. Sin un adaptador funcional, las rutas de envío responden con 503 o 502. La descarga de PDF sigue disponible.

## Conexión con Seider

Django utiliza `GMAIL_SERVICE_URL` para la dirección del servidor Flask. El valor local predeterminado es `http://127.0.0.1:4000`. Las solicitudes de la interfaz pasan por Django, que obtiene el correo de la cuenta para los reportes.
