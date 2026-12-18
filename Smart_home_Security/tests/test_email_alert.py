"""Run:  python -m unittest tests.test_email_alert -v     (from the project folder)
Uses a fake SMTP server object, so no Gmail account or network is needed. Needs numpy + Pillow."""
import io, os, sys, tempfile, time, types, unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
try:
    import numpy as np
    from PIL import Image
except ImportError:  # pragma: no cover
    raise unittest.SkipTest("numpy/Pillow not installed")

os.environ.update(SMTP_USER="alerts@gmail.com", SMTP_PASS="abcdefghijklmnop", SMTP_FROM="alerts@gmail.com")
import app as A  # noqa: E402

SENT, FAIL = [], {"on": False}


class FakeSMTP:
    def __init__(self, host, port, timeout=None): self.host, self.port = host, port
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo(self): pass
    def starttls(self, context=None): self.tls = True
    def login(self, u, p):
        if FAIL["on"]:
            import smtplib; raise smtplib.SMTPAuthenticationError(535, b"bad credentials")
        assert (u, p) == ("alerts@gmail.com", "abcdefghijklmnop")
    def send_message(self, m): SENT.append(m)


class EmailAlertTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.mkdtemp(); A.DB = os.path.join(d, "t.db"); A.FACES = os.path.join(d, "f"); os.makedirs(A.FACES); A.init_db()
        SENT.clear(); FAIL["on"] = False; self.enc = np.zeros(128)
        A.ENGINE, A.np, A.Image = True, np, Image
        A.face_recognition = types.SimpleNamespace(
            load_image_file=lambda f: np.zeros((200, 200, 3), dtype=np.uint8) + 100, face_locations=lambda i: [(40, 140, 120, 60)],
            face_encodings=lambda i, l: [self.enc], face_distance=lambda k, e: np.array([np.linalg.norm(x - e) for x in k]))
        self.c = A.app.test_client()
        self.c.post("/api/users", data={"name": "Alice", "photo": (io.BytesIO(b"i"), "a.jpg")}, content_type="multipart/form-data")
        import sqlite3; con = sqlite3.connect(A.DB); con.execute("INSERT INTO app_settings VALUES ('otp_email','admin@example.com')"); con.commit(); con.close()
        p = mock.patch("smtplib.SMTP", FakeSMTP); p.start(); self.addCleanup(p.stop)

    def frame(self):
        return self.c.post("/api/recognize", data={"frame": (io.BytesIO(b"x"), "f.jpg")}, content_type="multipart/form-data").json["faces"][0]

    def new_event(self):  # pretend the previous detection happened long ago so a NEW event is logged
        import sqlite3; con = sqlite3.connect(A.DB); con.execute("UPDATE access_log SET ts='2000-01-01T00:00:00'"); con.commit(); con.close()

    def wait(self, n):
        end = time.time() + 5
        while len(SENT) < n and time.time() < end: time.sleep(.05)

    def test_authorized_sends_nothing(self):
        f = self.frame(); time.sleep(.3)
        self.assertEqual((f["status"], f["name"]), ("authorized", "Alice")); self.assertEqual(SENT, [])

    def test_unauthorized_sends_email_then_cooldown(self):
        self.enc = np.ones(128)
        f = self.frame(); self.wait(1)
        self.assertEqual((f["status"], f["email"]), ("unauthorized", "queued")); self.assertEqual(len(SENT), 1)
        self.assertEqual(SENT[0]["Subject"], "SECURITY ALERT - Unauthorized Person Detected!"); self.assertEqual(SENT[0]["To"], "admin@example.com")
        self.assertIn("UNAUTHORIZED", SENT[0].get_body(preferencelist=("plain",)).get_content())
        self.new_event(); f2 = self.frame(); time.sleep(.3)
        self.assertEqual(f2["email"], "cooldown"); self.assertEqual(len(SENT), 1)           # duplicate prevented
        self.assertNotIn("email", self.frame())                                              # same ongoing detection: nothing at all

    def test_smtp_failure_does_not_break_recognition(self):
        self.enc = np.ones(128); FAIL["on"] = True
        f = self.frame(); time.sleep(.6)
        self.assertEqual(f["status"], "unauthorized"); self.assertTrue(f["logged"])
        last = self.c.get("/api/email/status").json["last"]
        self.assertEqual(last["status"], "failed"); self.assertIn("App Password", last["error"])


if __name__ == "__main__":
    unittest.main()
