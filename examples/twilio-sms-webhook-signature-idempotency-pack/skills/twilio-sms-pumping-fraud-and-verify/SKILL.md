---
name: twilio-sms-pumping-fraud-and-verify
description: Protect telecom budgets against SMS toll-fraud bots using Twilio Verify, strict Geo-Permissions allowlists, per-IP/phone rate limits, and CAPTCHA.
---
# SMS Pumping & Toll-Fraud Defense

## Fraud Controls
- Prefer **Twilio Verify** (with built-in Fraud Guard) over DIY Programmable SMS for OTP logins, and lock **SMS/Voice Geo-Permissions** in the Twilio Console strictly to the countries where you actively operate—open global geo-permissions are the #1 cause of $10k+ overnight toll-fraud bills.
- Enforce multi-layer rate limits on OTP endpoints: per phone number (e.g. 3/15min), per IP/subnet, per device/CAPTCHA challenge, and daily global SMS spend alerts.
- Validate phone numbers into E.164 format via Lookup/libphonenumber before submitting to Twilio.
