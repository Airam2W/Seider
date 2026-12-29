import json
import os
import urllib.error
import urllib.request
from rest_framework import serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response
from django.http import HttpResponse
from django.utils.http import content_disposition_header
from pdf_reports import render_report, report_filename
from .authentication import CookieJWTAuthentication


class SupportThrottle(ScopedRateThrottle):
    scope = "support"
    THROTTLE_RATES = {"support": "5/hour"}

    def get_rate(self):
        return self.THROTTLE_RATES[self.scope]


class SupportInput(serializers.Serializer):
    name = serializers.CharField(required=False, allow_blank=True, max_length=80)
    email = serializers.EmailField(required=False, allow_blank=True)
    message = serializers.CharField(min_length=20, max_length=3000)
    language = serializers.ChoiceField(choices=["en", "es", "ja", "ko"], default="en")


class Section(serializers.Serializer):
    heading = serializers.CharField(max_length=200)
    rows = serializers.ListField(child=serializers.CharField(max_length=3000, allow_blank=True), max_length=10000)


class ReportInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    subtitle = serializers.CharField(max_length=300, allow_blank=True, required=False)
    language = serializers.ChoiceField(choices=["en", "es", "ja", "ko"], default="en")
    sections = Section(many=True, max_length=5000)
    action = serializers.ChoiceField(choices=["download", "email"])


def forward_mail(path, payload):
    base = os.getenv("GMAIL_SERVICE_URL", "http://127.0.0.1:4000").rstrip("/")
    request = urllib.request.Request(base + path, data=json.dumps(payload).encode("utf-8"),
                                     headers={"Content-Type": "application/json",
                                              "Authorization": f"Bearer {os.getenv('SEIDER_JWT_SECRET', '')}"},
                                     method="POST")
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            return response.status == 202
    except urllib.error.HTTPError as exc:
        print(f"[gmail] Flask respondió {exc.code}: {exc.read()[:200]!r}", flush=True)
        return False
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"[gmail] No se pudo conectar a {base}: {exc}", flush=True)
        return False


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([SupportThrottle])
def send_support(request):
    data = SupportInput(data=request.data)
    data.is_valid(raise_exception=True)
    values = data.validated_data
    if not forward_mail("/api/contact", values):
        return Response({"code": "delivery_failed"}, status=status.HTTP_502_BAD_GATEWAY)
    return Response({"sent": True}, status=status.HTTP_202_ACCEPTED)


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def report_output(request):
    data = ReportInput(data=request.data)
    data.is_valid(raise_exception=True)
    report = data.validated_data
    if report["action"] == "download":
        pdf = render_report(report)
        response = HttpResponse(pdf, content_type="application/pdf")
        response["Content-Disposition"] = content_disposition_header(True, report_filename(report))
        return response
    if not forward_mail("/api/reports/email", {"recipient": request.user.email, "report": report}):
        return Response({"code": "delivery_failed"}, status=status.HTTP_502_BAD_GATEWAY)
    return Response({"sent": True}, status=status.HTTP_202_ACCEPTED)
