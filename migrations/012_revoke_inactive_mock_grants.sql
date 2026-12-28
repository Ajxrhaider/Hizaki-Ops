-- Inactive prototype users must not silently regain synthetic mailbox access.
DELETE FROM mock_mail_read_grants
WHERE NOT EXISTS (SELECT 1 FROM users WHERE users.id=mock_mail_read_grants.user_id AND users.org_id=mock_mail_read_grants.org_id AND users.is_active=1 AND users.access_role='viewer');
