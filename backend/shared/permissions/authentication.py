from importlib import import_module

from django.conf import settings
from django.contrib.auth import SESSION_KEY, get_user_model
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, SessionAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import SAFE_METHODS

TOKEN_KEYWORD = b"session"


class CsrfSessionAuthentication(SessionAuthentication):
    """Session authentication that also checks CSRF on anonymous unsafe requests.

    DRF only checks CSRF for logged-in users; login and registration need it too.
    """

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None and request.method not in SAFE_METHODS and not _from_the_app(request):
            self.enforce_csrf(request)
        return result


def _from_the_app(request) -> bool:
    """An anonymous request of the Android app (registration, say): it carries no session cookie,
    so there is nothing for a forged request to ride on, and the browser sets its Origin itself."""
    origin = request.META.get("HTTP_ORIGIN", "")
    return origin in getattr(settings, "MOBILE_APP_ORIGINS", ()) and settings.SESSION_COOKIE_NAME not in request.COOKIES


class CsrfSessionAuthenticationScheme(OpenApiAuthenticationExtension):
    """Documents the session cookie in the OpenAPI contract."""

    target_class = "shared.permissions.authentication.CsrfSessionAuthentication"
    name = "sessionAuth"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "cookie", "name": "sessionid"}


class SessionTokenAuthentication(BaseAuthentication):
    """The Android app's login: `Authorization: Session <key>`, where the key is the server-side session
    the mobile login opened (auth/mobile/login/).

    The app runs from its own origin (Capacitor), where the browser would not send the session cookie,
    so it sends the session key itself. It is the same session row as on the web: it expires, it is
    revoked by logout, a password change or a deactivation. No CSRF check: a header is never sent by
    another site on its own.
    """

    def authenticate(self, request):
        header = get_authorization_header(request).split()
        if not header or header[0].lower() != TOKEN_KEYWORD:
            return None
        if len(header) != 2:
            raise AuthenticationFailed("Invalid session token header.")
        store = import_module(settings.SESSION_ENGINE).SessionStore(session_key=header[1].decode())
        user_id = store.get(SESSION_KEY)
        if user_id is None:
            raise AuthenticationFailed("The session has ended. Please log in again.")
        user = get_user_model().objects.filter(pk=user_id).first()
        if user is None or not user.is_active:
            raise AuthenticationFailed("The account is deactivated.")
        request.mobile_session = store
        return user, store.session_key

    def authenticate_header(self, request):
        return "Session"


class SessionTokenAuthenticationScheme(OpenApiAuthenticationExtension):
    """Documents the app's session token in the OpenAPI contract."""

    target_class = "shared.permissions.authentication.SessionTokenAuthentication"
    name = "sessionToken"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "header", "name": "Authorization", "description": "Session <key>"}
