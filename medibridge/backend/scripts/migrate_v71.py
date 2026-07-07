"""Migration: v7.0 → v7.1 (SRS v6.1 alignment). Preserves all existing data.

Adds:
- ai_conversation_logs.response_time_ms, ai_conversation_logs.tokens_used (§5.4)
- session_tokens.last_used (§5.3 inactivity timeout)

Usage:  python scripts/migrate_v71.py [path/to/medibridge.db]
Safe to run twice — skips columns that already exist.
"""
import sqlite3
import sys

db_path = sys.argv[1] if len(sys.argv) > 1 else "medibridge.db"
con = sqlite3.connect(db_path)
cur = con.cursor()


def has_column(table: str, column: str) -> bool:
    return any(row[1] == column for row in cur.execute(f"PRAGMA table_info({table})"))


MIGRATIONS = [
    ("ai_conversation_logs", "response_time_ms", "INTEGER DEFAULT 0"),
    ("ai_conversation_logs", "tokens_used", "INTEGER DEFAULT 0"),
    ("session_tokens", "last_used", "DATETIME"),
]

for table, column, decl in MIGRATIONS:
    if has_column(table, column):
        print(f"skip  {table}.{column} (exists)")
    else:
        cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {decl}")
        print(f"added {table}.{column}")

cur.execute("UPDATE session_tokens SET last_used = created_at WHERE last_used IS NULL")
con.commit()
con.close()
print("migration complete —", db_path)
