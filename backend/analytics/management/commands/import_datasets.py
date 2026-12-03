from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from analytics.ingestion import RAW_ROOT, import_source_file, process_boundaries
from analytics.models import DistrictAlias


class Command(BaseCommand):
    help = 'Import the reviewed source files without modifying anything under data/raw/.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Parse and count records without writing to the database or creating GeoJSON.')
        parser.add_argument('--only', help='Import only files whose repository-relative path contains this text.')
        parser.add_argument('--limit', type=int, help='Import at most this many source records per file (for local smoke checks).')
        parser.add_argument('--skip-boundaries', action='store_true', help='Do not process the district boundary shapefile.')

    def handle(self, *args, **options):
        if options['limit'] is not None and options['limit'] < 1:
            raise CommandError('--limit must be a positive integer.')
        if not RAW_ROOT.exists():
            raise CommandError(f'Source directory does not exist: {RAW_ROOT}')

        if not options['skip_boundaries']:
            boundary_result = process_boundaries(dry_run=options['dry_run'])
            self.stdout.write(self.style.SUCCESS(
                f"BOUNDARY {boundary_result['status']}: {boundary_result.get('features', 0)} district features"
                + (f" -> {boundary_result['output_geojson']}" if boundary_result.get('output_geojson') else '')
            ))

        if options['dry_run']:
            aliases = {}
        else:
            aliases = {
                alias.normalized_name: (alias.source_name, alias.district)
                for alias in DistrictAlias.objects.filter(
                    status=DistrictAlias.Status.APPROVED,
                    year_start__isnull=True,
                    year_end__isnull=True,
                ).select_related('district')
            }

        files = sorted(path for path in RAW_ROOT.rglob('*') if path.is_file() and path.suffix.lower() in {'.csv', '.xlsx'})
        if options['only']:
            files = [path for path in files if options['only'].casefold() in path.relative_to(RAW_ROOT.parent.parent).as_posix().casefold()]
        if not files:
            raise CommandError('No matching CSV or XLSX sources were found.')

        total_source = 0
        total_imported = 0
        for path in files:
            result = import_source_file(
                path,
                aliases,
                dry_run=options['dry_run'],
                row_limit=options['limit'],
            )
            total_source += result.get('source_rows', 0)
            total_imported += result.get('imported_records', 0)
            details = f"{result['file']}: status={result['status']}, source_rows={result.get('source_rows', 0)}, imported_records={result.get('imported_records', 0)}"
            if result.get('mapped_districts') is not None:
                details += f", mapped_districts={result['mapped_districts']}, unresolved_labels={result['unmapped_labels']}"
            if result.get('duplicate_of'):
                details += f", duplicate_of={result['duplicate_of']}"
            if result.get('reason'):
                details += f", reason={result['reason']}"
            if result.get('years'):
                details += f", years={','.join(result['years'])}"
            self.stdout.write(details)
        self.stdout.write(self.style.SUCCESS(
            f"Completed {'dry run' if options['dry_run'] else 'import'}: {total_source} source rows, {total_imported} imported records."
        ))
