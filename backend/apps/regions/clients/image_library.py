import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path

from django.conf import settings
from django.utils.module_loading import import_string

# Free licences only: Creative Commons Attribution (BY), Attribution-ShareAlike (BY-SA), CC0 and the public domain.
# NC (non-commercial) and ND (no derivatives) are refused, so is anything else ("fair use", "all rights reserved").
FREE_LICENCE = re.compile(r"^(CC BY(-SA)? \d\.\d( [a-z]{2,3})?|CC0( 1\.0)?|Public domain)$", re.IGNORECASE)


def is_free_licence(licence: str) -> bool:
    return bool(FREE_LICENCE.match((licence or "").strip()))


class ImageNotAvailable(Exception):
    """The image cannot be used: not found, not freely licensed, not an image, or the download failed."""


@dataclass(frozen=True)
class LibraryImage:
    """A downloaded photo and its credit, read from the library's own file page."""

    path: Path
    author: str
    licence: str
    source_url: str


class ImageLibrary(ABC):
    """Where the seed finds the governorates' photos (Adapter): Wikimedia Commons in production,
    a fake in the tests (the GOVERNORATE_IMAGE_LIBRARY setting)."""

    @abstractmethod
    def fetch(self, title: str, folder: Path) -> LibraryImage:
        """Check the licence of `title`, download it into `folder` (a new empty folder) and return it.
        Raise ImageNotAvailable when the file cannot be used."""


def get_image_library() -> ImageLibrary:
    return import_string(settings.GOVERNORATE_IMAGE_LIBRARY)()
