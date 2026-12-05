'use strict';
// Feature switches. accounts: parent sign-up / sign-in and the admin page. OFF while testing:
// with it off nothing about accounts is shown and the app works fully without signing in, exactly as before.
const FEATURES = {
  accounts: false,
  api: 'https://abc-api.1979.co.il', // the accounts server (server/server.py). Not published yet.
};
