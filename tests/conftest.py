import os
import tempfile

import pytest

TEST_DATA = tempfile.TemporaryDirectory(prefix='forge-pytest-')
os.environ['FORGE_DATA'] = TEST_DATA.name
os.environ['FORGE_SETUP_CODE'] = 'test-setup-only'
os.environ['FORGE_SECURE_COOKIE'] = '0'

from fastapi.testclient import TestClient
from backend.db import engine
from backend.main import app

@pytest.fixture()
def clients():
    headers={'X-Forge-Request':'1'}
    with TestClient(app,headers=headers) as client, TestClient(app,headers=headers) as other:
        with engine.begin() as conn:
            conn.exec_driver_sql('DELETE FROM clubs')
            conn.exec_driver_sql('DELETE FROM invitations')
            conn.exec_driver_sql('DELETE FROM users')
            conn.exec_driver_sql('DELETE FROM attempts')
        yield client,other

@pytest.fixture()
def authenticated(clients):
    client,other=clients
    assert client.post('/api/setup',json=dict(username='Atleta',password='clave-privada-de-prueba',code='test-setup-only')).status_code==200
    assert other.post('/api/login',json=dict(username='Atleta',password='clave-privada-de-prueba')).status_code==200
    return client,other
