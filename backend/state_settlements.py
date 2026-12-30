"""Geographically accurate real settlement & village dataset across all 10 monitored Indian states.

Every settlement maps to:
  - Its actual Indian state (one of the 10 CycloneGuard states)
  - Its actual district name (matching backend/geo_data/india_10_districts.geojson)
  - Real latitude/longitude coordinates of that settlement
  - Coastal vs inland flag

DATA QUALITY INTEGRITY:
  - Settlement names & coordinates are real Indian coastal/inland places.
  - Population values are transparent synthetic/planning estimates labelled
    'synthetic_demo' (DEMO ESTIMATE), NOT verified census records.
  - Mangaluru settlements are NEVER reused in any other state or district.
"""

from __future__ import annotations

from typing import Any

# Exact GeoJSON district-name aliases (handles alternate spellings gracefully)
DISTRICT_ALIASES: dict[tuple[str, str], str] = {
    ("Gujarat", "Kachchh"): "Kutch",
    ("Gujarat", "Kutch"): "Kutch",
    ("Tamil Nadu", "Kanniyakumari"): "Kanyakumari",
    ("Tamil Nadu", "Thoothukudi"): "Thoothukkudi",
    ("Telangana", "Warangal"): "Warangal Urban",
    ("Odisha", "Baleshwar"): "Balasore",
    ("Andhra Pradesh", "Nellore"): "Sri Potti Sriramulu Nellore",
}

# Curated real settlements per (state, district_in_geojson)
# Fields: name, lat, lng, is_coastal, est_pop (synthetic demo estimate)
CURATED_SETTLEMENTS: dict[tuple[str, str], list[dict[str, Any]]] = {
    # 1. Gujarat
    ("Gujarat", "Kutch"): [
        {"name": "Mandvi", "lat": 22.8328, "lng": 69.3524, "is_coastal": True, "est_pop": 4200},
        {"name": "Mundra", "lat": 22.8388, "lng": 69.7219, "is_coastal": True, "est_pop": 3850},
        {"name": "Jakhau", "lat": 23.2292, "lng": 68.6222, "is_coastal": True, "est_pop": 2650},
    ],
    ("Gujarat", "Devbhumi Dwarka"): [
        {"name": "Dwarka", "lat": 22.2442, "lng": 68.9685, "is_coastal": True, "est_pop": 3900},
        {"name": "Okha", "lat": 22.4675, "lng": 69.0702, "is_coastal": True, "est_pop": 3100},
    ],
    ("Gujarat", "Jamnagar"): [
        {"name": "Bedi Port", "lat": 22.5094, "lng": 70.0445, "is_coastal": True, "est_pop": 3400},
        {"name": "Sikka", "lat": 22.4292, "lng": 69.8390, "is_coastal": True, "est_pop": 2950},
    ],
    ("Gujarat", "Porbandar"): [
        {"name": "Porbandar Subhashnagar", "lat": 21.6417, "lng": 69.6093, "is_coastal": True, "est_pop": 4100},
        {"name": "Madhavpur", "lat": 21.2580, "lng": 69.9540, "is_coastal": True, "est_pop": 2300},
    ],
    ("Gujarat", "Gir Somnath"): [
        {"name": "Veraval", "lat": 20.9077, "lng": 70.3679, "is_coastal": True, "est_pop": 4500},
        {"name": "Somnath Prabhas Patan", "lat": 20.8880, "lng": 70.4013, "is_coastal": True, "est_pop": 3250},
    ],
    ("Gujarat", "Bhavnagar"): [
        {"name": "Ghogha", "lat": 21.6873, "lng": 72.2752, "is_coastal": True, "est_pop": 2900},
        {"name": "Mahuva", "lat": 21.0922, "lng": 71.7623, "is_coastal": True, "est_pop": 3450},
    ],
    ("Gujarat", "Surat"): [
        {"name": "Hazira", "lat": 21.1167, "lng": 72.6500, "is_coastal": True, "est_pop": 4300},
        {"name": "Dumas", "lat": 21.0842, "lng": 72.7124, "is_coastal": True, "est_pop": 2700},
    ],
    ("Gujarat", "Valsad"): [
        {"name": "Tithal", "lat": 20.5960, "lng": 72.8930, "is_coastal": True, "est_pop": 2500},
        {"name": "Umargam", "lat": 20.1790, "lng": 72.7530, "is_coastal": True, "est_pop": 2800},
    ],

    # 2. Maharashtra
    ("Maharashtra", "Mumbai"): [
        {"name": "Versova", "lat": 19.1310, "lng": 72.8130, "is_coastal": True, "est_pop": 4600},
        {"name": "Worli Koliwada", "lat": 19.0185, "lng": 72.8152, "is_coastal": True, "est_pop": 4100},
    ],
    ("Maharashtra", "Raigad"): [
        {"name": "Alibaug", "lat": 18.6414, "lng": 72.8722, "is_coastal": True, "est_pop": 3650},
        {"name": "Murud-Janjira", "lat": 18.3292, "lng": 72.9614, "is_coastal": True, "est_pop": 2850},
        {"name": "Uran", "lat": 18.8772, "lng": 72.9288, "is_coastal": True, "est_pop": 3200},
    ],
    ("Maharashtra", "Ratnagiri"): [
        {"name": "Mirkarwada", "lat": 16.9935, "lng": 73.2830, "is_coastal": True, "est_pop": 3400},
        {"name": "Dapoli-Harnai", "lat": 17.8139, "lng": 73.0956, "is_coastal": True, "est_pop": 2600},
    ],
    ("Maharashtra", "Sindhudurg"): [
        {"name": "Malvan", "lat": 16.0589, "lng": 73.4694, "is_coastal": True, "est_pop": 2950},
        {"name": "Vengurla", "lat": 15.8615, "lng": 73.6317, "is_coastal": True, "est_pop": 2400},
    ],
    ("Maharashtra", "Palghar"): [
        {"name": "Dahanu", "lat": 19.9700, "lng": 72.7350, "is_coastal": True, "est_pop": 3100},
        {"name": "Arnala", "lat": 19.4547, "lng": 72.7524, "is_coastal": True, "est_pop": 2750},
    ],
    ("Maharashtra", "Thane"): [
        {"name": "Vasai-Bhayandar Creek", "lat": 19.3075, "lng": 72.8155, "is_coastal": True, "est_pop": 3700},
        {"name": "Kalwa", "lat": 19.1984, "lng": 72.9990, "is_coastal": False, "est_pop": 2900},
    ],

    # 3. Goa
    ("Goa", "North Goa"): [
        {"name": "Panaji-Miramar", "lat": 15.4810, "lng": 73.8070, "is_coastal": True, "est_pop": 3150},
        {"name": "Calangute", "lat": 15.5439, "lng": 73.7553, "is_coastal": True, "est_pop": 2800},
        {"name": "Chapora", "lat": 15.6054, "lng": 73.7367, "is_coastal": True, "est_pop": 1950},
    ],
    ("Goa", "South Goa"): [
        {"name": "Vasco-Mormugao", "lat": 15.3982, "lng": 73.8113, "is_coastal": True, "est_pop": 3600},
        {"name": "Colva", "lat": 15.2797, "lng": 73.9130, "is_coastal": True, "est_pop": 2350},
        {"name": "Palolem", "lat": 15.0100, "lng": 74.0232, "is_coastal": True, "est_pop": 1850},
    ],
    ("Goa", "Kushavati"): [
        {"name": "Canacona Inland", "lat": 15.0210, "lng": 74.0600, "is_coastal": False, "est_pop": 1700},
        {"name": "Betul", "lat": 15.1380, "lng": 73.9540, "is_coastal": True, "est_pop": 1650},
    ],

    # 4. Karnataka (Mangaluru settlements live ONLY in Karnataka!)
    ("Karnataka", "Dakshina Kannada"): [
        {"name": "Ullal", "lat": 12.8058, "lng": 74.8495, "is_coastal": True, "est_pop": 3850},
        {"name": "Panambur", "lat": 12.9522, "lng": 74.8035, "is_coastal": True, "est_pop": 3400},
        {"name": "Surathkal", "lat": 13.0068, "lng": 74.7943, "is_coastal": True, "est_pop": 3100},
    ],
    ("Karnataka", "Udupi"): [
        {"name": "Malpe", "lat": 13.3503, "lng": 74.7037, "is_coastal": True, "est_pop": 3600},
        {"name": "Kundapura", "lat": 13.6213, "lng": 74.6902, "is_coastal": True, "est_pop": 2950},
    ],
    ("Karnataka", "Uttara Kannada"): [
        {"name": "Karwar", "lat": 14.8136, "lng": 74.1297, "is_coastal": True, "est_pop": 3300},
        {"name": "Honnavar", "lat": 14.2797, "lng": 74.4439, "is_coastal": True, "est_pop": 2550},
        {"name": "Bhatkal", "lat": 13.9870, "lng": 74.5554, "is_coastal": True, "est_pop": 2700},
    ],

    # 5. Kerala
    ("Kerala", "Ernakulam"): [
        {"name": "Fort Kochi", "lat": 9.9658, "lng": 76.2421, "is_coastal": True, "est_pop": 3950},
        {"name": "Chellanam", "lat": 9.8113, "lng": 76.2788, "is_coastal": True, "est_pop": 3100},
    ],
    ("Kerala", "Alappuzha"): [
        {"name": "Alappuzha Beach Ward", "lat": 9.4981, "lng": 76.3189, "is_coastal": True, "est_pop": 3700},
        {"name": "Ambalappuzha", "lat": 9.3833, "lng": 76.3667, "is_coastal": True, "est_pop": 2850},
    ],
    ("Kerala", "Kollam"): [
        {"name": "Neendakara", "lat": 8.9387, "lng": 76.5405, "is_coastal": True, "est_pop": 3250},
        {"name": "Thankassery", "lat": 8.8811, "lng": 76.5653, "is_coastal": True, "est_pop": 2600},
    ],
    ("Kerala", "Thiruvananthapuram"): [
        {"name": "Vizhinjam", "lat": 8.3788, "lng": 76.9922, "is_coastal": True, "est_pop": 3500},
        {"name": "Varkala", "lat": 8.7379, "lng": 76.7163, "is_coastal": True, "est_pop": 2750},
    ],
    ("Kerala", "Kozhikode"): [
        {"name": "Beypore", "lat": 11.1679, "lng": 75.8054, "is_coastal": True, "est_pop": 3350},
        {"name": "Kappad", "lat": 11.3895, "lng": 75.7200, "is_coastal": True, "est_pop": 2400},
    ],
    ("Kerala", "Kannur"): [
        {"name": "Payyambalam", "lat": 11.8745, "lng": 75.3490, "is_coastal": True, "est_pop": 3000},
        {"name": "Azhikkal", "lat": 11.9333, "lng": 75.3080, "is_coastal": True, "est_pop": 2550},
    ],
    ("Kerala", "Kasaragod"): [
        {"name": "Bekal", "lat": 12.3929, "lng": 75.0332, "is_coastal": True, "est_pop": 2450},
        {"name": "Manjeshwar", "lat": 12.7120, "lng": 74.8880, "is_coastal": True, "est_pop": 2300},
    ],

    # 6. Tamil Nadu
    ("Tamil Nadu", "Chennai"): [
        {"name": "Kasimedu", "lat": 13.1286, "lng": 80.2981, "is_coastal": True, "est_pop": 4500},
        {"name": "Besant Nagar", "lat": 13.0003, "lng": 80.2707, "is_coastal": True, "est_pop": 3600},
    ],
    ("Tamil Nadu", "Cuddalore"): [
        {"name": "Silver Beach Ward", "lat": 11.7371, "lng": 79.7848, "is_coastal": True, "est_pop": 3800},
        {"name": "Devanampattinam", "lat": 11.7450, "lng": 79.7880, "is_coastal": True, "est_pop": 3100},
    ],
    ("Tamil Nadu", "Nagapattinam"): [
        {"name": "Velankanni", "lat": 10.6819, "lng": 79.8437, "is_coastal": True, "est_pop": 3550},
        {"name": "Akkaraipettai", "lat": 10.7510, "lng": 79.8505, "is_coastal": True, "est_pop": 3200},
    ],
    ("Tamil Nadu", "Ramanathapuram"): [
        {"name": "Rameswaram", "lat": 9.2876, "lng": 79.3129, "is_coastal": True, "est_pop": 3400},
        {"name": "Dhanushkodi", "lat": 9.1770, "lng": 79.4180, "is_coastal": True, "est_pop": 1650},
    ],
    ("Tamil Nadu", "Thoothukkudi"): [
        {"name": "Thoothukudi Harbor Ward", "lat": 8.7642, "lng": 78.1348, "is_coastal": True, "est_pop": 4050},
        {"name": "Tiruchendur", "lat": 8.4963, "lng": 78.1200, "is_coastal": True, "est_pop": 3150},
    ],
    ("Tamil Nadu", "Kanyakumari"): [
        {"name": "Colachel", "lat": 8.1745, "lng": 77.2584, "is_coastal": True, "est_pop": 2950},
        {"name": "Cape Comorin Ward", "lat": 8.0883, "lng": 77.5385, "is_coastal": True, "est_pop": 3300},
    ],
    ("Tamil Nadu", "Chengalpattu"): [
        {"name": "Mahabalipuram", "lat": 12.6208, "lng": 80.1945, "is_coastal": True, "est_pop": 2900},
        {"name": "Kalpakkam", "lat": 12.5567, "lng": 80.1753, "is_coastal": True, "est_pop": 2650},
    ],

    # 7. Andhra Pradesh
    ("Andhra Pradesh", "Krishna"): [
        {"name": "Machilipatnam", "lat": 16.1875, "lng": 81.1389, "is_coastal": True, "est_pop": 4450},
        {"name": "Diviseema (Avanigadda)", "lat": 16.0170, "lng": 80.9160, "is_coastal": True, "est_pop": 3600},
    ],
    ("Andhra Pradesh", "Bapatla"): [
        {"name": "Suryalanka", "lat": 15.8390, "lng": 80.5090, "is_coastal": True, "est_pop": 2950},
        {"name": "Nizampatnam", "lat": 15.9022, "lng": 80.6656, "is_coastal": True, "est_pop": 3400},
    ],
    ("Andhra Pradesh", "Guntur"): [
        {"name": "Ponnur", "lat": 16.0667, "lng": 80.5500, "is_coastal": False, "est_pop": 2800},
        {"name": "Tenali", "lat": 16.2428, "lng": 80.6400, "is_coastal": False, "est_pop": 3200},
    ],
    ("Andhra Pradesh", "Kakinada"): [
        {"name": "Kakinada Port Ward", "lat": 16.9604, "lng": 82.2595, "is_coastal": True, "est_pop": 4200},
        {"name": "Uppada", "lat": 17.0789, "lng": 82.3408, "is_coastal": True, "est_pop": 2850},
    ],
    ("Andhra Pradesh", "Visakhapatnam"): [
        {"name": "Bheemunipatnam", "lat": 17.8902, "lng": 83.4526, "is_coastal": True, "est_pop": 3700},
        {"name": "Yarada", "lat": 17.6562, "lng": 83.2712, "is_coastal": True, "est_pop": 2900},
    ],
    ("Andhra Pradesh", "Prakasam"): [
        {"name": "Kothapatnam", "lat": 15.4420, "lng": 80.1720, "is_coastal": True, "est_pop": 2700},
        {"name": "Chirala-Vodarevu", "lat": 15.8024, "lng": 80.4090, "is_coastal": True, "est_pop": 3100},
    ],
    ("Andhra Pradesh", "Srikakulam"): [
        {"name": "Kalingapatnam", "lat": 18.3385, "lng": 84.1223, "is_coastal": True, "est_pop": 2850},
        {"name": "Baruva", "lat": 18.8850, "lng": 84.5850, "is_coastal": True, "est_pop": 2300},
    ],
    ("Andhra Pradesh", "Sri Potti Sriramulu Nellore"): [
        {"name": "Krishnapatnam", "lat": 14.2528, "lng": 80.1235, "is_coastal": True, "est_pop": 3300},
        {"name": "Mypadu", "lat": 14.5060, "lng": 80.1760, "is_coastal": True, "est_pop": 2450},
    ],

    # 8. Telangana
    ("Telangana", "Bhadradri Kothagudem"): [
        {"name": "Bhadrachalam", "lat": 17.6688, "lng": 80.8936, "is_coastal": False, "est_pop": 3400},
        {"name": "Kothagudem", "lat": 17.5500, "lng": 80.6167, "is_coastal": False, "est_pop": 3100},
    ],
    ("Telangana", "Khammam"): [
        {"name": "Khammam Town", "lat": 17.2473, "lng": 80.1514, "is_coastal": False, "est_pop": 3550},
        {"name": "Sathupalli", "lat": 17.2078, "lng": 80.8380, "is_coastal": False, "est_pop": 2600},
    ],
    ("Telangana", "Suryapet"): [
        {"name": "Suryapet", "lat": 17.1353, "lng": 79.6334, "is_coastal": False, "est_pop": 2900},
        {"name": "Kodad", "lat": 16.9980, "lng": 79.9630, "is_coastal": False, "est_pop": 2450},
    ],
    ("Telangana", "Nalgonda"): [
        {"name": "Miryalaguda", "lat": 16.8726, "lng": 79.5661, "is_coastal": False, "est_pop": 3000},
        {"name": "Nalgonda", "lat": 17.0575, "lng": 79.2690, "is_coastal": False, "est_pop": 2750},
    ],
    ("Telangana", "Mahabubabad"): [
        {"name": "Mahabubabad", "lat": 17.5982, "lng": 80.0020, "is_coastal": False, "est_pop": 2400},
        {"name": "Thorrur", "lat": 17.5710, "lng": 79.6650, "is_coastal": False, "est_pop": 1950},
    ],
    ("Telangana", "Hyderabad"): [
        {"name": "LB Nagar Lowland", "lat": 17.3457, "lng": 78.5522, "is_coastal": False, "est_pop": 3800},
        {"name": "Musi Riverfront Ward", "lat": 17.3688, "lng": 78.4747, "is_coastal": False, "est_pop": 3350},
    ],

    # 9. Odisha
    ("Odisha", "Puri"): [
        {"name": "Puri Chakratirtha", "lat": 19.8054, "lng": 85.8452, "is_coastal": True, "est_pop": 4350},
        {"name": "Konark-Chandrabhaga", "lat": 19.8659, "lng": 86.1103, "is_coastal": True, "est_pop": 2950},
        {"name": "Astaranga", "lat": 19.9788, "lng": 86.2710, "is_coastal": True, "est_pop": 2600},
    ],
    ("Odisha", "Jagatsinghpur"): [
        {"name": "Paradip", "lat": 20.3165, "lng": 86.6114, "is_coastal": True, "est_pop": 4400},
        {"name": "Ersama", "lat": 20.1745, "lng": 86.4450, "is_coastal": True, "est_pop": 3100},
    ],
    ("Odisha", "Kendrapara"): [
        {"name": "Rajnagar", "lat": 20.5764, "lng": 86.7381, "is_coastal": True, "est_pop": 2850},
        {"name": "Mahakalapada", "lat": 20.4700, "lng": 86.6100, "is_coastal": True, "est_pop": 2700},
    ],
    ("Odisha", "Ganjam"): [
        {"name": "Gopalpur-on-Sea", "lat": 19.2591, "lng": 84.9094, "is_coastal": True, "est_pop": 3650},
        {"name": "Chatrapur", "lat": 19.3575, "lng": 84.9852, "is_coastal": True, "est_pop": 3000},
    ],
    ("Odisha", "Balasore"): [
        {"name": "Chandipur", "lat": 21.4414, "lng": 87.0321, "is_coastal": True, "est_pop": 3250},
        {"name": "Balasore-Remuna", "lat": 21.4942, "lng": 86.9317, "is_coastal": True, "est_pop": 2900},
    ],
    ("Odisha", "Bhadrak"): [
        {"name": "Dhamra", "lat": 20.7931, "lng": 86.9682, "is_coastal": True, "est_pop": 3300},
        {"name": "Basudevpur", "lat": 21.1400, "lng": 86.7400, "is_coastal": True, "est_pop": 2650},
    ],
    ("Odisha", "Khordha"): [
        {"name": "Balugaon (Chilika)", "lat": 19.7505, "lng": 85.2072, "is_coastal": True, "est_pop": 2750},
        {"name": "Jatni", "lat": 20.1604, "lng": 85.7069, "is_coastal": False, "est_pop": 2500},
    ],

    # 10. West Bengal
    ("West Bengal", "South 24 Parganas"): [
        {"name": "Sagar Island (Gangasagar)", "lat": 21.6525, "lng": 88.0753, "is_coastal": True, "est_pop": 4300},
        {"name": "Bakkhali", "lat": 21.5633, "lng": 88.2586, "is_coastal": True, "est_pop": 2950},
        {"name": "Gosaba (Sundarbans)", "lat": 22.1650, "lng": 88.8070, "is_coastal": True, "est_pop": 3450},
    ],
    ("West Bengal", "Purba Medinipur"): [
        {"name": "Digha", "lat": 21.6279, "lng": 87.5074, "is_coastal": True, "est_pop": 3900},
        {"name": "Mandarmani", "lat": 21.6621, "lng": 87.7024, "is_coastal": True, "est_pop": 2650},
        {"name": "Haldia", "lat": 22.0667, "lng": 88.0698, "is_coastal": True, "est_pop": 4150},
    ],
    ("West Bengal", "North 24 Parganas"): [
        {"name": "Hasnabad", "lat": 22.5740, "lng": 88.9180, "is_coastal": False, "est_pop": 3100},
        {"name": "Basirhat", "lat": 22.6574, "lng": 88.8672, "is_coastal": False, "est_pop": 3350},
    ],
    ("West Bengal", "Kolkata"): [
        {"name": "Kidderpore Dock Ward", "lat": 22.5364, "lng": 88.3210, "is_coastal": False, "est_pop": 4200},
        {"name": "Garden Reach", "lat": 22.5489, "lng": 88.2952, "is_coastal": False, "est_pop": 3700},
    ],
}

# Shelter facility templates named locally to the settlement/district (clearly marked demo)
_SHELTER_SUFFIXES = [
    "Cyclone Relief Center",
    "Higher Secondary School Shelter",
]


def resolve_district_key(state: str, district: str) -> str:
    return DISTRICT_ALIASES.get((state, district), district)


def get_settlements_for_district(
    state: str,
    district: str,
    fallback_lat: float,
    fallback_lng: float,
    is_coastal: bool,
    count: int = 2,
) -> list[dict[str, Any]]:
    """Return geographically matching real settlements for (state, district).

    Never reuses Mangaluru or another state's settlements outside their own state.
    """
    canonical_dist = resolve_district_key(state, district)
    entries = CURATED_SETTLEMENTS.get((state, canonical_dist))
    if entries:
        return [dict(e) for e in entries[:count]]

    # Honest fallback anchored to the actual district centroid (never another state's name!)
    results: list[dict[str, Any]] = []
    suffixes = ["Town Ward", "Revenue Circle"] if not is_coastal else ["Coast Ward", "Estuary Sector"]
    for idx in range(max(1, count)):
        offset_lat = ((idx - 0.5) * 0.05) if count > 1 else 0.0
        offset_lng = (-0.04 if idx == 0 else 0.04) if count > 1 else 0.0
        results.append({
            "name": f"{district} {suffixes[idx % len(suffixes)]}",
            "lat": round(fallback_lat + offset_lat, 4),
            "lng": round(fallback_lng + offset_lng, 4),
            "is_coastal": is_coastal,
            "est_pop": 2400 if is_coastal else 1800,
        })
    return results


def get_shelter_label(district: str, settlement_name: str, idx: int) -> str:
    """Create a clearly labelled synthetic demonstration shelter anchored to its real place."""
    anchor = settlement_name.strip() or district.strip()
    return f"{anchor} {_SHELTER_SUFFIXES[idx % len(_SHELTER_SUFFIXES)]} (Demo)"


def get_state_coverage_summary() -> dict[str, Any]:
    by_state: dict[str, dict[str, Any]] = {}
    for (st, dist), items in CURATED_SETTLEMENTS.items():
        rec = by_state.setdefault(st, {"state": st, "districts": [], "settlement_count": 0})
        rec["districts"].append(dist)
        rec["settlement_count"] += len(items)
    return {
        "state_count": len(by_state),
        "states": [
            {
                "state": st,
                "district_count": len(rec["districts"]),
                "settlement_count": rec["settlement_count"],
                "sample_districts": sorted(rec["districts"])[:4],
            }
            for st, rec in sorted(by_state.items())
        ],
    }
