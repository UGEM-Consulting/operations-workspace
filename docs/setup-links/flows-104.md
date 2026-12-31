## 104. A setup link for new staff accounts
**Proposed Dec 31, 2026. Nothing is built.** Rules sheet: docs/workflow/sheets/section-104-setup-links.md.

1. **Add.** An administrator adds the person as today (SetupLinkAddScreen). They choose the email and the role, never the link.
2. **Send.** The workspace shows a message with the link, once: Copy message, then send it privately (SetupLinkReadyScreen, phone SetupLinkReadyPhoneScreen).
3. **Open.** The person sees whose account it is and chooses a password (SetupLinkOpenScreen, phone SetupLinkOpenPhoneScreen). Two passwords that don't match use nothing up (SetupLinkMismatchScreen, phone SetupLinkMismatchPhoneScreen). When the link can't go on, the page says why and what to do (SetupLinkStoppedScreen, phone SetupLinkStoppedPhoneScreen). Two-step verification and the Google offer follow as today.
4. **Follow.** Staff accounts shows who hasn't used their link (SetupLinkAccountsScreen, phone SetupLinkAccountsPhoneScreen). New link is in Edit (SetupLinkEditScreen, phone SetupLinkEditPhoneScreen), asks first while the old one works (SetupLinkNewScreen) and shows the new one (SetupLinkNewReadyScreen). Every other case is SetupLinkStatesScreen. The security history never holds a link (SetupLinkHistoryScreen).

Later slices: an administrator's link asks for your code and lasts 24 hours (SetupLinkAdminScreen, SetupLinkAdminReadyScreen). Reset password by link (SetupLinkResetScreen, SetupLinkResetReadyScreen, SetupLinkResetOpenScreen, SetupLinkResetStatesScreen). A team lead's sign-in made by IT, only if you want it (SetupLinkLeadScreen, SetupLinkLeadReadyScreen).
