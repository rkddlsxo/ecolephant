"""Guest (device token) authentication for hosted demos without accounts."""

from datetime import datetime, timezone
from pathlib import Path
import base64
import os
import sys
import tempfile
import unittest
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ecolephant import create_app  # noqa: E402
from ecolephant.contracts import POLICY  # noqa: E402

ORIGIN = 'https://main.example.amplifyapp.com'


def guest_token():
    return 'guest-' + base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip('=')


class GuestAuthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='ecolephant-guest-')
        self.addCleanup(self.temp.cleanup)
        self.app = create_app({
            'TESTING': True,
            'AUTH_MODE': 'guest',
            'STORAGE': 'sqlite',
            'DATABASE': str(Path(self.temp.name) / 'test.sqlite3'),
            'ALLOWED_ORIGIN': ORIGIN,
        })
        self.client = self.app.test_client()

    @staticmethod
    def headers(token, **extra):
        return {'Authorization': f'Bearer {token}', **extra}

    def create_session(self, token):
        payload = {
            'client_session_id': str(uuid4()),
            'started_at': datetime(2026, 11, 29, 10, tzinfo=timezone.utc).isoformat(),
            'requested_mode': 'webcam',
            'policy_id': POLICY['policy_id'],
            'initial_calibration_epoch': 1,
            'data_source': 'demo',
        }
        response = self.client.post(
            '/api/v1/sessions', json=payload, headers=self.headers(token, **{'Idempotency-Key': str(uuid4())}))
        self.assertEqual(response.status_code, 201, response.get_json())
        return response.get_json()['id']

    def test_valid_device_token_is_accepted(self):
        self.assertEqual(len(guest_token()), 49)
        response = self.client.get('/api/v1/policies', headers=self.headers(guest_token()))
        self.assertEqual(response.status_code, 200)

    def test_malformed_tokens_are_rejected(self):
        token = guest_token()
        for bad in ['', 'guest-', token[:-1], token + 'A', 'local-' + token[6:], token[:-1] + '=',
                    token[:-1] + '.', 'GUEST-' + token[6:]]:
            with self.subTest(token=bad):
                response = self.client.get('/api/v1/sessions', headers=self.headers(bad))
                self.assertEqual(response.status_code, 401)
        self.assertEqual(self.client.get('/api/v1/sessions').status_code, 401)

    def test_owners_are_isolated_per_device(self):
        a, b = guest_token(), guest_token()
        session_id = self.create_session(a)
        self.assertEqual(self.client.get(f'/api/v1/sessions/{session_id}', headers=self.headers(a)).status_code, 200)
        self.assertEqual(self.client.get(f'/api/v1/sessions/{session_id}', headers=self.headers(b)).status_code, 404)
        listed = self.client.get('/api/v1/sessions', headers=self.headers(b)).get_json()
        self.assertEqual(listed['items'], [])
        # Another device's delete is answered with 204 but must not remove the data.
        self.assertEqual(self.client.delete(f'/api/v1/sessions/{session_id}', headers=self.headers(b)).status_code, 204)
        self.assertEqual(self.client.get(f'/api/v1/sessions/{session_id}', headers=self.headers(a)).status_code, 200)

    def test_raw_token_is_not_stored(self):
        token = guest_token()
        self.create_session(token)
        raw = b''.join(p.read_bytes() for p in Path(self.temp.name).glob('test.sqlite3*'))
        self.assertNotIn(token.encode(), raw)

    def test_cors_only_for_configured_origin(self):
        token = guest_token()
        allowed = self.client.get('/api/v1/policies', headers=self.headers(token, Origin=ORIGIN))
        self.assertEqual(allowed.headers.get('Access-Control-Allow-Origin'), ORIGIN)
        other = self.client.get('/api/v1/policies', headers=self.headers(token, Origin='https://evil.example'))
        self.assertIsNone(other.headers.get('Access-Control-Allow-Origin'))

    def test_guest_mode_requires_https_origin(self):
        with self.assertRaises(RuntimeError):
            create_app({'TESTING': True, 'AUTH_MODE': 'guest', 'STORAGE': 'sqlite',
                        'DATABASE': str(Path(self.temp.name) / 'x.sqlite3'),
                        'ALLOWED_ORIGIN': 'http://127.0.0.1:5173'})


if __name__ == '__main__':
    unittest.main()
