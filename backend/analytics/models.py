from django.db import models
from django.db.models import Q


class District(models.Model):
    """Current district boundary. GeoJSON stays portable until GIS libraries are enabled."""

    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True)
    geometry_geojson = models.JSONField(null=True, blank=True)
    boundary_properties = models.JSONField(default=dict, blank=True)
    boundary_source = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class DistrictAlias(models.Model):
    class Status(models.TextChoices):
        APPROVED = 'approved', 'Approved'
        UNRESOLVED = 'unresolved', 'Unresolved'
        HISTORICAL_COMPOSITE = 'historical_composite', 'Historical or composite'

    source_name = models.CharField(max_length=160)
    normalized_name = models.CharField(max_length=160, db_index=True)
    district = models.ForeignKey(District, null=True, blank=True, on_delete=models.PROTECT, related_name='aliases')
    status = models.CharField(max_length=32, choices=Status.choices, default=Status.UNRESOLVED)
    year_start = models.PositiveSmallIntegerField(null=True, blank=True)
    year_end = models.PositiveSmallIntegerField(null=True, blank=True)
    note = models.TextField(blank=True)

    class Meta:
        ordering = ['source_name']
        constraints = [
            models.UniqueConstraint(
                fields=['normalized_name'],
                condition=Q(year_start__isnull=True, year_end__isnull=True),
                name='unique_unbounded_district_alias',
            ),
        ]

    def __str__(self):
        return f'{self.source_name} → {self.district or self.status}'


class SourceDataset(models.Model):
    class Status(models.TextChoices):
        IMPORTED = 'imported', 'Imported'
        DUPLICATE = 'duplicate', 'Duplicate content'
        UNAVAILABLE = 'unavailable', 'Unavailable source content'
        EXCLUDED = 'excluded', 'Excluded with reason'

    class Scope(models.TextChoices):
        TELANGANA = 'telangana', 'Telangana'
        NATIONAL = 'national', 'National'
        BOUNDARY = 'boundary', 'Boundary data'

    relative_path = models.CharField(max_length=700, unique=True)
    filename = models.CharField(max_length=255)
    sector = models.CharField(max_length=48, db_index=True)
    scope = models.CharField(max_length=24, choices=Scope.choices, db_index=True)
    content_sha256 = models.CharField(max_length=64, blank=True, db_index=True)
    period_label = models.CharField(max_length=80, blank=True)
    data_years = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.IMPORTED)
    source_row_count = models.PositiveIntegerField(default=0)
    imported_record_count = models.PositiveIntegerField(default=0)
    coverage = models.JSONField(default=dict, blank=True)
    state_aggregates = models.JSONField(default=dict, blank=True)
    issues = models.JSONField(default=list, blank=True)
    duplicate_of = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='duplicate_sources')
    imported_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['sector', 'relative_path']

    def __str__(self):
        return self.relative_path


class DatasetRecord(models.Model):
    """Source-faithful observation row with a flexible sector payload."""

    source_dataset = models.ForeignKey(SourceDataset, on_delete=models.CASCADE, related_name='records')
    source_row = models.PositiveIntegerField()
    source_sheet = models.CharField(max_length=100, blank=True)
    record_key = models.CharField(max_length=100, blank=True)
    record_type = models.CharField(max_length=64, default='row', db_index=True)
    source_district_name = models.CharField(max_length=160, null=True, blank=True, db_index=True)
    district = models.ForeignKey(District, null=True, blank=True, on_delete=models.PROTECT, related_name='dataset_records')
    observation_period = models.CharField(max_length=40, null=True, blank=True, db_index=True)
    raw_values = models.JSONField(default=dict, blank=True)
    values = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['source_dataset_id', 'source_sheet', 'source_row', 'record_key']
        constraints = [
            models.UniqueConstraint(
                fields=['source_dataset', 'source_sheet', 'source_row', 'record_key'],
                name='unique_dataset_source_row_key',
            ),
        ]
        indexes = [
            models.Index(fields=['district', 'source_dataset']),
            models.Index(fields=['source_dataset', 'observation_period']),
            models.Index(fields=['source_dataset', 'record_type']),
        ]

    def __str__(self):
        return f'{self.source_dataset.filename}:{self.source_sheet}:{self.source_row}'
