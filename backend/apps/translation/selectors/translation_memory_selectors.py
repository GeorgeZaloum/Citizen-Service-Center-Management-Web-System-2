"""Translation memory: English already written or reviewed for an exact Arabic text.

`seed_assets/translation_memory.json` holds the reviewed English of the installation and demo data
(departments, services, holidays, governorates), so installing needs no engine and always gives the
same, corrected English. The engine is asked only for texts the memory does not know.
"""

import json
from functools import lru_cache
from pathlib import Path

MEMORY_FILE = Path(__file__).resolve().parents[3] / "seed_assets" / "translation_memory.json"


@lru_cache(maxsize=1)
def _memory() -> dict[str, str]:
    try:
        return json.loads(MEMORY_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def remembered(text: str) -> str | None:
    return _memory().get(text.strip())
