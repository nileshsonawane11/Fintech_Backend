-- V7: Remove static seed notifications so notifications only come from Kafka events
DELETE FROM notifications
WHERE notification_id IN ('NOT-778801', 'NOT-778802');
