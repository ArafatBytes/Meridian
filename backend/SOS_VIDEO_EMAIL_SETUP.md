# SOS Video Email Setup Guide

## Overview
The SOS feature records video, emails every emergency contact, and **texts them at
the same time**. Both channels are automatic — there is nothing for the user to tap.

## Features
- ✅ Automatic video recording when SOS is triggered
- ✅ Video size validation (max 25MB for email compatibility)
- ✅ Email sent to all emergency contacts with video attachment
- ✅ **SMS sent to all emergency contacts, automatically and in parallel**
- ✅ Location details included in email
- ✅ Google Maps link for quick navigation

## Email Configuration

### Option 1: Gmail (Recommended for Testing)

1. **Enable 2-Factor Authentication** on your Gmail account
2. **Generate App Password**:
   - Go to Google Account → Security → 2-Step Verification
   - Scroll to "App passwords"
   - Select "Mail" and "Other (Custom name)"
   - Copy the 16-character password

3. **Update `.env` file**:
```bash
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-16-char-app-password
FROM_EMAIL=your-email@gmail.com
```

### Option 2: Other Email Providers

#### Outlook/Hotmail
```bash
SMTP_SERVER=smtp-mail.outlook.com
SMTP_PORT=587
SMTP_USER=your-email@outlook.com
SMTP_PASSWORD=your-password
FROM_EMAIL=your-email@outlook.com
```

#### Yahoo Mail
```bash
SMTP_SERVER=smtp.mail.yahoo.com
SMTP_PORT=587
SMTP_USER=your-email@yahoo.com
SMTP_PASSWORD=your-app-password
FROM_EMAIL=your-email@yahoo.com
```

## SMS Configuration

SMS is **off until you set one key.** With no key the SOS still emails everybody,
and the app says "Not sent" for the text rather than claiming one went.

### Setup (about five minutes)

1. Sign up at **https://sms.net.bd** — signup includes free credits, which is
   enough for a demo.
2. Open the panel's **API** page and copy the API key.
3. Add it to `backend/.env`:

```bash
SMS_NET_BD_API_KEY=your-key-here
```

That is the whole setup. The other three settings already have working defaults
and only need touching for the reasons below:

```bash
SMS_NET_BD_API_URL=https://api.sms.net.bd/sendsms
SMS_NET_BD_SENDER_ID=          # leave EMPTY unless the provider approved one
SMS_TIMEOUT_SECONDS=10
```

> ⚠️ **Leave `SMS_NET_BD_SENDER_ID` empty.** Sending an unapproved sender ID is
> gateway error 413 — a *rejected alert*. Empty means non-masking, which works
> from the moment the account exists. The trade-off is that the text arrives from
> a numeric short code rather than from "Meridian", which is why the message
> itself opens with `MERIDIAN SOS:`.

### Why this provider and not Twilio

Three things make Twilio unusable for Bangladeshi recipients, and each is on its
own fatal:

| | |
|---|---|
| **Operators block unregistered Sender IDs** | Since **8 September 2025**, GrameenPhone, Robi/Axiata and Teletalk drop messages with an unregistered Sender ID. Between them that is most of the country. |
| **A registered Sender ID needs a paid account** | So a free tier cannot register one even in principle. |
| **Trial accounts only reach verified numbers** | About five, and the body is prefixed with *"Sent from a Twilio Trial account"*. An emergency contact is somebody the **user** nominated — we cannot ask a provider to verify them first, and the alert cannot open with a billing notice. |

A local gateway has none of these problems. Cost after the free credits is
roughly **BDT 0.31–0.40** per non-masking segment, with no monthly fee.

### What the recipient gets

```
MERIDIAN SOS: Rafat needs help. 23.75089,90.39321 at 4:55 PM 26 Oct.
Map: https://maps.google.com/?q=23.75089,90.39321 Call them; if no answer call 999.
```

English, deliberately. A Bangla body is UCS-2, which costs **three** segments
instead of one and renders as boxes on the cheapest handsets — and the payload is
mostly digits, a URL and `999` anyway. **The user's own name is sent in whatever
script it is written in.**

The coordinates appear twice on purpose: once inside the link, once as plain
digits that can be read aloud over a phone call if the recipient's SMS client
does not make the URL tappable.

### What "sent" means here

`error: 0` from the gateway means **accepted for delivery**, not delivered to the
handset. Delivery status is a separate call (`/report/request/{id}`) and an SOS
does not wait on it, so nothing in the app ever says "delivered". The outcome
sheet shows `2 of 3`, and says **"Not sent" rather than `0`** when SMS never ran
at all — a count implies a measurement was taken.

### Checking your balance

```bash
curl "https://api.sms.net.bd/user/balance/?api_key=YOUR_KEY"
```

An empty balance is gateway error **417**, and it surfaces on the SOS sheet as
*"The SMS account has run out of balance."*

## Video Size Limit

The video is automatically limited to **25MB** to ensure email delivery:
- Most email providers accept attachments up to 25MB
- Videos larger than 25MB will be rejected
- Frontend should compress video before upload

## API Endpoint

### Trigger SOS with Video

**Endpoint**: `POST /api/v1/sos/trigger`

**Content-Type**: `multipart/form-data`

**Parameters**:
- `latitude` (float, required): Current latitude
- `longitude` (float, required): Current longitude
- `video` (file, optional): Video file (max 25MB)

**Example Response**:
```json
{
  "message": "SOS alert sent successfully",
  "contacts_notified": 3,
  "video_attached": true,
  "location": {
    "latitude": 23.8103,
    "longitude": 90.4125
  }
}
```

## Email Template

The email sent to emergency contacts includes:
- 🚨 Emergency alert header
- User's name
- Exact GPS coordinates
- Google Maps link
- Video attachment (if provided)
- Emergency service numbers

## Testing

1. **Configure email settings** in `.env`
2. **Add emergency contacts** with valid email addresses
3. **Trigger SOS** from the app
4. **Check email** in emergency contact's inbox

## Troubleshooting

### Email not sending
- Check SMTP credentials in `.env`
- Verify email provider allows SMTP
- Check firewall/antivirus blocking port 587
- Review backend logs for errors

### No text message went out

The SOS sheet shows the gateway's own reason under the "Contacts texted" tile.
The common ones:

| Shown | Means |
|---|---|
| `SMS sending is not configured on the server.` | `SMS_NET_BD_API_KEY` is empty. |
| `The SMS account has run out of balance.` | Error 417 — top up. |
| `The SMS API key was not accepted.` | Error 405 — wrong or revoked key. |
| `The SMS sender ID is not approved.` | Error 413 — clear `SMS_NET_BD_SENDER_ID`. |
| `A contact's phone number is not a usable mobile number.` | The contact's `phone` is not a Bangladeshi mobile. **It is refused rather than repaired** — padding a near-miss would text whoever owns the number we invented. Fix the contact. |

The container log carries the same reasons plus the recipient and the segment
count, so a surprising bill has an explanation before the invoice arrives.

### Video too large
- Ensure video is under 25MB
- Frontend should compress before upload
- Consider reducing video quality/duration

### Email in spam folder
- Add sender to contacts
- Mark as "Not Spam"
- Use verified domain email

## Security Notes

⚠️ **Important**:
- Never commit `.env` file to git
- Use app-specific passwords, not main account password
- Rotate passwords regularly
- Use environment variables in production

## Production Recommendations

For production deployment:
1. Use a dedicated email service (SendGrid, AWS SES, Mailgun)
2. Implement email queue system
3. Add retry logic for failed sends
4. Monitor email delivery rates
5. Set up SPF/DKIM records for better deliverability
