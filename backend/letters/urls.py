from django.urls import path

from . import views

urlpatterns = [
    path("start", views.start),
    path("me", views.me),
    path("world", views.world),
    path("entries", views.publish),
    path("entries/<uuid:pk>", views.detail),
    path("entries/<uuid:pk>/mark", views.mark),
    path("entries/<uuid:pk>/report", views.report),
    path("inbox", views.inbox),
    path("read", views.read),
    path("log", views.log),
]
