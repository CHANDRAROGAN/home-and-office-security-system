"""Run from the project folder:  python check_email.py
Checks your .env and tries a real Gmail login + test email. Prints the exact problem. Never prints your password."""
import os, smtplib, ssl, sys
from email.message import EmailMessage
HERE = os.path.dirname(os.path.abspath(__file__)); ENV = os.path.join(HERE, ".env")
print("Project folder :", HERE)
print(".env file found:", os.path.exists(ENV))
if not os.path.exists(ENV):
    print("\nPROBLEM: there is no file named exactly '.env' in this folder.\nCreate it (not .env.txt, not .env.example). Run:  dir -Force   to check."); sys.exit(1)
try:
    from dotenv import load_dotenv; load_dotenv(ENV)
except ImportError:
    print("\nPROBLEM: python-dotenv is not installed. Run:  pip install python-dotenv"); sys.exit(1)
user, pw, admin = os.environ.get("SMTP_USER", ""), os.environ.get("SMTP_PASS", "").replace(" ", ""), os.environ.get("ADMIN_EMAIL", "")
host, port = os.environ.get("SMTP_HOST") or "smtp.gmail.com", int(os.environ.get("SMTP_PORT") or 587)
print("SMTP_USER      :", user or "(empty)"); print("SMTP_PASS      :", f"{len(pw)} characters" if pw else "(empty)"); print("ADMIN_EMAIL    :", admin or "(empty)")
bad = False
if not user or "your.gmail" in user: print("PROBLEM: SMTP_USER is empty or still the template value."); bad = True
if not pw or "PASTE" in pw or pw == "abcdefghijklmnop": print("PROBLEM: SMTP_PASS is empty or still a placeholder."); bad = True
elif len(pw) != 16 or not pw.isalpha(): print("PROBLEM: SMTP_PASS is not a Google App Password (those are exactly 16 letters, no digits or symbols).\n         A normal password like 'password@12345' will always be rejected."); bad = True
if not admin: print("NOTE   : ADMIN_EMAIL is empty - OTP/alerts have no recipient until you set one in Admin Settings.")
if bad: sys.exit(1)
print(f"\nConnecting to {host}:{port} ...")
try:
    with smtplib.SMTP(host, port, timeout=15) as s:
        s.ehlo(); s.starttls(context=ssl.create_default_context()); s.ehlo(); s.login(user, pw)
        print("LOGIN OK - Gmail accepted your App Password.")
        if admin:
            m = EmailMessage(); m["Subject"], m["From"], m["To"] = "Smart Security System - test email", os.environ.get("SMTP_FROM") or user, admin
            m.set_content("If you can read this, OTP and security alert emails will work."); s.send_message(m)
            print(f"TEST EMAIL SENT to {admin}. Check the inbox and the Spam folder.")
except smtplib.SMTPAuthenticationError as e:
    print("\nPROBLEM: Gmail rejected the login:", e.smtp_code)
    print("- Use a 16-letter App Password (myaccount.google.com/apppasswords), not your normal password.\n- 2-Step Verification must be ON for that account.\n- School accounts (like @rkmshome.org) often have App passwords BLOCKED by the admin.\n  If the App passwords page is missing, use a personal @gmail.com account as the sender instead.")
except (OSError, smtplib.SMTPException) as e:
    print("\nPROBLEM: could not reach Gmail:", type(e).__name__, e, "\n- Check your internet connection, firewall/antivirus, or school network blocking port 587.")