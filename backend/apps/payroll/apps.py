from django.apps import AppConfig


class PayrollConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.payroll'
    verbose_name = 'محرك الخصومات والرواتب والإغلاق الشهري'

    def ready(self):
        import apps.payroll.signals  # noqa: F401
