## 105. Connect Telegram
**Waiting for the user's approval (drawn Dec 31, 2026).** Rules sheet: docs/workflow/sheets/section-105-connect-telegram.md.

1. **First sign-in.** After the password, two-step verification and Google, the last step offers Telegram (TgConnectStepScreen, phone TgConnectStepPhoneScreen). Once connected they check that the account is theirs (TgConnectDoneScreen, phone TgConnectDonePhoneScreen). A role that gets no alerts sees another reason (TgConnectLeadScreen). Every other case is TgConnectStatesScreen (phone TgConnectStatesPhoneScreen).
2. **Later.** A reminder stays on the home page (TgConnectHomeScreen, phone TgConnectHomePhoneScreen) in their role's words (TgConnectRolesScreen), and opens the same parts in a window (TgConnectWindowScreen, phone TgConnectWindowPhoneScreen).
3. **Staff accounts.** Administrators see who hasn't connected and who blocked the bot (TgConnectAccountsScreen, phone TgConnectAccountsPhoneScreen), and list only them (TgConnectAccountsShownScreen).
4. **Urgent alerts.** Each has a group (TgConnectUrgentScreen, phone TgConnectUrgentPhoneScreen). What the bot says is TgConnectMessagesScreen.
