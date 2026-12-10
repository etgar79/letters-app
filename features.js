'use strict';
// Feature switches. accounts: parent sign-up / sign-in, cloud backup switches and the admin page.
// Live server since 05.12.2026 (abc-api.1979.co.il → Windows task "Letters Accounts API").
// Still closed to the public until the terms are final (operator details + lawyer): only a device opened once with ?beta sees it.
// To open for everyone: set ACCOUNTS_PUBLIC = true.
const ACCOUNTS_PUBLIC = true; // opened to everyone by Etgar, 10.12.2026
if (new URLSearchParams(location.search).has('beta')) localStorage.setItem('acc-beta', '1');
// Requests, ideas and bugs go to Etgar on WhatsApp (shown on the parent / staff sign-in card). Etgar, 10.12.2026.
const CONTACT_WA = '972545368629';
const FEATURES = {
  accounts: ACCOUNTS_PUBLIC || localStorage.getItem('acc-beta') === '1',
  api: 'https://abc-api.1979.co.il', // the accounts server (server/server.py)
};
