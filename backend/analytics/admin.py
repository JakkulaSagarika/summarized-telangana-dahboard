from django.contrib import admin
from .models import DatasetRecord, District, DistrictAlias, SourceDataset


@admin.register(District)
class DistrictAdmin(admin.ModelAdmin):
    list_display = ('name', 'slug')
    search_fields = ('name', 'slug')


@admin.register(DistrictAlias)
class DistrictAliasAdmin(admin.ModelAdmin):
    list_display = ('source_name', 'district', 'status', 'year_start', 'year_end')
    list_filter = ('status',)
    search_fields = ('source_name', 'normalized_name', 'district__name')


@admin.register(SourceDataset)
class SourceDatasetAdmin(admin.ModelAdmin):
    list_display = ('filename', 'sector', 'scope', 'period_label', 'status', 'source_row_count', 'imported_record_count')
    list_filter = ('sector', 'scope', 'status')
    search_fields = ('filename', 'relative_path')


@admin.register(DatasetRecord)
class DatasetRecordAdmin(admin.ModelAdmin):
    list_display = ('source_dataset', 'source_sheet', 'source_row', 'record_type', 'source_district_name', 'district')
    list_filter = ('record_type', 'source_dataset__sector', 'source_dataset__scope')
    search_fields = ('source_district_name', 'district__name', 'source_dataset__filename')
