-- Round 2, step 1 of 2: a generic "selected" target (students OR groups, depending on the assignment type).
-- Kept in its own file because a new enum value cannot be used in the transaction that adds it.
-- (Requires PostgreSQL 12+.)
ALTER TYPE target_type ADD VALUE IF NOT EXISTS 'SELECTED';
