# Google sign-in setup

Email sign-in works in Expo Go. Google sign-in on a phone needs a development build or installed app.

1. In Google Cloud, create a **Web application** OAuth client. Register your Supabase Auth callback, `https://<project-ref>.supabase.co/auth/v1/callback`, as an authorized redirect URI.
2. Enable Google in the Supabase Auth provider settings and enter the Google client ID and secret there.
3. In Supabase **Auth → URL Configuration**, add `safetospend:///` to the redirect allow list. For web, also add the exact app root URL for each environment, including the trailing slash.
4. Test native sign-in in a development build or installed app. Expo Go can still be used for email sign-in. On web, test from the app's configured origin.

