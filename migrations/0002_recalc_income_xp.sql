-- Income XP is stored on xp_events. Recalculate it as 1 XP per 100 ₽.
-- SQLite integer division truncates, which is floor for these positive amounts.
UPDATE xp_events
SET amount = (
  SELECT income.amount / 100
  FROM income
  WHERE income.id = xp_events.source_id
)
WHERE source_type = 'income'
  AND EXISTS (
    SELECT 1 FROM income WHERE income.id = xp_events.source_id
  );
