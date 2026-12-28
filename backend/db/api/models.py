from django.conf import settings
from django.db import models


class Category(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seider_categories")
    key = models.SlugField(max_length=60)
    name = models.CharField(max_length=80)
    color = models.CharField(max_length=7, default="#4b9bcc")
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "name"]
        constraints = [models.UniqueConstraint(fields=["user", "key"], name="unique_user_category_key")]

    def __str__(self):
        return self.name


class Subcategory(models.Model):
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="subcategories")
    key = models.SlugField(max_length=60)
    name = models.CharField(max_length=80)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "name"]
        constraints = [models.UniqueConstraint(fields=["category", "key"], name="unique_category_subcategory_key")]

    def __str__(self):
        return self.name


class Entry(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seider_entries")
    entry_date = models.DateField()
    currency = models.CharField(max_length=3)
    total = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    rates = models.JSONField(default=dict)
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
    income = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    expense = models.DecimalField(max_digits=16, decimal_places=2, default=0)


class Receipt(models.Model):
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE, related_name="receipts")
    filename = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    data = models.BinaryField()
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
    base_currency = models.CharField(max_length=3, default="USD", blank=True, choices=[(code, code) for code in CURRENCY_CODES])
    goal = models.CharField(max_length=32, choices=Goal.choices, default=Goal.PREFER_NOT_TO_SAY)
    discovery = models.CharField(max_length=32, choices=Discovery.choices, default=Discovery.PREFER_NOT_TO_SAY)
    onboarding_completed = models.BooleanField(default=False)
