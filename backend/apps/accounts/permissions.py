from rest_framework import permissions
from apps.accounts.models import User


# خريطة التوافق العكسي للأدوار القديمة مع الأدوار السبعة الموحدة داخل المنشأة
ROLE_ALIASES = {
    User.Role.COMPANY_ADMIN: User.Role.FACTORY_OWNER,
    User.Role.SAFETY_OFFICER: User.Role.SAFETY_MEDICAL,
    User.Role.MEDICAL_STAFF: User.Role.SAFETY_MEDICAL,
    User.Role.FIELD_SUPERVISOR: User.Role.SUPERVISOR,
}

TENANT_CANONICAL_ROLES = {
    User.Role.FACTORY_OWNER,
    User.Role.MANAGER,
    User.Role.HR_MANAGER,
    User.Role.SAFETY_MEDICAL,
    User.Role.SUPERVISOR,
    User.Role.SENIOR,
    User.Role.WORKER,
}


def normalize_role(role: str) -> str:
    """يحوّل الدور الوظيفي (بما في ذلك الأدوار القديمة) إلى الدور الموحد القياسي."""
    return ROLE_ALIASES.get(role, role)


def is_tenant_member(user) -> bool:
    """يتحقق من أن المستخدم نشط ويتبع منشأة محددة وليس مالك المنصة العامة."""
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and getattr(user, 'organization_id', None) is not None
        and user.role != User.Role.SUPER_ADMIN
    )


def user_has_canonical_role(user, allowed_roles) -> bool:
    """يفحص ما إذا كان للمستخدم داخل منشأته أحد الأدوار الموحدة المسموح بها."""
    if not is_tenant_member(user):
        return False
    return normalize_role(user.role) in allowed_roles


class IsSuperAdmin(permissions.BasePermission):
    """
    يسمح بالوصول لمالك النظام العام (Super Admin) فقط لإدارة المنصة السحابية بالكامل.
    """
    message = "هذه الصلاحية مخصصة لمالك النظام العام (Super Admin) فقط."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_active
            and request.user.role == User.Role.SUPER_ADMIN
        )


class IsCompanyAdmin(permissions.BasePermission):
    """
    يسمح بالوصول لمديري الشركات والمسؤولين الإداريين (مع دعم FACTORY_OWNER).
    """
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated and request.user.is_active):
            return False
        if request.user.role == User.Role.SUPER_ADMIN:
            return True
        return normalize_role(request.user.role) == User.Role.FACTORY_OWNER


class IsSafetyOfficer(permissions.BasePermission):
    """
    يسمح بالوصول لمسؤولي السلامة والصحة المهنية (HSE / SAFETY_MEDICAL).
    """
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated and request.user.is_active):
            return False
        if request.user.role == User.Role.SUPER_ADMIN:
            return True
        return normalize_role(request.user.role) in {
            User.Role.SAFETY_MEDICAL,
            User.Role.FACTORY_OWNER,
        }


class IsMedicalStaff(permissions.BasePermission):
    """
    يسمح بالوصول للأطباء والمسعفين المهنيين (SAFETY_MEDICAL).
    """
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated and request.user.is_active):
            return False
        if request.user.role == User.Role.SUPER_ADMIN:
            return True
        return normalize_role(request.user.role) == User.Role.SAFETY_MEDICAL


class IsHRManager(permissions.BasePermission):
    """
    يسمح بالوصول لمديري الموارد البشرية وإدارة الورديات.
    """
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated and request.user.is_active):
            return False
        if request.user.role == User.Role.SUPER_ADMIN:
            return True
        return normalize_role(request.user.role) in {
            User.Role.HR_MANAGER,
            User.Role.FACTORY_OWNER,
        }


# ---------------------------------------------------------------------------
# صلاحيات المنشأة الموحدة (Multi-Tenant RBAC Permissions for BE-1 & BE-2)
# ---------------------------------------------------------------------------

class IsTenantUser(permissions.BasePermission):
    """يسمح لأي مستخدم نشط ينتمي لمنشأة (ويمنع SUPER_ADMIN من مسارات المنشأة)."""
    message = "هذا المسار مخصص لمستخدمي المنشآت المسجلين فقط."

    def has_permission(self, request, view):
        return is_tenant_member(request.user)


class HasTenantRoles(permissions.BasePermission):
    """فحص عام لعضوية المنشأة + امتلاك أحد الأدوار الموحدة المحددة في view.allowed_roles."""
    allowed_roles = ()
    message = "ليست لديك الصلاحية الوظيفية اللازمة لتنفيذ هذا الإجراء."

    def has_permission(self, request, view):
        roles = getattr(view, 'allowed_roles', self.allowed_roles)
        if not roles:
            return is_tenant_member(request.user)
        return user_has_canonical_role(request.user, set(roles))


def tenant_role_permission(*allowed_canonical_roles):
    """مصنع سريع لتوليد كلاس صلاحية DRF لمجموعة أدوار منشأة موحدة."""
    role_set = frozenset(allowed_canonical_roles)

    class _RolePermission(permissions.BasePermission):
        message = "ليست لديك الصلاحية الوظيفية اللازمة لتنفيذ هذا الإجراء."

        def has_permission(self, request, view):
            return user_has_canonical_role(request.user, role_set)

    _RolePermission.__name__ = f"TenantRoles_{'_'.join(sorted(role_set))}"
    return _RolePermission


class IsFactoryOwner(permissions.BasePermission):
    message = "هذه الصلاحية مخصصة لمالك المنشأة (FACTORY_OWNER) فقط."

    def has_permission(self, request, view):
        return user_has_canonical_role(request.user, {User.Role.FACTORY_OWNER})


class IsFactoryOwnerOrManager(permissions.BasePermission):
    message = "هذه الصلاحية مخصصة لمالك المنشأة أو المدير العام فقط."

    def has_permission(self, request, view):
        return user_has_canonical_role(request.user, {User.Role.FACTORY_OWNER, User.Role.MANAGER})


class IsManagementOrHR(permissions.BasePermission):
    message = "هذه الصلاحية مخصصة للإدارة العليا والموارد البشرية فقط."

    def has_permission(self, request, view):
        return user_has_canonical_role(
            request.user,
            {User.Role.FACTORY_OWNER, User.Role.MANAGER, User.Role.HR_MANAGER},
        )


class IsSafetyOrMedical(permissions.BasePermission):
    message = "هذه الصلاحية مخصصة لمسؤول السلامة والطب المهني أو مالك المنشأة فقط."

    def has_permission(self, request, view):
        return user_has_canonical_role(
            request.user,
            {User.Role.FACTORY_OWNER, User.Role.SAFETY_MEDICAL},
        )


class IsSupervisorOrAbove(permissions.BasePermission):
    message = "هذه الصلاحية متاحة للمشرفين والإدارة فقط."

    def has_permission(self, request, view):
        return user_has_canonical_role(
            request.user,
            {
                User.Role.FACTORY_OWNER,
                User.Role.MANAGER,
                User.Role.HR_MANAGER,
                User.Role.SAFETY_MEDICAL,
                User.Role.SUPERVISOR,
            },
        )
