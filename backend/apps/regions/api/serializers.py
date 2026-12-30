from django.urls import reverse
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.regions.models import Governorate, Region
from apps.regions.models.governorate import FEATHERS_PER_WING
from apps.regions.selectors import neighbours


def image_url(governorate) -> str | None:
    """The public image endpoint; the version in the query changes with every new photo (browser cache)."""
    if not governorate.image:
        return None
    version = int(governorate.updated_at.timestamp()) if governorate.updated_at else 0
    return f"{reverse('regions-governorate-image', args=[governorate.slug])}?v={version}"


# ---------------------------------------------------------------------- output
class RegionRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Region
        fields = ["id", "name", "slug", "order"]
        read_only_fields = fields


class LandmarkSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    description = serializers.CharField(max_length=500)


class GovernorateImageSerializer(serializers.Serializer):
    url = serializers.CharField()
    alt = serializers.CharField(allow_blank=True)
    author = serializers.CharField()
    license = serializers.CharField(help_text="e.g. CC BY-SA 4.0, Public domain")
    source_url = serializers.URLField(help_text="The file page the photo comes from (Wikimedia Commons).")


class GovernorateCardSerializer(serializers.ModelSerializer):
    """A wing feather: what the landing page needs to draw it and name it on hover."""

    region = RegionRefSerializer(read_only=True)
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Governorate
        fields = ["id", "name", "slug", "region", "wing", "feather_order", "summary", "summary_en", "image_url"]
        read_only_fields = fields

    def get_image_url(self, obj) -> str | None:
        return image_url(obj)


class NeighbourSerializer(serializers.Serializer):
    slug = serializers.CharField()
    name = serializers.CharField()


class GovernorateDetailSerializer(GovernorateCardSerializer):
    """The article opened from a feather: text, landmarks, the photo with its credit, and the way on."""

    paragraphs = serializers.SerializerMethodField(help_text="The article split into its paragraphs.")
    landmarks = LandmarkSerializer(many=True, read_only=True)
    paragraphs_en = serializers.SerializerMethodField(help_text="The English article split into its paragraphs.")
    landmarks_en = LandmarkSerializer(many=True, read_only=True)
    image = serializers.SerializerMethodField()
    previous = serializers.SerializerMethodField(help_text="The previous feather (going round).")
    next = serializers.SerializerMethodField(help_text="The next feather (going round).")

    class Meta(GovernorateCardSerializer.Meta):
        fields = [
            *GovernorateCardSerializer.Meta.fields,
            "article",
            "paragraphs",
            "landmarks",
            "article_en",
            "paragraphs_en",
            "landmarks_en",
            "image",
            "updated_at",
            "previous",
            "next",
        ]
        read_only_fields = fields

    def _neighbours(self, obj):
        if not hasattr(self, "_cached_neighbours"):
            self._cached_neighbours = neighbours(obj)
        return self._cached_neighbours

    def get_paragraphs(self, obj) -> list[str]:
        return [block.strip() for block in obj.article.split("\n\n") if block.strip()]

    def get_paragraphs_en(self, obj) -> list[str]:
        return [block.strip() for block in obj.article_en.split("\n\n") if block.strip()]

    @extend_schema_field(GovernorateImageSerializer(allow_null=True))
    def get_image(self, obj):
        if not obj.image:
            return None
        return {
            "url": image_url(obj),
            "alt": obj.image_alt,
            "author": obj.image_author,
            "license": obj.image_license,
            "source_url": obj.image_source_url,
        }

    @extend_schema_field(NeighbourSerializer(allow_null=True))
    def get_previous(self, obj):
        previous = self._neighbours(obj)[0]
        return {"slug": previous.slug, "name": previous.name} if previous else None

    @extend_schema_field(NeighbourSerializer(allow_null=True))
    def get_next(self, obj):
        following = self._neighbours(obj)[1]
        return {"slug": following.slug, "name": following.name} if following else None


class RegionSerializer(serializers.ModelSerializer):
    """A tail feather (region) with the governorates it groups."""

    governorates = GovernorateCardSerializer(many=True, read_only=True)

    class Meta:
        model = Region
        fields = ["id", "name", "slug", "description", "description_en", "order", "governorates"]
        read_only_fields = fields


# ---------------------------------------------------------------------- input
class RegionUpdateSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=300, required=False)
    description_en = serializers.CharField(
        max_length=400, required=False, allow_blank=True, help_text="Omit to translate."
    )


class GovernorateUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=60, required=False)
    summary = serializers.CharField(max_length=300, required=False)
    article = serializers.CharField(required=False, help_text="Paragraphs separated by a blank line.")
    landmarks = LandmarkSerializer(many=True, required=False)
    image_alt = serializers.CharField(max_length=200, required=False, allow_blank=True)
    summary_en = serializers.CharField(max_length=400, required=False, allow_blank=True, help_text="Omit to translate.")
    article_en = serializers.CharField(required=False, allow_blank=True)
    landmarks_en = LandmarkSerializer(many=True, required=False)
    image_alt_en = serializers.CharField(max_length=250, required=False, allow_blank=True)
    region = serializers.SlugField(required=False, help_text="The region's slug.")
    wing = serializers.ChoiceField(choices=Governorate.WING_CHOICES, required=False)
    feather_order = serializers.IntegerField(min_value=1, max_value=FEATHERS_PER_WING, required=False)
    swap = serializers.BooleanField(
        required=False, default=False, help_text="If the feather is taken, exchange it with its holder."
    )


class GovernorateImageUploadSerializer(serializers.Serializer):
    image = serializers.FileField(help_text="JPG, PNG or WebP, at most 8 MB; stored at most 2000 pixels wide.")
    image_author = serializers.CharField(max_length=200)
    image_license = serializers.CharField(max_length=60, help_text="e.g. CC BY-SA 4.0, CC BY 4.0, Public domain")
    image_source_url = serializers.URLField(max_length=500)
    image_alt = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
