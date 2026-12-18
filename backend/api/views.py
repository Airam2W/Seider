from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response


class AuthValidationSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=("signup", "login"))
    name = serializers.CharField(required=False, allow_blank=False, max_length=80, trim_whitespace=True)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(trim_whitespace=False, min_length=8, max_length=128, write_only=True)

    def validate(self, attrs):
        if attrs["mode"] == "signup":
            name = attrs.get("name", "").strip()
            if len(name) < 2:
                raise serializers.ValidationError({"name": "Name must contain at least 2 characters."})
            attrs["name"] = name
        return attrs


class SupportValidationSerializer(serializers.Serializer):
    name = serializers.CharField(required=False, allow_blank=True, max_length=100, trim_whitespace=True)
    email = serializers.EmailField(required=False, allow_blank=True, max_length=254)
    subject = serializers.CharField(required=False, allow_blank=True, max_length=120)
    message = serializers.CharField(trim_whitespace=True, min_length=20, max_length=3000)

    def validate(self, attrs):
        # The subject is assigned by the server so clients cannot disguise submissions.
        attrs["subject"] = "Message from Seider Support"
        if attrs.get("email") == "":
            attrs["email"] = None
        return attrs


@api_view(["POST"])
def validate_auth_input(request):
    """Validate future signup/login payloads. This endpoint does not authenticate or create accounts."""
    serializer = AuthValidationSerializer(data=request.data)
    if not serializer.is_valid():
        return Response({"valid": False, "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"valid": True, "mode": serializer.validated_data["mode"], "message": "Input is valid. Authentication is not implemented yet."})


@api_view(["POST"])
def validate_support_input(request):
    """Validate the future anonymous support form. This endpoint does not send or store email."""
    serializer = SupportValidationSerializer(data=request.data)
    if not serializer.is_valid():
        return Response({"valid": False, "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"valid": True, "subject": serializer.validated_data["subject"], "message": "Input is valid. Email delivery is not implemented yet."})
