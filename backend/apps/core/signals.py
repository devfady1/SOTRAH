from django.dispatch import Signal

# يطلقها BE-2 عند الاعتماد النهائي لطلب موظف (سلفة / تبديل شيفت / إجازة)
employee_request_approved = Signal()

# يطلقها BE-1 عند رصد تأخير أو غياب لإرسال إشعار عبر BE-2
attendance_violation_detected = Signal()

# يطلقها BE-2 عند تسجيل بلاغ طوارئ SOS أو تجاوز مؤشر حيوي
safety_alert_created = Signal()
