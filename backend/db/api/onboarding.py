from django.db import transaction
from django.utils.text import slugify
from rest_framework import serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import CookieJWTAuthentication
from .models import Category, Subcategory, UserProfile, Goal, Discovery, CURRENCY_CODES

TEMPLATES = {
    Goal.DAILY_SPENDING: {
        "Income": ("Salary",), "Food": ("Groceries", "Restaurant", "Coffee & Snacks"),
        "Transport": ("Car", "Bus", "Taxi"), "Entertainment": ("Games", "Movies", "Outings"),
        "Personal": ("Shopping", "Health"),
    },
    Goal.BILLS_AND_INCOME: {
        "Income": ("Salary", "Freelance"), "Rent": ("House", "Apartment"),
        "Electricity": ("Bill",), "Water": ("Bill",), "Subscriptions": ("Internet", "Streaming"),
    },
    Goal.SAVE_MONEY: {
        "Income": ("Main Income", "Extra"), "Savings": ("Goal Fund", "Emergency Fund"),
        "Food": ("Groceries", "Restaurant"), "Transport": ("Car", "Bus", "Taxi"),
    },
    Goal.PREFER_NOT_TO_SAY: {
        "Electricity": ("Bill",), "Water": ("Bill",), "Food": ("Groceries", "Restaurant"),
        "Transport": ("Bus", "Car", "Taxi"), "Entertainment": ("Movies", "Games"),
        "Rent": ("House", "Apartment"), "Income": ("Salary",),
    },
}
COLORS = {"Electricity": "#e88955", "Water": "#4c9bd1", "Food": "#69a982", "Transport": "#cf7299",
          "Entertainment": "#d79a52", "Rent": "#907bc1", "Income": "#418bb4",
          "Personal": "#b47b9c", "Savings": "#5a9c84", "Subscriptions": "#738bc1"}


def profile_data(profile):
    return {"baseCurrency": profile.base_currency, "goal": profile.goal,
            "discovery": profile.discovery, "onboardingCompleted": profile.onboarding_completed}


def create_template(user, goal):
    for name, children in TEMPLATES[goal].items():
        category, _ = Category.objects.get_or_create(user=user, key=slugify(name), defaults={
            "name": name, "color": COLORS.get(name, "#4b9bcc"), "is_default": True,
        })
        for child in children:
            Subcategory.objects.get_or_create(category=category, key=slugify(child), defaults={
                "name": child, "is_default": True,
            })


class OnboardingInput(serializers.Serializer):
    baseCurrency = serializers.ChoiceField(choices=CURRENCY_CODES)
    goal = serializers.ChoiceField(choices=Goal.choices, default=Goal.PREFER_NOT_TO_SAY)
    discovery = serializers.ChoiceField(choices=Discovery.choices, default=Discovery.PREFER_NOT_TO_SAY)


class PreferencesInput(serializers.Serializer):
    baseCurrency = serializers.ChoiceField(choices=CURRENCY_CODES, required=False)
    goal = serializers.ChoiceField(choices=Goal.choices, required=False)


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def complete_onboarding(request):
    serializer = OnboardingInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    with transaction.atomic():
        profile, _ = UserProfile.objects.select_for_update().get_or_create(user=request.user)
        if not profile.onboarding_completed:
            profile.base_currency = values["baseCurrency"]
            profile.goal = values["goal"]
            profile.discovery = values["discovery"]
            create_template(request.user, profile.goal)
            profile.onboarding_completed = True
            profile.save()
    return Response(profile_data(profile))


@api_view(["PATCH"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def update_preferences(request):
    serializer = PreferencesInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    values = serializer.validated_data
    if "baseCurrency" in values:
        profile.base_currency = values["baseCurrency"]
    if "goal" in values:
        profile.goal = values["goal"]
    profile.save(update_fields=["base_currency", "goal"])
    return Response(profile_data(profile))
