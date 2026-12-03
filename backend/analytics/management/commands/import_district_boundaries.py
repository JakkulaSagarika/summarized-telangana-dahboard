from django.core.management.base import BaseCommand
from analytics.ingestion import process_boundaries


class Command(BaseCommand):
    help = 'Transform district shapefile geometry to WGS84 GeoJSON and persist the 33 current districts.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Report the boundary records without writing GeoJSON or database rows.')

    def handle(self, *args, **options):
        result = process_boundaries(dry_run=options['dry_run'])
        self.stdout.write(self.style.SUCCESS(str(result)))
