-- C3.2: daily sync of every connected CRM. The dispatcher lists connections (ids, organizations)
-- without a tenant context; the sync itself runs inside the organization.
CREATE POLICY crm_connections_scheduler_read ON crm_connections FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
