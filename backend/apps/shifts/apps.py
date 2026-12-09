from django.apps import AppConfig


class ShiftsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.shifts'
    verbose_name = 'إدارة الورديات والانتقال المؤقت'

    def ready(self):
        import apps.shifts.signals  # noqa: F401
