"""
URL configuration for core project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path
from api.search import search_entries
from api.comparison import compare_periods
from api.spending import spending_insights
from api.future import future_insights
from api.reports import send_support, report_output
from api.onboarding import complete_onboarding, update_preferences
from api.views import (
    csrf_token,
    current_session,
    login_account,
    logout_account,
    register_account,
    validate_auth_input,
    validate_support_input,
    entries_api,
    categories_api,
    receipt_api,
    profile_api,
    delete_entries_api,
    delete_account_api,
)

urlpatterns = [
    path('api/support/', send_support),
    path('api/reports/', report_output),
    path('admin/', admin.site.urls),
    path('api/validate/auth/', validate_auth_input, name='validate-auth-input'),
    path('api/validate/support/', validate_support_input, name='validate-support-input'),
    path('api/auth/csrf/', csrf_token, name='auth-csrf'),
    path('api/auth/register/', register_account, name='auth-register'),
    path('api/auth/login/', login_account, name='auth-login'),
    path('api/auth/session/', current_session, name='auth-session'),
    path('api/auth/logout/', logout_account, name='auth-logout'),
    path('api/analytics/future/', future_insights, name='future-insights'),
    path('api/analytics/spending/', spending_insights, name='spending-insights'),
    path('api/analytics/compare/', compare_periods, name='compare-periods'),
    path('api/entries/search/', search_entries, name='search-entries'),
    path('api/entries/', entries_api, name='entries'),
    path('api/entries/<int:entry_id>/', entries_api, name='entry-detail'),
    path('api/categories/', categories_api, name='categories'),
    path('api/onboarding/complete/', complete_onboarding, name='onboarding-complete'),
    path('api/preferences/', update_preferences, name='preferences'),
    path('api/profile/', profile_api, name='profile'),
    path('api/account/delete-entries/', delete_entries_api, name='delete-entries'),
    path('api/account/delete/', delete_account_api, name='delete-account'),
    path('api/receipts/<int:receipt_id>/', receipt_api, name='receipt'),
]
