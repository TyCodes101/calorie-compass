"""Resolve only publisher-defined USDA portions from reviewed description rules."""
import math

NUTRIENTS = {
    "calories": ("1008", "2048", "2047"), "protein": ("1003",), "carbs": ("1005",),
    "fat": ("1004",), "fiber": ("1079",), "sugar": ("2000", "1063"), "sodium": ("1093",),
}


def printed_portions(record, names, normalize):
    allowed = {normalize(name) for name in names}
    matches = []
    for index, portion in enumerate(record.get("foodPortions") or []):
        if portion.get("amount") not in (None, 1):
            continue
        measure = portion.get("measureUnit") or {}
        shown = [portion.get("portionDescription"), portion.get("modifier")]
        for unit in (measure.get("name"), measure.get("abbreviation")):
            if unit and portion.get("amount") == 1:
                shown.extend((unit, f"1 {unit}"))
        grams = portion.get("gramWeight")
        if (not isinstance(grams, (int, float)) or not math.isfinite(grams) or grams <= 0
                or not isinstance(portion.get("id"), int)):
            continue
        if allowed.intersection(normalize(name) for name in shown if name):
            matches.append((index, portion["id"], grams))
    return matches


def nutrient_records(record):
    by_id = {}
    for index, entry in enumerate(record.get("foodNutrients") or []):
        nutrient = entry.get("nutrient") or {}
        raw_id = nutrient.get("id")
        amount = entry.get("amount")
        if isinstance(raw_id, int) and type(amount) in (int, float) and math.isfinite(amount) and amount >= 0:
            by_id.setdefault(str(raw_id), (index, raw_id, amount))
    return by_id


def per_serving_evidence(record, rule, prefix, normalize):
    portions = printed_portions(record, rule["portions"], normalize)
    if len(portions) != 1:
        return {"ambiguousPortion": len(portions) > 1}
    index, portion_id, grams = portions[0]
    nutrients = nutrient_records(record)
    evidence = {
        field: next((nutrients[nutrient] for nutrient in ids if nutrient in nutrients), None)
        for field, ids in NUTRIENTS.items()
    }
    if any(value is None for value in evidence.values()):
        return {}
    values = {field: round(info[2] * grams / 100, 4) for field, info in evidence.items()}
    return {
        "values": values, "gramWeight": grams, "portionId": portion_id,
        "nutrientIds": {field: info[1] for field, info in evidence.items()},
        "nutrientPaths": {field: f"{prefix}.foodNutrients[{info[0]}].amount" for field, info in evidence.items()},
        "portionPath": f"{prefix}.foodPortions[{index}]",
    }


def restaurant_hits(record, signatures, normalize):
    name = " " + normalize(record.get("description")) + " "
    # An item name alone cannot identify the restaurant that made this historical record.
    for entry in signatures:
        brands = [entry["chain"], *entry.get("aliases", [])]
        if (any(f" {normalize(brand)} " in name for brand in brands)
                and f" {normalize(entry['phrase'])} " in name):
            yield {"chain": entry["chain"], "signature": entry["phrase"], "fdcId": record.get("fdcId"),
                   "description": record.get("description"), "publicationDate": record.get("publicationDate")}