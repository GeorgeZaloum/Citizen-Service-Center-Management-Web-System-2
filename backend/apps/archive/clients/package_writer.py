import hashlib
import json
import zipfile
from pathlib import Path

from django.core.serializers.json import DjangoJSONEncoder

FORMAT_VERSION = 1
MANIFEST = "manifest.json"
CHUNK = 1024 * 1024


class PackageError(Exception):
    """The package could not be written or read."""


def sha256_of_file(path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


class PackageWriter:
    """Adapter to the standard library's zipfile: one JSON Lines file per dataset and a manifest that
    lists each file with its number of records and its SHA-256, plus the hash of the previous package
    (the chain). Written to a temporary name and renamed at the end, so a half-written package never
    looks complete."""

    @staticmethod
    def write(*, path: Path, datasets: dict, header: dict) -> dict:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".partial")
        files = {}
        try:
            with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as package:
                for name, rows in datasets.items():
                    digest = hashlib.sha256()
                    count = 0
                    with package.open(f"{name}.jsonl", "w") as handle:
                        for row in rows.iterator() if hasattr(rows, "iterator") else rows:
                            line = (json.dumps(row, cls=DjangoJSONEncoder, ensure_ascii=False) + "\n").encode()
                            digest.update(line)
                            handle.write(line)
                            count += 1
                    files[name] = {"file": f"{name}.jsonl", "records": count, "sha256": digest.hexdigest()}
                manifest = {"format_version": FORMAT_VERSION, **header, "datasets": files}
                package.writestr(MANIFEST, json.dumps(manifest, cls=DjangoJSONEncoder, ensure_ascii=False, indent=2))
            temporary.replace(path)
        except (OSError, zipfile.BadZipFile) as error:
            temporary.unlink(missing_ok=True)
            raise PackageError(str(error)) from error
        return {"manifest": manifest, "sha256": sha256_of_file(path), "size": path.stat().st_size}

    @staticmethod
    def check(path: Path) -> dict:
        """Read a package back: its manifest and, for every dataset, whether its hash still matches."""
        try:
            with zipfile.ZipFile(path) as package:
                manifest = json.loads(package.read(MANIFEST))
                files = {}
                for name, entry in manifest["datasets"].items():
                    digest = hashlib.sha256()
                    with package.open(entry["file"]) as handle:
                        for chunk in iter(lambda handle=handle: handle.read(CHUNK), b""):
                            digest.update(chunk)
                    files[name] = digest.hexdigest() == entry["sha256"]
        except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
            raise PackageError(str(error)) from error
        return {"manifest": manifest, "files": files}
