import re

from rest_framework import serializers

from .models import DatasetRecord


class DistrictListSerializer(serializers.Serializer):
    name = serializers.CharField()
    slug = serializers.CharField()
    has_geometry = serializers.BooleanField()
    coverage = serializers.ListField()
    sectors = serializers.ListField(child=serializers.CharField())


class DatasetRecordSerializer(serializers.ModelSerializer):
    sector = serializers.CharField(source='source_dataset.sector', read_only=True)
    source_file = serializers.CharField(source='source_dataset.relative_path', read_only=True)
    district = serializers.SerializerMethodField()
    period = serializers.SerializerMethodField()

    class Meta:
        model = DatasetRecord
        fields = (
            'sector', 'source_file', 'source_row', 'source_sheet', 'record_type',
            'period', 'source_district_name', 'district', 'raw_values', 'values',
        )

    def get_district(self, obj):
        return obj.district.name if obj.district_id else None

    def get_period(self, obj):
        if obj.observation_period:
            return obj.observation_period
        source = obj.source_dataset
        if source.period_label:
            return source.period_label
        april = re.search(r'April[_ -](20\d{2})', f'{source.period_label} {source.filename}', re.IGNORECASE)
        return f'April {april.group(1)}' if april else None


class SourceSummarySerializer(serializers.Serializer):
    source_file = serializers.CharField()
    period = serializers.CharField(allow_null=True, required=False)
    years = serializers.ListField(child=serializers.CharField(), required=False)
    source_rows = serializers.IntegerField()
    imported_records = serializers.IntegerField()
    mapped_districts = serializers.IntegerField()
    mapped_records = serializers.IntegerField()
    unresolved_source_district_records = serializers.IntegerField()
    unresolved_labels = serializers.DictField(required=False)
    aggregates = serializers.DictField(required=False)
    issues = serializers.ListField(required=False)
    year_filter_status = serializers.CharField(required=False)


class AdministrativeUnitSerializer(serializers.Serializer):
    name = serializers.CharField()
    district = serializers.CharField(allow_null=True)
    district_slug = serializers.CharField(allow_null=True)
    source_district = serializers.CharField(allow_null=True)
    entity_type = serializers.CharField()
    source_file = serializers.CharField()
    reporting_period = serializers.CharField(allow_null=True)


class AdministrativeSummarySerializer(serializers.Serializer):
    entity_type = serializers.CharField()
    count = serializers.IntegerField()
    count_basis = serializers.CharField()
    source_file = serializers.CharField()
    reporting_period = serializers.CharField(allow_null=True)
    districts_covered = serializers.IntegerField()
    completeness = serializers.CharField()


class SectorCatalogSerializer(serializers.Serializer):
    key = serializers.CharField()
    dataset_sector = serializers.CharField()
    status = serializers.CharField()
    source_count = serializers.IntegerField()
    available_years = serializers.ListField(child=serializers.CharField())
    retrieval = serializers.DictField()
