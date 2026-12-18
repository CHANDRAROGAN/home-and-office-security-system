# Gmail Security Alerts – Setup & Testing

## 1. Create a Gmail App Password
1. Sign in to the Gmail account that will SEND alerts (a dedicated account is recommended).
2. Google Account → Security → turn on **2-Step Verification**.
3. Google Account → Security → **App passwords** (search "App passwords") → create one named "Smart Security".
4. Copy the 16-character password (spaces don't matter).

## 2. Configure (Windows + VS Code)
```
cd Smart_home_Security
py -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```
Edit `.env` in VS Code: set `SMTP_USER`, `SMTP_PASS` (App Password) and `SMTP_FROM` to your Gmail address.
`.env` is read automatically and is git-ignored. Never put the password in code.

Optional (real face matching): `pip install face_recognition numpy Pillow` (needs CMake + Visual Studio Build Tools).

Run: `python app.py` → http://localhost:5000 (use localhost so the browser allows the camera).

## 3. Set the alert recipient
Admin Settings → verify an OTP (Send OTP; the code arrives by email, or is printed in the terminal if SMTP is not set)
→ enter the administrator email → set the cooldown (default 60 s) → Save → **Send test email**.

## 4. Test the full system
1. Authorized Users → register a person (photo upload or webcam).
2. Open Dashboard / Live Camera, allow the camera.
3. Show the registered face → green AUTHORIZED panel with the name; **no email**.
4. Show an unregistered face → red UNAUTHORIZED panel, face photo, time, "Gmail alert sending".
5. Check the admin inbox (and Spam once) for "SECURITY ALERT - Unauthorized Person Detected!".
6. Security Alerts → "Unauthorized person detected" and "Gmail security alert sent".
7. SMTP failure: put a wrong `SMTP_PASS` in `.env`, restart, trigger a detection. Recognition keeps working,
   a "Gmail alert could not be delivered" warning appears, and `logs/security.log` shows the reason.
8. Duplicates: keep the stranger in view. Only one email is sent per cooldown window; a new event inside
   the window logs "suppressed (cooldown)". After the window a new detection sends a new email.
9. Automated: `python -m unittest tests.test_email_alert -v` (fake SMTP, no Gmail needed).

Logs: `logs/security.log`. Delivery history: Admin Settings → Gmail security alerts.
