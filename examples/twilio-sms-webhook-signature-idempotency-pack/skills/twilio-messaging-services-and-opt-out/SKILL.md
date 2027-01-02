---
name: twilio-messaging-services-and-opt-out
description: Maintain high SMS deliverability and legal compliance in Twilio using Messaging Services, Sticky Sender, and honoring carrier STOP opt-outs.
---
# Deliverability & Compliance Hygiene

## Compliance Operations
- Send via a **Messaging Service SID** (`MG...`) rather than hardcoding single phone numbers (`From`), enabling Sticky Sender, Smart Encoding (replacing accidental Unicode smart quotes that slash GSM-7 segment capacity from 160 to 70 chars), and compliant A2P 10DLC / Toll-Free registration.
- Honor carrier-level `STOP`/`UNSUBSCRIBE` keywords immediately and sync opt-out webhooks (`OptOutType=STOP`) to your application suppression list so marketing/notification jobs stop attempting sends (avoiding error `21610` penalties).
- Monitor `ErrorCode` rates (`30007` carrier filtering, `30006` landline) per campaign to catch carrier blocks early.
