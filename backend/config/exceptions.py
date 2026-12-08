"""Uniform JSON error envelope for every API failure."""

from __future__ import annotations

import logging
from typing import Any

from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from services.errors import StormhaulError

logger = logging.getLogger("stormhaul.api")


def _envelope(code: str, message: str, details: Any = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"error": {"code": code, "message": message}}
    if details not in (None, {}, []):
        payload["error"]["details"] = details
    return payload


def _first_message(detail: Any) -> str | None:
    if isinstance(detail, dict):
        for key, value in detail.items():
            message = _first_message(value)
            if message:
                return f"{key}: {message}" if not isinstance(value, (list, tuple)) else str(value[0])
    if isinstance(detail, (list, tuple)) and detail:
        return str(detail[0])
    if isinstance(detail, str):
        return detail
    return None


def api_exception_handler(exc: Exception, context: dict[str, Any]) -> Response:
    if isinstance(exc, StormhaulError):
        return Response(
            _envelope(exc.code, exc.message, exc.details),
            status=exc.status_code,
        )

    response = drf_exception_handler(exc, context)
    if response is not None:
        details = response.data
        code = "api_error"
        message = _first_message(details) or "Request failed."

        if isinstance(exc, ValidationError):
            code = "validation_error"
            message = "Request validation failed."
        elif isinstance(exc, APIException):
            code = getattr(exc, "default_code", "api_error")

        # Http404/405/429 can arrive through DRF's handler without an
        # APIException subclass, so map them by status as a fallback.
        if response.status_code == status.HTTP_404_NOT_FOUND:
            code = "not_found"
        elif response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED:
            code = "method_not_allowed"
        elif response.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            code = "rate_limited"
            message = "Too many requests. Please wait before trying again."

        response.data = _envelope(code, message, details)
        return response

    logger.exception("Unhandled API exception", exc_info=exc)
    return Response(
        _envelope(
            "internal_error",
            "The server could not complete this request. Try again shortly.",
        ),
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
