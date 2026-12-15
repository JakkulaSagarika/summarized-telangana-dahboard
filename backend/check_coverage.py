from analytics.models import District, DatasetRecord

sectors = [
    "agriculture",
    "births_deaths",
    "crops_district",
    "education",
    "health",
    "literacy",
    "mobility",
    "rainfall",
]

print("DISTRICT SECTOR COVERAGE")
print("-" * 100)

for district in District.objects.order_by("name"):
    available = set(
        DatasetRecord.objects.filter(district=district)
        .values_list("source_dataset__sector", flat=True)
    )

    status = [
        f"{sector}: {'YES' if sector in available else 'NO'}"
        for sector in sectors
    ]

    print(f"\n{district.name}")
    print(" | ".join(status))