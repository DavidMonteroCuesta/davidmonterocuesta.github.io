"""Offline administrator backup and restore, available from the server CLI only."""
import argparse
from contextlib import closing
from pathlib import Path
import re
import sqlite3
import tempfile
import zipfile

from .db import DATA, DB

def snapshot(destination):
    with tempfile.TemporaryDirectory() as work:
        copy_path=Path(work)/'forge.db'
        with closing(sqlite3.connect(f'{DB.as_uri()}?mode=ro',uri=True)) as live, closing(sqlite3.connect(copy_path)) as copy:
            live.backup(copy)
            copy.execute('PRAGMA journal_mode=DELETE')
            copy.execute('DELETE FROM sessions')
            copy.execute('DELETE FROM attempts')
            copy.commit()
            if copy.execute('PRAGMA integrity_check').fetchone()!=('ok',):
                raise ValueError('SQLite no supera la comprobación de integridad')
            photos=copy.execute('SELECT id FROM photos').fetchall()
        temporary=destination.with_suffix('.partial')
        try:
            with zipfile.ZipFile(temporary,'x',zipfile.ZIP_DEFLATED) as archive:
                archive.write(copy_path,'forge.db')
                for (identifier,) in photos:
                    for suffix in ('.jpg','-thumb.jpg'):
                        name=f'photos/{identifier}{suffix}'
                        archive.write(DATA/name,name)
            temporary.replace(destination)
        except Exception:
            temporary.unlink(missing_ok=True)
            raise

def import_snapshot(source):
    if DB.exists() or any((DATA/'photos').glob('*')):
        raise ValueError('Usa un volumen vacío para restaurar la instancia completa')
    with tempfile.TemporaryDirectory(dir=DATA) as work, zipfile.ZipFile(source) as archive:
        root=Path(work)
        entries=archive.namelist()
        if 'forge.db' not in entries or len(entries)!=len(set(entries)):
            raise ValueError('Copia de instancia no válida')
        for entry in entries:
            if entry!='forge.db' and not re.fullmatch(r'photos/[a-f0-9]{32}(?:-thumb)?\.jpg',entry):
                raise ValueError('Contenido de copia no válido')
            archive.extract(entry,root)
        candidate=root/'forge.db'
        with closing(sqlite3.connect(f'{candidate.as_uri()}?mode=ro',uri=True)) as connection:
            if connection.execute('PRAGMA integrity_check').fetchone()!=('ok',):
                raise ValueError('SQLite no supera la comprobación de integridad')
            if connection.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('El respaldo contiene relaciones de base de datos inválidas')
            photos=connection.execute('SELECT id FROM photos').fetchall()
            expected={f'photos/{photo}{suffix}' for (photo,) in photos for suffix in ('.jpg','-thumb.jpg')}
            if expected!=set(entries)-{'forge.db'}:
                raise ValueError('Las fotografías del respaldo no coinciden con la base')
        (DATA/'photos').mkdir(exist_ok=True)
        for image in (root/'photos').glob('*.jpg'):
            image.replace(DATA/'photos'/image.name)
        candidate.replace(DB)

def main():
    parser=argparse.ArgumentParser(description='Gestiona copias completas con FORGE detenido')
    parser.add_argument('action',choices=['backup','restore'])
    parser.add_argument('path',type=Path)
    args=parser.parse_args()
    if args.action=='backup':
        if args.path.exists():
            parser.error('La copia de destino ya existe')
        snapshot(args.path)
    else:
        import_snapshot(args.path)

if __name__=='__main__':
    main()
