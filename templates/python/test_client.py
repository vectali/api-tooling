import io
import json
import unittest
import uuid
from urllib.error import HTTPError
from vectali import Vectali, VectaliError, __version__

class Reply(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *args): self.close()

class FakeOpener:
    def __init__(self, callback): self.callback = callback
    def open(self, req, timeout): return self.callback(req, timeout)

class ClientTests(unittest.TestCase):
    def test_multipart_and_binary(self):
        calls = []
        def send(req, timeout):
            calls.append(req)
            self.assertEqual(req.get_header("User-agent"), "vectali-python/" + __version__)
            self.assertEqual(req.get_header("Authorization"), "Bearer test-only")
            self.assertEqual(timeout, 260)
            if req.full_url.endswith("/vectorize"):
                self.assertEqual(req.get_header("Idempotency-key"), "request-123")
                self.assertIn(b'\x00\x7f\xff', req.data)
                self.assertIn(b'filename="sticker.png"', req.data)
                return Reply(json.dumps({"conversion_id":"123e4567-e89b-42d3-a456-426614174000", "allowance_used_this_call":1}).encode())
            return Reply(b'%PDF\x00\x80\xff')
        client = Vectali("test-only")
        client._opener = FakeOpener(send)
        result = client.convert_image(b'\x00\x7f\xff', idempotency_key="request-123", filename="sticker.png")
        self.assertEqual(result["allowance_used_this_call"], 1)
        self.assertEqual(client.get_vector(result["conversion_id"], "pdf"), b'%PDF\x00\x80\xff')
        self.assertEqual(len(calls), 2)
    def test_public_health_and_authenticated_operations(self):
        calls = []
        def send(req, timeout):
            calls.append(req)
            self.assertIsNone(req.get_header("Authorization"))
            self.assertEqual(req.get_header("User-agent"), "vectali-python/" + __version__)
            return Reply(b'{"ok":true}')
        for client in (Vectali(), Vectali("test-only")):
            client._opener = FakeOpener(send)
            self.assertEqual(client.health(), {"ok": True})
        client = Vectali()
        client._opener = FakeOpener(send)
        with self.assertRaises(ValueError): client.get_allowance()
        with self.assertRaises(ValueError): client.convert_image(b'x')
        with self.assertRaises(ValueError): client.get_vector("123e4567-e89b-42d3-a456-426614174000")
        self.assertEqual(len(calls), 2)

    def test_optional_keys_generate_uuid4_and_explicit_keys_are_reused(self):
        keys = []
        def send(req, timeout):
            keys.append(req.get_header("Idempotency-key"))
            self.assertEqual(req.get_header("User-agent"), "vectali-python/" + __version__)
            return Reply(b'{}')
        client = Vectali("test-only")
        client._opener = FakeOpener(send)
        client.convert_image(b'x')
        client.convert_image(b'x')
        self.assertEqual(uuid.UUID(keys[0]).version, 4)
        self.assertEqual(uuid.UUID(keys[1]).version, 4)
        self.assertNotEqual(keys[0], keys[1])
        client.convert_image(b'x', idempotency_key=keys[0])
        self.assertEqual(keys[2], keys[0])

    def test_errors_do_not_retry_and_keep_diagnostics(self):
        count = 0
        def send(req, timeout):
            nonlocal count
            count += 1
            raise HTTPError(req.full_url, 429, "limited", {"Retry-After":"20", "X-Vectali-Request-Id":"req-test"}, io.BytesIO(b'{"error":"Wait", "code":"rate_limited"}'))
        client = Vectali("test-only")
        client._opener = FakeOpener(send)
        with self.assertRaises(VectaliError) as raised: client.get_allowance()
        self.assertEqual((raised.exception.status, raised.exception.retry_after, raised.exception.request_id), (429,"20","req-test"))
        self.assertEqual(count,1)
    def test_validation(self):
        with self.assertRaises(ValueError): Vectali("x", "http://unsafe.example")
        with self.assertRaises(ValueError): Vectali("x").get_vector("../billing")
        with self.assertRaises(ValueError): Vectali("x").convert_image(b'x', idempotency_key="short")

if __name__ == '__main__': unittest.main()
