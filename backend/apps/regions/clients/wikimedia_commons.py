import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .image_library import ImageLibrary, ImageNotAvailable, LibraryImage, is_free_licence

API_URL = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "CitizenServiceCenterSeed/1.0 (graduation project; governorate photos)"
DOWNLOAD_WIDTH = 2000
MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp"}


class WikimediaCommonsLibrary(ImageLibrary):
    """Reads the licence and the author from the Commons API (`extmetadata` of the file page), then downloads
    a 2000-pixel rendition. Waits and retries when Commons answers 429 (too many requests)."""

    def __init__(self, pause_seconds: float = 2.0, retries: int = 4):
        self.pause_seconds = pause_seconds
        self.retries = retries

    def fetch(self, title: str, folder: Path) -> LibraryImage:
        info = self._file_info(title)
        metadata = info.get("extmetadata", {})
        licence = _plain(metadata.get("LicenseShortName", {}).get("value", ""))
        if not is_free_licence(licence):
            raise ImageNotAvailable(f"{title}: licence '{licence or 'unknown'}' is not free (CC BY, CC BY-SA, PD).")
        if info.get("mime") not in ALLOWED_MIME:
            raise ImageNotAvailable(f"{title}: {info.get('mime')} is not a JPG, PNG or WebP image.")
        author = _plain(metadata.get("Artist", {}).get("value", "")) or _plain(
            metadata.get("Credit", {}).get("value", "")
        )
        if not author:
            raise ImageNotAvailable(f"{title}: the author is not stated on the file page.")
        url = info.get("thumburl") or info["url"]
        suffix = Path(urllib.parse.urlparse(url).path).suffix.lower() or ".jpg"
        target = folder / f"download{suffix}"
        target.write_bytes(self._get(url, limit=MAX_DOWNLOAD_BYTES))
        return LibraryImage(path=target, author=author[:200], licence=licence[:60], source_url=info["descriptionurl"])

    # ------------------------------------------------------------------ HTTP
    def _file_info(self, title: str) -> dict:
        params = {
            "action": "query",
            "format": "json",
            "titles": title,
            "prop": "imageinfo",
            "iiprop": "url|mime|extmetadata",
            "iiextmetadatafilter": "LicenseShortName|Artist|Credit",
            "iiurlwidth": str(DOWNLOAD_WIDTH),
        }
        data = json.loads(self._get(f"{API_URL}?{urllib.parse.urlencode(params)}", limit=2 * 1024 * 1024))
        pages = list(data.get("query", {}).get("pages", {}).values())
        if not pages or "imageinfo" not in pages[0]:
            raise ImageNotAvailable(f"{title}: not found on Wikimedia Commons.")
        return pages[0]["imageinfo"][0]

    def _get(self, url: str, *, limit: int) -> bytes:
        for attempt in range(self.retries + 1):
            time.sleep(self.pause_seconds)
            try:
                request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(request, timeout=60) as response:
                    body = response.read(limit + 1)
                if len(body) > limit:
                    raise ImageNotAvailable(f"{url}: larger than {limit // (1024 * 1024)} MB.")
                return body
            except urllib.error.HTTPError as error:
                if error.code != 429 or attempt == self.retries:
                    raise ImageNotAvailable(f"{url}: HTTP {error.code}.") from error
                time.sleep(15 * (attempt + 1))
            except (urllib.error.URLError, TimeoutError) as error:
                raise ImageNotAvailable(f"{url}: {error}.") from error
        raise ImageNotAvailable(url)


def _plain(value: str) -> str:
    """Commons metadata is HTML: keep the text only."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", value or ""))).strip()
