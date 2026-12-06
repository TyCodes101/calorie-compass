import argparse
import hashlib
import json
import re
import tempfile
import time
import unicodedata
import zipfile
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fdc_portions import per_serving_evidence, restaurant_hits

HOST = "fdc.nal.usda.gov"
INDEX = f"https://{HOST}/download-datasets/"
COLLECTIONS = {
    "foundation_food_json": ("FoundationFoods", "generic"),
    "sr_legacy_food_json": ("SRLegacyFoods", "generic"),
    "survey_food_json": ("SurveyFoods", "generic"),
    "branded_food_json": ("BrandedFoods", "branded"),
}
BRANDED_FIELDS = {"calories": "calories", "protein": "protein", "carbs": "carbohydrates",
                  "fat": "fat", "fiber": "fiber", "sugar": "sugars", "sodium": "sodium"}
GENERIC_NUTRIENTS = {"1008": "calories", "1003": "protein", "1005": "carbs", "1004": "fat",
                     "1079": "fiber", "2000": "sugar", "1093": "sodium"}


class DatasetLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = {}

    def handle_starttag(self, tag, attributes):
        if tag != "a":
            return
        href = dict(attributes).get("href", "")
        url = urljoin(INDEX, href)
        path = urlsplit(url).path
        if not allowed_url(url) or not path.endswith(".zip"):
            return
        for collection in COLLECTIONS:
            if f"_{collection}_" in path.lower():
                self.links.setdefault(collection, url)


def allowed_url(url):
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.netloc == HOST


class OnHostRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed_url(newurl):
            raise ValueError("USDA redirected away from the official archive host.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class PublicDownloads:
    def __init__(self):
        self.last_request = None
        self.opener = build_opener(OnHostRedirect())

    def open(self, url):
        if not allowed_url(url):
            raise ValueError("Expected an HTTPS URL on FoodData Central.")
        if self.last_request is not None:
            time.sleep(max(0, self.last_request + 12 - time.monotonic()))
        hour = datetime.now(timezone.utc).hour
        if 9 <= hour < 11:
            raise RuntimeError("Paused during the existing nightly nutrition sweep window.")
        self.last_request = time.monotonic()
        return self.opener.open(Request(url, headers={"User-Agent": "MacroMeshCatalogAudit/1.0"}), timeout=120)


def normalize(value):
    ascii_text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    return " ".join(re.findall(r"[a-z0-9]+", ascii_text.lower().replace("'", "")))


def base_brand(value):
    return re.sub(r" (?:incorporated|inc|llc|corp|corporation|ltd|limited)$", "", normalize(value))


def same_names(row, description):
    name = normalize(row["canonicalName"])
    brand = normalize(row.get("brand"))
    if brand and name.startswith(brand + " "):
        return description in (name, name[len(brand) + 1 :])
    return name == description


def serving_grams(row):
    if row.get("servingGrams"):
        return row["servingGrams"]
    if row.get("servingUnit") == "g":
        return row["servingQuantity"]
    return None


def same_portion(row, record, kind):
    if kind == "generic":
        return serving_grams(row) == 100
    unit = normalize(record.get("servingSizeUnit"))
    grams = serving_grams(row)
    if grams is not None:
        return unit in ("g", "gram", "grams", "grm") and record.get("servingSize") == grams
    serving = normalize(record.get("householdServingFullText"))
    requested = normalize(f'{row["servingQuantity"]} {row["servingUnit"]}')
    return bool(serving and (serving == requested or serving.startswith(requested + " ")))


def branded_values(record):
    label = record.get("labelNutrients") or {}
    return {field: label.get(key, {}).get("value") for field, key in BRANDED_FIELDS.items()}


def generic_values(record):
    values = {}
    for entry in record.get("foodNutrients", []):
        field = GENERIC_NUTRIENTS.get(str(entry.get("nutrient", {}).get("id")))
        if field:
            values[field] = entry.get("amount")
    return values


def exact_identity(row, record, kind):
    if not same_names(row, normalize(record.get("description"))):
        return False
    if kind == "generic":
        return True
    if record.get("marketCountry") not in (None, "United States"):
        return False
    if row.get("barcode"):
        return str(row["barcode"]).zfill(14) == str(record.get("gtinUpc") or "").zfill(14)
    return bool(record.get("brandOwner")) and base_brand(row.get("brand")) in (
        base_brand(record.get("brandOwner")), base_brand(record.get("brandName"))
    )


def records_from_archive(archive_path, collection):
    import ijson

    with zipfile.ZipFile(archive_path) as archive:
        names = [name for name in archive.namelist() if name.lower().endswith(".json")]
        if len(names) != 1:
            raise ValueError("Expected one JSON file in the USDA archive.")
        with archive.open(names[0]) as handle:
            yield from enumerate(ijson.items(handle, f"{collection}.item", use_float=True))


def scan_archive(path, collection, kind, rows, matched, archive_sha, retrieved_at, rules, signatures, historical):
    by_name = {}
    for row in rows:
        rule = rules.get(row["id"]) if kind == "generic" else None
        if rule:
            if collection in rule["collections"]:
                for name in rule["names"]:
                    by_name.setdefault(normalize(name), []).append(row)
            continue
        name = normalize(row["canonicalName"])
        brand = normalize(row.get("brand"))
        for key in {name, name.removeprefix(brand + " ") if brand else name}:
            by_name.setdefault(key, []).append(row)
    seen = 0
    for index, record in records_from_archive(path, collection):
        seen += 1
        description = normalize(record.get("description"))
        if collection in ("SRLegacyFoods", "SurveyFoods"):
            historical.extend(restaurant_hits(record, signatures, normalize))
        for row in by_name.get(description, []):
            rule = rules.get(row["id"]) if kind == "generic" else None
            if not rule and not exact_identity(row, record, kind):
                continue
            prefix = f"$.{collection}[{index}]"
            supporting = per_serving_evidence(record, rule, prefix, normalize) if rule else {}
            values = (supporting.get("values") or {}) if rule else (
                branded_values(record) if kind == "branded" else generic_values(record))
            portion_matches = bool(supporting.get("portionId")) if rule else same_portion(row, record, kind)
            valid_values = all(isinstance(values.get(field), (float, int)) for field in BRANDED_FIELDS)
            fdc_id = record.get("fdcId")
            matched[row["id"]].append({
                "fdcId": fdc_id, "description": record.get("description"),
                "brandOwner": record.get("brandOwner"), "portionMatches": portion_matches,
                "ambiguousPortion": supporting.get("ambiguousPortion", False),
                "values": values if valid_values else None,
                "receipt": {
                    "rowId": row["id"], "sourceUrl": f"https://{HOST}/food-details/{fdc_id}/nutrients",
                    "retrievedAt": retrieved_at, "documentSha256": archive_sha,
                    "printedLine": supporting.get("portionPath") or prefix + (".labelNutrients" if kind == "branded" else ".foodNutrients"),
                    "parser": "usda-fdc-json-snapshot", "columns": list(BRANDED_FIELDS),
                    "fdcId": fdc_id, "dataType": record.get("dataType") or collection,
                    **{key: supporting[key] for key in ("portionId", "gramWeight", "nutrientIds", "nutrientPaths") if key in supporting},
                },
            })
    if seen == 0:
        raise ValueError(f"Expected FoodData Central records under {collection} in the archive.")
    return seen


def archive_hash(downloads, url, path):
    digest = hashlib.sha256()
    size = 0
    with downloads.open(url) as response, path.open("wb") as output:
        for block in iter(lambda: response.read(1024 * 1024), b""):
            size += len(block)
            if size > 1024**3:
                raise ValueError("USDA archive exceeds the audit size limit.")
            output.write(block)
            digest.update(block)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    catalog = json.loads(args.catalog.read_text(encoding="utf-8"))
    sources = {source["id"]: source for source in catalog["sources"]}
    foods = [row for row in catalog["foods"] if sources[row["sourceId"]]["sourceType"] != "OFFICIAL_RESTAURANT"]
    matched = {row["id"]: [] for row in foods}
    metadata = Path(__file__).resolve().parents[2] / "data" / "restaurant-catalog"
    rules = json.loads((metadata / "fdc-portion-rules.json").read_text(encoding="utf-8"))
    registry = json.loads((metadata / "sources.json").read_text(encoding="utf-8"))["sources"]
    signature_rows = json.loads((metadata / "signature-items.json").read_text(encoding="utf-8"))
    top20 = [source for source in registry if source.get("inTop50")][:20]
    restricted = {source["chain"]: source["aliases"] for source in top20 if source["status"] == "NO_ACCESS"}
    signatures = [{**signature, "aliases": restricted[signature["chain"]]}
                  for signature in signature_rows if signature["chain"] in restricted]
    historical = []

    download = PublicDownloads()
    with download.open(INDEX) as response:
        links = DatasetLinks()
        links.feed(response.read(4 * 1024 * 1024).decode("utf-8"))
    retrieved_at = datetime.now(timezone.utc).date().isoformat()
    completed = {}
    errors = {}
    for key, (collection, kind) in COLLECTIONS.items():
        rows = [row for row in foods if bool(row.get("brand")) == (kind == "branded")]
        url = links.links.get(key)
        if not url:
            errors[key] = "Latest official ZIP link was unavailable."
            continue
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "data.zip"
            try:
                digest = archive_hash(download, url, archive)
                count = scan_archive(archive, collection, kind, rows, matched, digest, retrieved_at, rules, signatures, historical)
            except HTTPError as error:
                errors[key] = f"USDA HTTP {error.code}"
                if error.code in (403, 429):
                    break
                continue
            except zipfile.BadZipFile:
                errors[key] = "Endpoint did not return a usable ZIP. Stopped accessing the host."
                break
            except (OSError, ValueError, RuntimeError) as error:
                errors[key] = str(error)
                continue
            completed[key] = {"url": url, "sha256": digest, "recordsScanned": count}
            print(f"{collection}: {count} publisher records scanned", flush=True)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"completed": completed, "errors": errors, "matches": matched, "historicalRestaurantMatches": historical}, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()