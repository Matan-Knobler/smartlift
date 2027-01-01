# The mailer

Sends the "forgot password" and sign-up emails. A free Render server can't send email itself, so it asks this Google script to.

## Setting it up

1. Open [script.google.com](https://script.google.com) with the project's Gmail, make a new project and paste `Code.gs`.
2. Make a secret: `python -c "import secrets; print(secrets.token_hex(32))"`
3. Project Settings > Script Properties: add `MAIL_SECRET` with that secret.
4. Run `sendTest` and approve. A test letter should arrive in the same mailbox.
5. Deploy > New deployment > Web app. Execute as: **Me**. Who has access: **Anyone**. Copy the address.
6. In Render, on the API service, add `MAIL_URL` (the address) and `MAIL_SECRET` (the same secret).

The secret and the address never go into Git.

## Asking for a code at sign-up

Off until the script above is deployed. Then add `SIGNUP_EMAIL_CODE` = `true` on the API service in Render.
Remove it to go back to signing up without a code.

## Changing the script

Paste the new `Code.gs`, save, then Deploy > Manage deployments > pencil > Version: **New version** > Deploy.
The address and the secret stay the same. Without a new version Google keeps running the old code.

## When emails stop arriving

The server log says `email failed` or `email refused by the script`. Google may have withdrawn the
permission: run `sendTest` again and approve.

To move to another service, change `backend/mailer.py`. Nothing else knows who sends the email.
