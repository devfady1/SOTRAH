from datetime import timedelta

CELERY_BEAT_BE2 = {
    'monitor-gateways-and-batteries-every-3m': {
        'task': 'apps.iot_safety.tasks.monitor_gateways_and_batteries',
        'schedule': timedelta(minutes=3),
    },
}
