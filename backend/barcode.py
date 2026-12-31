"""Asks Open Food Facts what a barcode is. The only file that knows about that site.

Open Food Facts is a free database that anyone can fill in (openfoodfacts.org, ODbL licence), so what comes
back is only a suggestion: a missing or impossible value stays empty, and the user checks the rest."""

import json
import logging
from functools import lru_cache
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from limits import BARCODE_REQUESTS_PER_MINUTE, Quota

logger = logging.getLogger("smartlift.barcode")

# Only digits are ever put in it, so nobody can point the server at another address
URL = "https://world.openfoodfacts.org/api/v2/product/{code}.json?fields={fields}"
FIELDS = "product_name,product_name_he,nutriments,serving_quantity,product_quantity"
# The site asks every app to say who it is
HEADERS = {"User-Agent": "SmartLift/1.0 (matanknobler.dev@gmail.com)"}
TIMEOUT_SECONDS = 4
MOST_BYTES = 200_000
# For the whole site together, and only for questions that really go out
site_quota = Quota(BARCODE_REQUESTS_PER_MINUTE, 60)

# Our field, the site's field for 100 grams, the most that can be true, and what to multiply by
VALUES = (
    ("kcal", "energy-kcal_100g", 900, 1),
    ("protein_g", "proteins_100g", 100, 1),
    ("carbs_g", "carbohydrates_100g", 100, 1),
    ("fat_g", "fat_100g", 100, 1),
    ("saturated_fat_g", "saturated-fat_100g", 100, 1),
    ("sugars_g", "sugars_100g", 100, 1),
    ("fiber_g", "fiber_100g", 100, 1),
    # The site counts sodium in grams
    ("sodium_mg", "sodium_100g", 40_000, 1000),
)
# A bigger package than this is not what someone eats at once
MOST_PACKAGE_GRAMS = 500


class Unavailable(Exception):
    """The site didn't answer, or not with something we can read."""


def number(value, most: float, times: float = 1) -> float | None:
    """The value as a number from 0 to most, or None. The site sends numbers and also text like "3.5"."""
    try:
        found = float(value) * times
    except (TypeError, ValueError):
        return None
    # A comparison with "nan" is always false, so it is refused here too
    return round(found, 2) if 0 <= found <= most else None


def read_product(product: dict) -> dict:
    """What we keep from the site's answer."""
    nutriments = product.get("nutriments") or {}
    name = str(product.get("product_name_he") or product.get("product_name") or "")
    # One serving, or a small package
    grams = number(product.get("serving_quantity"), 2000) or number(product.get("product_quantity"), MOST_PACKAGE_GRAMS)
    return {
        "name": " ".join(name.replace("\x00", "").split())[:80],
        "unit_grams": grams if grams is not None and grams >= 1 else None,
        **{ours: number(nutriments.get(theirs), most, times) for ours, theirs, most, times in VALUES},
    }


# Remembers the last answers, so a product that many scan is asked for once. An error is not remembered
@lru_cache(maxsize=500)
def look_up(code: str) -> dict | None:
    """The product, or None when the site doesn't have it."""
    if not site_quota.take():
        raise Unavailable()
    request = Request(URL.format(code=code, fields=FIELDS), headers=HEADERS)
    try:
        with urlopen(request, timeout=TIMEOUT_SECONDS) as answer:
            found = json.loads(answer.read(MOST_BYTES))
        return read_product(found["product"]) if found.get("status") == 1 else None
    except HTTPError as error:
        if error.code == 404:
            return None
        logger.warning("barcode lookup failed: status %s", error.code)
        raise Unavailable() from error
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        logger.warning("barcode lookup failed: %s", type(error).__name__)
        raise Unavailable() from error
