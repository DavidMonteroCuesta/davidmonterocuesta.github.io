import os
from pathlib import Path
from sqlalchemy import create_engine, event
import json
from .seed import CATALOG

DATA = Path(os.environ.get('FORGE_DATA', 'data')).resolve()
DATA.mkdir(parents=True, exist_ok=True)
DB = DATA / 'forge.db'
engine = create_engine(f'sqlite:///{DB}', connect_args={'timeout': 15})

@event.listens_for(engine, 'connect')
def configure(connection, _):
    connection.execute('PRAGMA foreign_keys=ON')
    connection.execute('PRAGMA journal_mode=WAL')
    connection.execute('PRAGMA busy_timeout=15000')

# Versioned schema upgrades run transactionally before serving traffic.
MIGRATIONS = [
    [
        """CREATE TABLE users (id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, password TEXT NOT NULL)""",
        """CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL)""",
        """CREATE TABLE attempts (client TEXT PRIMARY KEY, count INTEGER NOT NULL, since INTEGER NOT NULL)""",
        """CREATE TABLE records (owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)),
            revision INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(owner, kind, id))""",
        """CREATE INDEX records_updated ON records(owner, kind, updated DESC)""",
        """CREATE TABLE photos (id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
             date TEXT NOT NULL, category TEXT NOT NULL)""",
        """CREATE INDEX photos_date ON photos(owner,date DESC)""",
    ],
    [
        """CREATE UNIQUE INDEX one_active_workout ON records(owner)
        WHERE kind='workout' AND json_extract(body,'$.ended') IS NULL""",
    ],
    [
        """CREATE TABLE exercise_catalog (id TEXT PRIMARY KEY, detail TEXT NOT NULL CHECK(json_valid(detail)))""",
    ],
    [
        """CREATE TABLE users_v2 (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0 CHECK(admin IN (0,1)),
            joined TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        "INSERT INTO users_v2(id,username,password,admin) SELECT id,username,password,1 FROM users",
        "DROP TABLE users",
        "ALTER TABLE users_v2 RENAME TO users",
        """CREATE TABLE invitations (token TEXT PRIMARY KEY, created INTEGER NOT NULL,
            expires INTEGER NOT NULL, maximum INTEGER NOT NULL, uses INTEGER NOT NULL DEFAULT 0,
            revoked INTEGER NOT NULL DEFAULT 0)""",
        """CREATE TABLE friendships (sender INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            recipient INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, accepted INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(sender,recipient), CHECK(sender<>recipient))""",
        "CREATE INDEX friendships_recipient ON friendships(recipient)",
        """CREATE TABLE blocks (owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            blocked INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(owner,blocked))""",
        """CREATE TABLE profiles (owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            body TEXT NOT NULL CHECK(json_valid(body)))""",
        """CREATE TABLE clubs (id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(id),
            name TEXT NOT NULL, description TEXT NOT NULL, icon TEXT NOT NULL)""",
        """CREATE TABLE club_members (club INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
            member INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(club,member))""",
        "CREATE INDEX clubs_member ON club_members(member,accepted)",
        """CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL
            REFERENCES users(id) ON DELETE CASCADE, actor INTEGER REFERENCES users(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, message TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0,
            created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        "CREATE INDEX notifications_owner ON notifications(owner,id DESC)",
        """CREATE TABLE cheers (fan INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, owner INTEGER NOT NULL
            REFERENCES users(id) ON DELETE CASCADE, workout TEXT NOT NULL, PRIMARY KEY(fan,owner,workout))""",
        """CREATE TABLE social_events (owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            event TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(owner,event))""",
    ],
    [
        """CREATE TABLE operations (owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            operation TEXT NOT NULL, kind TEXT NOT NULL, record TEXT NOT NULL, hash TEXT NOT NULL,
            revision INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(owner,operation))""",
        "CREATE INDEX operations_age ON operations(owner,created)",
    ],
]

def migrate(target_engine=None):
    with (target_engine or engine).connect() as conn:
        # SQLite requires this pragma outside the transaction for a referenced-table rebuild.
        conn.exec_driver_sql('PRAGMA foreign_keys=OFF')
        conn.commit()
        try:
            with conn.begin():
                conn.exec_driver_sql('BEGIN IMMEDIATE')
                version = conn.exec_driver_sql('PRAGMA user_version').scalar()
                if version > len(MIGRATIONS):
                    raise RuntimeError('La base requiere una versión más reciente de FORGE')
                for index, statements in enumerate(MIGRATIONS[version:], version + 1):
                    for statement in statements:
                        conn.exec_driver_sql(statement)
                    conn.exec_driver_sql(f'PRAGMA user_version={index}')
                conn.exec_driver_sql(
                    'INSERT OR IGNORE INTO exercise_catalog(id,detail) VALUES(?,?)',
                    [(item['id'],json.dumps(item,ensure_ascii=False)) for item in CATALOG],
                )
                if conn.exec_driver_sql('PRAGMA foreign_key_check').first():
                    raise RuntimeError('La migración incumple la integridad referencial')
        finally:
            conn.exec_driver_sql('PRAGMA foreign_keys=ON')
            conn.commit()
