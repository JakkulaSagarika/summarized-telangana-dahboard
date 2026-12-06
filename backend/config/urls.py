from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from django.views.defaults import page_not_found, server_error

urlpatterns = [path('admin/', admin.site.urls), path('api/', include('analytics.urls'))]


def handler404(request, exception):
    if request.path.startswith('/api/'):
        return JsonResponse({'error': {'code': 'not_found', 'message': 'API endpoint not found.'}}, status=404)
    return page_not_found(request, exception)


def handler500(request):
    if request.path.startswith('/api/'):
        return JsonResponse({'error': {'code': 'internal_server_error', 'message': 'An unexpected server error occurred.'}}, status=500)
    return server_error(request)
