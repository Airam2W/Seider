from django.conf import settings
from django.db import models

from .fields import (
    EncryptedBinaryField, EncryptedDecimalField, EncryptedJSONField,
    EncryptedKeyField, EncryptedTextField,
)


class Category(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seider_categories")
    key = EncryptedKeyField()
    name = EncryptedTextField()
    color = models.CharField(max_length=7, default="#4b9bcc")
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [models.UniqueConstraint(fields=["user", "key"], name="unique_user_category_key")]

    def __str__(self):
        return self.name


class Subcategory(models.Model):
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="subcategories")
    key = EncryptedKeyField()
    name = EncryptedTextField()
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [models.UniqueConstraint(fields=["category", "key"], name="unique_category_subcategory_key")]

    def __str__(self):
        return self.name


class Entry(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seider_entries")
    entry_date = models.DateField()
    currency = EncryptedTextField()
    total = EncryptedDecimalField(default=0)
    notes = EncryptedTextField(blank=True)
    rates = EncryptedJSONField(default=dict)
    rate_date = models.DateField(null=True, blank=True)
    rate_source = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-entry_date", "-created_at"]
        indexes = [models.Index(fields=["user", "-entry_date", "-id"], name="entry_user_date_idx")]


class EntryLine(models.Model):
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE, related_name="lines")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="entry_lines")
    subcategory = models.ForeignKey(Subcategory, null=True, blank=True, on_delete=models.PROTECT, related_name="entry_lines")
    income = EncryptedDecimalField(default=0)
    expense = EncryptedDecimalField(default=0)


class Receipt(models.Model):
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE, related_name="receipts")
    filename = EncryptedTextField()
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    data = EncryptedBinaryField()
    created_at = models.DateTimeField(auto_now_add=True)

CURRENCY_CODES = ("USD", "AUD", "CAD", "CHF", "CNY", "EUR", "GBP", "JPY", "KRW", "MXN", "NZD", "SEK")


class Goal(models.TextChoices):
    DAILY_SPENDING = "daily_spending", "Daily spending"
    BILLS_AND_INCOME = "bills_and_income", "Bills and income"
    SAVE_MONEY = "save_money", "Save money"
    PREFER_NOT_TO_SAY = "prefer_not_to_say", "Prefer not to say"


class Discovery(models.TextChoices):
    FRIEND_FAMILY = "friend_family", "Friends or family"
    SOCIAL_MEDIA = "social_media", "Social media"
    SEARCH_ENGINE = "search_engine", "Search engine"
    GITHUB_DEV = "github_dev", "GitHub or developer community"
    OTHER = "other", "Other"
    PREFER_NOT_TO_SAY = "prefer_not_to_say", "Prefer not to say"


class UserProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seider_profile")
    base_currency = EncryptedTextField(default="USD", blank=True)
    full_name = EncryptedTextField(default="", blank=True)
    # Clave de datos envuelta con la contraseña del usuario.
    wrapped_key = models.TextField(default="", blank=True)
    key_salt = models.TextField(default="", blank=True)
    goal = models.CharField(max_length=32, choices=Goal.choices, default=Goal.PREFER_NOT_TO_SAY)
    discovery = models.CharField(max_length=32, choices=Discovery.choices, default=Discovery.PREFER_NOT_TO_SAY)
    onboarding_completed = models.BooleanField(default=False)
