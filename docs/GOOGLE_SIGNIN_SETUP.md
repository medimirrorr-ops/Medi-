# Turn on "Continue with Google" (about 10 minutes, free)

MediMirror only needs a **Web application OAuth client ID** with the basic scopes (`openid`, `email`, `profile`).
No Google API has to be enabled and there is no cost. These scopes are "non-sensitive", so the app can be
published to everyone without Google's security review.

Do this signed in to the Google account that should own the project (Chrome, top-right picture).

## 1. Create the project
1. Open <https://console.cloud.google.com/projectcreate>.
2. **Project name:** `MediMirror`. Organisation / location: leave as shown ("No organisation" is fine).
3. Press **Create** and wait for the bell to say it is ready. Then pick **MediMirror** in the project picker (top bar).

## 2. Branding (the consent screen)
1. Open <https://console.cloud.google.com/auth/overview> → **Get started**.
2. **App information:**
   - App name: `MediMirror`
   - User support email: your Gmail.
   - Press **Next**.
3. **Audience:** **External** → **Next**.
4. **Contact information:** your email → **Next**.
5. Tick the Google API Services policy → **Continue** → **Create**.
6. Under **Branding**, you may add the home page, privacy policy (`/privacy`) and terms (`/terms`) links once the
   site has its real https address.
   - **Do not upload a logo for now.** A logo makes Google review the brand first, which takes days.

## 3. Data access (scopes)
1. Open **Data access** → **Add or remove scopes**.
2. Tick `.../auth/userinfo.email`, `.../auth/userinfo.profile` and `openid` → **Update** → **Save**.
3. Add nothing else.

## 4. The OAuth client
1. Open **Clients** → **Create client**.
2. **Application type:** `Web application`. **Name:** `MediMirror web`.
3. **Authorised JavaScript origins**, add each address the site is opened from:
   - `http://localhost:3000` (local development)
   - `http://localhost` (Google needs this one too for local testing)
   - later, the real site, e.g. `https://medimirror.in`
4. **Authorised redirect URIs:** leave empty. MediMirror uses the Google button (pop-up), not redirects.
5. Press **Create** and copy the **Client ID**. It ends in `.apps.googleusercontent.com`.
   - MediMirror does not need the client secret. Do not share it.

## 5. Publish
1. Open **Audience** → **Publishing status: Testing** → **Publish app** → **Confirm**.
2. The status becomes **In production**.
   - With only email and profile scopes, no verification is needed. Anyone with a Google account can now sign in.
   - While it is still "Testing", only the test users listed there can sign in.

## 6. Put the Client ID into MediMirror
1. In `services/api/.env` set:
   ```
   GOOGLE_CLIENT_ID=1234567890-abc...apps.googleusercontent.com
   ```
2. Restart the API.
3. The **Continue with Google** button now appears on `/login` and `/signup`. The web app reads the ID from the API, so the web app needs no change.

## How Google sign-in works in MediMirror
- **First time:** Google gives a verified name and email. The person then picks their role (patient, doctor, shop,
  delivery partner) and adds a mobile number and their details. A password is optional.
- **Next time:** "Continue with Google" logs straight in.
- **Security:** an existing email + password account is never joined to a Google account just because the email
  matches. That person keeps logging in with email and password.
