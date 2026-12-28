from pathlib import PurePath

from django.conf import settings
from django.contrib.auth import login, logout, update_session_auth_hash
from django.http import FileResponse
from django.middleware.csrf import get_token
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.views import APIView

from apps.accounts.selectors import USER_COLUMNS, filter_users, users_visible_to
from apps.accounts.services import AuthService, IdentityDocumentService, ProfilePhotoService, UserService
from shared.exceptions import ResourceNotFound
from shared.filters import filter_and_paginate
from shared.responses import envelope, success_response
from shared.utils import client_ip

from .permissions import CanManageUsers, CanRegister, CanTransferUsers
from .serializers import (
    ChangePasswordSerializer,
    CurrentUserSerializer,
    IdentityImageSerializer,
    LoginSerializer,
    PhotoSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    ResetPasswordSerializer,
    StaffCreateSerializer,
    StaffUpdateSerializer,
    TransferSerializer,
    UserDetailSerializer,
    UserListQuerySerializer,
    UserSerializer,
    UserStatusSerializer,
)

SESSION_BACKEND = "django.contrib.auth.backends.ModelBackend"
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}


def _current_user_data(request, user):
    return {"user": CurrentUserSerializer(user, context={"request": request}).data}


# ---------------------------------------------------------------------- authentication and own account
class CsrfTokenView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["auth"],
        summary="Get a CSRF token (also set as the csrftoken cookie)",
        responses={200: envelope("CsrfResponse", {"csrf_token": serializers.CharField()})},
    )
    def get(self, request):
        return success_response(data={"csrf_token": get_token(request)}, message="CSRF token")


class RegisterView(APIView):
    permission_classes = [CanRegister]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["auth"],
        summary="UC-01 Register a citizen account (multipart, does not log in)",
        request=RegisterSerializer,
        responses={201: envelope("RegisterResponse", {"user": UserSerializer()})},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        data.pop("password_confirmation")
        user = AuthService.register_citizen(**data, ip=client_ip(request))
        return success_response(
            data={"user": UserSerializer(user).data}, message="Registered", status_code=status.HTTP_201_CREATED
        )


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["auth"],
        summary="UC-02 Log in and open a session (the CSRF token rotates: read it again)",
        request=LoginSerializer,
        responses={200: envelope("LoginResponse", {"user": CurrentUserSerializer()})},
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = AuthService.login(**serializer.validated_data, ip=client_ip(request))
        login(request, user, backend=SESSION_BACKEND)
        return success_response(data=_current_user_data(request, user), message="Logged in")


class MobileLoginView(APIView):
    """The Android app's login: the same checks as UC-02 (lockout, deactivated account), and the
    session key comes back as the app's token (sent as `Authorization: Session <token>`)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(
        tags=["auth"],
        operation_id="auth_mobile_login",
        summary="UC-02 from the Android app: log in and get a session token (no cookies, no CSRF)",
        request=LoginSerializer,
        responses={
            200: envelope("MobileLoginResponse", {"token": serializers.CharField(), "user": CurrentUserSerializer()})
        },
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = AuthService.login(**serializer.validated_data, ip=client_ip(request))
        login(request, user, backend=SESSION_BACKEND)
        request.session.set_expiry(settings.MOBILE_SESSION_DAYS * 24 * 60 * 60)
        request.session.save()
        return success_response(
            data={"token": request.session.session_key, **_current_user_data(request, user)}, message="Logged in"
        )


class MobileLogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["auth"],
        operation_id="auth_mobile_logout",
        summary="UC-06 from the Android app: end the session of the token",
        request=None,
        responses={200: envelope("MobileLogoutResponse")},
    )
    def post(self, request):
        AuthService.record_logout(user=request.user, ip=client_ip(request))
        session = getattr(request, "mobile_session", None)
        if session is not None:
            session.delete()
        else:
            logout(request)
        return success_response(message="Logged out")


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["auth"],
        summary="UC-06 Log out and invalidate the session",
        request=None,
        responses={200: envelope("LogoutResponse")},
    )
    def post(self, request):
        AuthService.record_logout(user=request.user, ip=client_ip(request))
        logout(request)
        return success_response(message="Logged out")


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["auth"],
        summary="Current user: role, department and capabilities",
        responses={200: envelope("MeResponse", {"user": CurrentUserSerializer()})},
    )
    def get(self, request):
        return success_response(data=_current_user_data(request, request.user), message="Current user")

    @extend_schema(
        tags=["auth"],
        summary="UC-08 Edit own profile (email and phone only)",
        request=ProfileUpdateSerializer,
        responses={200: envelope("ProfileUpdateResponse", {"user": CurrentUserSerializer()})},
    )
    def patch(self, request):
        serializer = ProfileUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = AuthService.update_profile(
            user=request.user, submitted_fields=request.data.keys(), **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data=_current_user_data(request, user), message="Profile updated")


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["auth"],
        summary="UC-07 Change own password (other sessions end)",
        request=ChangePasswordSerializer,
        responses={200: envelope("ChangePasswordResponse")},
    )
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = AuthService.change_password(
            user=request.user,
            current_password=serializer.validated_data["current_password"],
            new_password=serializer.validated_data["new_password"],
            current_session_key=request.session.session_key,
            ip=client_ip(request),
        )
        update_session_auth_hash(request, user)  # keeps the current session valid
        return success_response(message="Password changed")


# ---------------------------------------------------------------------- account management
class UserListCreateView(APIView):
    permission_classes = [CanManageUsers]

    @extend_schema(
        tags=["users"],
        operation_id="users_list",
        summary="UC-18 Browse users within the manager's scope",
        parameters=[UserListQuerySerializer, *USER_COLUMNS.openapi_parameters()],
        responses={200: envelope("UserListResponse", {"users": UserSerializer(many=True)}, paginated=True)},
    )
    def get(self, request):
        query = UserListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        queryset = filter_users(users_visible_to(request.user), **query.validated_data)
        users, meta = filter_and_paginate(request, queryset, USER_COLUMNS)
        return success_response(data={"users": UserSerializer(users, many=True).data}, message="Users list", meta=meta)

    @extend_schema(
        tags=["users"],
        summary="UC-04 / UC-05 Create a Department Manager or Employee account",
        request=StaffCreateSerializer,
        responses={201: envelope("StaffCreateResponse", {"user": UserSerializer()})},
    )
    def post(self, request):
        serializer = StaffCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = UserService.create_staff_account(actor=request.user, **serializer.validated_data, ip=client_ip(request))
        return success_response(
            data={"user": UserSerializer(user).data}, message="Account created", status_code=status.HTTP_201_CREATED
        )


class UserDetailView(APIView):
    permission_classes = [CanManageUsers]

    @extend_schema(
        tags=["users"],
        summary="Account details within the manager's scope",
        responses={200: envelope("UserDetailResponse", {"user": UserDetailSerializer()})},
    )
    def get(self, request, user_id: int):
        user = UserService.get_managed_user(actor=request.user, user_id=user_id)
        return success_response(data={"user": UserDetailSerializer(user).data}, message="User detail")

    @extend_schema(
        tags=["users"],
        summary="UC-15 Edit an employee's or manager's data",
        request=StaffUpdateSerializer,
        responses={200: envelope("UserUpdateResponse", {"user": UserDetailSerializer()})},
    )
    def patch(self, request, user_id: int):
        serializer = StaffUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = UserService.update_staff_account(
            actor=request.user,
            user_id=user_id,
            submitted_fields=request.data.keys(),
            **serializer.validated_data,
            ip=client_ip(request),
        )
        return success_response(data={"user": UserDetailSerializer(user).data}, message="User updated")


class ResetPasswordView(APIView):
    permission_classes = [CanManageUsers]

    @extend_schema(
        tags=["users"],
        summary="UC-03 Reset a user's password (ends their sessions, removes the lock)",
        request=ResetPasswordSerializer,
        responses={200: envelope("ResetPasswordResponse")},
    )
    def post(self, request, user_id: int):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        UserService.reset_password(
            actor=request.user,
            user_id=user_id,
            new_password=serializer.validated_data["new_password"],
            ip=client_ip(request),
        )
        return success_response(message="Password reset")


class UserStatusView(APIView):
    permission_classes = [CanManageUsers]

    @extend_schema(
        tags=["users"],
        summary="UC-16 Deactivate (reason required) or reactivate an account",
        request=UserStatusSerializer,
        responses={200: envelope("UserStatusResponse", {"user": UserDetailSerializer()})},
    )
    def patch(self, request, user_id: int):
        serializer = UserStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = UserService.set_status(
            actor=request.user, user_id=user_id, **serializer.validated_data, ip=client_ip(request)
        )
        return success_response(data={"user": UserDetailSerializer(user).data}, message="User status updated")


class UserTransferView(APIView):
    permission_classes = [CanTransferUsers]

    @extend_schema(
        tags=["users"],
        summary="UC-17 Transfer an employee or manager to another department",
        request=TransferSerializer,
        responses={200: envelope("UserTransferResponse", {"user": UserDetailSerializer()})},
    )
    def post(self, request, user_id: int):
        serializer = TransferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = UserService.transfer(
            actor=request.user,
            user_id=user_id,
            department_id=serializer.validated_data["department_id"],
            ip=client_ip(request),
        )
        return success_response(data={"user": UserDetailSerializer(user).data}, message="User transferred")


class IdentityDocumentView(APIView):
    """Returns the image itself (not the JSON envelope)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["users"],
        summary="Download one side of a citizen's ID card (the citizen or the System Administrator)",
        responses={(200, "image/*"): OpenApiResponse(OpenApiTypes.BINARY)},
    )
    def get(self, request, user_id: int, side: str):
        if side.upper() not in {"FRONT", "BACK"}:
            raise ResourceNotFound("Document not found.")
        document = IdentityDocumentService.get_document(
            actor=request.user, user_id=user_id, side=side.upper(), ip=client_ip(request)
        )
        extension = PurePath(document.file_path.name).suffix.lower()
        response = FileResponse(
            document.file_path.open("rb"),
            content_type=IMAGE_TYPES.get(extension, "application/octet-stream"),
            filename=f"id-card-{side.lower()}{extension}",
        )
        response["Cache-Control"] = "private, no-store"
        return response


def _image_response(file_field, name):
    extension = PurePath(file_field.name).suffix.lower()
    response = FileResponse(
        file_field.open("rb"),
        content_type=IMAGE_TYPES.get(extension, "application/octet-stream"),
        filename=f"{name}{extension}",
    )
    response["Cache-Control"] = "private, no-store"
    return response


PHOTO_RESPONSE = {(200, "image/*"): OpenApiResponse(OpenApiTypes.BINARY)}
PHOTO_REQUEST = {"multipart/form-data": PhotoSerializer}


class _PhotoView(APIView):
    """The optional photo of an employee or a department manager: the owner, or the manager who
    manages the account, sets, changes or removes it; it is downloaded with the session."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def _user_id(self, request, user_id):
        return request.user.id if user_id is None else user_id

    def _get(self, request, user_id=None):
        target = ProfilePhotoService.target_for_view(actor=request.user, user_id=self._user_id(request, user_id))
        return _image_response(target.photo, f"photo-{target.id}")

    def _put(self, request, user_id=None):
        serializer = PhotoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = ProfilePhotoService.target_for_change(actor=request.user, user_id=user_id, ip=client_ip(request))
        ProfilePhotoService.set_photo(
            actor=request.user, target=target, file=serializer.validated_data["photo"], ip=client_ip(request)
        )
        return success_response(data={"has_photo": True}, message="Photo saved")

    def _delete(self, request, user_id=None):
        target = ProfilePhotoService.target_for_change(actor=request.user, user_id=user_id, ip=client_ip(request))
        ProfilePhotoService.remove_photo(actor=request.user, target=target, ip=client_ip(request))
        return success_response(data={"has_photo": False}, message="Photo removed")


PHOTO_SAVED = envelope("PhotoResponse", {"has_photo": serializers.BooleanField()})


class MyPhotoView(_PhotoView):
    @extend_schema(
        tags=["profile"], summary="Download my photo (employees and department managers)", responses=PHOTO_RESPONSE
    )
    def get(self, request):
        return self._get(request)

    @extend_schema(
        tags=["profile"],
        summary="Set or change my photo (optional)",
        request=PHOTO_REQUEST,
        responses={200: PHOTO_SAVED},
    )
    def put(self, request):
        return self._put(request)

    @extend_schema(tags=["profile"], summary="Remove my photo", responses={200: PHOTO_SAVED})
    def delete(self, request):
        return self._delete(request)


class UserPhotoView(_PhotoView):
    @extend_schema(tags=["users"], summary="Download the photo of an account in my scope", responses=PHOTO_RESPONSE)
    def get(self, request, user_id: int):
        return self._get(request, user_id)

    @extend_schema(
        tags=["users"],
        summary="Set or change the photo of an employee (DM) or a staff account (SA)",
        request=PHOTO_REQUEST,
        responses={200: PHOTO_SAVED},
    )
    def put(self, request, user_id: int):
        return self._put(request, user_id)

    @extend_schema(tags=["users"], summary="Remove the photo of an account I manage", responses={200: PHOTO_SAVED})
    def delete(self, request, user_id: int):
        return self._delete(request, user_id)


class MyIdentityDocumentView(APIView):
    """The citizen replaces one side of their own ID card image (no review, FR-VER-01)."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["profile"],
        summary="Replace one side of my ID card image (citizens)",
        request={"multipart/form-data": IdentityImageSerializer},
        responses={200: envelope("IdentityImageResponse")},
    )
    def put(self, request, side: str):
        if side.upper() not in {"FRONT", "BACK"}:
            raise ResourceNotFound("Document not found.")
        serializer = IdentityImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ProfilePhotoService.replace_identity_document(
            citizen=request.user, side=side.upper(), file=serializer.validated_data["image"], ip=client_ip(request)
        )
        return success_response(message="ID card image replaced")
