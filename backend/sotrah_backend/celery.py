import os
from celery import Celery

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'sotrah_backend.settings')

app = Celery('sotrah_backend')
app.config_from_object('django.conf:settings', namespace='CELERY')
app.autodiscover_tasks()
