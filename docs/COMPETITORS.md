# MediMirror compared with Indian health apps

Based on the public features of each app as of late 2026. Features change often; check before quoting this outside
the team.

| Feature | Practo | Tata 1mg | PharmEasy | Apollo 24\|7 | eSanjeevani (Govt.) | MediMirror |
|---|---|---|---|---|---|---|
| Find and book a doctor | yes | yes | limited | yes | yes (free, Govt. doctors) | yes, by distance |
| Video consultation | yes | yes | yes | yes | yes | yes (Jitsi link, consent first) |
| Chat with the doctor about a visit | yes | yes | yes | yes | limited | yes |
| Doctor ratings | yes | yes | – | yes | – | yes (anonymous) |
| Digital prescription, printable | yes | yes | yes | yes | yes | yes (Telemedicine Guidelines fields) |
| Medicine reminders | some | yes | yes | yes | – | yes (calendar file) |
| Order medicines | partner pharmacy | own warehouses | own warehouses | Apollo pharmacies | – | **any licensed shop nearby replies with what it has** |
| Delivery | courier | courier | courier | courier | – | **local delivery partners from the same area (local jobs)** |
| Verification of doctors and shops | yes | yes | yes | yes | yes | yes (admin portal, audit log) |
| Indian languages | a few | a few | a few | a few | several | **15, including Rajasthani and Bhojpuri** |
| Every page read aloud | – | – | – | – | – | **yes** |
| Low-literacy design (big buttons, icons, audio) | – | – | – | – | partly | **yes** |
| Skin check on the phone, works offline | – | – | – | – | – | **yes (preview model, not a diagnosis)** |
| In-app assistant in your language | chatbot | chatbot | chatbot | chatbot | – | **Sahayak: speaks in the chosen language** |
| Emergency button (108 / 112 / Tele-MANAS) | – | – | – | some | – | **yes, on every page** |
| Download / delete my data (DPDP) | on request | on request | on request | on request | – | **one button each** |
| Lab tests, home sample collection | yes | yes | yes | yes | – | no |
| Online payment | yes | yes | yes | yes | free | no (pay the shop) |
| ABHA health ID / ABDM records | yes | yes | yes | yes | yes | no |
| Insurance, health plans | yes | yes | yes | yes | – | no |
| Phone OTP login | yes | yes | yes | yes | yes | no (password) |

## Where MediMirror is different
The big apps serve cities from central warehouses. MediMirror is for villages and small towns: it uses the shops and
people already there. A prescription reaches every licensed shop within a few kilometres; the shops say what they
have and at what price; someone from the area delivers. Every page works in the local language and can be heard,
not only read.

## Added in this release (from the comparison)
Video visits, visit chat, ratings, printable prescriptions, medicine reminders, an emergency button, the Sahayak
assistant, consent and data rights, and an admin verification portal with an audit log.

## Next (needs an account, a contract or a person)
1. **Phone OTP login** (MSG91 or similar, needs a DLT-registered sender ID). Placeholders in `services/api/.env.example`.
2. **Payments** (Razorpay or UPI intent), with the refund policy the E-Commerce Rules require.
3. **ABHA / ABDM**: link a patient's ABHA number and share prescriptions as health records (needs ABDM sandbox
   registration and certification).
4. **Teleconsultation drug lists**: block medicines a doctor may not prescribe on video (see `docs/COMPLIANCE.md`).
5. **Lab tests** with local collection centres, in the same "nearby replies" pattern as shops.
6. **SMS / WhatsApp notifications** for people who rarely open apps.
