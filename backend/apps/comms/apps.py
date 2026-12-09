from django.apps import AppConfig


class CommsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.comms'
    verbose_name = 'التواصل والبلاغات المجهولة والإشعارات'

    def ready(self):
        import apps.comms.signals  # noqa: F401
