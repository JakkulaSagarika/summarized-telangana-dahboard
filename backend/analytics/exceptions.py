from rest_framework.exceptions import ValidationError
from rest_framework.views import exception_handler as drf_exception_handler


def _plain(value):
    if isinstance(value, dict):
        return {str(key): _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    if isinstance(value, str):
        return str(value)
    return value


def api_exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    payload = response.data
    if isinstance(payload, dict) and 'detail' in payload:
        message = str(payload['detail'])
        code = str(payload.get('code') or getattr(exc, 'default_code', 'api_error'))
        error = {'code': code, 'message': message}
    elif isinstance(exc, ValidationError):
        error = {'code': 'validation_error', 'message': 'Request parameters are invalid.', 'fields': payload}
    else:
        error = {'code': str(getattr(exc, 'default_code', 'api_error')), 'message': 'The request could not be completed.', 'fields': payload}
    response.data = {'error': _plain(error)}
    return response
