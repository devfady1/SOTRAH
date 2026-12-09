from celery.schedules import crontab

CELERY_BEAT_BE1 = {
    'detect-late-and-absent-workers-every-15m': {
        'task': 'apps.attendance.tasks.detect_late_and_absent_workers',
        'schedule': crontab(minute='*/15'),
    },
}
