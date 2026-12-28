from django.urls import path

from .views import TranslationPreviewView

urlpatterns = [path("preview/", TranslationPreviewView.as_view(), name="translation-preview")]
