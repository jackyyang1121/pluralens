from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path

from letters.dashboard import pilot

admin.site.site_header = "Pluralens"
admin.site.index_template = "admin/pluralens_index.html"

urlpatterns = [
    path("healthz", lambda request: JsonResponse({"ok": True})),
    path("admin/pilot/", admin.site.admin_view(pilot), name="pilot"),
    path("admin/", admin.site.urls),
    path("api/", include("letters.urls")),
]
