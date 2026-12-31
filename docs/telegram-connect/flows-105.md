## 105. Connect Telegram
**Approved Dec 31, 2026 as drawn, with the default for all four choices; not built yet.** Rules sheet: docs/workflow/sheets/section-105-connect-telegram.md.

1. **First sign-in.** After the password, two-step verification and Google, the last step offers Telegram (TgConnectStepScreen, phone TgConnectStepPhoneScreen). Once connected they check that the account is theirs (TgConnectDoneScreen, phone TgConnectDonePhoneScreen). Every other case is TgConnectStatesScreen (phone TgConnectStatesPhoneScreen).
2. **Skip for now.** A reminder stays above their home page (TgConnectHomeScreen, phone TgConnectHomePhoneScreen; where IT lands TgConnectHomeListScreen, phone TgConnectHomeListPhoneScreen) in their role's words (TgConnectRolesScreen).
3. **The window.** It has the same parts (TgConnectWindowScreen, phone TgConnectWindowPhoneScreen), stays until Done (TgConnectWindowDoneScreen, phone TgConnectWindowDonePhoneScreen), and explains how to unblock the bot (TgConnectWindowBlockedScreen, phone TgConnectWindowBlockedPhoneScreen). Account security opens it too (TgConnectSecurityScreen, phone TgConnectSecurityPhoneScreen).
4. **Staff accounts.** Administrators see who hasn't connected and who blocked the bot (TgConnectAccountsScreen, phone TgConnectAccountsPhoneScreen), and list only them (TgConnectAccountsShownScreen).
5. **Urgent alerts.** Each has a group (TgConnectUrgentScreen, phone TgConnectUrgentPhoneScreen). What the bot says is TgConnectMessagesScreen.
