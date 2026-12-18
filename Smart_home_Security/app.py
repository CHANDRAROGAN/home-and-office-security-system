"""Smart Security System – Flask backend.

Real components: SQLite storage, capture API, face enrollment/recognition (needs the optional
`face_recognition` package), access log, security alerts, analytics and server-side OTP.
The OTP is hashed in the database and is NEVER returned to the browser.
"""
import hashlib, hmac, html, json, logging, os, secrets, smtplib, sqlite3, ssl, threading, time, uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid
from logging.handlers import RotatingFileHandler

from flask import Flask, jsonify, redirect, render_template, request, session

BASE = os.path.dirname(os.path.abspath(__file__))
try:  # optional: load SMTP_* settings from a local .env file (never commit it)
    from dotenv import load_dotenv
    load_dotenv(os.path.join(BASE, ".env"))
except Exception:  # noqa
    pass
DB = os.path.join(BASE, "database.db")
MEDIA = os.path.join(BASE, "static", "captures")
FACES = os.path.join(BASE, "static", "faces")
LOGS = os.path.join(BASE, "logs")
for d in (MEDIA, FACES, LOGS):
    os.makedirs(d, exist_ok=True)

log = logging.getLogger("security")
if not log.handlers:
    log.setLevel(logging.INFO)
    _fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    for _h in (RotatingFileHandler(os.path.join(LOGS, "security.log"), maxBytes=1_000_000, backupCount=3, encoding="utf-8"), logging.StreamHandler()):
        _h.setFormatter(_fmt)
        log.addHandler(_h)
    log.propagate = False

try:  # optional dependency: pip install face_recognition
    import face_recognition
    import numpy as np
    from PIL import Image
    ENGINE = True
except Exception:  # noqa
    ENGINE = False

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024
_kf = os.path.join(BASE, ".secret_key")
if not os.path.exists(_kf):
    open(_kf, "w").write(secrets.token_hex(32))
app.secret_key = os.environ.get("SECRET_KEY") or open(_kf).read()

PAGES = [
    ("dashboard", "Dashboard", "/", "grid", "Security Operations Center"),
    ("camera", "Live Camera", "/camera", "camera", "Live Camera"),
    ("recognition", "Face Recognition", "/recognition", "scan", "Face Recognition"),
    ("users", "Authorized Users", "/users", "users", "Authorized Users"),
    ("unauthorized", "Unauthorized Detection", "/unauthorized", "ban", "Unauthorized Detection"),
    ("alerts", "Security Alerts", "/alerts", "bell", "Security Alerts"),
    ("otp", "OTP Verification", "/otp", "key", "OTP Verification"),
    ("history", "Access History", "/history", "clock", "Access History"),
    ("camsettings", "Camera Settings", "/camera-settings", "sliders", "Camera Settings"),
    ("admin", "Admin Settings", "/admin", "settings", "Admin Settings"),
]
DEFAULTS = {"admin_name": "Administrator", "otp_email": "", "alert_cooldown": os.environ.get("ALERT_COOLDOWN_SECONDS", "60")}


def now():
    return datetime.now().isoformat(timespec="seconds")


def db():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    with db() as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS captures (id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT,
                filename TEXT NOT NULL, created_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sec_users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
                role TEXT, encoding TEXT, photo TEXT, created_at TEXT);
            CREATE TABLE IF NOT EXISTS access_log (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT,
                status TEXT NOT NULL, confidence REAL, image TEXT, ts TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL,
                message TEXT NOT NULL, ts TEXT NOT NULL, read INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS otp_state (id INTEGER PRIMARY KEY, h TEXT, salt TEXT, expires REAL,
                attempts INTEGER, sent_at REAL);
            CREATE TABLE IF NOT EXISTS app_settings (k TEXT PRIMARY KEY, v TEXT);
            CREATE TABLE IF NOT EXISTS email_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, kind TEXT NOT NULL,
                recipient TEXT, status TEXT NOT NULL, error TEXT);
            """
        )


init_db()


def setting(k):
    with db() as c:
        r = c.execute("SELECT v FROM app_settings WHERE k=?", (k,)).fetchone()
    return r["v"] if r else DEFAULTS.get(k, "")


def add_alert(kind, msg, dedupe=0):
    with db() as c:
        if dedupe:
            since = (datetime.now() - timedelta(seconds=dedupe)).isoformat(timespec="seconds")
            if c.execute("SELECT 1 FROM alerts WHERE type=? AND ts>? AND message=?", (kind, since, msg)).fetchone():
                return False
        c.execute("INSERT INTO alerts (type,message,ts) VALUES (?,?,?)", (kind, msg, now()))
    return True


def rows(sql, args=()):
    with db() as c:
        return [dict(r) for r in c.execute(sql, args).fetchall()]


# ---------------------------------------------------------------- pages
for _k, _label, _href, _icon, _title in PAGES:
    app.add_url_rule(_href, endpoint=_k, view_func=(lambda k=_k, t=_title: render_template(f"{k}.html", page=k, title=t)))


@app.context_processor
def inject():
    return {"PAGES": PAGES}


for _old, _new in {"/video": "/camera", "/activity": "/history", "/notifications": "/alerts", "/settings": "/admin",
                   "/account": "/admin", "/support": "/admin", "/automation": "/"}.items():
    app.add_url_rule(_old, endpoint="old" + _old, view_func=(lambda n=_new: redirect(n)))


# ---------------------------------------------------------------- stats / analytics
@app.get("/api/stats")
def stats():
    def n(sql, a=()):
        return rows(sql, a)[0]["n"]
    return jsonify(
        users=n("SELECT COUNT(*) n FROM sec_users"),
        authorized=n("SELECT COUNT(*) n FROM access_log WHERE status='authorized'"),
        unauthorized=n("SELECT COUNT(*) n FROM access_log WHERE status='unauthorized'"),
        alerts=n("SELECT COUNT(*) n FROM alerts"),
        unread=n("SELECT COUNT(*) n FROM alerts WHERE read=0"),
        engine=ENGINE,
        otp_channel="email" if (smtp_configured() and setting("otp_email")) else "server console",
    )


@app.get("/api/analytics")
def analytics():
    today = datetime.now().date()
    days = [(today - timedelta(d)) for d in range(6, -1, -1)]
    first = days[0].isoformat()
    hourly = {s: [0] * 24 for s in ("authorized", "unauthorized")}
    for r in rows("SELECT substr(ts,12,2) h, status, COUNT(*) n FROM access_log WHERE substr(ts,1,10)=? GROUP BY h,status", (today.isoformat(),)):
        hourly[r["status"]][int(r["h"])] = r["n"]
    week = {s: {d.isoformat(): 0 for d in days} for s in ("authorized", "unauthorized")}
    for r in rows("SELECT substr(ts,1,10) d, status, COUNT(*) n FROM access_log WHERE substr(ts,1,10)>=? GROUP BY d,status", (first,)):
        week[r["status"]][r["d"]] = r["n"]
    al = {d.isoformat(): 0 for d in days}
    for r in rows("SELECT substr(ts,1,10) d, COUNT(*) n FROM alerts WHERE substr(ts,1,10)>=? GROUP BY d", (first,)):
        al[r["d"]] = r["n"]
    tot = {r["status"]: r["n"] for r in rows("SELECT status, COUNT(*) n FROM access_log GROUP BY status")}
    return jsonify(
        totals={"authorized": tot.get("authorized", 0), "unauthorized": tot.get("unauthorized", 0)},
        hourly=hourly,
        week={"labels": [d.strftime("%a") for d in days], **{s: list(v.values()) for s, v in week.items()}},
        alerts={"labels": [d.strftime("%a") for d in days], "values": list(al.values())},
    )


# ---------------------------------------------------------------- users / recognition
def encode_image(img):
    locs = face_recognition.face_locations(img)
    if not locs:
        return None
    loc = max(locs, key=lambda b: (b[2] - b[0]) * (b[1] - b[3]))
    return face_recognition.face_encodings(img, [loc])[0]


@app.get("/api/users")
def users_list():
    return jsonify(rows("SELECT id,name,role,photo,created_at,(encoding IS NOT NULL) AS enrolled FROM sec_users ORDER BY id DESC"))


@app.post("/api/users")
def users_add():
    name = (request.form.get("name") or "").strip()
    role = (request.form.get("role") or "Employee").strip()[:30]
    if not name:
        return jsonify(error="Name is required"), 400
    raw = None
    if request.files.get("photo"):
        raw = request.files["photo"].read()
    elif request.form.get("from_log"):
        r = rows("SELECT image FROM access_log WHERE id=?", (request.form["from_log"],))
        if r and r[0]["image"]:
            raw = open(os.path.join(BASE, r[0]["image"].lstrip("/")), "rb").read()
    if not raw:
        return jsonify(error="A face photo is required"), 400
    enc = None
    if ENGINE:
        import io
        img = face_recognition.load_image_file(io.BytesIO(raw))
        e = encode_image(img)
        if e is None:
            return jsonify(error="No face found in the photo. Use a clear, front-facing picture."), 422
        enc = json.dumps(e.tolist())
    fname = f"u_{uuid.uuid4().hex[:10]}.jpg"
    open(os.path.join(FACES, fname), "wb").write(raw)
    with db() as c:
        cur = c.execute("INSERT INTO sec_users (name,role,encoding,photo,created_at) VALUES (?,?,?,?,?)",
                        (name, role, enc, f"/static/faces/{fname}", now()))
    return jsonify(id=cur.lastrowid, engine=ENGINE), 201


@app.delete("/api/users/<int:uid>")
def users_del(uid):
    r = rows("SELECT photo FROM sec_users WHERE id=?", (uid,))
    with db() as c:
        c.execute("DELETE FROM sec_users WHERE id=?", (uid,))
    if r:
        try:
            os.remove(os.path.join(BASE, r[0]["photo"].lstrip("/")))
        except OSError:
            pass
    return jsonify(ok=True)


def recent(status_name, secs):
    since = (datetime.now() - timedelta(seconds=secs)).isoformat(timespec="seconds")
    return rows("SELECT 1 FROM access_log WHERE name=? AND ts>?", (status_name, since))


@app.post("/api/recognize")
def recognize():
    """Accepts one JPEG frame ('frame'), returns faces with name/confidence, logs events and raises alerts."""
    if not ENGINE:
        return jsonify(engine=False, faces=[])
    import io
    f = request.files.get("frame")
    if not f:
        return jsonify(error="frame required"), 400
    try:
        tol = min(0.65, max(0.35, float(request.form.get("tolerance", 0.5))))
    except ValueError:
        tol = 0.5
    camera = (request.form.get("camera") or "")[:60]
    img = face_recognition.load_image_file(io.BytesIO(f.read()))
    h, w = img.shape[:2]
    locs = face_recognition.face_locations(img)
    encs = face_recognition.face_encodings(img, locs)
    known = [(r["name"], np.array(json.loads(r["encoding"]))) for r in rows("SELECT name,encoding FROM sec_users WHERE encoding IS NOT NULL")]
    out = []
    for (t, r_, b, l), enc in zip(locs, encs):
        name, conf = None, 0.0
        if known:
            d = face_recognition.face_distance([k[1] for k in known], enc)
            i = int(d.argmin())
            conf = round(max(0.0, 1 - float(d[i])) * 100, 1)
            if d[i] <= tol:
                name = known[i][0]
        status = "authorized" if name else "unauthorized"
        label = name or "Unknown"
        face = {"box": [l / w, t / h, (r_ - l) / w, (b - t) / h], "name": label, "status": status, "confidence": conf, "ts": now(), "image": None, "logged": False}
        if not recent(label, 30 if name else 15):
            fn = f"log_{uuid.uuid4().hex[:10]}.jpg"
            pad = 25
            Image.fromarray(img[max(t - pad, 0):b + pad, max(l - pad, 0):r_ + pad]).save(os.path.join(FACES, fn), quality=88)
            face["image"] = f"/static/faces/{fn}"
            with db() as c:
                cur = c.execute("INSERT INTO access_log (name,status,confidence,image,ts) VALUES (?,?,?,?,?)", (label, status, conf, face["image"], face["ts"]))
            face["id"], face["logged"] = cur.lastrowid, True
            if status == "unauthorized":
                add_alert("unauthorized", "Unauthorized person detected — access denied")
                try:  # Gmail alert for this new unauthorized event; failures must never break recognition
                    face["email"] = queue_alert_email(face, camera)
                except Exception:  # noqa
                    log.exception("ALERT_EMAIL could not be queued")
                    face["email"] = "error"
                since = (datetime.now() - timedelta(seconds=60)).isoformat(timespec="seconds")
                if len(rows("SELECT 1 FROM access_log WHERE status='unauthorized' AND ts>?", (since,))) == 1:
                    add_alert("new_face", "New unregistered face detected by camera", 60)
                since2 = (datetime.now() - timedelta(minutes=2)).isoformat(timespec="seconds")
                if len(rows("SELECT 1 FROM access_log WHERE status='unauthorized' AND ts>?", (since2,))) >= 3:
                    add_alert("warning", "Security warning: repeated unauthorized attempts in 2 minutes", 300)
        out.append(face)
    return jsonify(engine=True, faces=out)


@app.get("/api/access")
def access_list():
    q, st = (request.args.get("q") or "").strip(), request.args.get("status")
    lim = min(500, int(request.args.get("limit", 50)))
    sql, a = "SELECT * FROM access_log WHERE 1=1", []
    if st in ("authorized", "unauthorized"):
        sql += " AND status=?"; a.append(st)
    if q:
        sql += " AND name LIKE ?"; a.append(f"%{q}%")
    return jsonify(rows(sql + " ORDER BY id DESC LIMIT ?", (*a, lim)))


@app.delete("/api/access")
def access_clear():
    if not otp_ok():
        return jsonify(error="otp_required"), 403
    with db() as c:
        c.execute("DELETE FROM access_log")
    return jsonify(ok=True)


# ---------------------------------------------------------------- alerts
@app.get("/api/alerts")
def alerts_list():
    t = request.args.get("type")
    sql, a = "SELECT * FROM alerts", ()
    if t:
        sql, a = sql + " WHERE type=?", (t,)
    return jsonify(rows(sql + " ORDER BY id DESC LIMIT ?", (*a, min(200, int(request.args.get("limit", 30))))))


@app.post("/api/alerts")
def alerts_add():
    d = request.get_json(silent=True) or {}
    if d.get("type") != "camera":
        return jsonify(error="only camera alerts can be reported by the browser"), 400
    add_alert("camera", str(d.get("message") or "Camera disconnected")[:140], 120)
    return jsonify(ok=True), 201


@app.post("/api/alerts/<aid>/read")
def alerts_read(aid):
    with db() as c:
        if aid == "all":
            c.execute("UPDATE alerts SET read=1")
        else:
            c.execute("UPDATE alerts SET read=1 WHERE id=?", (aid,))
    return jsonify(ok=True)


# ---------------------------------------------------------------- OTP (server side only)
OTP_TTL, OTP_RESEND, OTP_MAX, OTP_SESSION = 120, 30, 5, 600


def otp_ok():
    return time.time() - session.get("otp_ok", 0) < OTP_SESSION


def smtp_configured():
    """Gmail SMTP is usable when SMTP_USER and SMTP_PASS (an App Password) are set in the environment."""
    return bool(os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASS"))


def mask_email(e):
    return (e.split("@")[0][:2] + "***@" + e.split("@", 1)[1]) if e and "@" in e else ""


def clean_error(e):
    msg = f"{type(e).__name__}: {e}"
    pw = os.environ.get("SMTP_PASS", "")
    if pw:
        msg = msg.replace(pw, "***")
    if isinstance(e, smtplib.SMTPAuthenticationError):
        msg = "Gmail rejected the login. Use a 16-character App Password (2-Step Verification must be on) — " + msg
    return msg[:300]


def smtp_send(msg):
    """Send via SMTP + STARTTLS (defaults to smtp.gmail.com:587). Credentials come only from the environment."""
    host = os.environ.get("SMTP_HOST") or "smtp.gmail.com"
    port = int(os.environ.get("SMTP_PORT") or 587)
    with smtplib.SMTP(host, port, timeout=15) as srv:
        srv.ehlo()
        srv.starttls(context=ssl.create_default_context())
        srv.ehlo()
        srv.login(os.environ["SMTP_USER"], os.environ["SMTP_PASS"])
        srv.send_message(msg)


def sender_address():
    return os.environ.get("SMTP_FROM") or os.environ.get("SMTP_USER", "")


def deliver_otp(code):
    to = setting("otp_email")
    if smtp_configured() and to:
        try:
            m = EmailMessage()
            m["Subject"], m["From"], m["To"] = "Smart Security System OTP", sender_address(), to
            m.set_content(f"Your one-time code is {code}. It expires in {OTP_TTL // 60} minutes.")
            smtp_send(m)
            log.info("OTP email sent to %s", mask_email(to))
            return "email"
        except Exception as e:  # noqa
            log.error("OTP email delivery failed: %s", clean_error(e))
    print(f"[OTP] one-time code: {code} (valid {OTP_TTL}s)")  # console fallback; never sent to the browser
    return "server console"


# ---------------------------------------------------------------- unauthorized-person Gmail alert
ALERT_SUBJECT = "SECURITY ALERT - Unauthorized Person Detected!"
ALERT_LOCK = threading.Lock()


def alert_cooldown():
    try:
        return min(3600, max(10, int(float(setting("alert_cooldown")))))
    except (TypeError, ValueError):
        return 60


def build_alert_email(face, camera, to):
    ts = datetime.fromisoformat(face["ts"])
    date_s, time_s = ts.strftime("%d %B %Y"), ts.strftime("%I:%M:%S %p")
    conf = face.get("confidence") or 0
    conf_s = f"{conf}% (closest registered match)" if conf else "0% (no registered face matched)"
    cam = f"Live Camera — {camera}" if camera else "Live Camera (Smart Security System)"
    rows_ = [("Detection Date", date_s), ("Detection Time", time_s), ("Person Status", "UNAUTHORIZED"),
             ("Person Name", "Unknown Person"), ("Recognition Confidence", conf_s), ("Camera", cam)]
    note = "An unauthorized person has been detected by the Smart Security System. Please review the incident."
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"], msg["X-Priority"] = ALERT_SUBJECT, sender_address(), to, "1"
    msg.set_content("SECURITY ALERT: Unauthorized Person Detected\n\n" + "\n".join(f"{k}: {v}" for k, v in rows_) + f"\n\n{note}\n")
    img = None
    fn = os.path.basename(face.get("image") or "")
    path = os.path.join(FACES, fn)
    if fn and os.path.isfile(path) and os.path.getsize(path) < 2_000_000:  # only our own saved crop, size-limited
        with open(path, "rb") as fh:
            img = fh.read()
    cid = make_msgid(domain="smart-security")
    tr = "".join(f'<tr><td style="padding:8px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;width:42%">{html.escape(k)}</td>'
                 f'<td style="padding:8px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:{"#dc2626" if k == "Person Status" else "#0f172a"}">{html.escape(v)}</td></tr>' for k, v in rows_)
    pic = f'<div style="padding:16px 14px 4px"><div style="color:#64748b;font-size:13px;margin-bottom:8px">Captured Face</div><img src="cid:{cid[1:-1]}" alt="Captured face" width="180" style="border-radius:10px;border:2px solid #dc2626"></div>' if img else ""
    msg.add_alternative(
        f'<div style="font-family:Segoe UI,Arial,sans-serif;background:#f1f5f9;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">'
        f'<div style="background:#dc2626;color:#fff;padding:18px 22px"><div style="font-size:12px;letter-spacing:.14em;opacity:.9">SMART SECURITY SYSTEM</div><div style="font-size:21px;font-weight:700;margin-top:4px">Security Alert: Unauthorized Person Detected</div></div>'
        f'<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:6px">{tr}</table>{pic}'
        f'<p style="padding:14px 22px 22px;margin:0;color:#0f172a;line-height:1.5">{html.escape(note)}</p></div></div>', subtype="html")
    if img:
        msg.get_payload()[1].add_related(img, maintype="image", subtype="jpeg", cid=cid)
    return msg


def _set_email_status(eid, status, err=None):
    with db() as c:
        c.execute("UPDATE email_log SET status=?, error=? WHERE id=?", (status, err, eid))


def _alert_worker(eid, face, camera, to):
    try:
        smtp_send(build_alert_email(face, camera, to))
        _set_email_status(eid, "sent")
        log.info("ALERT_EMAIL sent to %s (detection %s)", mask_email(to), face["ts"])
        add_alert("email", f"Gmail security alert sent to {mask_email(to)}")
    except Exception as e:  # noqa  - never let SMTP problems affect recognition
        err = clean_error(e)
        _set_email_status(eid, "failed", err)
        log.error("ALERT_EMAIL failed for %s: %s", mask_email(to), err)
        add_alert("warning", "Gmail alert could not be delivered — check SMTP settings", 300)


def queue_alert_email(face, camera=""):
    """Called once per newly logged unauthorized event. Returns: queued | cooldown | not_configured | no_recipient."""
    to = setting("otp_email")
    if not smtp_configured():
        log.warning("ALERT_EMAIL skipped: SMTP_USER/SMTP_PASS are not set")
        return "not_configured"
    if not to:
        log.warning("ALERT_EMAIL skipped: no administrator email configured")
        return "no_recipient"
    with ALERT_LOCK:  # one decision at a time, so parallel frames cannot both pass the cooldown check
        since = (datetime.now() - timedelta(seconds=alert_cooldown())).isoformat(timespec="seconds")
        if rows("SELECT 1 FROM email_log WHERE kind='alert' AND status IN ('queued','sent') AND ts>?", (since,)):
            log.info("ALERT_EMAIL suppressed (cooldown %ss)", alert_cooldown())
            return "cooldown"
        with db() as c:
            eid = c.execute("INSERT INTO email_log (ts,kind,recipient,status) VALUES (?,?,?,?)", (now(), "alert", mask_email(to), "queued")).lastrowid
    threading.Thread(target=_alert_worker, args=(eid, dict(face), camera, to), daemon=True).start()
    return "queued"


@app.get("/api/email/status")
def email_status():
    last = rows("SELECT ts,kind,status,error FROM email_log ORDER BY id DESC LIMIT 1")
    return jsonify(configured=smtp_configured(), recipient=mask_email(setting("otp_email")), cooldown=alert_cooldown(),
                   host=os.environ.get("SMTP_HOST") or "smtp.gmail.com", last=last[0] if last else None)


@app.post("/api/email/test")
def email_test():
    if not otp_ok():
        return jsonify(error="otp_required"), 403
    to = setting("otp_email")
    if not smtp_configured():
        return jsonify(ok=False, error="SMTP_USER / SMTP_PASS are not set on the server"), 400
    if not to:
        return jsonify(ok=False, error="Save an administrator email first"), 400
    face = {"ts": now(), "confidence": 0, "image": None, "name": "Unknown"}
    try:
        smtp_send(build_alert_email(face, "TEST MESSAGE", to))
        log.info("ALERT_EMAIL test sent to %s", mask_email(to))
        with db() as c:
            c.execute("INSERT INTO email_log (ts,kind,recipient,status) VALUES (?,?,?,?)", (now(), "test", mask_email(to), "sent"))
        return jsonify(ok=True)
    except Exception as e:  # noqa
        err = clean_error(e)
        log.error("ALERT_EMAIL test failed: %s", err)
        with db() as c:
            c.execute("INSERT INTO email_log (ts,kind,recipient,status,error) VALUES (?,?,?,?,?)", (now(), "test", mask_email(to), "failed", err))
        return jsonify(ok=False, error=err), 502


@app.get("/api/otp/status")
def otp_status():
    left = max(0, int(OTP_SESSION - (time.time() - session.get("otp_ok", 0))))
    return jsonify(verified=left > 0, verified_for=left)


@app.post("/api/otp/send")
def otp_send():
    with db() as c:
        r = c.execute("SELECT sent_at FROM otp_state WHERE id=1").fetchone()
        if r and time.time() - r["sent_at"] < OTP_RESEND:
            return jsonify(error="Please wait before requesting another code", resend_in=int(OTP_RESEND - (time.time() - r["sent_at"]))), 429
        code, salt = f"{secrets.randbelow(10**6):06d}", secrets.token_hex(8)
        c.execute("INSERT OR REPLACE INTO otp_state VALUES (1,?,?,?,0,?)",
                  (hashlib.sha256((salt + code).encode()).hexdigest(), salt, time.time() + OTP_TTL, time.time()))
    channel = deliver_otp(code)
    add_alert("otp", "OTP verification required for administrator access", 30)
    return jsonify(sent=True, expires_in=OTP_TTL, resend_in=OTP_RESEND, channel=channel)


@app.post("/api/otp/verify")
def otp_verify():
    code = str((request.get_json(silent=True) or {}).get("code", ""))
    if not (code.isdigit() and len(code) == 6):
        return jsonify(verified=False, error="Enter all 6 digits"), 400
    with db() as c:
        r = c.execute("SELECT * FROM otp_state WHERE id=1").fetchone()
        if not r or time.time() > r["expires"]:
            return jsonify(verified=False, error="Code expired. Request a new one."), 410
        if r["attempts"] >= OTP_MAX:
            return jsonify(verified=False, error="Too many attempts. Request a new code."), 429
        good = hmac.compare_digest(hashlib.sha256((r["salt"] + code).encode()).hexdigest(), r["h"])
        if good:
            c.execute("DELETE FROM otp_state WHERE id=1")
            session["otp_ok"] = time.time()
            return jsonify(verified=True, verified_for=OTP_SESSION)
        c.execute("UPDATE otp_state SET attempts=attempts+1 WHERE id=1")
        left = OTP_MAX - r["attempts"] - 1
    if left <= 0:
        add_alert("warning", "Security warning: repeated failed OTP attempts", 300)
    return jsonify(verified=False, error="Incorrect code", remaining=max(left, 0)), 401


# ---------------------------------------------------------------- settings
@app.get("/api/settings")
def settings_get():
    e = setting("otp_email")
    return jsonify(admin_name=setting("admin_name"), otp_email=mask_email(e), alert_cooldown=alert_cooldown(), engine=ENGINE)


@app.post("/api/settings")
def settings_set():
    if not otp_ok():
        return jsonify(error="otp_required"), 403
    d = request.get_json(silent=True) or {}
    clean = {}
    for k in DEFAULTS:
        if k in d:
            v = str(d[k]).strip()[:120]
            if k == "alert_cooldown":
                try:
                    v = str(min(3600, max(10, int(float(v)))))
                except ValueError:
                    return jsonify(error="Cooldown must be a number of seconds (10-3600)"), 400
            if k == "otp_email" and v and not ("@" in v and "." in v.split("@")[-1]):
                return jsonify(error="Enter a valid email address"), 400
            clean[k] = v
    with db() as c:
        for k, v in clean.items():
            c.execute("INSERT OR REPLACE INTO app_settings VALUES (?,?)", (k, v))
    return jsonify(ok=True)


# ---------------------------------------------------------------- captures (unchanged API)
def row_json(r):
    return {"id": r["id"], "kind": r["kind"], "label": r["label"], "url": f"/static/captures/{r['filename']}", "ts": r["created_at"]}


@app.get("/api/captures")
def list_captures():
    return jsonify([row_json(r) for r in rows("SELECT * FROM captures ORDER BY created_at DESC LIMIT 50")])


@app.post("/api/captures")
def add_capture():
    f = request.files.get("file")
    kind = request.form.get("kind", "image")
    if not f or kind not in ("image", "video"):
        return jsonify(error="file and kind (image|video) required"), 400
    ext = "png" if kind == "image" else ("mp4" if "mp4" in (f.mimetype or "") else "webm")
    cid = uuid.uuid4().hex[:12]
    f.save(os.path.join(MEDIA, f"{cid}.{ext}"))
    with db() as c:
        c.execute("INSERT INTO captures VALUES (?,?,?,?,?)", (cid, kind, request.form.get("label", "Camera Capture"), f"{cid}.{ext}", datetime.now(timezone.utc).isoformat()))
        r = c.execute("SELECT * FROM captures WHERE id=?", (cid,)).fetchone()
    return jsonify(row_json(r)), 201


@app.delete("/api/captures/<cid>")
def delete_capture(cid):
    r = rows("SELECT filename FROM captures WHERE id=?", (cid,))
    if not r:
        return jsonify(error="not found"), 404
    with db() as c:
        c.execute("DELETE FROM captures WHERE id=?", (cid,))
    try:
        os.remove(os.path.join(MEDIA, r[0]["filename"]))
    except OSError:
        pass
    return jsonify(ok=True)


if __name__ == "__main__":
    app.run(debug=True)
