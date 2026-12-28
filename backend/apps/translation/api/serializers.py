from rest_framework import serializers

from apps.translation.services.translation_service import MAX_TEXT_CHARS, MAX_TEXTS


class TranslationPreviewSerializer(serializers.Serializer):
    texts = serializers.ListField(
        child=serializers.CharField(max_length=MAX_TEXT_CHARS, allow_blank=True),
        allow_empty=False,
        max_length=MAX_TEXTS,
        help_text="Arabic texts, in order.",
    )


class TranslationPreviewResultSerializer(serializers.Serializer):
    translations = serializers.ListField(child=serializers.CharField(allow_blank=True))
    status = serializers.ChoiceField(choices=["MACHINE", "FAILED"])
