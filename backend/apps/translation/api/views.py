from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from apps.translation.services import TRANSLATION_FAILED, TRANSLATION_MACHINE, TranslationService
from shared.responses import envelope, success_response

from .permissions import CanPreviewTranslation
from .serializers import TranslationPreviewResultSerializer, TranslationPreviewSerializer


class TranslationPreviewView(APIView):
    """The English the engine suggests, before saving: shown in the form for the author to correct."""

    permission_classes = [CanPreviewTranslation]

    @extend_schema(
        tags=["translation"],
        operation_id="translation_preview",
        summary="Suggest the English of Arabic texts, nothing is saved (Department Manager, System Administrator)",
        request=TranslationPreviewSerializer,
        responses={200: envelope("TranslationPreviewResponse", {"result": TranslationPreviewResultSerializer()})},
    )
    def post(self, request):
        serializer = TranslationPreviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        texts = serializer.validated_data["texts"]
        translated, complete = TranslationService.translate_known(texts)
        result = {"translations": translated, "status": TRANSLATION_MACHINE if complete else TRANSLATION_FAILED}
        return success_response(data={"result": result}, message="Translation")
