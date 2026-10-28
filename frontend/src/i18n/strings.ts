/**
 * ইংরেজি ও বাংলা — the string catalogue. B20.
 *
 * ## ⚠️ The Bangla needs a native speaker's eyes before release
 *
 * It was written carefully and it is not machine-translated, but it has **not**
 * been reviewed by a Bangla speaker, and this is the wrong app to be relaxed
 * about that. These strings include the ones a person reads while raising an
 * alarm. A phrasing that is merely stiff would be a small embarrassment; one
 * that is ambiguous about whether a message was *sent* or *written* could get
 * somebody hurt.
 *
 * Specific things a reviewer should be asked to check, rather than a vague
 * request to "look over the Bangla":
 *
 * * **Register.** These use the neutral/polite verb forms (আপনি), not the
 *   familiar (তুমি). That is the right default for a stranger-facing app, but
 *   an emergency message to a family member may read better familiar.
 * * **`sos.sent` vs `sos.smsOpened`.** The distinction between "the alert has
 *   gone" and "a message is written, press send" has to survive translation. It
 *   is the single most important semantic in this file.
 * * **Loan words.** SOS, SMS, GPS are left in Latin script because that is how
 *   they are written and spoken in Dhaka. জিপিএস would be more consistent and
 *   less recognisable.
 * * **Numerals.** Western digits throughout, not Bengali numerals (১২৩),
 *   because the rest of the app's numbers come from the server as Western
 *   digits and a screen mixing both would be worse than one that picks either.
 * * **The zone alert's missing half.** `zone.*` frames a statement that is
 *   still English (see the scope note below). A reviewer should say whether the
 *   mixed sentence is better than an all-English one for this particular
 *   notification, because that answer decides whether the backend templates are
 *   worth building before release or after.
 * * **The words a user has to find in Android's settings.**
 *   `zone.permissionBackground` quotes "Allow all the time" in English on
 *   purpose: that is the label on the phone. Likewise `push.serverOff` keeps
 *   `PUSH_ENABLED`. A reviewer should confirm the surrounding Bangla makes it
 *   clear those are labels to look for rather than words to understand.
 *
 * ## Why a hand-rolled catalogue and not i18next
 *
 * `react-i18next` and `i18n-js` both solve problems this app does not have:
 * namespace lazy-loading, a plugin pipeline, ICU message syntax, per-locale
 * plural rule tables. What is needed here is a lookup from key to string with
 * two locales, and the runtime for that is twenty lines.
 *
 * The part that is *not* a convenience is the typing below. `bn` is declared as
 * `Catalogue`, the shape derived from `en`, so **a missing Bangla string is a
 * compile error**. Every off-the-shelf library instead falls back to the base
 * locale at runtime, which means a half-translated screen ships looking fine in
 * development and shows a Bangla user an English sentence in the middle of a
 * Bangla paragraph. That failure is silent, and it is exactly the failure a
 * partially-translated app has.
 *
 * ## What is translated, and what is not
 *
 * Every user-visible string in the app, which is what the second slice did:
 * every screen, every dialog, every validation message, every screen-reader
 * label, the notification channel names Android lists in its own settings, and
 * the service layer's fallbacks for when the server sends no `detail`.
 *
 * Six things are **deliberately** left in English, and each for a reason rather
 * than for want of time:
 *
 * 1. **Prose composed by the backend.** `flag.mobilityStatement`, a cluster's
 *    `statement`, a news incident's `statement`, and the check-in push's title
 *    and body are written by `backend/app/policy/framing.py` and
 *    `backend/app/journeys/checkin.py`. They are forwarded verbatim — a client
 *    that rewrote them would be free to call a place dangerous, which is the one
 *    thing concept document §9 forbids. A Bangla reader therefore gets a Bangla
 *    frame around an English sentence in those three places. Finishing it means
 *    giving `framing.py` a Bangla template set, and that is the next slice.
 * 2. **The server's `detail`.** Preferred over every fallback in `err.*` and
 *    `net.*`, and it arrives in English. Same boundary, same fix.
 * 3. **`features/journey/escalation.ts`.** B10 is Nakib's work and is not to be
 *    edited in parallel. Its strings are listed in his file, not here.
 * 4. **"Meridian", and publisher names.** Proper nouns. `The Daily Star` is not
 *    translated for the same reason the app's own name is not.
 * 5. **The words on a government form.** `GdProfileScreen`'s Bengali field
 *    names and its two Bengali-numeral placeholders match the paper the user is
 *    copying onto. Matching the form beats matching the app.
 * 6. **Messages whose reader is a developer.** `supabase-storage.ts`'s size
 *    arithmetic, the `Avatar upload failed:` wrappers, and the diagnostic
 *    `reason` codes in the zone log (`os-error`, `task-threw`) stay English:
 *    they end up in a log or in a bug report, not in front of a user making a
 *    decision.
 *
 * `constants/app.constants.ts` still holds an `ERROR_MESSAGES` and a
 * `SUCCESS_MESSAGES` table. Neither has a single reader anywhere in the app —
 * they are inherited dead code, and translating them would have meant writing
 * Bangla for strings nobody will ever see.
 */

/**
 * Interpolation placeholders are `{name}`.
 *
 * No ICU, no pluralisation engine. Where a count changes the wording, the
 * catalogue carries both forms as separate keys and the call site picks — which
 * is more verbose and has the advantage of being legible to a translator who is
 * not also a programmer.
 */
export const en = {
  // ---- Actions that appear on more than one screen ---------------------
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.done': 'Done',
  'common.save': 'Save',
  'common.delete': 'Delete',
  'common.add': 'Add',
  'common.retry': 'Retry',
  'common.tryAgain': 'Try again',
  'common.ok': 'OK',
  'common.back': 'Back',
  'common.loading': 'Loading…',
  'common.justNow': 'just now',

  // ---- Being offline ---------------------------------------------------
  'offline.noInternet': 'No internet connection',
  'offline.networkHasNoInternet': 'This network has no internet',
  'offline.noMobileData': 'No mobile data',
  'offline.consequence': "Warnings can't update. SOS will offer to text your contacts.",
  'offline.recheck': 'Check the connection again',
  'offline.ariaSuffix':
    'Safety warnings cannot update while you are offline. SOS will offer to text your emergency contacts instead.',

  // ---- The map's status badge ------------------------------------------
  'map.offlineNoWarnings': 'Offline — no warnings for here',
  'map.couldNotLoad': 'Warnings could not load',
  'map.savedAge': 'Offline — saved {age}',
  'map.notUpdatingAge': 'Not updating — saved {age}',
  'map.riskFlags': '{count} risk flags',
  'map.reportAreas': '{count} report areas',
  // The news half of the same badge. D04's point is that ingestion is visible
  // as an event, so these say when it last ran rather than hiding it.
  'map.newsReplay': 'offline replay',
  'map.newsReading': 'reading news…',
  'map.newsNoRun': 'no news run yet',
  'map.newsJustNow': 'news just now',
  'map.newsMinutes': 'news {count} min ago',
  'map.newsHours': 'news {count} h ago',

  // ---- SOS, while it is happening --------------------------------------
  'sos.uploading': 'Uploading Evidence…',
  'sos.alerting': 'Alerting your contacts…',
  'sos.uploadingShort': 'Uploading evidence',
  'sos.alertingShort': 'Alerting contacts',
  'sos.percentComplete': '{percent}% Completed',
  'sos.doNotClose': 'Please do not close the app',
  'sos.doNotCloseSending': 'Evidence uploaded. Sending the alert — do not close the app.',
  'sos.keepUsingApp': 'Keep using the app',
  'sos.keepUsingAppHint': 'Hide this and keep using the app. Sending continues.',

  // ---- SOS, how it ended -----------------------------------------------
  'sos.sent': 'Help is on the way',
  'sos.notSent': 'Alert not sent',
  'sos.sentLead': 'Your location has gone out to your emergency contacts.',
  'sos.sentNobodyLead': 'Your location was recorded, but nobody was reachable.',
  'sos.factContacts': 'Contacts emailed',
  'sos.factSms': 'Contacts texted',
  // "Not sent", never "0". A zero is a measurement, and when SMS never ran
  // there is nothing to measure -- the same rule the map badge follows.
  'sos.smsNotSent': 'Not sent',
  'sos.smsCount': '{sent} of {attempted}',
  'sos.smsFailedNote': 'No text message went out. You can still text them yourself below.',
  'sos.factPolice': 'Police station',
  'sos.factVideo': 'Video',
  'sos.policeNoneInRange': 'None in range',
  'sos.videoAttached': 'Attached',
  'sos.videoNotRecorded': 'Not recorded',
  'sos.addAContact': 'Add an emergency contact in your profile so the next alert reaches someone.',
  'sos.sendingWithoutVideo': 'Sending without video',

  // ---- SOS by text message ---------------------------------------------
  'sms.button': 'Text my contacts instead',
  'sms.buttonAria': 'Text my emergency contacts instead',
  'sms.buttonHint':
    'Opens your messaging app with your location already written in. You still have to press send there.',
  // The most important string in this file. It must not be readable as "sent".
  'sms.opened':
    'Your messaging app is open with a text to {names}. Press send in that app — it has not gone yet.',
  'sms.noContacts':
    'No emergency contacts are saved on this phone, so there is nobody to text. Add one from your profile when you are back online.',
  'sms.noUsableNumber':
    'Your emergency contacts have no usable phone number saved. Add a mobile number to one of them from your profile.',
  'sms.unavailable':
    'This phone could not open its messaging app. Call your contact directly.',
  'sms.bodyHeadline': 'EMERGENCY: {who} needs help.',
  'sms.bodyAnonymous': 'A Meridian user',
  'sms.bodyLocation': 'Location: {lat}, {lon}',
  'sms.bodyNoLocation': 'Location: unavailable on this phone right now.',
  'sms.bodyTime': 'Time: {time}',
  'sms.bodyReason': 'Sent by SMS because: {reason}',
  'sms.bodySignature': 'Sent from Meridian.',

  // ---- The four tabs ---------------------------------------------------
  'tab.home': 'Home',
  'tab.map': 'Map',
  'tab.reports': 'Reports',
  'tab.profile': 'Profile',

  // ---- Signing in and up -----------------------------------------------
  'auth.loginTitle': 'Welcome back',
  'auth.loginSubtitle': 'Sign in to continue',
  'auth.registerTitle': 'Create account',
  'auth.registerSubtitle': 'Sign up to get started',
  'auth.email': 'Email',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.password': 'Password',
  'auth.passwordPlaceholder': 'At least 8 characters',
  'auth.fullName': 'Full name',
  'auth.fullNamePlaceholder': 'Your full name',
  'auth.phone': 'Phone number',
  'auth.confirmPassword': 'Confirm password',
  'auth.confirmPasswordPlaceholder': 'Type it again',
  'auth.login': 'Log in',
  'auth.register': 'Create account',
  'auth.noAccount': "Don't have an account?",
  'auth.signUp': 'Sign up',
  'auth.signUpAria': 'Sign up for an account',
  'auth.haveAccount': 'Already have an account?',
  'auth.loginAria': 'Log in to an existing account',
  'auth.errEmailRequired': 'Email is required',
  'auth.errEmailFormat': 'Invalid email format',
  'auth.errPasswordRequired': 'Password is required',
  'auth.errPasswordShort': 'Password must be at least 8 characters',
  'auth.errNameRequired': 'Full name is required',
  'auth.errPhoneRequired': 'Phone number is required',
  'auth.errPhoneFormat': 'Invalid Bangladesh phone number',
  'auth.errPasswordMismatch': 'Passwords do not match',

  // ---- The home screen -------------------------------------------------
  'home.welcome': 'Welcome back',
  'home.quickActions': 'Quick actions',
  'home.sosAria': 'Send an SOS',
  'home.sosTitle': 'SOS Emergency',
  'home.sosHint': 'Sends your location to your contacts',
  'home.actionReport': 'Report crime',
  'home.actionReportHint': 'Add a flag',
  'home.actionRoute': 'Plan a route',
  'home.actionRouteHint': 'Safer path',
  'home.actionMap': 'Live map',
  'home.actionMapHint': 'Risk nearby',
  'home.actionContacts': 'Contacts',
  'home.actionContactsHint': 'Who we call',
  'home.guardian': 'Guardian',
  'home.guardianAria': 'Open Guardian settings',
  'home.openGuardian': 'Open Guardian',
  'home.nothingArmed': 'Nothing is armed',
  'home.fullyProtected': 'Fully protected',
  'home.someArmed': '{active} of {total} armed',
  'home.rowZones': 'Risk zone alerts',
  // Two keys rather than a plural rule. See the note above `en`: the catalogue
  // carries each form and the call site picks, because a plural engine is one
  // more thing a translator has to understand before they can help.
  'home.zonesWatchingOne': 'Watching 1 zone nearby',
  'home.zonesWatchingMany': 'Watching {count} zones nearby',
  'home.zonesActiveNone': 'Active — nothing nearby to watch',
  // The honest reading of the one state that is a fault rather than a choice:
  // the user asked for zone alerts and the OS is not delivering them.
  'home.zonesNotRunning': 'Switched on, but not running',
  'home.rowVoice': 'Shout for help',
  'home.voiceOn': 'Listening for your phrases',
  'home.rowShake': 'Shake for help',
  'home.shakeOn': 'Watching for a hard shake',
  'home.off': 'Off',

  // ---- Profile ---------------------------------------------------------
  'profile.sectionAccount': 'Account',
  'profile.sectionSafety': 'Safety',
  'profile.noName': 'Your profile',
  'profile.noPhone': 'No phone number',
  'profile.editProfile': 'Edit profile',
  'profile.editProfileHint': 'Name, phone, photo',
  'profile.contacts': 'Emergency contacts',
  'profile.contactsHint': 'Who an SOS reaches',
  'profile.guardian': 'Guardian',
  'profile.guardianHint': 'Automatic SOS and zone alerts',
  'profile.hotWords': 'SOS hot words',
  'profile.hotWordsHint': 'Phrases that trigger an SOS',
  'profile.history': 'SOS history',
  'profile.historyHint': 'Every alert you have sent',
  'profile.alerts': 'Alerts',
  'profile.alertsHint': 'What to be told about, and whether it is working',
  'profile.status': 'System status',
  'profile.statusHint': 'Is your map up to date',
  'profile.appearance': 'Appearance',
  'profile.theme': 'Theme',
  'profile.themeHint': "System follows your phone's light and dark setting.",
  'profile.language': 'Language',
  'profile.languageHint': 'Choose English or Bangla, or follow your phone.',
  'profile.logout': 'Log out',
  'profile.signOutTitle': 'Sign out?',
  // Says what it costs, which "Are you sure?" does not.
  'profile.signOutMessage':
    'You will need your email and password to get back in. Any journey you ' +
    'are on keeps running.',
  'profile.signOutStay': 'Stay signed in',
  'profile.signOutGo': 'Sign out',
  'profile.signOutFailed': 'Could not sign out',
  'profile.signOutFailedDetail':
    'The server did not answer. Check your connection and try again.',

  // ---- Guardian: the three automatic triggers ---------------------------
  'guardian.title': 'Guardian',
  'guardian.intro':
    'Three ways Meridian can act without being asked. Each one needs a threshold ' +
    'that is different on every phone — watch the live reading, then set the line ' +
    'just under what you can reach.',

  // Zones
  'guardian.zonesSection': 'Risk zone alerts',
  'guardian.zonesRow': 'Warn me as I approach',
  'guardian.zonesRowSub':
    "Works with the app closed. The phone's own geofencing watches the zones, so " +
    'this costs very little battery.',
  'guardian.zonesSwitch': 'Zone alerts',
  'guardian.zonesSwitchHint':
    'Warns you when you walk towards a flagged road. Uses background location.',
  'guardian.lineMonitoring': 'System monitoring',
  'guardian.monitoringActive': 'Active',
  // Three states, not two: "nothing qualified" is a healthy outcome and showing
  // it as a fault made a working app look broken away from Dhaka.
  'guardian.monitoringIdle': 'Idle — nothing nearby to watch',
  'guardian.monitoringOff': 'Not running',
  'guardian.linePermission': 'Location permission',
  'guardian.permAlways': 'All the time',
  'guardian.permForeground': 'Only while app is open',
  'guardian.permNone': 'Not granted',
  'guardian.lineWatched': 'Zones being watched',
  'guardian.lineDropped': 'Not watched (over the limit)',
  'guardian.noneInRange':
    'No live risk flag within about 19 km of you, so there is nothing to watch. ' +
    'This is working correctly — zone alerts stay on and will pick up flags as ' +
    'soon as you are near some, or next time you open the app.',
  'guardian.chronicNote':
    'Historical-pattern zones are never watched — they cover kilometres and never ' +
    'expire, so a geofence on one would fire every time you left the house. ' +
    '{chronic} skipped for that reason, {minor} as too minor to interrupt you.',
  'guardian.refreshZones': 'Refresh zones',
  'guardian.refreshZonesHint':
    'Re-reads which roads are flagged now, so the phone stops watching ones that ' +
    'have cleared.',
  'guardian.permissions': 'Permissions',
  'guardian.permissionsHint': "Opens this app's permissions in your phone's settings.",
  'guardian.testZone': 'Test the nearest zone now',
  'guardian.testZoneHint':
    'Sends the real zone notification for the closest flagged road, without you ' +
    'having to walk there.',
  'guardian.testZoneNote':
    'Runs the real alert — same zones, same six-hour debounce, same notification. ' +
    'Only the "you moved" part is simulated.',

  // Voice
  'guardian.voiceSection': 'Voice SOS — shout a hot word',
  'guardian.voiceRowOn': 'Listening on this device',
  'guardian.voiceRowOff': 'Listen for my phrase',
  'guardian.voiceRowSub':
    'Only while the app is open — Android does not let any app hold the microphone ' +
    'in the background. No audio leaves the phone.',
  'guardian.voiceSwitch': 'Voice SOS',
  'guardian.voiceSwitchHint':
    'Listens for your hot word and raises an SOS when it hears it. Keeps the ' +
    'microphone on.',
  'guardian.installPack': 'Install an offline language pack',
  'guardian.installPackHint':
    'Lets the phone recognise your hot word without an internet connection.',
  'guardian.loudnessNow': 'Loudness now',
  'guardian.shoutThreshold': 'Shout threshold',
  'guardian.shoutThresholdHint':
    'Arm it, speak normally, then shout. Set the line between the two.',
  'guardian.heardLabel': 'Heard · stays on this phone',
  'guardian.heardNothing': 'Say something…',
  'guardian.manageHotWords': 'Manage my hot words',

  // Shake
  'guardian.shakeSection': 'Shake SOS',
  'guardian.shakeRow': 'Shake hard to call for help',
  'guardian.shakeRowSub':
    'Only while the app is open. Nothing is recorded until it triggers.',
  'guardian.shakeSwitch': 'Shake SOS',
  'guardian.shakeSwitchHint': 'Raises an SOS when you shake the phone hard.',
  'guardian.shakeForceNow': 'Shake force now',
  'guardian.shakeThreshold': 'Shake threshold',
  'guardian.shakeThresholdHint':
    'Shake as you would in an emergency, read the peak, then set the line below ' +
    'it. Resting is about 1g.',

  // The safety net
  'guardian.netSection': 'When something triggers',
  'guardian.countdownRow': '5-second cancel window',
  'guardian.countdownRowSub':
    'Still automatic — no tap needed. Turn this off to send the instant a trigger ' +
    'fires, once you trust your thresholds.',
  'guardian.countdownSwitch': 'Countdown before an automatic SOS',
  'guardian.countdownSwitchHint':
    'On, an automatic SOS waits a few seconds so you can cancel it. Off, it sends ' +
    'straight away.',
  'guardian.netNote':
    'Either way, an SOS records a short video, takes your location, and emails ' +
    'your emergency contacts. Set those up first or there is nobody to alert.',

  // Zone log
  'guardian.logSection': 'Zone alert history',
  'guardian.logEmpty':
    'Nothing yet. Every zone crossing is listed here — including the ones that were ' +
    'suppressed, with the reason, so you can tell "it worked and stayed quiet" from ' +
    '"it never fired".',
  'guardian.logNotified': 'notified',
  'guardian.logSuppressed': 'suppressed: {reason}',
  'guardian.clearLog': 'Clear history',
  'guardian.clearLogAria': 'Clear zone alert history',
  'guardian.clearLogHint': 'Deletes the list of zone alerts this phone has shown.',

  // Guardian dialogs
  'guardian.permNeededTitle': 'Location permission needed',
  'guardian.permNeededBackground':
    'Zone alerts need location access "all the time". Android only offers that in ' +
    "system settings — open Meridian's permissions and choose \"Allow all the " +
    'time", then switch this on again.',
  'guardian.permNeededPlain':
    'Meridian needs location access to know when you are near a flagged road.',
  'guardian.notNow': 'Not now',
  'guardian.openSettings': 'Open settings',
  'guardian.nothingToWatchTitle': 'Nothing to watch yet',
  'guardian.nothingToWatchMessage':
    'No live risk flags near you cleared the threshold, so there is nothing to ' +
    'monitor. Zone alerts are on and will pick up new flags next time you open the app.',
  'guardian.zoneStartFailed': 'Could not start zone alerts',
  'guardian.zoneStartFailedDetail':
    'Something went wrong starting them. Zone alerts are still off.',
  'guardian.testSent': 'Zone alert sent',
  'guardian.testNothingSent': 'Nothing sent',
  'guardian.testFailed': 'Could not send the test',
  'guardian.testFailedDetail': 'Something went wrong sending it.',
  'guardian.refreshFailed': 'Could not refresh the zones',
  'guardian.refreshFailedDetail':
    'The server did not answer. The zones you have are unchanged.',
  'guardian.packTitle': 'Offline language pack',
  'guardian.packOpened':
    'Android has opened its download dialog. Finish it, then come back and arm ' +
    'Voice SOS again — the system does not tell the app when it is done.',
  'guardian.packFailed': 'Could not request the language pack',
  'guardian.packFailedDetail':
    'Android did not respond to the request. Voice SOS is unchanged.',

  // ---- The shared vocabulary -------------------------------------------
  //
  // Keyed off `types/contracts/crime.ts`, whose own header says this is where
  // Bangla should go. The eight categories and three statuses are drawn on the
  // map, in the report list, on the report sheet and in a screen reader's
  // announcement of each, so they have to translate in one place or disagree
  // with themselves in four.
  //
  // The key names match the database values exactly, which is what lets
  // `crimeLabel` and `statusLabel` build the key from the row.
  'crime.theft': 'Theft',
  'crime.assault': 'Assault',
  'crime.harassment': 'Harassment',
  'crime.vandalism': 'Vandalism',
  'crime.burglary': 'Burglary',
  'crime.robbery': 'Robbery',
  'crime.fraud': 'Fraud',
  'crime.other': 'Other',
  'status.filed': 'On record',
  'status.withdrawn': 'Withdrawn',
  'status.removed': 'Removed',
  // Gregorian months, short form. Bangla uses its own abbreviations for these
  // rather than the Bengali calendar's month names, which would be a different
  // date entirely.
  'month.1': 'Jan',
  'month.2': 'Feb',
  'month.3': 'Mar',
  'month.4': 'Apr',
  'month.5': 'May',
  'month.6': 'Jun',
  'month.7': 'Jul',
  'month.8': 'Aug',
  'month.9': 'Sep',
  'month.10': 'Oct',
  'month.11': 'Nov',
  'month.12': 'Dec',

  // ---- My reports ------------------------------------------------------
  'reports.title': 'My Reports',
  'reports.addAria': 'Report something new',
  'reports.loading': 'Loading reports...',
  'reports.empty': 'No reports yet',
  'reports.emptyHint': 'Tap + to report a crime in your area',
  'reports.pullToRefresh': 'Pull down to refresh',
  'reports.notAuthenticated': 'User not authenticated',
  'reports.loadFailed': 'Failed to load reports',
  'reports.noLocation': 'Location not specified',
  'reports.cardAria': '{category}, {status}. {title}',
  'reports.cardHint': 'Opens the full report.',

  // ---- Filing a report -------------------------------------------------
  'addReport.title': 'Report Crime',
  'addReport.category': 'Crime Category *',
  'addReport.fieldTitle': 'Title *',
  'addReport.titlePlaceholder': 'Brief title of the incident',
  'addReport.description': 'Description *',
  'addReport.descriptionPlaceholder': 'Provide detailed description of what happened...',
  'addReport.when': 'Date & Time of Incident *',
  'addReport.where': 'Select Location on Map *',
  'addReport.useCurrent': 'Use Current',
  'addReport.locating': 'Locating...',
  'addReport.useCurrentAria': 'Use my current location',
  'addReport.findingAria': 'Finding your location',
  'addReport.searchPlaceholder': 'Search for a place...',
  'addReport.searchAria': 'Search for this place',
  'addReport.submit': 'Submit Report',
  'addReport.submitting': 'Submitting...',
  'addReport.submitAria': 'Submit report',
  'addReport.submittingAria': 'Submitting your report',
  'addReport.doneDateAria': 'Done choosing the date',
  'addReport.doneTimeAria': 'Done choosing the time',
  'addReport.noAddress': 'Location address not available',

  // The vision feature
  'addReport.aiTitle': 'AI Crime Detection',
  'addReport.capture': 'Capture Crime Scene',
  'addReport.captureAria': 'Add a photo of the scene',
  'addReport.captureHint': 'Take a photo or choose one from your library.',
  'addReport.removePhotoAria': 'Remove this photo',
  'addReport.analysing': 'Analyzing image...',
  'addReport.whatPhotoShows': 'What the photo shows',
  'addReport.peopleVisible': 'People visible',
  'addReport.suggestedCategory': 'Suggested category ({confidence})',
  'addReport.suggestedBecause': 'Because {reason}.',
  'addReport.agrees': 'Matches what you wrote',
  'addReport.disagrees':
    'Your description mentions something different — worth a second look',
  'addReport.noSuggestion': 'No category suggested',
  'addReport.noSuggestionWhy':
    'Nothing in this photo points to a specific category. A photograph cannot ' +
    'show intent or who started something, so please choose the category yourself.',
  'addReport.youDecide':
    'You decide what gets filed. This is a suggestion from the photo — change it freely.',
  // Which tier answered. A replayed or offline answer is labelled rather than
  // passed off as a live one.
  'engine.gemini': 'live',
  'engine.replay': 'rehearsed',
  'engine.ollama': 'on this device',
  'engine.none': 'unavailable',
  // The seven cues the model answers, and the three answers it can give.
  'cue.physical_confrontation': 'Physical confrontation',
  'cue.weapon_visible': 'Weapon visible',
  'cue.property_damage': 'Property damage',
  'cue.forced_entry': 'Forced entry',
  'cue.unwanted_pursuit': 'Unwanted pursuit',
  'cue.struggle_over_property': 'Struggle over property',
  'cue.goods_concealed': 'Goods concealed',
  'cue.yes': 'yes',
  'cue.no': 'no',
  // Amber rather than grey, because it is a real answer and not a missing one.
  'cue.unclear': 'unclear',

  // Filing dialogs
  'addReport.noPlaceTitle': 'No such place',
  'addReport.noPlaceMessage': 'Nothing matched that search. Try a landmark or a road name.',
  'addReport.searchFailed': 'Could not search',
  'addReport.searchFailedDetail':
    'The server did not answer. Check your connection and try again.',
  'addReport.cameraNeeded': 'Camera access needed',
  'addReport.cameraNeededDetail':
    'Meridian needs the camera to attach a photo to this report.',
  'addReport.photoFailed': 'Could not take the photo',
  'addReport.galleryNeeded': 'Photo access needed',
  'addReport.galleryNeededDetail': 'Meridian needs your photos to attach one to this report.',
  'addReport.galleryFailed': 'Could not open your photos',
  'addReport.analysisFailed': 'Could not analyse the photo',
  'addReport.analysisFailedDetail': 'No analysis is available right now.',
  'addReport.somethingWrong': 'Something went wrong.',
  'addReport.addPhotoTitle': 'Add a photo',
  'addReport.addPhotoMessage':
    'Meridian will read it and suggest a category. You can change anything it suggests.',
  'addReport.takePhoto': 'Take a photo',
  'addReport.choosePhoto': 'Choose from your photos',
  'addReport.needCategoryTitle': 'Pick a category',
  'addReport.needCategoryMessage': 'Choose what kind of incident this was.',
  'addReport.needTitleTitle': 'Add a title',
  'addReport.needTitleMessage': 'One line saying what happened.',
  'addReport.needDescriptionTitle': 'Add a description',
  'addReport.needDescriptionMessage': 'What happened, in your own words.',
  'addReport.needLocationTitle': 'Pick a location',
  'addReport.needLocationMessage':
    'Tap the map, search for a place, or use your current location.',
  'addReport.submittedTitle': 'Report submitted',
  'addReport.submittedGd':
    'Do you want to file this with the police? Meridian can write the General ' +
    'Diary application in formal Bangla — you read it, approve it and take it ' +
    'to the thana.',
  'addReport.submittedPlain': 'Thank you. It is on the map for other people now.',
  'addReport.createGd': 'Create General Diary',
  'addReport.notNow': 'Not now',
  'addReport.submitFailed': 'Could not submit the report',
  'addReport.submitFailedDetail': 'The server did not answer. Nothing was lost — try again.',
  'addReport.cannotFindYou': 'Cannot find you',
  'addReport.cannotFindYouDetail':
    'Your phone did not report a location. Check that location is on, or tap the ' +
    'map instead.',
  // Appended to whichever analysis failure happened. The photo surviving the
  // failure is the part worth saying: otherwise a person retakes it.
  'addReport.photoStillAttachedForm':
    '\n\nYour photo is still attached — fill the form in yourself.',
  'addReport.photoStillAttached': '\n\nYour photo is still attached.',

  // ---- Long month names, for the report sheet --------------------------
  'monthLong.1': 'January',
  'monthLong.2': 'February',
  'monthLong.3': 'March',
  'monthLong.4': 'April',
  'monthLong.5': 'May',
  'monthLong.6': 'June',
  'monthLong.7': 'July',
  'monthLong.8': 'August',
  'monthLong.9': 'September',
  'monthLong.10': 'October',
  'monthLong.11': 'November',
  'monthLong.12': 'December',

  // ---- One report, in full ---------------------------------------------
  'detail.title': 'Report Details',
  'detail.loading': 'Loading report details...',
  'detail.loadFailed': 'Failed to load report details',
  'detail.notFound': 'Report not found',
  'detail.retryAria': 'Try loading this report again',
  'detail.goBack': 'Go Back',
  'detail.goBackAria': 'Go back',
  'detail.category': 'Category',
  'detail.titleField': 'Title',
  'detail.description': 'Description',
  'detail.evidencePhoto': 'Evidence photo',
  'detail.photoUnavailable': 'Photo unavailable. It may have been removed.',
  'detail.readBy': 'Read by {engine}',
  'detail.suggested': 'suggested {category}',
  'detail.noneSuggested': 'no category suggested',
  'detail.reporterFiled': 'reporter filed {category}',
  'detail.when': 'Incident Date & Time',
  'detail.where': 'Location',
  'detail.reported': 'Reported: ',
  'detail.gd': 'General Diary',
  'detail.gdSubtitle': 'Turn this report into a formal Bangla GD application',
  'detail.gdHint':
    'Turns this report into a formal Bangla GD application you can print and file.',
  'detail.withdrawAria': 'Withdraw this report',
  'detail.deleteAria': 'Delete this report',
  'detail.withdrawTitle': 'Withdraw this report?',
  'detail.withdrawMessage':
    'This keeps your report but stops it counting toward what other people see ' +
    'on the map. You can still delete it afterwards.',
  'detail.keepIt': 'Keep it',
  'detail.withdraw': 'Withdraw',
  'detail.alreadyWithdrawn': 'Already withdrawn',
  'detail.alreadyWithdrawnDetail': 'This report is no longer on record.',
  'detail.withdrawFailed': 'Could not withdraw it',
  'detail.unchanged': 'The server did not answer. Your report is unchanged.',
  'detail.deleteTitle': 'Delete this report?',
  // Names what is lost rather than asking "are you sure": the corroboration is
  // the part somebody would not think of, and it is not recoverable.
  'detail.deleteMessage':
    'The report and anything it contributed to the map go for good. This cannot ' +
    'be undone.',
  'detail.deleteFailed': 'Could not delete it',

  // ---- SOS history -----------------------------------------------------
  'history.title': 'SOS History',
  'history.empty': 'No SOS alerts yet',
  'history.loadFailed': 'Could not load your SOS history.',
  'history.delivered': 'Delivered',
  'history.notDelivered': 'Not delivered',
  // A third state, deliberately: rows written before delivery was recorded
  // genuinely do not know, and "Not delivered" would be a false claim.
  'history.notRecorded': 'Delivery not recorded',
  'history.nobodyNotified': 'No contacts were notified',
  'history.videoAttached': 'Video attached',
  'history.voiceActivated': 'Voice activated',

  // ---- SOS hot words ---------------------------------------------------
  'hotWords.title': 'SOS Hot Words',
  'hotWords.armVoice': 'Arm Voice SOS',
  'hotWords.armVoiceHint':
    'Listening, the shout threshold and the live meter are on the Guardian screen.',
  'hotWords.placeholder': 'Enter SOS hot word or phrase...',
  'hotWords.dictateAria': 'Dictate a hot word',
  'hotWords.listeningAria': 'Listening',
  'hotWords.loadFailed': 'Could not load your phrases',
  'hotWords.loadFailedDetail':
    'The server did not answer. Check your connection and try again.',
  'hotWords.cannotUse': 'Cannot use that phrase',
  'hotWords.addFailed': 'Could not add that phrase',
  'hotWords.addFailedDetail': 'The server did not answer. Your phrases are unchanged.',
  'hotWords.deleteTitle': 'Delete this phrase?',
  'hotWords.deleteMessage': 'Saying it out loud will no longer raise an SOS.',
  'hotWords.deleteFailed': 'Could not delete that phrase',
  'hotWords.deleteFailedDetail': 'The server did not answer. The phrase is still active.',
  'hotWords.nothingHeard': 'Nothing heard',
  'hotWords.nothingHeardDetail': 'Try again, and speak clearly.',
  'hotWords.cannotDictate': 'Cannot dictate on this phone',
  'hotWords.cannotDictateDetail': 'Type the phrase instead.',

  // ---- The five seconds before an automatic SOS goes -------------------
  //
  // The most important dialog in the product. `sos.sending` is a statement of
  // fact about something already in progress, and the Cancel button beside it
  // is the only way to stop it -- so neither string may read as a question.
  'countdown.title': 'Sending SOS',
  'countdown.detail': 'Your location and a short video will go to your emergency contacts.',
  'countdown.cancelAria': 'Cancel the SOS',
  'countdown.sendNow': 'Send now',
  'countdown.sendNowAria': 'Send the SOS now',

  // ---- Alert preferences -----------------------------------------------
  'alerts.title': 'Alerts',
  'alerts.allowBackground': 'Allow background delivery',
  'alerts.allowBackgroundAria': 'Allow Meridian to run unrestricted',
  // The honest limit, stated first because it is the one a user would
  // otherwise assume the opposite of.
  'alerts.locationNotice':
    'Alerts are based on where the app last had your location — Meridian does not ' +
    'track you in the background, so it cannot warn you as you walk toward ' +
    'something. Open the app to refresh your position.',
  'alerts.locationMaxAge': ' A position older than {hours} hours is not used.',
  'alerts.whatSection': 'What to alert me about',
  'alerts.nowTitle': 'Happening now',
  'alerts.nowSubtitle': 'A road affected near where you last were',
  'alerts.laterTitle': 'Expected later today',
  'alerts.laterSubtitle': 'Announced in advance — a road due to be blocked',
  'alerts.chronicTitle': 'Historical patterns',
  'alerts.chronicSubtitle': 'Long-term records, not live events. Off by default.',
  'alerts.severitySection': 'How much is worth a buzz',
  'alerts.sev20': 'Everything',
  'alerts.sev20Hint': 'Including minor delays',
  'alerts.sev40': 'Moderate and above',
  'alerts.sev40Hint': 'The default',
  'alerts.sev60': 'Serious only',
  'alerts.sev60Hint': 'Fewer alerts',
  'alerts.sev80': 'Severe only',
  'alerts.sev80Hint': 'Rarely',
  'alerts.chipAria': '{label}. {hint}',
  'alerts.quietSection': 'Quiet hours',
  'alerts.quietTitle': 'Silence {start}:00 – {end}:00',
  'alerts.quietSubtitle': 'Dhaka time. Emergency SOS is never silenced.',
  // Phrased as a promise rather than a setting, because it is one: the user
  // cannot raise it. Two keys, because one alert an hour is not "1 alerts".
  'alerts.capOne':
    'At most 1 alert per hour, whatever happens. You can ask for fewer, never more.',
  'alerts.capMany':
    'At most {count} alerts per hour, whatever happens. You can ask for fewer, ' +
    'never more.',
  'alerts.test': 'Send me a test alert',
  'alerts.testing': 'Sending…',
  'alerts.testAria': 'Send me a test alert',
  'alerts.testingAria': 'Sending a test alert',
  'alerts.historySection': 'Recent alerts',
  'alerts.historyEmpty':
    'Nothing yet. Anything Meridian sends you will be listed here, including why ' +
    'it was or was not delivered.',
  'alerts.loadFailed': 'Could not load your alert settings',
  'alerts.loadFailedDetail': 'The server did not answer. Your settings are unchanged.',
  'alerts.saveFailed': 'That change was not saved',
  'alerts.saveFailedDetail': 'The server rejected it. The setting is back as it was.',
  'alerts.chronicConfirmTitle': 'Turn on historical alerts?',
  'alerts.chronicConfirmMessage':
    'These are long-term patterns, not events happening now. They cover large ' +
    'areas, there are many of them, and they share your hourly alert limit with ' +
    'alerts about live incidents.',
  'alerts.leaveOff': 'Leave it off',
  'alerts.turnOn': 'Turn on',
  'alerts.cannotOpenSetting': 'Could not open that setting',
  'alerts.cannotOpenSettingDetail':
    'Open Settings, then Apps, then Meridian, then Battery, and choose Unrestricted.',
  'alerts.testSent': 'Test alert sent',
  'alerts.testNothingSent': 'Nothing sent',
  'alerts.testFailed': 'Could not send the test',
  'alerts.noAnswer': 'The server did not answer.',

  // ---- Edit profile ----------------------------------------------------
  'edit.title': 'Edit Profile',
  'edit.avatarHint': 'Tap to change profile picture',
  'edit.changePhotoAria': 'Change your profile photo',
  'edit.addPhotoAria': 'Add a profile photo',
  'edit.photoNeeded': 'Photo access needed',
  'edit.photoNeededDetail': 'Meridian needs your photos to set a profile picture.',
  'edit.uploadFailed': 'Could not upload that picture',
  'edit.uploadFailedDetail': 'The server did not answer. Try again.',
  'edit.needName': 'Add your name',
  'edit.needNameDetail': 'This is the name your contacts see on an alert.',
  'edit.badNumber': 'That number does not look right',
  'edit.badNumberLength': 'A Bangladeshi mobile number is 11 digits, starting 01.',
  'edit.badNumberPrefix': 'A Bangladeshi mobile number starts with 01.',
  'edit.badNumberFormat': 'Check it against the format 01XXXXXXXXX.',
  'edit.saved': 'Profile saved',
  'edit.saveFailed': 'Could not save your profile',
  'edit.saveFailedDetail': 'The server did not answer. Nothing was changed.',
  'edit.notAuthenticated': 'User not authenticated',
  'edit.noEmail': 'User email not found',
  'edit.needAllThree': 'Fill in all three fields',
  'edit.needAllThreeDetail': 'Current password, new password, and the new one again.',
  'edit.needCurrent': 'Enter your current password',
  'edit.needCurrentDetail': 'This proves the account is yours.',
  'edit.tooShort': 'Too short',
  'edit.tooShortDetail': 'A password needs at least 8 characters.',
  'edit.mismatch': 'Those do not match',
  'edit.mismatchDetail': 'Type the new password the same way twice.',
  'edit.sameAsCurrent': 'That is your current password',
  'edit.sameAsCurrentDetail': 'Choose a different one.',
  'edit.wrongPassword': 'That password is not right',
  'edit.wrongPasswordDetail': 'Check your current password and try again.',
  'edit.passwordChanged': 'Password changed',
  'edit.passwordChangedDetail': 'Use the new one next time you sign in.',
  'edit.passwordFailed': 'Could not change your password',
  'edit.passwordFailedDetail': 'The server did not answer. Your password is unchanged.',
  'edit.profileSection': 'Profile Information',
  'edit.email': 'Email',
  'edit.emailLocked': 'Email cannot be changed',
  'edit.name': 'Name',
  'edit.namePlaceholder': 'Enter your name',
  'edit.phone': 'Phone',
  'edit.phonePlaceholder': 'Enter your phone number',
  'edit.passwordSection': 'Change Password',
  'edit.currentPassword': 'Current Password',
  'edit.currentPasswordPlaceholder': 'Enter current password',
  'edit.newPassword': 'New Password',
  'edit.newPasswordPlaceholder': 'Enter new password (min 6 characters)',
  'edit.confirmPassword': 'Confirm New Password',
  'edit.confirmPasswordPlaceholder': 'Confirm new password',
  'edit.save': 'Save Changes',
  'edit.saveAria': 'Save changes',

  // ---- The General Diary -----------------------------------------------
  //
  // The GD screens are bilingual by design and stay that way: the field names
  // are the official form's own Bangla, because that is what the duty officer
  // will be looking at, and the line under each one explains it in the reader's
  // language. Only the explanation translates.
  'gd.title': 'General Diary',
  'gd.yourDetailsAria': 'Your details for the form',
  'gd.detailsMissing': 'Your GD details are missing',
  'gd.detailsMissingHint':
    'The General Diary form asks for these above your statement. You type them ' +
    'once and every GD you make uses them. You can still read and approve the ' +
    'draft without them — but it cannot be printed.',
  'gd.addDetails': 'Add your details',
  'gd.addDetailsHint':
    'The official form needs your name, address and NID. They are not stored ' +
    'until you enter them.',
  'gd.writeTitle': 'Write the General Diary',
  'gd.generate': 'Generate GD',
  'gd.generateAria': 'Generate General Diary',
  'gd.generateHint':
    'Writes a Bangla draft from the report you filed. You can edit it before ' +
    'approving.',
  'gd.addressedTo': 'Addressed to the officer-in-charge of',
  'gd.noStation': 'No station chosen yet',
  'gd.change': 'Change',
  'gd.changeStationAria': 'Change the police station',
  'gd.searchStations': 'Search police stations',
  'gd.cancelStationAria': 'Cancel choosing a station',
  'gd.edit': 'Edit',
  'gd.editStatementAria': 'Edit the Bangla statement',
  'gd.discardAria': 'Discard my changes to the statement',
  'gd.saveStatementAria': 'Save my changes to the statement',
  'gd.officerWillAsk': 'The duty officer will ask you for',
  'gd.officerWillAskHint':
    'Add anything you actually know by tapping Edit. Leave the rest — you cannot ' +
    'invent a detail on a police document.',
  'gd.beforePrint': 'Before you can print or copy',
  'gd.beforePrintHint': 'You are the one signing this. Read it to the end, then approve it.',
  'gd.approveRead': 'I have read this — approve',
  'gd.approveScroll': 'Scroll to the end to approve',
  'gd.approveReadAria': 'I have read this. Approve the statement.',
  'gd.approveScrollAria': 'Approve the statement. Read to the end of it first.',
  'gd.saveEditFirst': 'Save your edit first.',
  'gd.approved': 'Approved — ready to file',
  'gd.print': 'Print the form',
  'gd.printHint': 'Print two copies, sign both, and hand them to the duty officer.',
  'gd.copy': 'Copy for the Online GD app',
  'gd.copyAria': 'Copy the statement for the Online GD app',
  'gd.copyHint': 'Copies the Bangla text so you can paste it into the police website.',
  'gd.gotNumber': 'Got a GD number?',
  'gd.numberPlaceholder': 'GD no.',
  'gd.saveNumberAria': 'Save the GD number',
  'gd.whereElse': 'Where else you can take this',
  // The number is spelled out digit by digit so a reader does not say "nine
  // hundred and ninety-nine", and the reason is included because the rows
  // differ only by it.
  'gd.callAria': 'Call {label} on {digits}. {reason}',
  'gd.regenerate': 'Write it again from my report',
  'gd.regenerateAria': 'Write the statement again from my report',
  'gd.regenerateHint': 'Replaces the draft above, including any edits you have made to it.',
  'gd.working': 'Writing your General Diary…',
  'gd.saving': 'Saving…',
  'gd.approving': 'Approving…',
  'gd.loadFailed': 'Could not load this draft',
  'gd.loadFailedDetail': 'The server did not answer. Check your connection and try again.',
  'gd.writeFailed': 'Could not write the narrative',
  'gd.saveFailed': 'Could not save your change',
  'gd.approveFailed': 'Could not approve it',
  'gd.printBlocked': 'Your GD details are missing',
  'gd.printBlockedDetail':
    'The form needs your name, mobile, NID, parents’ names and both addresses ' +
    'before it can be printed.',
  'gd.notNow': 'Not now',
  'gd.addThem': 'Add them',
  'gd.printFailed': 'Could not print',
  'gd.printFailedDetail': 'Printing is not available on this phone.',
  'gd.copied': 'Copied',
  'gd.copiedDetail':
    'In the Online GD app choose অন্যান্য আবেদন, then সাধারন ডায়রী করার আবেদন, ' +
    'and paste this into বিবরণ.',

  // The identity block. The Bangla name is the form's; the gloss is the reader's.
  'gdField.full_name': 'নাম — your name as you will sign it',
  'gdField.phone': 'মোবাইল — mobile number',
  'gdField.gd_nid': 'জাতীয় পরিচয় পত্র নং — NID number',
  'gdField.gd_father_name': 'পিতার নাম — father’s name',
  'gdField.gd_mother_name': 'মাতার নাম — mother’s name',
  'gdField.gd_permanent_address': 'ঠিকানা (স্থায়ী) — permanent address',
  'gdField.gd_present_address': 'ঠিকানা (বর্তমান) — present address',

  // ---- GD details form -------------------------------------------------
  'gdProfile.title': 'GD details',
  'gdProfile.intro':
    'The official General Diary form asks for these above your statement. You ' +
    'type them once and every GD you generate uses them.',
  'gdProfile.note':
    'These stay on your account and are only used to fill the form. They are ' +
    'never sent to the AI that writes your statement.',
  'gdProfile.saveAria': 'Save your details',
  'gdProfile.loadFailed': 'Could not load your details',
  'gdProfile.saveFailed': 'Could not save your details',
  'gdProfile.fullName': 'Your full name, as you will sign it',
  'gdProfile.phone': 'Mobile number',
  'gdProfile.nid': 'National ID number',
  'gdProfile.fatherName': "Father's name",
  'gdProfile.motherName': "Mother's name",
  'gdProfile.permanentAddress': 'Permanent address',
  'gdProfile.presentAddress': 'Present address',

  // ---- Helplines -------------------------------------------------------
  // Real national numbers. The labels and the reasons are what a person reads
  // before deciding which one to ring, so they translate; the numbers do not.
  'channel.emergency': 'National Emergency Service',
  'channel.emergencyReason': 'If it is happening now, or anyone is hurt',
  'channel.vawc': 'Violence against women and children',
  'channel.vawcReason': 'The national helpline',
  'channel.cyberWomen': 'Police Cyber Support for Women',
  'channel.cyberWomenReason': 'If any of it happened online',
  'channel.cid': 'CID Cyber Police Centre',
  'channel.cidReason': 'Online fraud and cybercrime',
  'channel.onlineGd': 'Online GD help line',
  'channel.onlineGdReason': 'If the police app will not let you register or submit',

  // ---- Durations and ages ----------------------------------------------
  //
  // One set for the whole app. Three files were formatting these separately
  // before B20's second slice — the flag sheet, the status page and the
  // navigation banner — and they already disagreed in English ("3 h ago" vs
  // "3 hours ago"), which is the kind of drift a shared catalogue stops rather
  // than merely translates.
  //
  // Singular and plural are separate keys throughout. Bangla does not form a
  // plural by adding 's', so `{n} day{s}` cannot be expressed as one string.
  'dur.minutes': '{count}m',
  'dur.hours': '{count}h',
  'dur.hoursMinutes': '{hours}h {minutes}m',
  'dur.day': '1 day',
  'dur.days': '{count} days',
  'dur.metres': '{count} m',
  'dur.km': '{count} km',
  'dur.underMinute': '<1 min',
  'dur.min': '{count} min',
  'dur.hourMin': '{hours} h {minutes} min',
  'ago.justNow': 'just now',
  'ago.minutes': '{count} min ago',
  'ago.hours': '{count} h ago',
  'ago.days': '{count} days ago',
  'ago.oneMinute': '1 minute ago',
  'ago.manyMinutes': '{count} minutes ago',
  'ago.oneHour': '1 hour ago',
  'ago.manyHours': '{count} hours ago',
  'ago.oneDay': '1 day ago',
  'ago.manyDays': '{count} days ago',
  'ago.neverRun': 'never run',

  // ---- The time control above the map ----------------------------------
  'asOf.now': 'Now',
  'asOf.tomorrow': 'Tomorrow',
  'asOf.plus3': '+3h',
  'asOf.plus6': '+6h',
  'asOf.plus12': '+12h',
  'asOf.plus2days': '+2 days',
  'asOf.liveOne': 'Live · 1 flag',
  'asOf.liveMany': 'Live · {count} flags',
  'asOf.atOne': '{when} · 1 flag',
  'asOf.atMany': '{when} · {count} flags',
  'asOf.atScheduled': '{when} · {count} flags, {scheduled} scheduled',

  // ---- Severity bands --------------------------------------------------
  'band.severe': 'Severe',
  'band.high': 'High',
  'band.moderate': 'Moderate',
  'band.low': 'Low',

  // ---- What a flag is about --------------------------------------------
  //
  // Deliberately NOT a literal translation of every `IncidentKind`: `clash`
  // reads as "Disruption" in English too, because the kind is an internal
  // routing decision and the product does not characterise events to users.
  // That commitment is `framing.py`'s, and it has to survive translation — a
  // Bangla word for "clash" here would break it in one language only.
  'kind.road_accident': 'Road incident',
  'kind.fire': 'Fire service activity',
  'kind.blockade': 'Road closure',
  'kind.procession': 'Large gathering',
  'kind.clash': 'Disruption',
  'kind.waterlogging': 'Standing water',
  'kind.construction': 'Road works',
  'kind.utility_outage': 'Utility works',
  'kind.chronic': 'Recurring condition',
  'kind.other': 'Disruption',

  // ---- The flag detail sheet -------------------------------------------
  'flag.scheduled': 'Scheduled',
  'flag.confirmedOne': 'Confirmed · 1 source',
  'flag.confirmedMany': 'Confirmed · {count} sources',
  'flag.unconfirmedOne': 'Unconfirmed · 1 source',
  'flag.unconfirmedMany': 'Unconfirmed · {count} sources',
  'flag.category': 'Category',
  'flag.scheduledFor': 'Scheduled for',
  'flag.announced': 'Announced',
  'flag.observed': 'Observed',
  'flag.confirmed': 'Confirmed',
  'flag.timeNotRecorded': 'time not recorded',
  'flag.severityObserved': 'Severity when observed',
  'flag.severityNow': 'Severity now',
  'flag.remaining': 'Remaining',
  'flag.remainingValue': '{percent}% of original',
  'flag.score': '{value}/100',
  'flag.halfLife': 'Half-life',
  'flag.leavesMap': 'Leaves the map',
  'flag.leavesIn': 'in {time}',
  'flag.expired': 'expired',
  'flag.area': 'Area',
  'flag.radiusKm': '{value} km radius',
  'flag.radiusM': '{value} m radius',
  'flag.source': 'Source',
  'flag.sources': 'Sources',
  'flag.sourceAria': '{outlet}{ago}{title}',
  'flag.footnoteConfirmed':
    'Reported independently by {count} publishers, so this counts at full weight ' +
    'in routing.',
  'flag.footnoteUnconfirmed':
    "A single publisher's account, not yet corroborated. It is shown — hollow and " +
    'dashed on the map — and counted at {percent}% weight, never hidden. One ' +
    'source never confirms anything.',
  'flag.footnoteDecay':
    'Severity decays on its own. Nothing here is a judgement about a place or the ' +
    'people in it — only about getting through it.',

  // ---- The route comparison card ---------------------------------------
  'route.recommended': 'Recommended',
  'route.option': 'Option {n}',
  'route.tabAria': '{name}, safety {score} out of 100',
  // NN/100, not a percentage. See the card's module docstring.
  'route.score': '{value}/100',
  'route.safety': 'safety',
  'route.distance': 'distance',
  'route.flagOne': 'flag',
  'route.flagMany': 'flags',
  // The label carries where the number came from, so a calibration is never
  // mistaken for a measurement.
  'route.fromRoadMap': 'from the road map',
  'route.walkingEstimate': 'walking estimate',
  'route.inTraffic': 'in traffic (est.)',
  'route.onlyOne':
    'Only one sensible route exists between these points, so there is nothing to ' +
    'compare. Nothing on it was worth a detour.',
  'route.relaxed':
    'Every available route exceeds your safety preference. These are shown ' +
    'best-first rather than hiding them.',
  'route.enginePublicDemo':
    'Routed by a public demo server — the local routing engine did not answer.',
  'route.engineStraightLine':
    'No routing engine answered. This is a straight-line estimate, not a road route.',
  'route.historicalPattern': 'historical pattern',
  'route.sourceOne': '1 source',
  'route.sourceMany': '{count} sources',
  'route.unconfirmedSuffix': ', unconfirmed',
  'route.communityReports': 'Community reports',
  'route.personOne': '1 person',
  'route.personMany': '{count} people',
  'route.fromReports': ' from {count} reports',
  'route.notCorroborated': ', not yet corroborated',
  'route.inTheNews': 'Reported in the news',
  'route.independentPublishers': '{count} independent publishers',
  'route.start': 'Start',
  'route.startAria': 'Start following this route',
  'route.hideDetails': 'Hide details',
  'route.showDetailsAria': 'Show route details',
  'route.hideDetailsAria': 'Hide route details',
  'route.details': 'Details',
  'route.detailsFlagOne': 'Details · 1 flag on this route',
  'route.detailsFlagMany': 'Details · {count} flags on this route',
  'route.detailsAreaOne': 'Details · 1 report area on this route',
  'route.detailsAreaMany': 'Details · {count} report areas on this route',

  // ---- Place search ----------------------------------------------------
  'place.gazetteer': 'From our Dhaka gazetteer',
  // Reads as provisional on purpose: it is a model's answer that passed a
  // bounding-box check, which is weaker, and the interface should not flatten
  // that difference.
  'place.llm': 'Inferred by AI',
  'place.nominatim': 'From a map service',
  'place.placeholder': 'Mirpur 10 golchattar',
  'place.clearAria': 'Clear what I typed',

  // ---- The SOS camera --------------------------------------------------
  'camera.permissionTitle': 'Camera Access Required',
  'camera.permissionText': 'Meridian needs camera access to record emergency evidence.',
  'camera.enable': 'Enable Camera',
  'camera.enableAria': 'Enable camera',
  'camera.enableHint':
    'Lets Meridian record a short video as evidence. Your SOS still sends without it.',
  'camera.emergencyMode': 'EMERGENCY MODE',
  'camera.recording': 'Recording Evidence...',
  'camera.autoSend': 'Video sends automatically in 10s',
  'camera.closedEarly': 'The camera closed before recording could start.',
  'camera.stoppedEarly': 'The recording was stopped before any video was written.',
  'camera.checkSettings':
    'Meridian in Android settings, and that no other app is using the camera.',

  // ---- This journey ----------------------------------------------------
  'journey.title': 'This journey',
  'journey.imFine': "I'm fine",
  'journey.whatHappened': 'What has happened',

  // ---- What we read ----------------------------------------------------
  'news.title': 'What we read',
  'news.loadFailed': 'Could not load the news behind the map.',
  'news.emptyToday': 'Nothing read yet',
  'news.emptyAnnounced': 'Nothing announced',
  'news.emptyTodayHint':
    'Flags on the map that came from an article appear here, newest first. The ' +
    'chronic layer has no article behind it, so it never shows.',
  'news.emptyAnnouncedHint':
    'Announcements of processions, closures and works that have not happened yet ' +
    'appear here, with the window they cover.',
  'news.opensArticle': 'Opens the article in your browser.',

  // ---- System status ---------------------------------------------------
  'status.title': 'System status',
  'status.intro':
    'Meridian runs several background parts that keep your map current. This page ' +
    'says whether each one is working, so you are never guessing whether a quiet ' +
    'map means a quiet city.',
  'status.unreachable':
    'Could not reach Meridian to check. This says nothing about whether the ' +
    'background parts are working — only that we could not ask. Pull down to try again.',
  'status.replay':
    'Running in offline demo mode. Nothing is being fetched live, and the map is ' +
    'showing a saved snapshot.',
  'status.nobodyReported': 'No parts reported in.',
  'status.problem': 'Something is not working. The parts marked below are affected.',
  'status.late':
    'Everything is running, but some parts are behind schedule. What you see may ' +
    'be a little out of date.',
  'status.allWell': 'Everything is working and up to date.',
  'status.theParts': 'The parts',
  'status.lastRan': 'Last ran {age}',
  'status.runsEvery': ' · runs {cadence}',
  'agentState.working': 'Working',
  // Kept as "Running behind" rather than collapsing amber into green to make the
  // page look calm.
  'agentState.late': 'Running behind',
  'agentState.problem': 'Not working',
  'agentState.never_run': 'Not started yet',
  'agentState.unknown': 'Unknown',
  'cadence.everyMinute': 'every minute',
  'cadence.everyMinutes': 'every {count} minutes',
  'cadence.everyHour': 'every hour',
  'cadence.everyHours': 'every {count} hours',
  'cadence.daily': 'once a day',
  'agent.news_today': "Today's news",
  'agent.news_todayBlurb':
    'Reads Dhaka news sites and puts incidents reported today onto your map as ' +
    'zone warnings.',
  'agent.scheduled': "Tomorrow's map",
  'agent.scheduledBlurb':
    'Finds processions, strikes and roadworks announced for a future date, so the ' +
    'warning is on your map before the day arrives.',
  'agent.community': 'Community reports',
  'agent.communityBlurb':
    'Groups reports from different people about the same place, so two independent ' +
    'accounts count for more than one.',
  'agent.zoneAlerts': 'Zone alerts to your phone',
  'agent.zoneAlertsBlurb':
    'Sends the notification when you are approaching an area that has a live warning.',
  'agent.expirySweep': 'Tidying up finished warnings',
  'agent.expirySweepBlurb':
    'Files away warnings whose time has passed. Your map already stops showing ' +
    'them on its own, so nothing is out of date while this is behind.',
  'agent.journeyWatch': 'Watching your journeys',
  'agent.journeyWatchBlurb':
    'Asks if you are okay when a journey deadline passes, and emails the person ' +
    'you chose if you do not answer. While this is down, nothing asks and nobody ' +
    'is told.',
  'agent.unknownBlurb':
    'A newer part of the system. This version of the app has no description for it yet.',

  // ---- Splash and first load -------------------------------------------
  'splash.tagline': 'Your Safety Companion',

  // ---- The map screen --------------------------------------------------
  'mapUi.myLocation': 'My Location',
  'mapUi.selectedLocation': 'Selected Location',
  'mapUi.startMarker': 'Start Location',
  'mapUi.destinationMarker': 'Destination',
  'mapUi.cannotFindYou': 'Cannot find you',
  'mapUi.cannotFindYouDetail':
    'Your phone did not report a location. Check that location is on, then try again.',
  'mapUi.noStartingPoint': 'No starting point',
  'mapUi.noStartingPointDetail':
    'Pick where you are setting off from, or wait for your location to arrive.',
  'mapUi.noSuchStart': 'No such starting point',
  'mapUi.noSuchStartDetail':
    'Could not find "{typed}". Pick a start from the list of suggestions, or clear ' +
    'the field to set off from where you are.',
  'mapUi.noRoute': 'No route found',
  'mapUi.noRouteDetail':
    'Nothing connects those two points by road. Try a destination nearer a main road.',
  'mapUi.routeFailed': 'Could not plan the route',
  'mapUi.routeFailedDetail': 'The server did not answer. Check your connection and try again.',
  'mapUi.cannotFollow': 'Cannot follow this route',
  'mapUi.calculating': 'Calculating safest route...',
  'mapUi.recentre': 'Re-centre',
  'mapUi.recentreAria': 'Re-centre on me',
  'mapUi.reportAria': 'Report something that happened',
  'mapUi.planRouteAria': 'Plan a route',
  'mapUi.editPlanAria': 'Edit start and destination',
  'mapUi.closePlanAria': 'Close route planning',
  'mapUi.startPlaceholder': 'Start location',
  'mapUi.destinationPlaceholder': 'Where to?',
  'mapUi.pickFromList': 'Pick a start from the list',
  'mapUi.useMyLocation': 'Use my location',
  'mapUi.useMyLocationAria': 'Start from my location instead',
  'mapUi.driving': 'Driving',
  'mapUi.walking': 'Walking',
  'mapUi.drivingAria': 'Driving directions',
  'mapUi.walkingAria': 'Walking directions',
  'mapUi.badgeAria': '{badge}. Opens the articles behind these flags.',
  'mapUi.showReportsAria': 'Show my past reports',
  'mapUi.hideReportsAria': 'Hide my past reports',
  'mapUi.refreshFlagsAria': 'Refresh risk flags',
  'mapUi.fetchNewsAria': "Fetch today's news now",
  'mapUi.faceNorthAria': 'Face the map north',
  'mapUi.centreOnMeAria': 'Centre the map on my location',
  'mapUi.asOfAria': 'Show the map as it will be: {label}',
  'mapUi.closeReportAria': 'Close this report',
  'mapUi.onePublisher': 'Reported by one publisher',
  'mapUi.openArticleAria': 'Open the article from {outlet}',
  'mapUi.descriptionLabel': 'Description',

  // The journey card on the map, and the planner's two commitments
  'mapUi.openJourneyAria': 'Open this journey',
  'mapUi.areYouThere': 'Are you there yet?',
  'mapUi.journeyRunning': 'Journey in progress',
  'mapUi.journeyDetail': '{minutes} min to {destination}',
  'mapUi.journeyCheckBy': ' · check in by {time}',
  'mapUi.imFineAria': "I'm fine",
  'mapUi.endJourney': 'End',
  'mapUi.endJourneyAria': 'End this journey',
  'mapUi.resumeJourney': 'Resume',
  'mapUi.resumeJourneyAria': 'Resume this journey',
  'mapUi.checkInNotSent': 'Check-in not sent',
  'mapUi.checkInNotSentDetail':
    'Meridian could not reach the server, so this check-in was not recorded. The ' +
    'journey is still running — try again in a moment.',
  'mapUi.journeyNotRecorded': 'Journey not recorded',
  'mapUi.checkInBy': 'Check in by ',
  'mapUi.deadlineEta': 'Route ETA',
  'mapUi.deadline1hr': '1 hr',
  'mapUi.deadline30min': '30 min',
  'mapUi.deadline2min': '2 min',
  'mapUi.deadlineChipAria': 'Check in after {label}',
  'mapUi.ifYouGoQuiet': 'If you go quiet, tell ',
  'mapUi.nobody': 'Nobody',
  'mapUi.nobodyLower': 'nobody',
  'mapUi.tellNobodyAria': 'Tell nobody about this journey',
  'mapUi.tellGuardianAria': 'Tell {name} about this journey',
  'mapUi.guardianUnusableAria': '{name} has no email address and cannot be told',
  'mapUi.guardianNoEmail': '{name} · no email',
  'mapUi.guardianNote':
    'They get an email when you set off, when you arrive, and if you stop ' +
    'answering check-ins.',
  'mapUi.guardianNoneAvailable':
    'Add an emergency contact with an email address to use this.',

  // ---- Turn-by-turn ----------------------------------------------------
  //
  // This section is templates, not labels, and that is the point.
  //
  // `instructions.ts` builds a sentence in three parts -- a verb, an optional
  // "onto <road>", and an optional "in <distance>" -- and English lets each be
  // appended to the last. Bangla does not: the road comes first and takes a
  // postposition, and the distance leads the clause. So the joins are keys too
  // (`nav.onto`, `nav.in`, `nav.now`) and each language orders its own
  // placeholders. A per-word lookup with English glue would have produced
  // fluent-looking nonsense, which on a navigation banner is worse than
  // leaving it in English.
  'nav.sideLeft': 'left',
  'nav.sideRight': 'right',
  'nav.sideSlightLeft': 'slightly left',
  'nav.sideSlightRight': 'slightly right',
  'nav.sideSharpLeft': 'sharp left',
  'nav.sideSharpRight': 'sharp right',
  // `uturn` is spelled out by `nav.uturn`; this is the word used after "go" at
  // a roundabout.
  'nav.sideAround': 'around',
  // The same six directions, sentence-initial.
  //
  // `turnInstruction` starts its line with the direction ("Right in 120 m"),
  // and English capitalises a word in that position while the mid-sentence
  // forms above must stay lowercase ("Turn right"). Bangla has no capital
  // letters, so its two sets are identical — which is exactly why this cannot
  // be done with `toUpperCase()` on the first character: that would shout at
  // nobody in one language and be wrong in the other.
  'nav.dirLeft': 'Left',
  'nav.dirRight': 'Right',
  'nav.dirSlightLeft': 'Slightly left',
  'nav.dirSlightRight': 'Slightly right',
  'nav.dirSharpLeft': 'Sharp left',
  'nav.dirSharpRight': 'Sharp right',
  // The same six directions, sentence-initial.
  //
  // `turnInstruction` starts its line with the direction ("Right in 120 m"),
  // and English capitalises a word in that position while the mid-sentence
  // forms above must stay lowercase ("Turn right"). Bangla has no capital
  // letters, so its two sets are identical — which is exactly why this cannot
  // be done with `toUpperCase()` on the first character: that would shout at
  // nobody in one language and be wrong in the other.
  'nav.arrive': 'Arrive',
  'nav.depart': 'Set off',
  'nav.roundaboutGo': 'At the roundabout, go {side}',
  'nav.roundaboutTurn': 'At the roundabout, turn {side}',
  'nav.roundaboutPlain': 'Take the roundabout',
  'nav.keep': 'Keep {side}',
  'nav.keepGoing': 'Keep going',
  'nav.merge': 'Merge {side}',
  'nav.mergePlain': 'Merge',
  'nav.ramp': 'Take the ramp {side}',
  'nav.rampPlain': 'Take the ramp',
  'nav.exit': 'Exit {side}',
  'nav.exitPlain': 'Take the exit',
  'nav.endOfRoadTurn': 'At the end of the road, turn {side}',
  'nav.endOfRoad': 'At the end of the road',
  'nav.continueSide': 'Continue {side}',
  'nav.continue': 'Continue',
  'nav.uturn': 'Make a U-turn',
  'nav.turnSide': 'Turn {side}',
  // No modifier at all, on a manoeuvre OSRM calls a turn. Names the manoeuvre
  // and invents no direction.
  'nav.turnPlain': 'Turn',
  // The three joins. It never says "onto" without a name.
  'nav.onto': '{verb} onto {road}',
  'nav.now': '{phrase} now',
  'nav.in': '{phrase} in {distance}',
  'nav.arriveAtDestination': 'Arrive at your destination',
  'nav.arriveIn': 'Arrive in {distance}',
  'nav.followingRoute': 'Following your route',
  'nav.continueFor': 'Continue for {distance}',
  'nav.turnNowGeometry': 'Turn {side} now',
  'nav.directionIn': '{direction} in {distance}',

  // ---- The navigation banner -------------------------------------------
  'navBanner.locating': 'Finding you on the route…',
  'navBanner.stopAria': 'Stop following',
  'navBanner.arrived': 'You have arrived',
  'navBanner.followingStopped': 'Following stopped',
  'navBanner.rerouting': 'Finding a new route',
  'navBanner.offRoute': 'You’re off this route',
  'navBanner.reroutingFrom': 'Routing from where you are now',
  'navBanner.leftOnChosen': '{distance} left on the route you chose',
  'navBanner.recalculateAria': 'Find a new route from where I am',
  'navBanner.recalculating': 'Finding a new route…',
  'navBanner.recalculate': 'Route from where I am',
  'navBanner.onRoad': 'on {road} · ',
  'navBanner.meta': '{distance} · {duration} left',
  'navBanner.accuracy': ' · ±{metres} m',

  // ---- Emergency contacts ----------------------------------------------
  //
  // The whole screen, not a sample of it. Until B20's second slice these keys
  // existed and nothing read them, so the Bangla written here was never shown
  // to anybody -- and the English values had drifted from what the screen
  // actually drew. The values below are the screen's own words, verbatim.
  'contacts.title': 'Emergency Contacts',
  'contacts.empty': 'No Emergency Contacts',
  'contacts.emptyHint': 'Add contacts who can be notified in case of an emergency',
  'contacts.addFromPhone': 'From Contacts',
  'contacts.addFromPhoneAria': 'Add from my phone contacts',
  'contacts.addFromPhoneHint': "Opens your phone's contact list to pick somebody.",
  'contacts.addManually': 'Add Manually',
  'contacts.addManuallyAria': 'Add a contact manually',
  'contacts.addManuallyHint': 'Type in a name, phone number and email yourself.',
  'contacts.name': 'Name',
  'contacts.namePlaceholder': 'Enter contact name',
  'contacts.phone': 'Phone Number',
  'contacts.phoneHint': 'Enter 11-digit Bangladeshi phone number',
  'contacts.email': 'Email',
  'contacts.emailPlaceholder': 'Enter email address',
  'contacts.modalTitle': 'Add Emergency Contact',
  'contacts.modalCloseAria': 'Close without adding',
  'contacts.submit': 'Add Contact',
  // The name is in the label deliberately: this renders once per row, and a
  // column of buttons all reading "Delete" tells a reader nothing. B19.
  'contacts.removeAria': 'Remove {name} from your emergency contacts',
  'contacts.deleteTitle': 'Remove {name}?',
  'contacts.deleteMessage':
    'They will no longer be told when you raise an SOS or go quiet on a journey.',
  'contacts.deleteKeep': 'Keep them',
  'contacts.deleteGo': 'Remove',
  'contacts.deleteFailed': 'Could not remove them',
  'contacts.deleteFailedDetail': 'The server did not answer. They are still on your list.',
  'contacts.loadFailed': 'Could not load your contacts',
  'contacts.loadFailedDetail':
    'The server did not answer and no list is saved on this phone yet. ' +
    'This list is empty because it could not be read, not because you have nobody on it.',
  'contacts.permissionTitle': 'Contacts access needed',
  'contacts.permissionMessage':
    'Meridian needs your contacts to pick one from the phone. You can also type one in.',
  'contacts.noPhoneTitle': 'That contact has no phone number',
  'contacts.noPhoneMessage': 'Pick another, or type the number in yourself.',
  'contacts.badNumberTitle': 'That number does not look right',
  'contacts.badNumberMessage': 'A Bangladeshi mobile number is 11 digits, starting 01.',
  'contacts.noEmailTitle': 'That contact has no email address',
  'contacts.noEmailMessage':
    'Meridian emails your contacts, so it needs one. Pick another, or type it in.',
  'contacts.readFailedTitle': 'Could not read that contact',
  'contacts.readFailedMessage':
    'Something went wrong reading it from your phone. Try typing it in.',
  'contacts.needNameTitle': 'Add a name',
  'contacts.needNameMessage': 'Who is this person?',
  'contacts.needPhoneTitle': 'Add a phone number',
  'contacts.needPhoneMessage': 'So you can call them.',
  'contacts.needEmailTitle': 'Add an email address',
  'contacts.needEmailMessage':
    'This is where Meridian sends their alert, so it is the one field that has to work.',
  'contacts.badEmailTitle': 'That email does not look right',
  'contacts.badEmailMessage':
    'Check it carefully — an alert sent to the wrong address goes nowhere.',
  'contacts.duplicateTitle': 'They are already a contact',
  'contacts.duplicateMessage': 'This number is already on your list.',
  'contacts.addFailedTitle': 'Could not add that contact',
  'contacts.addFailedMessage': 'The server did not answer. Your contacts are unchanged.',
  // The fallback when a picked contact carries no name at all.
  'contacts.unknownName': 'Unknown',
  'contacts.showingSaved': 'Showing the list saved on this phone, from {age}.',
  'contacts.showingSavedOffline':
    'Offline. Showing the list saved on this phone, from {age}.',
  'contacts.unreadable':
    'Your contacts could not be read. This list is not empty because you have nobody on it.',
  'contacts.offlineNoList':
    'You are offline and no contact list is saved on this phone yet.',
  // ---- Voice guard: why it cannot listen ---------------------------------
  //
  // One key per reason, and `features/voice/blocks.ts` holds the codes that
  // choose between them. The reason travels as a code rather than as the
  // sentence, because the Guardian screen has to branch on one of them -- it
  // offers the "Install pack" button only for the missing-language-pack case --
  // and it used to do that with `.includes('language pack')`. A translated
  // sentence contains no English, so that check would have quietly stopped
  // finding it and the button would have disappeared for exactly the users who
  // need it. A code cannot be mistranslated.
  'voice.blockPlatform': 'Voice SOS is only available on Android and iOS.',
  'voice.blockDevBuild':
    'Voice SOS needs the Meridian development build — Expo Go cannot load the ' +
    'speech recogniser. Shake-to-SOS and the SOS button still work.',
  'voice.blockNoRecogniser': 'This phone has no speech recogniser available.',
  'voice.blockCloudOnly':
    'This phone cannot recognise speech without sending audio to a server, so ' +
    'Meridian will not listen. Use shake-to-SOS or the SOS button.',
  'voice.blockNoPack':
    'No offline language pack is installed. Install one from the Guardian screen.',
  'voice.blockMicDenied': 'Microphone access is needed to listen for your phrase.',
  'voice.blockNoPhrases':
    'Add at least one hot word first — there is nothing to listen for.',
  'voice.blockMicBusy':
    'Could not start listening. Another app may be using the microphone.',
  'voice.blockMicGone':
    'Listening stopped — the microphone is not available. Shake-to-SOS still works.',
  'voice.blockMicRevoked':
    'Microphone permission was withdrawn. Shake-to-SOS still works.',
  // The recogniser's own failure, forwarded. `{detail}` is the platform's error
  // string and arrives in English; the sentence around it does not have to.
  'voice.recogniserProblem': 'Recogniser problem: {detail}',
  // ---- Dictation ---------------------------------------------------------
  'dictate.platform': 'Dictation is only available on Android and iOS.',
  'dictate.noRecogniser': 'This phone has no speech recogniser available.',
  'dictate.micDenied': 'Microphone access is needed to dictate a phrase.',
  'dictate.couldNotStart': 'Could not start the recogniser.',
  // ---- Hot word validation ----------------------------------------------
  'hotWords.errEmpty': 'Enter a word or phrase.',
  'hotWords.errShort':
    'Too short — use at least {min} characters. Very short phrases are set off ' +
    'by ordinary speech and background noise.',
  'hotWords.errLong':
    'Too long — keep it under {max} characters. A whole sentence is never ' +
    'recognised the same way twice.',
  'hotWords.errDuplicate': 'You already have this phrase.',
  'hotWords.errShadowed':
    '"{phrase}" is already in this phrase, so it would trigger first. This one ' +
    'would never be used.',
  // ---- Hot words screen, the rest of it ----------------------------------
  'hotWords.dictate': 'Dictate',
  'hotWords.listening': 'Listening…',
  'hotWords.dictateHint': 'Speak the phrase instead of typing it.',
  'hotWords.add': 'Add Hot Word',
  'hotWords.addHint':
    'Saves this phrase. Shouting it will raise an SOS once Voice SOS is armed.',
  'hotWords.listTitle': 'Your SOS Hot Words',
  'hotWords.empty': 'No SOS hot words yet',
  'hotWords.emptyDetail': 'Add words or phrases that will trigger emergency alerts',
  'hotWords.deleteAria': 'Delete the hot word {phrase}',
  // ---- Guardian meters and steppers --------------------------------------
  'guardian.meterIdleAria': '{label} is not running. Threshold {threshold}{unit}.',
  'guardian.meterLiveAria': '{value}{unit}, threshold {threshold}{unit}. {state}',
  'guardian.aboveThreshold': 'Above the threshold.',
  'guardian.belowThreshold': 'Below the threshold.',
  'guardian.meterPeak': '(peak {peak}{unit})',
  'guardian.decrease': 'Decrease {label}',
  'guardian.increase': 'Increase {label}',
  // ---- Zone alerts, and the log of them ----------------------------------
  //
  // The body of a zone alert is `flag.mobilityStatement` forwarded verbatim --
  // see `features/geofence/alert.ts` for why nothing there composes a sentence
  // about a place. That statement is written by `backend/app/policy/framing.py`
  // and arrives in English, so a Bangla reader gets a Bangla title, a Bangla
  // tier clause, and an English statement between them. Partial is the honest
  // outcome and it beats none: the clauses carry whether it is corroborated and
  // that it is ahead of you, which is the actionable half. Translating the
  // statement means giving `framing.py` a Bangla template set, which is a
  // backend change -- it is in the review list at the top of this file.
  'zone.alertTitle': 'Risk zone ahead',
  'zone.confirmedClause': 'Confirmed by {n} independent sources.',
  'zone.unconfirmedClause': 'Unconfirmed — a single source so far.',
  'zone.approachClause': 'You are approaching this area.',
  'zone.monitorError': 'Zone monitoring error',
  'zone.monitorErrorBody': 'The system reported a geofencing error.',
  'zone.alertFailed': 'Zone alert failed',
  'zone.permissionOff':
    'Location is switched off on this phone. Turn it on, then try again.',
  'zone.permissionNeeded':
    'Meridian needs location access to know when you are near a flagged road.',
  'zone.permissionBackground':
    'Zone alerts need background location, which Android only grants from the ' +
    'system settings — open Meridian’s permissions and choose "Allow all the time".',
  // ---- Notification channels, as Android's own settings list them ---------
  //
  // These appear in the phone's notification settings rather than in the app.
  // `setNotificationChannelAsync` is an upsert, so the names follow a language
  // change at the next launch; Android keeps the user's own importance either
  // way, which is why only the name and the description are worth translating.
  'channelName.risk': 'Road and route alerts',
  'channelDesc.risk':
    'Something affecting movement near where the app last had your location, ' +
    'or expected later today.',
  'channelName.journey': 'Journey check-ins',
  'channelDesc.journey':
    'Asks whether you arrived, when a journey you started passes the time you ' +
    'gave it. One tap answers it.',
  'channelName.sos': 'Emergency SOS',
  'channelDesc.sos':
    'An emergency alert you triggered, or one raised by someone who listed you ' +
    'as their contact. Keep this on.',
  'channelName.system': 'App status',
  'channelDesc.system': 'Delivery tests and occasional notices about the app itself.',
  // ---- The last few, which had no section of their own --------------------
  'checkIn.okLabel': "I'm fine",
  'theme.toLight': 'Switch to light mode',
  'theme.toDark': 'Switch to dark mode',
  'nav.youOnRoute': 'You, on the route',
  'nav.permissionNeeded': 'Location permission is needed to follow a route.',
  'nav.couldNotFollow': 'Could not start following this route.',
  'journey.couldNotRecord': 'Could not record this journey.',
  'sos.noLocation': 'Location data unavailable. Cannot send SOS.',
  'sos.badResponse': 'Invalid server response',
  'sos.sendFailed': 'Failed to send SOS',
  'gd.recorded': 'Recorded: {number}',
  'profile.languageAria': 'App language',
  'mapUi.webUnsupported': 'Map not supported on web',
  // The network layer's own fallbacks. The server's `detail` is preferred over
  // all three and arrives in English, for the same reason the zone statement
  // does; these are what shows when there is no detail to show.
  'net.error': 'An error occurred',
  'net.offline': 'Network error. Please check your internet connection.',
  'net.unexpected': 'An unexpected error occurred',
  // ---- The service layer's own messages -----------------------------------
  //
  // Every one of these is a fallback: the server's own `detail` is preferred
  // wherever there is one, and it arrives in English. These are what shows when
  // there is nothing to prefer -- a dropped connection, a Supabase error with no
  // message -- and that is exactly when the user is most likely to be reading
  // carefully. They go through `translate(currentLanguage(), ...)` rather than a
  // hook because a service is not a component.
  //
  // Not translated, deliberately: the guards that mean *this code is wrong*
  // rather than *something happened to you*. `supabase-storage.ts`'s size
  // arithmetic and the `Avatar upload failed: ...` wrappers stay English, since
  // their audience is whoever reads the log.
  'err.notSignedIn': 'You are not signed in. Sign in and try again.',
  'err.noEmail': 'No email address is on this account.',
  'err.loginFailed': 'Could not sign in. Check your email and password.',
  'err.registerFailed': 'Could not create your account. Try again.',
  'err.sessionExpired': 'Your session has expired. Sign in again.',
  'err.reportSubmit': 'Could not submit the report. Please try again.',
  'err.reportsLoad': 'Could not load your reports.',
  'err.reportLoad': 'Could not load this report.',
  'err.reportDelete': 'Could not delete this report.',
  'err.reportWithdraw': 'Could not withdraw this report.',
  'err.photoAnalyse': 'Could not analyse this photo.',
  'err.journeyRecord': 'Could not record this journey.',
  'err.journeyClose': 'Could not close this journey.',
  'err.journeyEnd': 'Could not end this journey.',
  'err.checkInSend': 'Could not send your check-in.',
  'err.gdLoad': 'Could not load the General Diary draft.',
  'err.gdWrite':
    'Could not write the General Diary right now. Nothing was saved — try again ' +
    'when you have a connection.',
  'err.gdSave': 'Could not save your changes.',
  'err.gdApprove': 'Could not approve this General Diary. Reload and try again.',
  'err.gdNumber': 'Could not save the GD number.',
  'err.locationDenied': 'Location permission was denied.',
  'err.locationGet': 'Could not get your location.',
  'err.locationTrack': 'Could not start following your location.',
  'err.imageEmpty': 'That image is empty or could not be read.',
  // ---- Push diagnosis, on the Alerts screen -------------------------------
  //
  // One sentence, naming the thing to do. The build-level ones (Expo Go, a
  // missing EAS project id, the server's `PUSH_ENABLED`) are translated too:
  // they are shown in the app, so somebody reading the Bangla is entitled to
  // know why their alerts are not arriving, even when the remedy is ours.
  'push.needsRealPhone':
    'Push notifications need a real phone — a simulator cannot receive them.',
  'push.expoGo':
    'Expo Go cannot receive push notifications on Android. Install the ' +
    'development build to test alerts.',
  'push.noProjectId': 'This build has no EAS project id, so it cannot obtain a push token.',
  'push.allowThem': 'Allow notifications to receive alerts about roads near you.',
  'push.blocked':
    'Notifications are blocked. Turn them on in your phone’s settings for Meridian.',
  'push.noToken': 'Could not get a push token from Expo. Reopen the app to try again.',
  'push.serverOff': 'Alert delivery is switched off on the server (PUSH_ENABLED).',
  'push.serverUnreachable': 'Could not reach the server to check alert delivery.',
  'push.notRegistered':
    'This device is not registered for alerts yet. Reopen the app to register it.',
  'push.lastRejected': 'The last alert was rejected: {detail}',
  'push.batteryOptimised':
    'Check-ins may not arrive until you wake the phone. Android is allowed to ' +
    'pause Meridian in the background — allow it to run unrestricted so a journey ' +
    'check-in reaches you while the phone is in your pocket.',
  // ---- Map markers: the callout and the screen-reader label --------------
  //
  // `statement` and `mobilityStatement` are the backend's prose and are
  // forwarded verbatim in both languages -- a client that rebuilt them would be
  // free to call a place dangerous, which is the thing §9 forbids and the
  // reason those fields exist. Everything around them is ours and is
  // translated, which matters most for the screen-reader labels: B19 put the
  // tier and the count into them precisely because shape and colour say it to
  // everyone else, and English glue in a Bangla reader's ear undoes that.
  'marker.clusterAria': 'Community reports. {statement} {tier}',
  'marker.clusterCorroborated': 'Independently corroborated by {count} people.',
  'marker.clusterUncorroborated': 'Reported by {count} people, not yet corroborated.',
  'marker.clusterOnePerson': '1 person',
  'marker.clusterPeople': '{count} people',
  'marker.clusterFromReports': ' from {count} reports',
  'marker.clusterCorroboratedShort': 'independently corroborated',
  'marker.clusterUncorroboratedShort': 'not yet corroborated',
  'marker.newsAria': 'Reported in the news. {statement}. {publishers}.',
  'marker.newsDescription': '{publishers} · tap for the source',
  'marker.newsOnePublisher': 'One publisher',
  'marker.newsManyPublishers': '{count} independent publishers',
  'marker.flagAria': '{statement}. {tier}',
  'marker.flagAriaScheduled': 'Scheduled. {statement}. {tier}',
  'marker.flagConfirmed': 'Confirmed by {count} independent sources.',
  'marker.flagUnconfirmed': 'Unconfirmed, a single source.',
  'marker.flagDescription': '{band} · {severity}/100 · {tier}',
  'marker.flagDescriptionScheduled': 'Scheduled · {band} · {severity}/100 · {tier}',
  'marker.flagConfirmedShort': 'confirmed, {count} sources',
  'marker.flagUnconfirmedShort': 'unconfirmed, 1 source',
  // ---- A few more labels, for the same reason -----------------------------
  'sos.pillAria': '{label}, {percent} percent. Tap for details.',
  'gd.fileAtAria': 'File at {name}',
  'addReport.dateAria': 'Date it happened: {date}. Tap to change.',
  'addReport.timeAria': 'Time it happened: {time}. Tap to change.',
} as const;

/** The shape every locale must implement, derived from English. */
export type Catalogue = { [K in keyof typeof en]: string };

/** A valid key. Used by `useT` so a typo is a compile error. */
export type StringKey = keyof typeof en;

/**
 * বাংলা.
 *
 * Typed as `Catalogue`, so this object cannot compile while a key is missing.
 * See the warning at the top of this file: this needs review by a Bangla
 * speaker before it ships.
 */
export const bn: Catalogue = {
  // ---- সাধারণ ----------------------------------------------------------
  'common.cancel': 'বাতিল',
  'common.close': 'বন্ধ করুন',
  'common.done': 'সম্পন্ন',
  'common.save': 'সংরক্ষণ করুন',
  'common.delete': 'মুছে ফেলুন',
  'common.add': 'যোগ করুন',
  'common.retry': 'আবার চেষ্টা',
  'common.tryAgain': 'আবার চেষ্টা করুন',
  'common.ok': 'ঠিক আছে',
  'common.back': 'ফিরে যান',
  'common.loading': 'লোড হচ্ছে…',
  'common.justNow': 'এই মুহূর্তে',

  // ---- ইন্টারনেট নেই ---------------------------------------------------
  'offline.noInternet': 'ইন্টারনেট সংযোগ নেই',
  'offline.networkHasNoInternet': 'এই নেটওয়ার্কে ইন্টারনেট নেই',
  'offline.noMobileData': 'মোবাইল ডেটা নেই',
  'offline.consequence': 'সতর্কতা হালনাগাদ হচ্ছে না। SOS দিলে SMS পাঠানোর সুযোগ পাবেন।',
  'offline.recheck': 'সংযোগ আবার পরীক্ষা করুন',
  'offline.ariaSuffix':
    'আপনি অফলাইনে থাকায় নিরাপত্তা সতর্কতা হালনাগাদ হতে পারছে না। SOS দিলে আপনার ইমার্জেন্সি কন্টাক্টকে SMS পাঠানোর সুযোগ দেওয়া হবে।',

  // ---- ম্যাপের অবস্থা --------------------------------------------------
  'map.offlineNoWarnings': 'অফলাইন — এই এলাকার কোনো সতর্কতা নেই',
  'map.couldNotLoad': 'সতর্কতা লোড করা যায়নি',
  'map.savedAge': 'অফলাইন — {age} সংরক্ষিত',
  'map.notUpdatingAge': 'হালনাগাদ হচ্ছে না — {age} সংরক্ষিত',
  'map.riskFlags': '{count}টি ঝুঁকির চিহ্ন',
  'map.reportAreas': '{count}টি রিপোর্ট এলাকা',
  'map.newsReplay': 'অফলাইন রিপ্লে',
  'map.newsReading': 'খবর পড়া হচ্ছে…',
  'map.newsNoRun': 'এখনো খবর পড়া হয়নি',
  'map.newsJustNow': 'খবর এই মুহূর্তে',
  'map.newsMinutes': 'খবর {count} মিনিট আগে',
  'map.newsHours': 'খবর {count} ঘণ্টা আগে',

  // ---- SOS চলছে --------------------------------------------------------
  'sos.uploading': 'ভিডিও আপলোড হচ্ছে…',
  'sos.alerting': 'আপনার কন্টাক্টদের জানানো হচ্ছে…',
  'sos.uploadingShort': 'ভিডিও আপলোড হচ্ছে',
  'sos.alertingShort': 'কন্টাক্টদের জানানো হচ্ছে',
  'sos.percentComplete': '{percent}% সম্পন্ন',
  'sos.doNotClose': 'অ্যাপটি বন্ধ করবেন না',
  'sos.doNotCloseSending': 'ভিডিও আপলোড হয়েছে। সতর্কতা পাঠানো হচ্ছে — অ্যাপ বন্ধ করবেন না।',
  'sos.keepUsingApp': 'অ্যাপ ব্যবহার চালিয়ে যান',
  'sos.keepUsingAppHint': 'এটি লুকিয়ে অ্যাপ ব্যবহার চালিয়ে যান। পাঠানো চলতে থাকবে।',

  // ---- SOS শেষ হলো ----------------------------------------------------
  'sos.sent': 'সাহায্য আসছে',
  'sos.notSent': 'সতর্কতা পাঠানো যায়নি',
  'sos.sentLead': 'আপনার অবস্থান ইমার্জেন্সি কন্টাক্টদের কাছে পৌঁছে গেছে।',
  'sos.sentNobodyLead': 'আপনার অবস্থান রেকর্ড হয়েছে, তবে কারো কাছে পৌঁছানো যায়নি।',
  'sos.factContacts': 'যাদের ইমেইল করা হয়েছে',
  'sos.factSms': 'যাদের SMS করা হয়েছে',
  'sos.smsNotSent': 'পাঠানো হয়নি',
  'sos.smsCount': '{attempted} জনের মধ্যে {sent} জন',
  'sos.smsFailedNote': 'কোনো SMS যায়নি। আপনি নিচের বোতাম থেকে নিজে SMS করতে পারেন।',
  'sos.factPolice': 'থানা',
  'sos.factVideo': 'ভিডিও',
  'sos.policeNoneInRange': 'নাগালের মধ্যে নেই',
  'sos.videoAttached': 'সংযুক্ত হয়েছে',
  'sos.videoNotRecorded': 'রেকর্ড হয়নি',
  'sos.addAContact':
    'প্রোফাইলে একজন ইমার্জেন্সি কন্টাক্ট যোগ করুন, যাতে পরের সতর্কতা কারো কাছে পৌঁছায়।',
  'sos.sendingWithoutVideo': 'ভিডিও ছাড়াই পাঠানো হচ্ছে',

  // ---- SMS দিয়ে SOS ---------------------------------------------------
  'sms.button': 'বরং কন্টাক্টদের SMS করুন',
  'sms.buttonAria': 'বরং আমার ইমার্জেন্সি কন্টাক্টদের SMS করুন',
  'sms.buttonHint':
    'আপনার মেসেজিং অ্যাপ খুলবে, অবস্থান আগেই লেখা থাকবে। পাঠানোর জন্য সেখানে আপনাকে সেন্ড চাপতে হবে।',
  // সবচেয়ে গুরুত্বপূর্ণ বাক্য — "পাঠানো হয়েছে" বোঝানো যাবে না।
  'sms.opened':
    '{names}-কে পাঠানোর জন্য মেসেজ লেখা হয়ে গেছে এবং মেসেজিং অ্যাপ খোলা আছে। সেখানে সেন্ড চাপুন — এখনো পাঠানো হয়নি।',
  'sms.noContacts':
    'এই ফোনে কোনো ইমার্জেন্সি কন্টাক্ট সংরক্ষিত নেই, তাই কাউকে SMS করা যাচ্ছে না। অনলাইনে ফিরলে প্রোফাইল থেকে একজন যোগ করুন।',
  'sms.noUsableNumber':
    'আপনার ইমার্জেন্সি কন্টাক্টদের কোনো ব্যবহারযোগ্য ফোন নম্বর সংরক্ষিত নেই। প্রোফাইল থেকে একজনের মোবাইল নম্বর যোগ করুন।',
  'sms.unavailable':
    'এই ফোনের মেসেজিং অ্যাপ খোলা যায়নি। সরাসরি আপনার কন্টাক্টকে ফোন করুন।',
  'sms.bodyHeadline': 'ইমার্জেন্সি: {who}-এর সাহায্য দরকার।',
  'sms.bodyAnonymous': 'একজন Meridian ব্যবহারকারী',
  'sms.bodyLocation': 'অবস্থান: {lat}, {lon}',
  'sms.bodyNoLocation': 'অবস্থান: এই মুহূর্তে এই ফোনে পাওয়া যাচ্ছে না।',
  'sms.bodyTime': 'সময়: {time}',
  'sms.bodyReason': 'SMS-এ পাঠানো হলো কারণ: {reason}',
  'sms.bodySignature': 'Meridian থেকে পাঠানো।',

  // ---- চারটি ট্যাব ---------------------------------------------------
  'tab.home': 'হোম',
  'tab.map': 'ম্যাপ',
  'tab.reports': 'রিপোর্ট',
  'tab.profile': 'প্রোফাইল',

  // ---- সাইন ইন ও রেজিস্ট্রেশন -----------------------------------------
  'auth.loginTitle': 'স্বাগতম',
  'auth.loginSubtitle': 'চালিয়ে যেতে সাইন ইন করুন',
  'auth.registerTitle': 'অ্যাকাউন্ট খুলুন',
  'auth.registerSubtitle': 'শুরু করতে রেজিস্টার করুন',
  'auth.email': 'ইমেইল',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.password': 'পাসওয়ার্ড',
  'auth.passwordPlaceholder': 'অন্তত 8 অক্ষর',
  'auth.fullName': 'পুরো নাম',
  'auth.fullNamePlaceholder': 'আপনার পুরো নাম',
  'auth.phone': 'ফোন নম্বর',
  'auth.confirmPassword': 'পাসওয়ার্ড আবার লিখুন',
  'auth.confirmPasswordPlaceholder': 'আবার লিখুন',
  'auth.login': 'লগ ইন',
  'auth.register': 'অ্যাকাউন্ট খুলুন',
  'auth.noAccount': 'অ্যাকাউন্ট নেই?',
  'auth.signUp': 'রেজিস্টার করুন',
  'auth.signUpAria': 'নতুন অ্যাকাউন্ট খুলুন',
  'auth.haveAccount': 'অ্যাকাউন্ট আছে?',
  'auth.loginAria': 'পুরোনো অ্যাকাউন্টে লগ ইন করুন',
  'auth.errEmailRequired': 'ইমেইল দিতে হবে',
  'auth.errEmailFormat': 'ইমেইলটি সঠিক নয়',
  'auth.errPasswordRequired': 'পাসওয়ার্ড দিতে হবে',
  'auth.errPasswordShort': 'পাসওয়ার্ড অন্তত 8 অক্ষরের হতে হবে',
  'auth.errNameRequired': 'পুরো নাম দিতে হবে',
  'auth.errPhoneRequired': 'ফোন নম্বর দিতে হবে',
  'auth.errPhoneFormat': 'বাংলাদেশি ফোন নম্বরটি সঠিক নয়',
  'auth.errPasswordMismatch': 'দুই পাসওয়ার্ড মিলছে না',

  // ---- হোম স্ক্রিন ---------------------------------------------------
  'home.welcome': 'স্বাগতম',
  'home.quickActions': 'দ্রুত কাজ',
  'home.sosAria': 'SOS পাঠান',
  'home.sosTitle': 'SOS ইমার্জেন্সি',
  'home.sosHint': 'আপনার অবস্থান কন্টাক্টদের কাছে পাঠায়',
  'home.actionReport': 'অপরাধ জানান',
  'home.actionReportHint': 'চিহ্ন যোগ করুন',
  'home.actionRoute': 'পথ ঠিক করুন',
  'home.actionRouteHint': 'নিরাপদ পথ',
  'home.actionMap': 'লাইভ ম্যাপ',
  'home.actionMapHint': 'আশপাশের ঝুঁকি',
  'home.actionContacts': 'কন্টাক্ট',
  'home.actionContactsHint': 'যাদের জানানো হবে',
  'home.guardian': 'গার্ডিয়ান',
  'home.guardianAria': 'গার্ডিয়ান সেটিংস খুলুন',
  'home.openGuardian': 'গার্ডিয়ান খুলুন',
  'home.nothingArmed': 'কিছুই চালু নেই',
  'home.fullyProtected': 'পুরোপুরি সুরক্ষিত',
  'home.someArmed': '{total}টির মধ্যে {active}টি চালু',
  'home.rowZones': 'ঝুঁকিপূর্ণ এলাকার সতর্কতা',
  'home.zonesWatchingOne': 'আশপাশে 1টি এলাকা নজরে আছে',
  'home.zonesWatchingMany': 'আশপাশে {count}টি এলাকা নজরে আছে',
  'home.zonesActiveNone': 'চালু আছে — আশপাশে নজরে রাখার কিছু নেই',
  'home.zonesNotRunning': 'চালু করা আছে, কিন্তু কাজ করছে না',
  'home.rowVoice': 'চিংস্কার করে সাহায্য চাওয়া',
  'home.voiceOn': 'আপনার বলা কথা শোনা হচ্ছে',
  'home.rowShake': 'ঝাঁকিয়ে সাহায্য চাওয়া',
  'home.shakeOn': 'জোরে ঝাঁকি দেওয়া হলো কিনা দেখা হচ্ছে',
  'home.off': 'বন্ধ',

  // ---- প্রোফাইল ---------------------------------------------------------
  'profile.sectionAccount': 'অ্যাকাউন্ট',
  'profile.sectionSafety': 'নিরাপত্তা',
  'profile.noName': 'আপনার প্রোফাইল',
  'profile.noPhone': 'ফোন নম্বর নেই',
  'profile.editProfile': 'প্রোফাইল সম্পাদনা',
  'profile.editProfileHint': 'নাম, ফোন, ছবি',
  'profile.contacts': 'ইমার্জেন্সি কন্টাক্ট',
  'profile.contactsHint': 'SOS কার কাছে যাবে',
  'profile.guardian': 'গার্ডিয়ান',
  'profile.guardianHint': 'স্বয়ংক্রিয় SOS ও এলাকার সতর্কতা',
  'profile.hotWords': 'SOS-এর সংকেত শব্দ',
  'profile.hotWordsHint': 'যে কথা বললে SOS যাবে',
  'profile.history': 'SOS-এর ইতিহাস',
  'profile.historyHint': 'আপনি যত সতর্কতা পাঠিয়েছেন',
  'profile.alerts': 'সতর্কতা',
  'profile.alertsHint': 'কী জানতে চান, আর তা কাজ করছে কিনা',
  'profile.status': 'সিস্টেমের অবস্থা',
  'profile.statusHint': 'আপনার ম্যাপ হালনাগাদ আছে কিনা',
  'profile.appearance': 'অ্যাপের চেহারা',
  'profile.theme': 'থিম',
  'profile.themeHint': 'সিস্টেম আপনার ফোনের লাইট ও ডার্ক সেটিং অনুসরণ করে।',
  'profile.language': 'ভাষা',
  'profile.languageHint': 'ইংরেজি বা বাংলা বেছে নিন, অথবা ফোনের ভাষা অনুসরণ করুন।',
  'profile.logout': 'লগ আউট',
  'profile.signOutTitle': 'সাইন আউট করবেন?',
  'profile.signOutMessage':
    'আবার ঢুকতে আপনার ইমেইল ও পাসওয়ার্ড লাগবে। আপনি কোনো ' +
    'যাত্রায় থাকলে সেটি চলতে থাকবে।',
  'profile.signOutStay': 'সাইন ইন থাকি',
  'profile.signOutGo': 'সাইন আউট',
  'profile.signOutFailed': 'সাইন আউট করা যায়নি',
  'profile.signOutFailedDetail':
    'সার্ভার সাড়া দেয়নি। সংযোগ দেখে আবার চেষ্টা করুন।',

  // ---- গার্ডিয়ান: তিনটি স্বয়ংক্রিয় সুরক্ষা ------------------------
  'guardian.title': 'গার্ডিয়ান',
  'guardian.intro':
    'না বলতেই Meridian তিনটি উপায়ে কাজ করতে পারে। প্রতিটির জন্য একটি সীমা ঠিক ' +
    'করতে হয়, আর সেটি প্রতিটি ফোনে আলাদা — লাইভ রিডিং দেখে আপনি যতটুকু পারেন ' +
    'তার গা ঘেঁষে সীমাটি বসান।',

  // এলাকা
  'guardian.zonesSection': 'ঝুঁকিপূর্ণ এলাকার সতর্কতা',
  'guardian.zonesRow': 'কাছে গেলে আমাকে সতর্ক করো',
  'guardian.zonesRowSub':
    'অ্যাপ বন্ধ থাকলেও কাজ করে। ফোনের নিজস্ব জিওফেন্সিং এলাকাগুলো নজরে রাখে, ' +
    'তাই ইহাতে ব্যাটারি খুব কম খরচ হয়।',
  'guardian.zonesSwitch': 'এলাকার সতর্কতা',
  'guardian.zonesSwitchHint':
    'চিহ্নিত রাস্তার দিকে হাঁটলে আপনাকে সতর্ক করে। পেছনে লোকেশন ব্যবহার করে।',
  'guardian.lineMonitoring': 'সিস্টেম নজরদারি',
  'guardian.monitoringActive': 'চালু',
  'guardian.monitoringIdle': 'অপেক্ষায় — আশপাশে নজরে রাখার কিছু নেই',
  'guardian.monitoringOff': 'চলছে না',
  'guardian.linePermission': 'লোকেশনের অনুমতি',
  'guardian.permAlways': 'সব সময়',
  'guardian.permForeground': 'শুধু অ্যাপ খোলা থাকলে',
  'guardian.permNone': 'অনুমতি দেওয়া হয়নি',
  'guardian.lineWatched': 'নজরে রাখা এলাকা',
  'guardian.lineDropped': 'নজরে নেই (সীমার বেশি)',
  'guardian.noneInRange':
    'আপনার প্রায় 19 কিমি-র মধ্যে কোনো জীবন্ত ঝুঁকির চিহ্ন নেই, তাই নজরে ' +
    'রাখার কিছু নেই। এটি ঠিকই কাজ করছে — এলাকার সতর্কতা চালু থাকবে আর ' +
    'কাছে কোনো চিহ্ন এলেই, বা পরের বার অ্যাপ খুললেই সেগুলো ধরবে।',
  'guardian.chronicNote':
    'অতীতের ধারা ধরে তৈরি এলাকা কখনও নজরে রাখা হয় না — সেগুলো কিলোমিটার ' +
    'জুড়ে থাকে আর কখনও মেয়াদ শেষ হয় না, তাই সেখানে জিওফেন্স দিলে ঘর ' +
    'থেকে বেরোলেই সতর্কতা বাজত। এ কারণে {chronic}টি বাদ পড়েছে, আর ' +
    '{minor}টি আপনাকে বিরক্ত করার মতো গুরুত্বপূর্ণ নয় বলে।',
  'guardian.refreshZones': 'এলাকা হালনাগাদ করুন',
  'guardian.refreshZonesHint':
    'এখন কোন রাস্তাগুলো চিহ্নিত তা আবার পড়ে, যাতে মুক্ত হয়ে যাওয়া ' +
    'এলাকাগুলো ফোন আর নজরে রাখে না।',
  'guardian.permissions': 'অনুমতি',
  'guardian.permissionsHint': 'ফোনের সেটিংসে এই অ্যাপের অনুমতি খুলবে।',
  'guardian.testZone': 'সবচেয়ে কাছের এলাকা দিয়ে এখনই পরীক্ষা করুন',
  'guardian.testZoneHint':
    'সবচেয়ে কাছের চিহ্নিত রাস্তার জন্য আসল নোটিফিকেশনটি পাঠায়, ' +
    'আপনাকে সেখানে হাঁটতে হয় না।',
  'guardian.testZoneNote':
    'আসল সতর্কতাটিই চালায় — অনুরূপ এলাকা, অনুরূপ ছয় ঘন্টার বিরতি, ' +
    'অনুরূপ নোটিফিকেশন। শুধু "আপনি সরেছেন" অংশটি নকল।',

  // কণ্ঠস্বর
  'guardian.voiceSection': 'কণ্ঠস্বরে SOS — সংকেত শব্দ বলুন',
  'guardian.voiceRowOn': 'এই ফোনে শোনা হচ্ছে',
  'guardian.voiceRowOff': 'আমার কথা শোনো',
  'guardian.voiceRowSub':
    'শুধু অ্যাপ খোলা থাকলে — অ্যান্ড্রয়েড কোনো অ্যাপকে পেছনে মাইক্রোফোন ' +
    'ধরে রাখতে দেয় না। কোনো অডিও ফোনের বাইরে যায় না।',
  'guardian.voiceSwitch': 'কণ্ঠস্বরে SOS',
  'guardian.voiceSwitchHint':
    'আপনার সংকেত শব্দ শোনে আর শুনলেই SOS পাঠায়। মাইক্রোফোন খোলা রাখে।',
  'guardian.installPack': 'অফলাইন ভাষা প্যাক ইনস্টল করুন',
  'guardian.installPackHint':
    'ইন্টারনেট ছাড়াও ফোন আপনার সংকেত শব্দ বুঝতে পারবে।',
  'guardian.loudnessNow': 'এখনকার শব্দ',
  'guardian.shoutThreshold': 'চিংস্কারের সীমা',
  'guardian.shoutThresholdHint':
    'চালু করে আগে স্বাভাবিক ভাবে কথা বলুন, তারপর চিংস্কার করুন। ' +
    'দুইয়ের মাঝখানে সীমাটি বসান।',
  'guardian.heardLabel': 'যা শোনা গেল · এই ফোনেই থাকে',
  'guardian.heardNothing': 'কিছু বলুন…',
  'guardian.manageHotWords': 'আমার সংকেত শব্দ দেখুন',

  // ঝাঁকি
  'guardian.shakeSection': 'ঝাঁকি দিয়ে SOS',
  'guardian.shakeRow': 'জোরে ঝাঁকি দিয়ে সাহায্য চাও',
  'guardian.shakeRowSub':
    'শুধু অ্যাপ খোলা থাকলে। ট্রিগার হওয়ার আগ পর্যন্ত কিছুই রেকর্ড হয় না।',
  'guardian.shakeSwitch': 'ঝাঁকি দিয়ে SOS',
  'guardian.shakeSwitchHint': 'ফোন জোরে ঝাঁকালে SOS পাঠায়।',
  'guardian.shakeForceNow': 'এখনকার ঝাঁকির জোর',
  'guardian.shakeThreshold': 'ঝাঁকির সীমা',
  'guardian.shakeThresholdHint':
    'বিপদে যেভাবে ঝাঁকাতেন সেভাবে ঝাঁকান, সর্বোচ্চ মানটি দেখুন, ' +
    'তারপর তার নিচে সীমাটি বসান। স্বাভাবিক অবস্থায় প্রায় 1g।',

  // সুরক্ষাজাল
  'guardian.netSection': 'ট্রিগার হলে কী হবে',
  'guardian.countdownRow': '5 সেকেন্ড বাতিল করার সময়',
  'guardian.countdownRowSub':
    'এরপরও সব স্বয়ংক্রিয় — কিছু চাপতে হবে না। সীমাগুলোর ওপর ভরসা ' +
    'এলে এটি বন্ধ করে দিলে ট্রিগার হওয়ার সঙ্গে সঙ্গেই যাবে।',
  'guardian.countdownSwitch': 'স্বয়ংক্রিয় SOS-এর আগে গণনা',
  'guardian.countdownSwitchHint':
    'চালু থাকলে স্বয়ংক্রিয় SOS কয়েক সেকেন্ড অপেক্ষা করে, যাতে আপনি বাতিল ' +
    'করতে পারেন। বন্ধ থাকলে সঙ্গে সঙ্গেই যায়।',
  'guardian.netNote':
    'যেভাবেই হোক, SOS একটি ছোট ভিডিও রেকর্ড করে, আপনার অবস্থান নেয় ও ' +
    'ইমার্জেন্সি কন্টাক্টদের ইমেইল করে। আগে সেগুলো ঠিক করুন, নাহলে ' +
    'জানানোর মতো কেউ থাকবে না।',

  // এলাকার ইতিহাস
  'guardian.logSection': 'এলাকার সতর্কতার ইতিহাস',
  'guardian.logEmpty':
    'এখনও কিছু নেই। প্রতিটি এলাকা পার হওয়া এখানে থাকবে — যেগুলো চেপে ' +
    'রাখা হয়েছিল সেগুলোও, কারণসহ, যাতে "কাজ করেছে কিন্তু চুপ ছিল" আর ' +
    '"কখনও চালুই হয়নি" আলাদা করতে পারেন।',
  'guardian.logNotified': 'জানানো হয়েছে',
  'guardian.logSuppressed': 'চেপে রাখা হয়েছে: {reason}',
  'guardian.clearLog': 'ইতিহাস মুছুন',
  'guardian.clearLogAria': 'এলাকার সতর্কতার ইতিহাস মুছুন',
  'guardian.clearLogHint': 'এই ফোনে দেখানো এলাকার সতর্কতার তালিকা মুছে দেয়।',

  // গার্ডিয়ানের ডায়ালগ
  'guardian.permNeededTitle': 'লোকেশনের অনুমতি দরকার',
  'guardian.permNeededBackground':
    'এলাকার সতর্কতার জন্য "সব সময়" লোকেশনের অনুমতি লাগে। অ্যান্ড্রয়েড ' +
    'সেটি শুধু সিস্টেম সেটিংসে দেয় — Meridian-এর অনুমতি খুলে ' +
    '"সব সময় অনুমতি দিন" বেছে নিন, তারপর আবার এটি চালু করুন।',
  'guardian.permNeededPlain':
    'আপনি কখন চিহ্নিত রাস্তার কাছে আছেন তা জানতে Meridian-এর লোকেশনের অনুমতি দরকার।',
  'guardian.notNow': 'এখন নয়',
  'guardian.openSettings': 'সেটিংস খুলুন',
  'guardian.nothingToWatchTitle': 'নজরে রাখার কিছু এখনও নেই',
  'guardian.nothingToWatchMessage':
    'আপনার আশপাশের কোনো জীবন্ত ঝুঁকির চিহ্ন সীমা পার করেনি, তাই নজরে ' +
    'রাখার কিছু নেই। এলাকার সতর্কতা চালু আছে আর পরের বার অ্যাপ খুললে নতুন চিহ্ন ধরবে।',
  'guardian.zoneStartFailed': 'এলাকার সতর্কতা চালু করা যায়নি',
  'guardian.zoneStartFailedDetail':
    'চালু করতে গিয়ে সমস্যা হয়েছে। এলাকার সতর্কতা এখনও বন্ধ।',
  'guardian.testSent': 'এলাকার সতর্কতা পাঠানো হয়েছে',
  'guardian.testNothingSent': 'কিছু পাঠানো হয়নি',
  'guardian.testFailed': 'পরীক্ষাটি পাঠানো যায়নি',
  'guardian.testFailedDetail': 'পাঠাতে গিয়ে সমস্যা হয়েছে।',
  'guardian.refreshFailed': 'এলাকাগুলো হালনাগাদ করা যায়নি',
  'guardian.refreshFailedDetail':
    'সার্ভার সাড়া দেয়নি। আপনার এলাকাগুলো অপরিবর্তিত আছে।',
  'guardian.packTitle': 'অফলাইন ভাষা প্যাক',
  'guardian.packOpened':
    'অ্যান্ড্রয়েড তার ডাউনলোড ডায়ালগ খুলেছে। সেটি শেষ করে ফিরে এসে আবার ' +
    'কণ্ঠস্বরে SOS চালু করুন — কাজ শেষ হলে সিস্টেম অ্যাপকে জানায় না।',
  'guardian.packFailed': 'ভাষা প্যাকটি চাওয়া যায়নি',
  'guardian.packFailedDetail':
    'অ্যান্ড্রয়েড অনুরোধে সাড়া দেয়নি। কণ্ঠস্বরে SOS অপরিবর্তিত আছে।',

  // ---- সব স্ক্রিনে ব্যবহার হওয়া শব্দ --------------------------------
  'crime.theft': 'চুরি',
  'crime.assault': 'মারপিট',
  'crime.harassment': 'হয়রানি',
  'crime.vandalism': 'ভাঙ঩ুর',
  'crime.burglary': 'সিঁধ কাটা চুরি',
  'crime.robbery': 'ডাকাতি',
  'crime.fraud': 'প্রতারণা',
  'crime.other': 'অন্যান্য',
  'status.filed': 'নথিতে আছে',
  'status.withdrawn': 'প্রত্যাহার করা হয়েছে',
  'status.removed': 'সরানো হয়েছে',
  'month.1': 'জানু',
  'month.2': 'ফেব্রু',
  'month.3': 'মার্চ',
  'month.4': 'এপ্রিল',
  'month.5': 'মে',
  'month.6': 'জুন',
  'month.7': 'জুলাই',
  'month.8': 'আগস্ট',
  'month.9': 'সেপ্ট',
  'month.10': 'অক্টো',
  'month.11': 'নভে',
  'month.12': 'ডিসে',

  // ---- আমার রিপোর্ট ------------------------------------------------
  'reports.title': 'আমার রিপোর্ট',
  'reports.addAria': 'নতুন কিছু জানান',
  'reports.loading': 'রিপোর্ট লোড হচ্ছে...',
  'reports.empty': 'এখনও কোনো রিপোর্ট নেই',
  'reports.emptyHint': 'আপনার এলাকার অপরাধ জানাতে + চাপুন',
  'reports.pullToRefresh': 'হালনাগাদ করতে নিচে টানুন',
  'reports.notAuthenticated': 'ব্যবহারকারী লগ ইন করা নেই',
  'reports.loadFailed': 'রিপোর্ট লোড করা যায়নি',
  'reports.noLocation': 'অবস্থান দেওয়া হয়নি',
  'reports.cardAria': '{category}, {status}। {title}',
  'reports.cardHint': 'পুরো রিপোর্টটি খোলে।',

  // ---- রিপোর্ট করা -------------------------------------------------
  'addReport.title': 'অপরাধ জানান',
  'addReport.category': 'অপরাধের ধরন *',
  'addReport.fieldTitle': 'শিরোনাম *',
  'addReport.titlePlaceholder': 'কী ঘটেছে, এক লাইনে',
  'addReport.description': 'বিবরণ *',
  'addReport.descriptionPlaceholder': 'কী ঘটেছিল বিস্তারিত লিখুন...',
  'addReport.when': 'ঘটনার তারিখ ও সময় *',
  'addReport.where': 'ম্যাপে অবস্থান বেছে নিন *',
  'addReport.useCurrent': 'এখনকার অবস্থান',
  'addReport.locating': 'অবস্থান খোঁজা হচ্ছে...',
  'addReport.useCurrentAria': 'আমার এখনকার অবস্থান ব্যবহার করুন',
  'addReport.findingAria': 'আপনার অবস্থান খোঁজা হচ্ছে',
  'addReport.searchPlaceholder': 'জায়গা খুঁজুন...',
  'addReport.searchAria': 'এই জায়গাটি খুঁজুন',
  'addReport.submit': 'রিপোর্ট জমা দিন',
  'addReport.submitting': 'জমা দেওয়া হচ্ছে...',
  'addReport.submitAria': 'রিপোর্ট জমা দিন',
  'addReport.submittingAria': 'আপনার রিপোর্ট জমা দেওয়া হচ্ছে',
  'addReport.doneDateAria': 'তারিখ বেছা শেষ',
  'addReport.doneTimeAria': 'সময় বেছা শেষ',
  'addReport.noAddress': 'অবস্থানের ঠিকানা পাওয়া যায়নি',

  // ফটো দেখে বোঝা
  'addReport.aiTitle': 'AI দিয়ে অপরাধ শনাক্ত',
  'addReport.capture': 'ঘটনাস্থলের ছবি তুলুন',
  'addReport.captureAria': 'ঘটনাস্থলের একটি ছবি যোগ করুন',
  'addReport.captureHint': 'ছবি তুলুন, বা গ্যালারি থেকে একটি বেছে নিন।',
  'addReport.removePhotoAria': 'এই ছবিটি সরিয়ে ফেলুন',
  'addReport.analysing': 'ছবি পরীক্ষা করা হচ্ছে...',
  'addReport.whatPhotoShows': 'ছবিতে যা দেখা যায়',
  'addReport.peopleVisible': 'দেখা যাওয়া মানুষ',
  'addReport.suggestedCategory': 'প্রস্তাবিত ধরন ({confidence})',
  'addReport.suggestedBecause': 'কারণ: {reason}।',
  'addReport.agrees': 'আপনি যা লিখেছেন তার সঙ্গে মিলছে',
  'addReport.disagrees':
    'আপনার বিবরণে অন্য কিছু বলা হয়েছে — আরেকবার দেখা ভালো',
  'addReport.noSuggestion': 'কোনো ধরন প্রস্তাব করা হয়নি',
  'addReport.noSuggestionWhy':
    'এই ছবিতে নির্দিষ্ট কোনো ধরনের ইঙ্গিত নেই। ছবি থেকে উদ্দেশ্য বা কে আগে ' +
    'শুরু করেছিল বোঝা যায় না, তাই ধরনটি আপনিই বেছে নিন।',
  'addReport.youDecide':
    'কী জমা পড়বে সেটি আপনার সিদ্ধান্ত। এটি ছবি দেখে দেওয়া পরামর্শ — বদলে দিতে পারেন।',
  'engine.gemini': 'সরাসরি',
  'engine.replay': 'মহলার সংরক্ষিত',
  'engine.ollama': 'এই ফোনে',
  'engine.none': 'পাওয়া যায়নি',
  'cue.physical_confrontation': 'হাতাহাতি',
  'cue.weapon_visible': 'অস্ত্র দেখা যায়',
  'cue.property_damage': 'সম্পত্তির ক্ষতি',
  'cue.forced_entry': 'জোর করে ঢোকা',
  'cue.unwanted_pursuit': 'অনিচ্ছাকৃত পিছু নেওয়া',
  'cue.struggle_over_property': 'জিনিস নিয়ে টানাহেঁচড়া',
  'cue.goods_concealed': 'জিনিস লুকানো',
  'cue.yes': 'হ্যাঁ',
  'cue.no': 'না',
  'cue.unclear': 'স্পষ্ট নয়',

  // রিপোর্টের ডায়ালগ
  'addReport.noPlaceTitle': 'এমন জায়গা পাওয়া যায়নি',
  'addReport.noPlaceMessage': 'খোঁজার সঙ্গে কিছু মেলেনি। কোনো ল্যান্ডমার্ক বা রাস্তার নাম দিয়ে দেখুন।',
  'addReport.searchFailed': 'খোঁজা যায়নি',
  'addReport.searchFailedDetail':
    'সার্ভার সাড়া দেয়নি। সংযোগ দেখে আবার চেষ্টা করুন।',
  'addReport.cameraNeeded': 'ক্যামেরার অনুমতি দরকার',
  'addReport.cameraNeededDetail':
    'এই রিপোর্টে ছবি যোগ করতে Meridian-এর ক্যামেরা দরকার।',
  'addReport.photoFailed': 'ছবি তোলা যায়নি',
  'addReport.galleryNeeded': 'ছবির অনুমতি দরকার',
  'addReport.galleryNeededDetail': 'এই রিপোর্টে ছবি যোগ করতে Meridian-এর গ্যালারি দরকার।',
  'addReport.galleryFailed': 'আপনার গ্যালারি খোলা যায়নি',
  'addReport.analysisFailed': 'ছবিটি পরীক্ষা করা যায়নি',
  'addReport.analysisFailedDetail': 'এই মুহূর্তে কোনো বিশ্লেষণ পাওয়া যাচ্হে না।',
  'addReport.somethingWrong': 'কোথায় সমস্যা হয়েছে।',
  'addReport.addPhotoTitle': 'ছবি যোগ করুন',
  'addReport.addPhotoMessage':
    'Meridian এটি দেখে একটি ধরন প্রস্তাব করবে। যা প্রস্তাব করবে তার সবকিছুই আপনি বদলাতে পারবেন।',
  'addReport.takePhoto': 'ছবি তুলুন',
  'addReport.choosePhoto': 'গ্যালারি থেকে বেছে নিন',
  'addReport.needCategoryTitle': 'একটি ধরন বেছে নিন',
  'addReport.needCategoryMessage': 'ঘটনাটি কোন ধরনের তা বেছে নিন।',
  'addReport.needTitleTitle': 'একটি শিরোনাম দিন',
  'addReport.needTitleMessage': 'কী ঘটেছে, এক লাইনে লিখুন।',
  'addReport.needDescriptionTitle': 'একটি বিবরণ দিন',
  'addReport.needDescriptionMessage': 'কী ঘটেছিল, আপনার নিজের কথায়।',
  'addReport.needLocationTitle': 'অবস্থান বেছে নিন',
  'addReport.needLocationMessage':
    'ম্যাপে চাপুন, জায়গা খুঁজুন, বা এখনকার অবস্থান ব্যবহার করুন।',
  'addReport.submittedTitle': 'রিপোর্ট জমা হয়েছে',
  'addReport.submittedGd':
    'এটি পুলিশে জানাতে চান? Meridian সাধারণ ডায়েরির আবেদনটি শুদ্ধ বাংলায় ' +
    'লিখে দিতে পারে — আপনি পড়ে, অনুমোদন করে থানায় নিয়ে যাবেন।',
  'addReport.submittedPlain': 'ধন্যবাদ। এটি এখন অন্যদের জন্য ম্যাপে আছে।',
  'addReport.createGd': 'সাধারণ ডায়েরি তৈরি করুন',
  'addReport.notNow': 'এখন নয়',
  'addReport.submitFailed': 'রিপোর্টটি জমা দেওয়া যায়নি',
  'addReport.submitFailedDetail': 'সার্ভার সাড়া দেয়নি। কিছু হারায়নি — আবার চেষ্টা করুন।',
  'addReport.cannotFindYou': 'আপনাকে খুঁজে পাওয়া যাচ্হে না',
  'addReport.cannotFindYouDetail':
    'আপনার ফোন কোনো অবস্থান জানাতে পারেনি। লোকেশন চালু আছে কিনা দেখুন, ' +
    'অথবা ম্যাপে চাপ দিন।',
  'addReport.photoStillAttachedForm':
    '\n\nআপনার ছবিটি যোগ হয়েই আছে — ফরমটি নিজে পূরণ করুন।',
  'addReport.photoStillAttached': '\n\nআপনার ছবিটি যোগ হয়েই আছে।',

  // ---- পূর্ণ মাসের নাম ------------------------------------------------
  'monthLong.1': 'জানুয়ারি',
  'monthLong.2': 'ফেব্রুয়ারি',
  'monthLong.3': 'মার্চ',
  'monthLong.4': 'এপ্রিল',
  'monthLong.5': 'মে',
  'monthLong.6': 'জুন',
  'monthLong.7': 'জুলাই',
  'monthLong.8': 'আগস্ট',
  'monthLong.9': 'সেপ্টেম্বর',
  'monthLong.10': 'অক্টোবর',
  'monthLong.11': 'নভেম্বর',
  'monthLong.12': 'ডিসেম্বর',

  // ---- একটি রিপোর্ট, পুরোটা ---------------------------------------
  'detail.title': 'রিপোর্টের বিস্তারিত',
  'detail.loading': 'রিপোর্টের বিস্তারিত লোড হচ্ছে...',
  'detail.loadFailed': 'রিপোর্টের বিস্তারিত লোড করা যায়নি',
  'detail.notFound': 'রিপোর্টটি পাওয়া যায়নি',
  'detail.retryAria': 'রিপোর্টটি আবার লোড করার চেষ্টা করুন',
  'detail.goBack': 'ফিরে যান',
  'detail.goBackAria': 'ফিরে যান',
  'detail.category': 'ধরন',
  'detail.titleField': 'শিরোনাম',
  'detail.description': 'বিবরণ',
  'detail.evidencePhoto': 'প্রমাণের ছবি',
  'detail.photoUnavailable': 'ছবিটি পাওয়া যাচ্হে না। হয়তো সরিয়ে ফেলা হয়েছে।',
  'detail.readBy': '{engine} পড়েছে',
  'detail.suggested': 'প্রস্তাব: {category}',
  'detail.noneSuggested': 'কোনো ধরন প্রস্তাব করা হয়নি',
  'detail.reporterFiled': 'রিপোর্টকারী দিয়েছেন: {category}',
  'detail.when': 'ঘটনার তারিখ ও সময়',
  'detail.where': 'অবস্থান',
  'detail.reported': 'জানানো হয়েছে: ',
  'detail.gd': 'সাধারণ ডায়েরি',
  'detail.gdSubtitle': 'এই রিপোর্ট থেকে শুদ্ধ বাংলায় জিডি আবেদন তৈরি করুন',
  'detail.gdHint':
    'এই রিপোর্টটিকে শুদ্ধ বাংলার জিডি আবেদনে পরিণত করে, যা আপনি ছাপিয়ে জমা দিতে পারবেন।',
  'detail.withdrawAria': 'এই রিপোর্টটি প্রত্যাহার করুন',
  'detail.deleteAria': 'এই রিপোর্টটি মুছে ফেলুন',
  'detail.withdrawTitle': 'রিপোর্টটি প্রত্যাহার করবেন?',
  'detail.withdrawMessage':
    'আপনার রিপোর্টটি থাকবে, কিন্তু অন্যরা ম্যাপে যা দেখে তাতে আর গণ্য হবে না। ' +
    'পরে চাইলে মুছেও ফেলতে পারবেন।',
  'detail.keepIt': 'রেখে দিন',
  'detail.withdraw': 'প্রত্যাহার করুন',
  'detail.alreadyWithdrawn': 'আগেই প্রত্যাহার করা হয়েছে',
  'detail.alreadyWithdrawnDetail': 'এই রিপোর্টটি আর নথিতে নেই।',
  'detail.withdrawFailed': 'প্রত্যাহার করা যায়নি',
  'detail.unchanged': 'সার্ভার সাড়া দেয়নি। আপনার রিপোর্ট অপরিবর্তিত আছে।',
  'detail.deleteTitle': 'রিপোর্টটি মুছে ফেলবেন?',
  'detail.deleteMessage':
    'রিপোর্টটি ও এটি ম্যাপে যা যোগ করেছিল সব চিরতরে মুছে যাবে। ' +
    'এটি আর ফেরানো যাবে না।',
  'detail.deleteFailed': 'মুছে ফেলা যায়নি',

  // ---- SOS-এর ইতিহাস ---------------------------------------------
  'history.title': 'SOS-এর ইতিহাস',
  'history.empty': 'এখনও কোনো SOS পাঠানো হয়নি',
  'history.loadFailed': 'আপনার SOS-এর ইতিহাস লোড করা যায়নি।',
  'history.delivered': 'পৌঁছেছে',
  'history.notDelivered': 'পৌঁছায়নি',
  'history.notRecorded': 'পৌঁছেছে কিনা জানা নেই',
  'history.nobodyNotified': 'কাউকে জানানো যায়নি',
  'history.videoAttached': 'ভিডিও যোগ করা হয়েছে',
  'history.voiceActivated': 'কণ্ঠস্বরে শুরু হয়েছিল',

  // ---- SOS-এর সংকেত শব্দ -----------------------------------------
  'hotWords.title': 'SOS-এর সংকেত শব্দ',
  'hotWords.armVoice': 'কণ্ঠস্বরে SOS চালু করুন',
  'hotWords.armVoiceHint':
    'শোনা, চিংস্কারের সীমা ও লাইভ মিটার গার্ডিয়ান স্ক্রিনে আছে।',
  'hotWords.placeholder': 'SOS-এর সংকেত শব্দ বা কথা লিখুন...',
  'hotWords.dictateAria': 'বলে একটি সংকেত শব্দ দিন',
  'hotWords.listeningAria': 'শোনা হচ্ছে',
  'hotWords.loadFailed': 'আপনার কথাগুলো লোড করা যায়নি',
  'hotWords.loadFailedDetail':
    'সার্ভার সাড়া দেয়নি। সংযোগ দেখে আবার চেষ্টা করুন।',
  'hotWords.cannotUse': 'এই কথাটি ব্যবহার করা যাবে না',
  'hotWords.addFailed': 'কথাটি যোগ করা যায়নি',
  'hotWords.addFailedDetail': 'সার্ভার সাড়া দেয়নি। আপনার কথাগুলো অপরিবর্তিত আছে।',
  'hotWords.deleteTitle': 'এই কথাটি মুছে ফেলবেন?',
  'hotWords.deleteMessage': 'এটি মুখে বললে আর SOS যাবে না।',
  'hotWords.deleteFailed': 'কথাটি মুছে ফেলা যায়নি',
  'hotWords.deleteFailedDetail': 'সার্ভার সাড়া দেয়নি। কথাটি এখনও চালু আছে।',
  'hotWords.nothingHeard': 'কিছু শোনা যায়নি',
  'hotWords.nothingHeardDetail': 'আবার চেষ্টা করুন, স্পষ্ট করে বলুন।',
  'hotWords.cannotDictate': 'এই ফোনে বলে লেখা যাবে না',
  'hotWords.cannotDictateDetail': 'বরং কথাটি লিখে দিন।',

  // ---- স্বয়ংক্রিয় SOS-এর আগের পাঁচ সেকেন্ড ----------------------
  'countdown.title': 'SOS পাঠানো হচ্ছে',
  'countdown.detail': 'আপনার অবস্থান ও একটি ছোট ভিডিও ইমার্জেন্সি কন্টাক্টদের কাছে যাবে।',
  'countdown.cancelAria': 'SOS বাতিল করুন',
  'countdown.sendNow': 'এখনই পাঠান',
  'countdown.sendNowAria': 'SOS এখনই পাঠান',

  // ---- সতর্কতার পছন্দ -------------------------------------------
  'alerts.title': 'সতর্কতা',
  'alerts.allowBackground': 'পেছনে পাঠানোর অনুমতি দিন',
  'alerts.allowBackgroundAria': 'Meridian-কে বিনা বাধায় চলতে দিন',
  'alerts.locationNotice':
    'অ্যাপ সবশেষ যেখানে আপনার অবস্থান পেয়েছিল, সেই অনুসারেই সতর্কতা দেওয়া হয় — ' +
    'Meridian পেছনে আপনাকে অনুসরণ করে না, তাই আপনি কোনো বিপদের দিকে হাঁটলে ' +
    'সেটি জানাতে পারে না। অবস্থান হালনাগাদ করতে অ্যাপটি খুলুন।',
  'alerts.locationMaxAge': ' {hours} ঘন্টার বেশি পুরনো অবস্থান ব্যবহার করা হয় না।',
  'alerts.whatSection': 'কী জানতে চান',
  'alerts.nowTitle': 'এখন ঘটছে',
  'alerts.nowSubtitle': 'সবশেষ অবস্থানের কাছে কোনো রাস্তায় সমস্যা',
  'alerts.laterTitle': 'আজ পরে হতে পারে',
  'alerts.laterSubtitle': 'আগেই জানানো — যে রাস্তা বন্ধ হওয়ার কথা',
  'alerts.chronicTitle': 'অতীতের ধারা',
  'alerts.chronicSubtitle': 'দীর্ঘদিনের রেকর্ড, জীবন্ত ঘটনা নয়। সাধারণত বন্ধ।',
  'alerts.severitySection': 'কতটুকু হলে জানাব',
  'alerts.sev20': 'সবকিছু',
  'alerts.sev20Hint': 'ছোট দেরিও ধরে',
  'alerts.sev40': 'মাঝারি ও তার ওপরে',
  'alerts.sev40Hint': 'সাধারণ সেটিং',
  'alerts.sev60': 'শুধু গুরুতর',
  'alerts.sev60Hint': 'কম সতর্কতা',
  'alerts.sev80': 'শুধু খুব গুরুতর',
  'alerts.sev80Hint': 'খুব কম',
  'alerts.chipAria': '{label}। {hint}',
  'alerts.quietSection': 'নিরব সময়',
  'alerts.quietTitle': '{start}:00 – {end}:00 পর্যন্ত নিরব',
  'alerts.quietSubtitle': 'ঢাকার সময়। ইমার্জেন্সি SOS কখনও নিরব হয় না।',
  'alerts.capOne':
    'যাই হোক, ঘণ্টায় সর্বোচ্চ 1টি সতর্কতা। কম চাওয়া যায়, বেশি কখনও নয়।',
  'alerts.capMany':
    'যাই হোক, ঘণ্টায় সর্বোচ্চ {count}টি সতর্কতা। কম চাওয়া যায়, বেশি কখনও নয়।',
  'alerts.test': 'আমাকে একটি পরীক্ষামূলক সতর্কতা পাঠান',
  'alerts.testing': 'পাঠানো হচ্ছে…',
  'alerts.testAria': 'আমাকে একটি পরীক্ষামূলক সতর্কতা পাঠান',
  'alerts.testingAria': 'পরীক্ষামূলক সতর্কতা পাঠানো হচ্ছে',
  'alerts.historySection': 'সাম্প্রতিক সতর্কতা',
  'alerts.historyEmpty':
    'এখনও কিছু নেই। Meridian আপনাকে যা পাঠাবে সব এখানে থাকবে, এবং সেটি পৌঁছেছে কি পৌঁছায়নি ' +
    'তার কারণসহ।',
  'alerts.loadFailed': 'আপনার সতর্কতার সেটিং লোড করা যায়নি',
  'alerts.loadFailedDetail': 'সার্ভার সাড়া দেয়নি। আপনার সেটিং অপরিবর্তিত আছে।',
  'alerts.saveFailed': 'পরিবর্তনটি সংরক্ষিত হয়নি',
  'alerts.saveFailedDetail': 'সার্ভার এটি নেয়নি। সেটিংটি আগের মতোই আছে।',
  'alerts.chronicConfirmTitle': 'অতীতের ধারার সতর্কতা চালু করবেন?',
  'alerts.chronicConfirmMessage':
    'এগুলো দীর্ঘদিনের ধারা, এখন ঘটছে এমন কিছু নয়। এগুলো বড় এলাকা জুড়ে থাকে, ' +
    'সংখ্যায় অনেক, আর জীবন্ত ঘটনার সতর্কতার সঙ্গে আপনার ঘণ্টার সীমা ভাগ করে।',
  'alerts.leaveOff': 'বন্ধই থাকুক',
  'alerts.turnOn': 'চালু করুন',
  'alerts.cannotOpenSetting': 'সেটিংটি খোলা যায়নি',
  'alerts.cannotOpenSettingDetail':
    'সেটিংস খুলে Apps, তারপর Meridian, তারপর Battery-তে গিয়ে Unrestricted বেছে নিন।',
  'alerts.testSent': 'পরীক্ষামূলক সতর্কতা পাঠানো হয়েছে',
  'alerts.testNothingSent': 'কিছু পাঠানো হয়নি',
  'alerts.testFailed': 'পরীক্ষাটি পাঠানো যায়নি',
  'alerts.noAnswer': 'সার্ভার সাড়া দেয়নি।',

  // ---- প্রোফাইল সম্পাদনা ----------------------------------------
  'edit.title': 'প্রোফাইল সম্পাদনা',
  'edit.avatarHint': 'প্রোফাইল ছবি বদলাতে চাপ দিন',
  'edit.changePhotoAria': 'আপনার প্রোফাইল ছবি বদলান',
  'edit.addPhotoAria': 'একটি প্রোফাইল ছবি যোগ করুন',
  'edit.photoNeeded': 'ছবির অনুমতি দরকার',
  'edit.photoNeededDetail': 'প্রোফাইল ছবি দিতে Meridian-এর গ্যালারি দরকার।',
  'edit.uploadFailed': 'ছবিটি আপলোড করা যায়নি',
  'edit.uploadFailedDetail': 'সার্ভার সাড়া দেয়নি। আবার চেষ্টা করুন।',
  'edit.needName': 'আপনার নাম লিখুন',
  'edit.needNameDetail': 'সতর্কতায় আপনার কন্টাক্টরা এই নামটিই দেখবেন।',
  'edit.badNumber': 'নম্বরটি ঠিক মনে হচ্ছে না',
  'edit.badNumberLength': 'বাংলাদেশি মোবাইল নম্বর 11 সংখ্যার, শুরু হয় 01 দিয়ে।',
  'edit.badNumberPrefix': 'বাংলাদেশি মোবাইল নম্বর 01 দিয়ে শুরু হয়।',
  'edit.badNumberFormat': '01XXXXXXXXX ফরম্যাটের সঙ্গে মিলিয়ে দেখুন।',
  'edit.saved': 'প্রোফাইল সংরক্ষিত হয়েছে',
  'edit.saveFailed': 'আপনার প্রোফাইল সংরক্ষণ করা যায়নি',
  'edit.saveFailedDetail': 'সার্ভার সাড়া দেয়নি। কিছু বদলায়নি।',
  'edit.notAuthenticated': 'ব্যবহারকারী লগ ইন করা নেই',
  'edit.noEmail': 'ব্যবহারকারীর ইমেইল পাওয়া যায়নি',
  'edit.needAllThree': 'তিনটি ঘরই পূরণ করুন',
  'edit.needAllThreeDetail': 'এখনকার পাসওয়ার্ড, নতুন পাসওয়ার্ড, আর নতুনটি আরেকবার।',
  'edit.needCurrent': 'এখনকার পাসওয়ার্ড লিখুন',
  'edit.needCurrentDetail': 'এতে প্রমাণ হয় অ্যাকাউন্টটি আপনার।',
  'edit.tooShort': 'খুব ছোট',
  'edit.tooShortDetail': 'পাসওয়ার্ড অন্তত 8 অক্ষরের হতে হবে।',
  'edit.mismatch': 'দুটি মিলছে না',
  'edit.mismatchDetail': 'নতুন পাসওয়ার্ডটি দুবার একইভাবে লিখুন।',
  'edit.sameAsCurrent': 'এটি আপনার এখনকার পাসওয়ার্ড',
  'edit.sameAsCurrentDetail': 'অন্য একটি বেছে নিন।',
  'edit.wrongPassword': 'পাসওয়ার্ডটি ঠিক নয়',
  'edit.wrongPasswordDetail': 'এখনকার পাসওয়ার্ড দেখে আবার চেষ্টা করুন।',
  'edit.passwordChanged': 'পাসওয়ার্ড বদলেছে',
  'edit.passwordChangedDetail': 'পরের বার সাইন ইন করার সময় নতুনটি ব্যবহার করুন।',
  'edit.passwordFailed': 'পাসওয়ার্ড বদলানো যায়নি',
  'edit.passwordFailedDetail': 'সার্ভার সাড়া দেয়নি। আপনার পাসওয়ার্ড অপরিবর্তিত আছে।',
  'edit.profileSection': 'প্রোফাইলের তথ্য',
  'edit.email': 'ইমেইল',
  'edit.emailLocked': 'ইমেইল বদলানো যায় না',
  'edit.name': 'নাম',
  'edit.namePlaceholder': 'আপনার নাম লিখুন',
  'edit.phone': 'ফোন',
  'edit.phonePlaceholder': 'আপনার ফোন নম্বর লিখুন',
  'edit.passwordSection': 'পাসওয়ার্ড বদলান',
  'edit.currentPassword': 'এখনকার পাসওয়ার্ড',
  'edit.currentPasswordPlaceholder': 'এখনকার পাসওয়ার্ড লিখুন',
  'edit.newPassword': 'নতুন পাসওয়ার্ড',
  'edit.newPasswordPlaceholder': 'নতুন পাসওয়ার্ড লিখুন (অন্তত 6 অক্ষর)',
  'edit.confirmPassword': 'নতুন পাসওয়ার্ড আবার লিখুন',
  'edit.confirmPasswordPlaceholder': 'নতুন পাসওয়ার্ড আবার লিখুন',
  'edit.save': 'পরিবর্তন সংরক্ষণ করুন',
  'edit.saveAria': 'পরিবর্তন সংরক্ষণ করুন',

  // ---- সাধারণ ডায়েরি -----------------------------------------------
  'gd.title': 'সাধারণ ডায়েরি',
  'gd.yourDetailsAria': 'ফরমের জন্য আপনার তথ্য',
  'gd.detailsMissing': 'আপনার জিডির তথ্য দেওয়া হয়নি',
  'gd.detailsMissingHint':
    'সাধারণ ডায়েরি ফরমে আপনার বয়ানের ওপরে এগুলো চায়। একবার লিখলেই ' +
    'পরবর্তী সব জিডিতে সেগুলো ব্যবহার হবে। এগুলো ছাড়াও আপনি খসড়াটি ' +
    'পড়তে ও অনুমোদন করতে পারবেন — তবে ছাপানো যাবে না।',
  'gd.addDetails': 'আপনার তথ্য যোগ করুন',
  'gd.addDetailsHint':
    'সরকারি ফরমে আপনার নাম, ঠিকানা ও এনআইডি দরকার। আপনি না লিখলে ' +
    'সেগুলো সংরক্ষণ করা হয় না।',
  'gd.writeTitle': 'সাধারণ ডায়েরি লিখুন',
  'gd.generate': 'জিডি তৈরি করুন',
  'gd.generateAria': 'সাধারণ ডায়েরি তৈরি করুন',
  'gd.generateHint':
    'আপনার করা রিপোর্ট থেকে বাংলায় একটি খসড়া লিখে দেয়। অনুমোদনের আগে ' +
    'আপনি সেটি বদলাতে পারবেন।',
  'gd.addressedTo': 'যে থানার অফিসার-ইন-চার্জের বরাবরে',
  'gd.noStation': 'এখনও কোনো থানা বেছে নেওয়া হয়নি',
  'gd.change': 'বদলান',
  'gd.changeStationAria': 'থানা বদলান',
  'gd.searchStations': 'থানা খুঁজুন',
  'gd.cancelStationAria': 'থানা বেছা বাতিল করুন',
  'gd.edit': 'সম্পাদনা',
  'gd.editStatementAria': 'বাংলা বয়ানটি সম্পাদনা করুন',
  'gd.discardAria': 'বয়ানে করা পরিবর্তনগুলো বাতিল করুন',
  'gd.saveStatementAria': 'বয়ানে করা পরিবর্তনগুলো সংরক্ষণ করুন',
  'gd.officerWillAsk': 'দায়িত্বরত অফিসার আপনাকে এগুলো জিজ্ঞাসা করবেন',
  'gd.officerWillAskHint':
    'আপনার জানা থাকলে সম্পাদনায় চাপ দিয়ে যোগ করুন। বাকিগুলো ফাঁকা রাখুন — ' +
    'পুলিশের কাগজে কিছু বানিয়ে লেখা যায় না।',
  'gd.beforePrint': 'ছাপানো বা কপি করার আগে',
  'gd.beforePrintHint': 'এতে সই করবেন আপনি। শেষ পর্যন্ত পড়ুন, তারপর অনুমোদন করুন।',
  'gd.approveRead': 'পড়েছি — অনুমোদন করি',
  'gd.approveScroll': 'অনুমোদন করতে শেষ পর্যন্ত স্ক্রল করুন',
  'gd.approveReadAria': 'আমি এটি পড়েছি। বয়ানটি অনুমোদন করুন।',
  'gd.approveScrollAria': 'বয়ানটি অনুমোদন করুন। আগে শেষ পর্যন্ত পড়ুন।',
  'gd.saveEditFirst': 'আগে আপনার সম্পাদনাটি সংরক্ষণ করুন।',
  'gd.approved': 'অনুমোদিত — জমা দেওয়ার জন্য তৈয়ার',
  'gd.print': 'ফরমটি ছাপান',
  'gd.printHint': 'দুই কপি ছাপুন, দুটিতেই সই করুন, আর দায়িত্বরত অফিসারকে দিন।',
  'gd.copy': 'অনলাইন জিডি অ্যাপের জন্য কপি করুন',
  'gd.copyAria': 'অনলাইন জিডি অ্যাপের জন্য বয়ানটি কপি করুন',
  'gd.copyHint': 'বাংলা লেখাটি কপি করে, যাতে আপনি পুলিশের ওয়েবসাইটে পেস্ট করতে পারেন।',
  'gd.gotNumber': 'জিডি নম্বর পেয়েছেন?',
  'gd.numberPlaceholder': 'জিডি নং',
  'gd.saveNumberAria': 'জিডি নম্বরটি সংরক্ষণ করুন',
  'gd.whereElse': 'আর কোথায় যেতে পারেন',
  'gd.callAria': '{label}-এ {digits} নম্বরে ফোন করুন। {reason}',
  'gd.regenerate': 'আমার রিপোর্ট থেকে আবার লিখুন',
  'gd.regenerateAria': 'আমার রিপোর্ট থেকে বয়ানটি আবার লিখুন',
  'gd.regenerateHint': 'উপরের খসড়াটি বদলে যাবে, আপনার করা সম্পাদনাসহ।',
  'gd.working': 'আপনার সাধারণ ডায়েরি লেখা হচ্ছে…',
  'gd.saving': 'সংরক্ষণ করা হচ্ছে…',
  'gd.approving': 'অনুমোদন করা হচ্ছে…',
  'gd.loadFailed': 'খসড়াটি লোড করা যায়নি',
  'gd.loadFailedDetail': 'সার্ভার সাড়া দেয়নি। সংযোগ দেখে আবার চেষ্টা করুন।',
  'gd.writeFailed': 'বয়ানটি লেখা যায়নি',
  'gd.saveFailed': 'আপনার পরিবর্তনটি সংরক্ষণ করা যায়নি',
  'gd.approveFailed': 'অনুমোদন করা যায়নি',
  'gd.printBlocked': 'আপনার জিডির তথ্য দেওয়া হয়নি',
  'gd.printBlockedDetail':
    'ছাপানোর আগে ফরমে আপনার নাম, মোবাইল, এনআইডি, বাবা-মায়ের নাম ও ' +
    'দুই ঠিকানাই দরকার।',
  'gd.notNow': 'এখন নয়',
  'gd.addThem': 'যোগ করুন',
  'gd.printFailed': 'ছাপানো যায়নি',
  'gd.printFailedDetail': 'এই ফোনে ছাপানোর সুবিধা নেই।',
  'gd.copied': 'কপি হয়েছে',
  'gd.copiedDetail':
    'অনলাইন জিডি অ্যাপে অন্যান্য আবেদন, তারপর সাধারন ডায়রী করার আবেদন ' +
    'বেছে নিয়ে এটি বিবরণ-এ পেস্ট করুন।',

  'gdField.full_name': 'নাম — যে নামে আপনি সই করবেন',
  'gdField.phone': 'মোবাইল — মোবাইল নম্বর',
  'gdField.gd_nid': 'জাতীয় পরিচয় পত্র নং — এনআইডি নম্বর',
  'gdField.gd_father_name': 'পিতার নাম — বাবার নাম',
  'gdField.gd_mother_name': 'মাতার নাম — মায়ের নাম',
  'gdField.gd_permanent_address': 'ঠিকানা (স্থায়ী) — স্থায়ী ঠিকানা',
  'gdField.gd_present_address': 'ঠিকানা (বর্তমান) — বর্তমান ঠিকানা',

  // ---- জিডির তথ্যের ফরম -----------------------------------------
  'gdProfile.title': 'জিডির তথ্য',
  'gdProfile.intro':
    'সরকারি সাধারণ ডায়েরি ফরমে আপনার বয়ানের ওপরে এগুলো চায়। একবার ' +
    'লিখলেই পরবর্তী সব জিডিতে সেগুলো ব্যবহার হবে।',
  'gdProfile.note':
    'এগুলো আপনার অ্যাকাউন্টেই থাকে ও শুধু ফরম পূরণে ব্যবহার হয়। যে AI আপনার ' +
    'বয়ান লেখে, তাকে এগুলো কখনও পাঠানো হয় না।',
  'gdProfile.saveAria': 'আপনার তথ্য সংরক্ষণ করুন',
  'gdProfile.loadFailed': 'আপনার তথ্য লোড করা যায়নি',
  'gdProfile.saveFailed': 'আপনার তথ্য সংরক্ষণ করা যায়নি',
  'gdProfile.fullName': 'যে নামে আপনি সই করবেন',
  'gdProfile.phone': 'মোবাইল নম্বর',
  'gdProfile.nid': 'জাতীয় পরিচয়পত্র নম্বর',
  'gdProfile.fatherName': 'বাবার নাম',
  'gdProfile.motherName': 'মায়ের নাম',
  'gdProfile.permanentAddress': 'স্থায়ী ঠিকানা',
  'gdProfile.presentAddress': 'বর্তমান ঠিকানা',

  // ---- হেলপলাইন -------------------------------------------------
  'channel.emergency': 'জাতীয় ইমার্জেন্সি সার্ভিস',
  'channel.emergencyReason': 'এখনই ঘটছে, বা কেউ আহত হলে',
  'channel.vawc': 'নারী ও শিশু নির্যাতন',
  'channel.vawcReason': 'জাতীয় হেলপলাইন',
  'channel.cyberWomen': 'নারীদের জন্য পুলিশ সাইবার সাপোর্ট',
  'channel.cyberWomenReason': 'ঘটনার কোনো অংশ অনলাইনে হলে',
  'channel.cid': 'সিআইডি সাইবার পুলিশ সেন্টার',
  'channel.cidReason': 'অনলাইন প্রতারণা ও সাইবার অপরাধ',
  'channel.onlineGd': 'অনলাইন জিডি হেলপলাইন',
  'channel.onlineGdReason': 'পুলিশের অ্যাপে রেজিস্টার বা জমা দিতে না পারলে',

  // ---- সময় ও বয়স ------------------------------------------------------
  'dur.minutes': '{count} মিঃ',
  'dur.hours': '{count} ঘঃ',
  'dur.hoursMinutes': '{hours} ঘঃ {minutes} মিঃ',
  'dur.day': '1 দিন',
  'dur.days': '{count} দিন',
  'dur.metres': '{count} মি',
  'dur.km': '{count} কিমি',
  'dur.underMinute': '1 মিনিটের কম',
  'dur.min': '{count} মিনিট',
  'dur.hourMin': '{hours} ঘণ্টা {minutes} মিনিট',
  'ago.justNow': 'এই মুহূর্তে',
  'ago.minutes': '{count} মিনিট আগে',
  'ago.hours': '{count} ঘণ্টা আগে',
  'ago.days': '{count} দিন আগে',
  'ago.oneMinute': '1 মিনিট আগে',
  'ago.manyMinutes': '{count} মিনিট আগে',
  'ago.oneHour': '1 ঘণ্টা আগে',
  'ago.manyHours': '{count} ঘণ্টা আগে',
  'ago.oneDay': '1 দিন আগে',
  'ago.manyDays': '{count} দিন আগে',
  'ago.neverRun': 'কখনও চলেনি',

  // ---- ম্যাপের সময় নিয়ন্ত্রণ -------------------------------------
  'asOf.now': 'এখন',
  'asOf.tomorrow': 'আগামীকাল',
  'asOf.plus3': '+3 ঘঃ',
  'asOf.plus6': '+6 ঘঃ',
  'asOf.plus12': '+12 ঘঃ',
  'asOf.plus2days': '+2 দিন',
  'asOf.liveOne': 'সরাসরি · 1টি চিহ্ন',
  'asOf.liveMany': 'সরাসরি · {count}টি চিহ্ন',
  'asOf.atOne': '{when} · 1টি চিহ্ন',
  'asOf.atMany': '{when} · {count}টি চিহ্ন',
  'asOf.atScheduled': '{when} · {count}টি চিহ্ন, {scheduled}টি আগে থেকে জানা',

  // ---- তীব্রতার স্তর --------------------------------------------
  'band.severe': 'খুব বেশি',
  'band.high': 'বেশি',
  'band.moderate': 'মাঝারি',
  'band.low': 'কম',

  // ---- চিহ্নটি কিসের ---------------------------------------------
  'kind.road_accident': 'রাস্তার দুর্ঘটনা',
  'kind.fire': 'ফায়ার সার্ভিসের কাজ',
  'kind.blockade': 'রাস্তা বন্ধ',
  'kind.procession': 'বড় জমায়েত',
  'kind.clash': 'বিপর্যয়',
  'kind.waterlogging': 'জলবদ্ধতা',
  'kind.construction': 'রাস্তার কাজ',
  'kind.utility_outage': 'ইউটিলিটির কাজ',
  'kind.chronic': 'বারবার ঘটে এমন অবস্থা',
  'kind.other': 'বিপর্যয়',

  // ---- চিহ্নের বিস্তারিত ------------------------------------------
  'flag.scheduled': 'আগে থেকে জানা',
  'flag.confirmedOne': 'নিশ্চিত · 1টি সূত্র',
  'flag.confirmedMany': 'নিশ্চিত · {count}টি সূত্র',
  'flag.unconfirmedOne': 'অনিশ্চিত · 1টি সূত্র',
  'flag.unconfirmedMany': 'অনিশ্চিত · {count}টি সূত্র',
  'flag.category': 'ধরন',
  'flag.scheduledFor': 'যে সময়ের জন্য',
  'flag.announced': 'জানানো হয়েছিল',
  'flag.observed': 'দেখা গেছে',
  'flag.confirmed': 'নিশ্চিত হয়েছে',
  'flag.timeNotRecorded': 'সময় রেকর্ড হয়নি',
  'flag.severityObserved': 'দেখার সময় তীব্রতা',
  'flag.severityNow': 'এখনকার তীব্রতা',
  'flag.remaining': 'অবশিষ্ট',
  'flag.remainingValue': 'শুরুর {percent}%',
  'flag.score': '{value}/100',
  'flag.halfLife': 'অর্ধায়ু',
  'flag.leavesMap': 'ম্যাপ থেকে সরবে',
  'flag.leavesIn': '{time} পরে',
  'flag.expired': 'মেয়াদ শেষ',
  'flag.area': 'এলাকা',
  'flag.radiusKm': '{value} কিমি ব্যাসার্ধ',
  'flag.radiusM': '{value} মি ব্যাসার্ধ',
  'flag.source': 'সূত্র',
  'flag.sources': 'সূত্র',
  'flag.sourceAria': '{outlet}{ago}{title}',
  'flag.footnoteConfirmed':
    '{count}টি সংবাদমাধ্যম আলাদাভাবে এটি জানিয়েছে, তাই পথ ঠিক করার সময় ' +
    'এটি পুরো গুরুত্ব পায়।',
  'flag.footnoteUnconfirmed':
    'একটি সংবাদমাধ্যমের খবর, এখনও অন্য কোথাও মেলানো হয়নি। এটি দেখানো হয় — ' +
    'ম্যাপে ফাঁকা ও ড্যাশ দেওয়া — আর {percent}% গুরুত্ব পায়, কখনও লুকানো হয় না। ' +
    'একটি সূত্র কখনও কিছু নিশ্চিত করে না।',
  'flag.footnoteDecay':
    'তীব্রতা নিজেই কমতে থাকে। এখানকার কোনো কিছু একটি জায়গা বা সেখানকার ' +
    'মানুষ সম্পর্কে মতামত নয় — শুধু সেখান দিয়ে চলা নিয়ে।',

  // ---- পথ তুলনার কার্ড ---------------------------------------------
  'route.recommended': 'পরামর্শ',
  'route.option': 'বিকল্প {n}',
  'route.tabAria': '{name}, নিরাপত্তা 100-এ {score}',
  'route.score': '{value}/100',
  'route.safety': 'নিরাপত্তা',
  'route.distance': 'দূরত্ব',
  'route.flagOne': 'চিহ্ন',
  'route.flagMany': 'চিহ্ন',
  'route.fromRoadMap': 'রাস্তার ম্যাপ থেকে',
  'route.walkingEstimate': 'হেঁটে যাওয়ার অনুমান',
  'route.inTraffic': 'যানজটে (অনুমান)',
  'route.onlyOne':
    'এই দুই জায়গার মাঝে একটিমাত্র যুক্তিসঙ্গত পথ আছে, তাই তুলনা করার কিছু নেই। ' +
    'এর পথে ঘুরে যাওয়ার মতো কিছু নেই।',
  'route.relaxed':
    'সব পথই আপনার নিরাপত্তার পছন্দের বাইরে। লুকিয়ে না রেখে সবচেয়ে ভালোটি আগে ' +
    'দেখানো হলো।',
  'route.enginePublicDemo':
    'একটি পাবলিক ডেমো সার্ভার দিয়ে পথ ঠিক করা হয়েছে — স্থানীয় রাউটিং ইঞ্জিন সাড়া দেয়নি।',
  'route.engineStraightLine':
    'কোনো রাউটিং ইঞ্জিন সাড়া দেয়নি। এটি সরলরেখায় দূরত্বের অনুমান, রাস্তার পথ নয়।',
  'route.historicalPattern': 'অতীতের ধারা',
  'route.sourceOne': '1টি সূত্র',
  'route.sourceMany': '{count}টি সূত্র',
  'route.unconfirmedSuffix': ', অনিশ্চিত',
  'route.communityReports': 'এলাকাবাসীর রিপোর্ট',
  'route.personOne': '1 জন',
  'route.personMany': '{count} জন',
  'route.fromReports': ', {count}টি রিপোর্ট থেকে',
  'route.notCorroborated': ', এখনও মেলানো হয়নি',
  'route.inTheNews': 'খবরে এসেছে',
  'route.independentPublishers': '{count}টি আলাদা সংবাদমাধ্যম',
  'route.start': 'শুরু',
  'route.startAria': 'এই পথ অনুসরণ শুরু করুন',
  'route.hideDetails': 'বিস্তারিত লুকান',
  'route.showDetailsAria': 'পথের বিস্তারিত দেখান',
  'route.hideDetailsAria': 'পথের বিস্তারিত লুকান',
  'route.details': 'বিস্তারিত',
  'route.detailsFlagOne': 'বিস্তারিত · এই পথে 1টি চিহ্ন',
  'route.detailsFlagMany': 'বিস্তারিত · এই পথে {count}টি চিহ্ন',
  'route.detailsAreaOne': 'বিস্তারিত · এই পথে 1টি রিপোর্ট এলাকা',
  'route.detailsAreaMany': 'বিস্তারিত · এই পথে {count}টি রিপোর্ট এলাকা',

  // ---- জায়গা খোঁজা --------------------------------------------------
  'place.gazetteer': 'আমাদের ঢাকা গেজেটিয়ার থেকে',
  'place.llm': 'AI-এর অনুমান',
  'place.nominatim': 'একটি ম্যাপ সার্ভিস থেকে',
  'place.placeholder': 'মিরপুর 10 গোলচত্বর',
  'place.clearAria': 'যা লিখেছি মুছুন',

  // ---- SOS ক্যামেরা -------------------------------------------------
  'camera.permissionTitle': 'ক্যামেরার অনুমতি দরকার',
  'camera.permissionText': 'প্রমাণ রেকর্ড করতে Meridian-এর ক্যামেরা দরকার।',
  'camera.enable': 'ক্যামেরা চালু করুন',
  'camera.enableAria': 'ক্যামেরা চালু করুন',
  'camera.enableHint':
    'Meridian-কে প্রমাণ হিসেবে একটি ছোট ভিডিও রেকর্ড করতে দেয়। এটি ছাড়াও আপনার SOS যাবে।',
  'camera.emergencyMode': 'ইমার্জেন্সি মোড',
  'camera.recording': 'প্রমাণ রেকর্ড হচ্ছে...',
  'camera.autoSend': 'ভিডিও 10 সেকেন্ডে নিজেই পাঠানো হবে',
  'camera.closedEarly': 'রেকর্ড শুরু হওয়ার আগেই ক্যামেরা বন্ধ হয়ে গেছে।',
  'camera.stoppedEarly': 'কোনো ভিডিও লেখার আগেই রেকর্ড থেমে গেছে।',
  'camera.checkSettings':
    'অ্যান্ড্রয়েড সেটিংসে Meridian দেখুন, আর অন্য কোনো অ্যাপ ক্যামেরা ব্যবহার করছে কিনা দেখুন।',

  // ---- এই যাত্রা ----------------------------------------------------
  'journey.title': 'এই যাত্রা',
  'journey.imFine': 'আমি ঠিক আছি',
  'journey.whatHappened': 'যা যা হয়েছে',

  // ---- আমরা যা পড়েছি -------------------------------------------
  'news.title': 'আমরা যা পড়েছি',
  'news.loadFailed': 'ম্যাপের পিছনের খবর লোড করা যায়নি।',
  'news.emptyToday': 'এখনও কিছু পড়া হয়নি',
  'news.emptyAnnounced': 'আগে থেকে জানানো কিছু নেই',
  'news.emptyTodayHint':
    'খবর থেকে আসা ম্যাপের চিহ্নগুলো এখানে থাকে, নতুনটি আগে। বারবার ঘটে এমন ' +
    'চিহ্নের পিছনে কোনো খবর নেই, তাই সেগুলো কখনও দেখা যায় না।',
  'news.emptyAnnouncedHint':
    'যে মিছিল, রাস্তা বন্ধ বা কাজ এখনও হয়নি তার ঘোষণা এখানে থাকে, যে সময় ধরে ' +
    'সেগুলো থাকবে তাসহ।',
  'news.opensArticle': 'খবরটি আপনার ব্রাউজারে খোলে।',

  // ---- সিস্টেমের অবস্থা -----------------------------------------
  'status.title': 'সিস্টেমের অবস্থা',
  'status.intro':
    'আপনার ম্যাপ হালনাগাদ রাখতে Meridian পেছনে কয়েকটি অংশ চালায়। সেগুলো কাজ ' +
    'করছে কিনা এই পাতায় বলা আছে, যাতে শান্ত ম্যাপ মানে শান্ত শহর কিনা তা আর ' +
    'আন্দাজে বুঝতে না হয়।',
  'status.unreachable':
    'পরীক্ষা করতে Meridian-এ পৌঁছানো যায়নি। এতে পেছনের অংশগুলো কাজ করছে কিনা বোঝা যায় না — ' +
    'শুধু এটুকু বোঝা যায় যে জিজ্ঞাসা করতে পারিনি। আবার চেষ্টা করতে নিচে টানুন।',
  'status.replay':
    'অফলাইন ডেমো মোডে চলছে। সরাসরি কিছু আনা হচ্ছে না, আর ম্যাপে একটি সংরক্ষিত ' +
    'স্ন্যাপশট দেখানো হচ্ছে।',
  'status.nobodyReported': 'কোনো অংশ সাড়া দেয়নি।',
  'status.problem': 'কিছু একটা কাজ করছে না। নিচে চিহ্নিত অংশগুলো ক্ষতিগ্রস্ত।',
  'status.late':
    'সব চলছে, তবে কয়েকটি অংশ সময়ের পিছনে পড়েছে। আপনি যা দেখছেন তা কিছুটা পুরনো হতে পারে।',
  'status.allWell': 'সব কাজ করছে ও হালনাগাদ আছে।',
  'status.theParts': 'অংশগুলো',
  'status.lastRan': 'সবশেষ চলেছে {age}',
  'status.runsEvery': ' · চলে {cadence}',
  'agentState.working': 'কাজ করছে',
  'agentState.late': 'পিছিয়ে আছে',
  'agentState.problem': 'কাজ করছে না',
  'agentState.never_run': 'এখনও শুরু হয়নি',
  'agentState.unknown': 'জানা নেই',
  'cadence.everyMinute': 'প্রতি মিনিটে',
  'cadence.everyMinutes': 'প্রতি {count} মিনিটে',
  'cadence.everyHour': 'প্রতি ঘণ্টায়',
  'cadence.everyHours': 'প্রতি {count} ঘণ্টায়',
  'cadence.daily': 'দিনে একবার',
  'agent.news_today': 'আজকের খবর',
  'agent.news_todayBlurb':
    'ঢাকার খবরের সাইট পড়ে আজ রিপোর্ট হওয়া ঘটনাগুলো আপনার ম্যাপে এলাকার ' +
    'সতর্কতা হিসেবে বসায়।',
  'agent.scheduled': 'আগামীকালের ম্যাপ',
  'agent.scheduledBlurb':
    'ভবিষ্যতের তারিখে ঘোষিত মিছিল, হরতাল ও রাস্তার কাজ খুঁজে বের করে, যাতে দিনটি ' +
    'আসার আগেই সতর্কতাটি আপনার ম্যাপে থাকে।',
  'agent.community': 'এলাকাবাসীর রিপোর্ট',
  'agent.communityBlurb':
    'একই জায়গা নিয়ে আলাদা মানুষের রিপোর্ট একসঙ্গে করে, যাতে দুজনের আলাদা ' +
    'বর্ণনা একজনের চেয়ে বেশি গুরুত্ব পায়।',
  'agent.zoneAlerts': 'আপনার ফোনে এলাকার সতর্কতা',
  'agent.zoneAlertsBlurb':
    'জীবন্ত সতর্কতা আছে এমন এলাকার কাছে গেলে নোটিফিকেশনটি পাঠায়।',
  'agent.expirySweep': 'শেষ হওয়া সতর্কতা গুছিয়ে রাখা',
  'agent.expirySweepBlurb':
    'মেয়াদ শেষ হওয়া সতর্কতাগুলো সরিয়ে রাখে। আপনার ম্যাপ নিজেই সেগুলো দেখানো বন্ধ ' +
    'করে দেয়, তাই এটি পিছিয়ে থাকলেও কিছু পুরনো হয় না।',
  'agent.journeyWatch': 'আপনার যাত্রার খেয়াল রাখা',
  'agent.journeyWatchBlurb':
    'যাত্রার সময় পার হলে আপনি ঠিক আছেন কিনা জিজ্ঞাসা করে, আর সাড়া না দিলে ' +
    'আপনার বেছে নেওয়া মানুষকে ইমেইল করে। এটি বন্ধ থাকলে কেউ জিজ্ঞাসা করে না ও ' +
    'কাউকে জানানো হয় না।',
  'agent.unknownBlurb':
    'সিস্টেমের একটি নতুন অংশ। অ্যাপের এই সংস্করণে এর কোনো বর্ণনা নেই।',

  // ---- স্প্ল্যাশ ---------------------------------------------------
  'splash.tagline': 'আপনার নিরাপত্তার সঙ্গী',

  // ---- ম্যাপ স্ক্রিন --------------------------------------------------
  'mapUi.myLocation': 'আমার অবস্থান',
  'mapUi.selectedLocation': 'বেছে নেওয়া জায়গা',
  'mapUi.startMarker': 'শুরুর জায়গা',
  'mapUi.destinationMarker': 'গন্তব্য',
  'mapUi.cannotFindYou': 'আপনাকে খুঁজে পাওয়া যাচ্হে না',
  'mapUi.cannotFindYouDetail':
    'আপনার ফোন কোনো অবস্থান জানাতে পারেনি। লোকেশন চালু আছে কিনা দেখে আবার চেষ্টা করুন।',
  'mapUi.noStartingPoint': 'শুরুর জায়গা নেই',
  'mapUi.noStartingPointDetail':
    'কোথা থেকে রোনা দিচ্হেন বেছে নিন, অথবা আপনার অবস্থান আসা পর্যন্ত অপেক্ষা করুন।',
  'mapUi.noSuchStart': 'এমন শুরুর জায়গা পাওয়া যায়নি',
  'mapUi.noSuchStartDetail':
    '"{typed}" খুঁজে পাওয়া যায়নি। পরামর্শের তালিকা থেকে একটি বেছে নিন, অথবা ঘরটি ' +
    'ফাঁকা রেখে আপনার এখনকার জায়গা থেকেই রোনা দিন।',
  'mapUi.noRoute': 'কোনো পথ পাওয়া যায়নি',
  'mapUi.noRouteDetail':
    'এই দুই জায়গা রাস্তা দিয়ে যুক্ত নয়। বড় রাস্তার কাছে কোনো গন্তব্য দিয়ে দেখুন।',
  'mapUi.routeFailed': 'পথ ঠিক করা যায়নি',
  'mapUi.routeFailedDetail': 'সার্ভার সাড়া দেয়নি। সংযোগ দেখে আবার চেষ্টা করুন।',
  'mapUi.cannotFollow': 'এই পথ অনুসরণ করা যাচ্হে না',
  'mapUi.calculating': 'সবচেয়ে নিরাপদ পথ বের করা হচ্ছে...',
  'mapUi.recentre': 'আমার কাছে',
  'mapUi.recentreAria': 'ম্যাপ আমার কাছে নিয়ে আসুন',
  'mapUi.reportAria': 'কিছু ঘটেছে এমন কিছু জানান',
  'mapUi.planRouteAria': 'পথ ঠিক করুন',
  'mapUi.editPlanAria': 'শুরু ও গন্তব্য বদলান',
  'mapUi.closePlanAria': 'পথ পরিকল্পনা বন্ধ করুন',
  'mapUi.startPlaceholder': 'শুরুর জায়গা',
  'mapUi.destinationPlaceholder': 'কোথায় যাবেন?',
  'mapUi.pickFromList': 'তালিকা থেকে শুরুর জায়গা বেছে নিন',
  'mapUi.useMyLocation': 'আমার অবস্থান ব্যবহার করুন',
  'mapUi.useMyLocationAria': 'বরং আমার অবস্থান থেকে শুরু করুন',
  'mapUi.driving': 'গাড়িতে',
  'mapUi.walking': 'হেঁটে',
  'mapUi.drivingAria': 'গাড়ির পথনির্দেশ',
  'mapUi.walkingAria': 'হেঁটে যাওয়ার পথনির্দেশ',
  'mapUi.badgeAria': '{badge}। এই চিহ্নগুলোর পিছনের খবর খোলে।',
  'mapUi.showReportsAria': 'আমার আগের রিপোর্ট দেখান',
  'mapUi.hideReportsAria': 'আমার আগের রিপোর্ট লুকান',
  'mapUi.refreshFlagsAria': 'ঝুঁকির চিহ্ন হালনাগাদ করুন',
  'mapUi.fetchNewsAria': 'আজকের খবর এখনই আনুন',
  'mapUi.faceNorthAria': 'ম্যাপ উত্তরমুখী করুন',
  'mapUi.centreOnMeAria': 'ম্যাপ আমার অবস্থানে নিয়ে আসুন',
  'mapUi.asOfAria': 'ম্যাপ যেমন হবে দেখান: {label}',
  'mapUi.closeReportAria': 'এই রিপোর্টটি বন্ধ করুন',
  'mapUi.onePublisher': 'একটি সংবাদমাধ্যম জানিয়েছে',
  'mapUi.openArticleAria': '{outlet}-এর খবরটি খুলুন',
  'mapUi.descriptionLabel': 'বিবরণ',

  'mapUi.openJourneyAria': 'এই যাত্রাটি খুলুন',
  'mapUi.areYouThere': 'আপনি পৌঁছেছেন?',
  'mapUi.journeyRunning': 'যাত্রা চলছে',
  'mapUi.journeyDetail': '{destination} পর্যন্ত {minutes} মিনিট',
  'mapUi.journeyCheckBy': ' · {time}-এর মধ্যে জানান',
  'mapUi.imFineAria': 'আমি ঠিক আছি',
  'mapUi.endJourney': 'শেষ',
  'mapUi.endJourneyAria': 'এই যাত্রা শেষ করুন',
  'mapUi.resumeJourney': 'আবার শুরু',
  'mapUi.resumeJourneyAria': 'এই যাত্রা আবার শুরু করুন',
  'mapUi.checkInNotSent': 'জানানো যায়নি',
  'mapUi.checkInNotSentDetail':
    'Meridian সার্ভারে পৌঁছাতে পারেনি, তাই এটি রেকর্ড হয়নি। যাত্রাটি এখনও ' +
    'চলছে — কিছুক্ষণ পর আবার চেষ্টা করুন।',
  'mapUi.journeyNotRecorded': 'যাত্রা রেকর্ড হয়নি',
  'mapUi.checkInBy': 'জানানোর সময় ',
  'mapUi.deadlineEta': 'পথের সময়',
  'mapUi.deadline1hr': '1 ঘণ্টা',
  'mapUi.deadline30min': '30 মিনিট',
  'mapUi.deadline2min': '2 মিনিট',
  'mapUi.deadlineChipAria': '{label} পর জানাব',
  'mapUi.ifYouGoQuiet': 'সাড়া না দিলে জানানো হবে ',
  'mapUi.nobody': 'কাউকে নয়',
  'mapUi.nobodyLower': 'কাউকে নয়',
  'mapUi.tellNobodyAria': 'এই যাত্রা সম্পর্কে কাউকে জানাবেন না',
  'mapUi.tellGuardianAria': 'এই যাত্রা সম্পর্কে {name}-কে জানাবেন',
  'mapUi.guardianUnusableAria': '{name}-এর কোনো ইমেইল নেই, তাই জানানো যাবে না',
  'mapUi.guardianNoEmail': '{name} · ইমেইল নেই',
  'mapUi.guardianNote':
    'আপনি রোনা দিলে, পৌঁছালে, আর জানানো বন্ধ করলে তাকে ইমেইল করা হবে।',
  'mapUi.guardianNoneAvailable':
    'এটি ব্যবহার করতে ইমেইল আছে এমন একজন ইমার্জেন্সি কন্টাক্ট যোগ করুন।',

  // ---- মোডে মোডে পথনির্দেশ ---------------------------------------------
  'nav.sideLeft': 'বাঁ',
  'nav.sideRight': 'ডান',
  'nav.sideSlightLeft': 'অল্প বাঁ',
  'nav.sideSlightRight': 'অল্প ডান',
  'nav.sideSharpLeft': 'তীখ্ণ বাঁ',
  'nav.sideSharpRight': 'তীখ্ণ ডান',
  'nav.sideAround': 'ঘুরে',
  'nav.dirLeft': 'বাঁদিকে',
  'nav.dirRight': 'ডানদিকে',
  'nav.dirSlightLeft': 'অল্প বাঁদিকে',
  'nav.dirSlightRight': 'অল্প ডানদিকে',
  'nav.dirSharpLeft': 'তীখ্ণ বাঁদিকে',
  'nav.dirSharpRight': 'তীখ্ণ ডানদিকে',
  'nav.arrive': 'পৌঁছাবেন',
  'nav.depart': 'রোনা দিন',
  'nav.roundaboutGo': 'গোলচত্বরে {side} দিকে যান',
  'nav.roundaboutTurn': 'গোলচত্বরে {side} দিকে ঘুরুন',
  'nav.roundaboutPlain': 'গোলচত্বর ধরুন',
  'nav.keep': '{side} দিকে থাকুন',
  'nav.keepGoing': 'চলতে থাকুন',
  'nav.merge': '{side} দিকে মিশে যান',
  'nav.mergePlain': 'মিশে যান',
  'nav.ramp': '{side} দিকের র্যাম্প ধরুন',
  'nav.rampPlain': 'র্যাম্প ধরুন',
  'nav.exit': '{side} দিকে বেরিয়ে যান',
  'nav.exitPlain': 'বেরোনোর পথ ধরুন',
  'nav.endOfRoadTurn': 'রাস্তার শেষে {side} দিকে ঘুরুন',
  'nav.endOfRoad': 'রাস্তার শেষে',
  'nav.continueSide': '{side} দিকে চলতে থাকুন',
  'nav.continue': 'চলতে থাকুন',
  'nav.uturn': 'ইউ-টার্ন নিন',
  'nav.turnSide': '{side} দিকে ঘুরুন',
  'nav.turnPlain': 'ঘুরুন',
  // বাংলায় রাস্তার নাম আগে ও দূরত্ব শুরুতে বসে।
  'nav.onto': '{road}-এ {verb}',
  'nav.now': 'এখনই {phrase}',
  'nav.in': '{distance} পরে {phrase}',
  'nav.arriveAtDestination': 'আপনার গন্তব্যে পৌঁছাবেন',
  'nav.arriveIn': '{distance} পরে পৌঁছাবেন',
  'nav.followingRoute': 'আপনার পথ অনুসরণ করা হচ্ছে',
  'nav.continueFor': '{distance} চলতে থাকুন',
  'nav.turnNowGeometry': 'এখনই {side} দিকে ঘুরুন',
  'nav.directionIn': '{distance} পরে {direction}',

  // ---- পথনির্দেশের ব্যানার ------------------------------------------
  'navBanner.locating': 'পথে আপনাকে খোঁজা হচ্ছে…',
  'navBanner.stopAria': 'অনুসরণ বন্ধ করুন',
  'navBanner.arrived': 'আপনি পৌঁছে গেছেন',
  'navBanner.followingStopped': 'অনুসরণ বন্ধ হয়েছে',
  'navBanner.rerouting': 'নতুন পথ খোঁজা হচ্ছে',
  'navBanner.offRoute': 'আপনি পথ থেকে সরে গেছেন',
  'navBanner.reroutingFrom': 'আপনি এখন যেখানে আছেন সেখান থেকে পথ ঠিক করা হচ্ছে',
  'navBanner.leftOnChosen': 'আপনার বেছে নেওয়া পথে আর {distance}',
  'navBanner.recalculateAria': 'আমি যেখানে আছি সেখান থেকে নতুন পথ খুঁজুন',
  'navBanner.recalculating': 'নতুন পথ খোঁজা হচ্ছে…',
  'navBanner.recalculate': 'আমি যেখানে আছি সেখান থেকে পথ',
  'navBanner.onRoad': '{road} ধরে · ',
  'navBanner.meta': 'আর {distance} · {duration}',
  'navBanner.accuracy': ' · ±{metres} মি',

  // ---- ইমার্জেন্সি কন্টাক্ট -------------------------------------------
  'contacts.title': 'ইমার্জেন্সি কন্টাক্ট',
  'contacts.empty': 'কোনো ইমার্জেন্সি কন্টাক্ট নেই',
  'contacts.emptyHint': 'বিপদে পড়লে যাদের জানানো হবে, তাদের যোগ করুন',
  'contacts.addFromPhone': 'কন্টাক্ট থেকে',
  'contacts.addFromPhoneAria': 'ফোনের কন্টাক্ট থেকে যোগ করুন',
  'contacts.addFromPhoneHint': 'কাউকে বেছে নিতে আপনার ফোনের কন্টাক্ট তালিকা খুলবে।',
  'contacts.addManually': 'নিজে লিখুন',
  'contacts.addManuallyAria': 'নিজে লিখে কন্টাক্ট যোগ করুন',
  'contacts.addManuallyHint': 'নাম, ফোন নম্বর ও ইমেইল নিজে লিখে দিন।',
  'contacts.name': 'নাম',
  'contacts.namePlaceholder': 'কন্টাক্টের নাম লিখুন',
  'contacts.phone': 'ফোন নম্বর',
  'contacts.phoneHint': '11 সংখ্যার বাংলাদেশি ফোন নম্বর লিখুন',
  'contacts.email': 'ইমেইল',
  'contacts.emailPlaceholder': 'ইমেইল ঠিকানা লিখুন',
  'contacts.modalTitle': 'ইমার্জেন্সি কন্টাক্ট যোগ করুন',
  'contacts.modalCloseAria': 'যোগ না করেই বন্ধ করুন',
  'contacts.submit': 'কন্টাক্ট যোগ করুন',
  'contacts.removeAria': '{name}-কে ইমার্জেন্সি কন্টাক্ট থেকে সরিয়ে দিন',
  'contacts.deleteTitle': '{name}-কে সরিয়ে দেবেন?',
  'contacts.deleteMessage':
    'আপনি SOS দিলে বা যাত্রার মাঝে সাড়া না দিলে তাকে আর জানানো হবে না।',
  'contacts.deleteKeep': 'রেখে দিন',
  'contacts.deleteGo': 'সরিয়ে দিন',
  'contacts.deleteFailed': 'তাকে সরানো যায়নি',
  'contacts.deleteFailedDetail': 'সার্ভার সাড়া দেয়নি। তিনি এখনো আপনার তালিকায় আছেন।',
  'contacts.loadFailed': 'আপনার কন্টাক্ট লোড করা যায়নি',
  'contacts.loadFailedDetail':
    'সার্ভার সাড়া দেয়নি এবং এই ফোনে কোনো তালিকাও সংরক্ষিত নেই। ' +
    'তালিকাটি খালি দেখাচ্ছে কারণ এটি পড়া যায়নি — আপনার কোনো কন্টাক্ট নেই বলে নয়।',
  'contacts.permissionTitle': 'কন্টাক্টের অনুমতি দরকার',
  'contacts.permissionMessage':
    'ফোন থেকে কাউকে বেছে নিতে Meridian-এর কন্টাক্টের অনুমতি দরকার। চাইলে নিজে লিখেও দিতে পারেন।',
  'contacts.noPhoneTitle': 'এই কন্টাক্টের ফোন নম্বর নেই',
  'contacts.noPhoneMessage': 'অন্য একজনকে বেছে নিন, বা নম্বরটি নিজে লিখে দিন।',
  'contacts.badNumberTitle': 'নম্বরটি ঠিক মনে হচ্ছে না',
  'contacts.badNumberMessage': 'বাংলাদেশি মোবাইল নম্বর 11 সংখ্যার, শুরু হয় 01 দিয়ে।',
  'contacts.noEmailTitle': 'এই কন্টাক্টের ইমেইল ঠিকানা নেই',
  'contacts.noEmailMessage':
    'Meridian আপনার কন্টাক্টদের ইমেইল পাঠায়, তাই ইমেইল লাগবে। অন্য একজনকে বেছে নিন, বা নিজে লিখে দিন।',
  'contacts.readFailedTitle': 'কন্টাক্টটি পড়া যায়নি',
  'contacts.readFailedMessage':
    'আপনার ফোন থেকে এটি পড়তে সমস্যা হয়েছে। নিজে লিখে দেখুন।',
  'contacts.needNameTitle': 'নাম লিখুন',
  'contacts.needNameMessage': 'ইনি কে?',
  'contacts.needPhoneTitle': 'ফোন নম্বর লিখুন',
  'contacts.needPhoneMessage': 'যাতে আপনি তাকে ফোন করতে পারেন।',
  'contacts.needEmailTitle': 'ইমেইল ঠিকানা লিখুন',
  'contacts.needEmailMessage':
    'Meridian এই ঠিকানাতেই সতর্কতা পাঠায়, তাই এই ঘরটি অবশ্যই ঠিক থাকতে হবে।',
  'contacts.badEmailTitle': 'ইমেইলটি ঠিক মনে হচ্ছে না',
  'contacts.badEmailMessage':
    'ভালো করে দেখে নিন — ভুল ঠিকানায় পাঠানো সতর্কতা কারো কাছে পৌঁছায় না।',
  'contacts.duplicateTitle': 'তিনি আগেই কন্টাক্টে আছেন',
  'contacts.duplicateMessage': 'এই নম্বরটি আগেই আপনার তালিকায় আছে।',
  'contacts.addFailedTitle': 'কন্টাক্টটি যোগ করা যায়নি',
  'contacts.addFailedMessage': 'সার্ভার সাড়া দেয়নি। আপনার কন্টাক্ট তালিকা অপরিবর্তিত আছে।',
  'contacts.unknownName': 'অজানা',
  'contacts.showingSaved': 'এই ফোনে {age} সংরক্ষিত তালিকা দেখানো হচ্ছে।',
  'contacts.showingSavedOffline': 'অফলাইন। এই ফোনে {age} সংরক্ষিত তালিকা দেখানো হচ্ছে।',
  'contacts.unreadable':
    'আপনার কন্টাক্ট পড়া যায়নি। তালিকাটি খালি দেখাচ্ছে বলে ভাববেন না যে আপনার কোনো কন্টাক্ট নেই।',
  'contacts.offlineNoList': 'আপনি অফলাইনে আছেন এবং এই ফোনে এখনো কোনো কন্টাক্ট তালিকা সংরক্ষিত নেই।',
  // ---- কণ্ঠস্বরে SOS: কেন শোনা যাে না ----------------------------------
  'voice.blockPlatform': 'কণ্ঠস্বরে SOS কেবল Android ও iOS-এ কাজ করে।',
  'voice.blockDevBuild':
    'কণ্ঠস্বরে SOS-এর জন্য Meridian-এর ডেভলপমেন্ট বিল্ড দরকার — Expo Go ' +
    'কণ্ঠস্বর শনাক্তকরণ লোড করতে পারে না। ঝাঁকিয়ে SOS ও SOS বাটন তবুও কাজ করে।',
  'voice.blockNoRecogniser': 'এই ফোনে কণ্ঠস্বর শনাক্তকরণের ব্যবস্থা নেই।',
  'voice.blockCloudOnly':
    'এই ফোন সার্ভারে অডিও না পাঠিয়ে কণ্ঠস্বর বুঝতে পারে না, তাই Meridian ' +
    'শুনবে না। ঝাঁকিয়ে SOS বা SOS বাটন ব্যবহার করুন।',
  'voice.blockNoPack':
    'অফলাইন কোনো ভাষা প্যাক ইনস্টল করা নেই। Guardian পাতা থেকে একটি ইনস্টল করুন।',
  'voice.blockMicDenied': 'আপনার কথা শোনার জন্য মাইক্রোফোনের অনুমতি দরকার।',
  'voice.blockNoPhrases':
    'আগে অন্তত একটি সংকেত শব্দ যোগ করুন — শোনার জন্য কিছু নেই।',
  'voice.blockMicBusy':
    'শোনা শুরু করা গেল না। অন্য কোনো অ্যাপ মাইক্রোফোন ব্যবহার করতে পারে।',
  'voice.blockMicGone':
    'শোনা বন্ধ হয়েছে — মাইক্রোফোন পাওয়া যাচ্ছে না। ঝাঁকিয়ে SOS তবুও কাজ করে।',
  'voice.blockMicRevoked':
    'মাইক্রোফোনের অনুমতি তুলে নেওয়া হয়েছে। ঝাঁকিয়ে SOS তবুও কাজ করে।',
  'voice.recogniserProblem': 'শনাক্তকরণে সমস্যা: {detail}',
  // ---- বলে লেখানো -------------------------------------------------------
  'dictate.platform': 'বলে লেখানো কেবল Android ও iOS-এ কাজ করে।',
  'dictate.noRecogniser': 'এই ফোনে কণ্ঠস্বর শনাক্তকরণের ব্যবস্থা নেই।',
  'dictate.micDenied': 'বলে লেখাতে মাইক্রোফোনের অনুমতি দরকার।',
  'dictate.couldNotStart': 'শনাক্তকরণ শুরু করা গেল না।',
  // ---- সংকেত শব্দ যাছাই ----------------------------------------------
  'hotWords.errEmpty': 'একটি শব্দ বা কথা লিখুন।',
  'hotWords.errShort':
    'খুব সামান্য — অন্তত {min} অক্ষর লিখুন। খুব ছোট কথা সাধারণ কথাবার্তা ' +
    'ও আসপাশের শব্দেই বেজে ওঠে।',
  'hotWords.errLong':
    'খুব বড় — {max} অক্ষরের মধ্যে রাখুন। গোটা একটি বাক্য দুবার একইভাবে ' +
    'শনাক্ত হয় না।',
  'hotWords.errDuplicate': 'এই কথাটি আপনার তালিকায় আগেই আছে।',
  'hotWords.errShadowed':
    '"{phrase}" কথাটি এর মধ্যেই আছে, তাই আগে সেটিই বাজবে। এটি কখনও ' +
    'ব্যবহার হবে না।',
  // ---- সংকেত শব্দের পাতার বাকিটুকু --------------------------------
  'hotWords.dictate': 'বলুন',
  'hotWords.listening': 'শোনা হচ্ছে…',
  'hotWords.dictateHint': 'টাইপ না করে কথাটি বলুন।',
  'hotWords.add': 'সংকেত শব্দ যোগ করুন',
  'hotWords.addHint':
    'কথাটি সংরক্ষণ করে। কণ্ঠস্বরে SOS চালু থাকলে এটি চিং্কার করে বললে SOS যাবে।',
  'hotWords.listTitle': 'আপনার SOS-এর সংকেত শব্দ',
  'hotWords.empty': 'এখনও কোনো সংকেত শব্দ নেই',
  'hotWords.emptyDetail': 'যে শব্দ বা কথা বললে বিপদসংকেত যাবে, তা যোগ করুন',
  'hotWords.deleteAria': '{phrase} সংকেত শব্দটি মুছুন',
  // ---- Guardian-এর মিটার ও মান ------------------------------------
  'guardian.meterIdleAria': '{label} চলবে না। সীমা {threshold}{unit}।',
  'guardian.meterLiveAria': '{value}{unit}, সীমা {threshold}{unit}। {state}',
  'guardian.aboveThreshold': 'সীমার উপরে।',
  'guardian.belowThreshold': 'সীমার নিচে।',
  'guardian.meterPeak': '(সর্বোচ্চ {peak}{unit})',
  'guardian.decrease': '{label} কমান',
  'guardian.increase': '{label} বাড়ান',
  // ---- এলাকার সংকেত, আর তার লগ -------------------------------------
  'zone.alertTitle': 'সামনে ঝুঁকিপূর্ণ এলাকা',
  'zone.confirmedClause': '{n}টি স্বতন্ত্র সূত্রে যাচাই হয়েছে।',
  'zone.unconfirmedClause': 'যাচাই হয়নি — এখনও একটি সূত্র।',
  'zone.approachClause': 'আপনি এই এলাকার কাছে যাচ্ছেন।',
  'zone.monitorError': 'এলাকা পর্যবেক্ষণে সমস্যা',
  'zone.monitorErrorBody': 'সিস্টেম একটি জিওফেন্স সমস্যা জানিয়েছে।',
  'zone.alertFailed': 'এলাকার সংকেত পাঠানো যায়নি',
  'zone.permissionOff':
    'এই ফোনে লোকেশন বন্ধ আছে। চালু করে আবার দেখুন।',
  'zone.permissionNeeded':
    'আপনি কোনো চিহ্নিত রাস্তার কাছে আছেন কিনা জানতে Meridian-এর লোকেশন দরকার।',
  'zone.permissionBackground':
    'এলাকার সংকেতের জন্য পেছনে চলা লোকেশন দরকার, যা Android কেবল সিস্টেম ' +
    'সেটিংস থেকেই দেয় — Meridian-এর অনুমতিতে গিয়ে "Allow all the time" বেছে নিন।',
  // ---- নোটিফিকেশন চ্যানেল, Android-এর সেটিংসে যেমন দেখায় ----
  'channelName.risk': 'রাস্তা ও পথের সংকেত',
  'channelDesc.risk':
    'অ্যাপ সর্বশেষ যেখানে আপনাকে পেয়েছিল, তার কাছে বা আজের মধ্যে ' +
    'চলাফেরায় প্রভাব ফেলতে পারে এমন কিছু।',
  'channelName.journey': 'যাত্রার খোঁজ',
  'channelDesc.journey':
    'আপনি শুরু করা যাত্রার দেওয়া সময় পার হলে জিজ্ঞেস করে আপনি পৌঁছেছেন ' +
    'কিনা। এক চাপেই উত্তর দেওয়া যায়।',
  'channelName.sos': 'জরুরি SOS',
  'channelDesc.sos':
    'আপনার পাঠানো জরুরি সংকেত, বা আপনাকে জরুরি যোগাযোগ হিসেবে রাখা কারও ' +
    'পাঠানো সংকেত। এটি চালু রাখুন।',
  'channelName.system': 'অ্যাপের অবস্থা',
  'channelDesc.system': 'পাঠানোর পরীক্ষা ও অ্যাপ সম্পর্কে মাঝেমধ্যে জানানো।',
  // ---- বাকি কয়েকটি -------------------------------------------------------
  'checkIn.okLabel': 'আমি ঠিক আছি',
  'theme.toLight': 'উজ্জ্বল থিমে যান',
  'theme.toDark': 'অন্ধকার থিমে যান',
  'nav.youOnRoute': 'আপনি, পথের উপরে',
  'nav.permissionNeeded': 'পথ অনুসরণ করতে লোকেশনের অনুমতি দরকার।',
  'nav.couldNotFollow': 'এই পথ অনুসরণ শুরু করা গেল না।',
  'journey.couldNotRecord': 'এই যাত্রাটি লিপিবদ্ধ করা গেল না।',
  'sos.noLocation': 'লোকেশন পাওয়া যাচ্ছে না। SOS পাঠানো যাবে না।',
  'sos.badResponse': 'সার্ভারের উত্তর বোঝা গেল না',
  'sos.sendFailed': 'SOS পাঠানো যায়নি',
  'gd.recorded': 'নথিভুক্ত: {number}',
  'profile.languageAria': 'অ্যাপের ভাষা',
  'mapUi.webUnsupported': 'ওয়েবে মানচিত্র দেখানো যায় না',
  'net.error': 'সমস্যা হয়েছে',
  'net.offline': 'নেটওয়ার্কে সমস্যা। ইন্টারনেট সংযোগ দেখুন।',
  'net.unexpected': 'অপ্রত্যাশিত সমস্যা হয়েছে',
  // ---- সার্ভিস স্তরের বার্তা ---------------------------------------
  'err.notSignedIn': 'আপনি সাইন ইন করেননি। সাইন ইন করে আবার দেখুন।',
  'err.noEmail': 'এই অ্যাকাউন্টে কোনো ইমেইল নেই।',
  'err.loginFailed': 'সাইন ইন করা গেল না। ইমেইল ও পাসওয়ার্ড দেখুন।',
  'err.registerFailed': 'অ্যাকাউন্ট তেরি করা গেল না। আবার দেখুন।',
  'err.sessionExpired': 'আপনার সেশনের সময় শেষ। আবার সাইন ইন করুন।',
  'err.reportSubmit': 'রিপোর্ট পাঠানো গেল না। আবার দেখুন।',
  'err.reportsLoad': 'আপনার রিপোর্টগুলো লোড করা গেল না।',
  'err.reportLoad': 'এই রিপোর্টটি লোড করা গেল না।',
  'err.reportDelete': 'এই রিপোর্টটি মুছা গেল না।',
  'err.reportWithdraw': 'এই রিপোর্টটি প্রত্যাহার করা গেল না।',
  'err.photoAnalyse': 'এই ছবিটি বিশ্লেষণ করা গেল না।',
  'err.journeyRecord': 'এই যাত্রাটি লিপিবদ্ধ করা গেল না।',
  'err.journeyClose': 'এই যাত্রাটি বন্ধ করা গেল না।',
  'err.journeyEnd': 'এই যাত্রাটি শেষ করা গেল না।',
  'err.checkInSend': 'আপনার উত্তর পাঠানো গেল না।',
  'err.gdLoad': 'সাধারণ ডায়েরির খসড়া লোড করা গেল না।',
  'err.gdWrite':
    'এখন সাধারণ ডায়েরি লেখা গেল না। কিছু সংরক্ষণ হয়নি — সংযোগ পেলে ' +
    'আবার দেখুন।',
  'err.gdSave': 'আপনার পরিবর্তন সংরক্ষণ করা গেল না।',
  'err.gdApprove': 'এই সাধারণ ডায়েরি অনুমোদন করা গেল না। পাতাটি আবার লোড করে দেখুন।',
  'err.gdNumber': 'জিডি নম্বর সংরক্ষণ করা গেল না।',
  'err.locationDenied': 'লোকেশনের অনুমতি দেওয়া হয়নি।',
  'err.locationGet': 'আপনার লোকেশন পাওয়া গেল না।',
  'err.locationTrack': 'আপনার লোকেশন অনুসরণ শুরু করা গেল না।',
  'err.imageEmpty': 'ছবিটি ফাঁকা, অথবা পড়া যায়নি।',
  // ---- পুশ নোটিফিকেশনের অবস্থা ------------------------------------
  'push.needsRealPhone':
    'পুশ নোটিফিকেশনের জন্য সত্যিকারের ফোন দরকার — সিমুলেটরে সেগুলো আসে না।',
  'push.expoGo':
    'Android-এ Expo Go পুশ নোটিফিকেশন পেতে পারে না। সংকেত পরীক্ষা করতে ' +
    'ডেভলপমেন্ট বিল্ড ইনস্টল করুন।',
  'push.noProjectId': 'এই বিল্ডে EAS প্রকল্পের আইডি নেই, তাই পুশ টোকেন পাওয়া যাবে না।',
  'push.allowThem': 'আপনার আসপাশের রাস্তার সংকেত পেতে নোটিফিকেশনের অনুমতি দিন।',
  'push.blocked':
    'নোটিফিকেশন বন্ধ আছে। ফোনের সেটিংসে Meridian-এর জন্য সেগুলো চালু করুন।',
  'push.noToken': 'Expo থেকে পুশ টোকেন পাওয়া গেল না। অ্যাপটি আবার খুলুন।',
  'push.serverOff': 'সার্ভারে সংকেত পাঠানো বন্ধ আছে (PUSH_ENABLED)।',
  'push.serverUnreachable': 'সংকেত পাঠানো হচ্ছে কিনা দেখতে সার্ভারে পৌঁছানো গেল না।',
  'push.notRegistered':
    'এই ফোনটি এখনও সংকেতের জন্য নিবন্ধিত নয়। অ্যাপটি আবার খুলুন।',
  'push.lastRejected': 'শেষ সংকেতটি ফিরিয়ে দেওয়া হয়েছে: {detail}',
  'push.batteryOptimised':
    'ফোন হাতে না নিলে খোঁজের বার্তা দেরিতে আসতে পারে। Android পেছনে Meridian-কে ' +
    'থামিয়ে দিতে পারে — পথে থাকতে খোঁজ পেতে অ্যাপটিকে বাধাহীনভাবে চলতে দিন।',
  // ---- মানচিত্রের চিহ্ন ---------------------------------------------
  'marker.clusterAria': 'অধিবাসীদের রিপোর্ট। {statement} {tier}',
  'marker.clusterCorroborated': '{count} জনের কাছ থেকে স্বতন্ত্রভাবে যাচাই হয়েছে।',
  'marker.clusterUncorroborated': '{count} জন জানিয়েছেন, এখনও যাচাই হয়নি।',
  'marker.clusterOnePerson': '1 জন',
  'marker.clusterPeople': '{count} জন',
  'marker.clusterFromReports': ', {count}টি রিপোর্ট থেকে',
  'marker.clusterCorroboratedShort': 'স্বতন্ত্রভাবে যাচাই হয়েছে',
  'marker.clusterUncorroboratedShort': 'এখনও যাচাই হয়নি',
  'marker.newsAria': 'খবরে এসেছে। {statement}। {publishers}।',
  'marker.newsDescription': '{publishers} · সূত্র দেখতে চাপ দিন',
  'marker.newsOnePublisher': 'একটি সংবাদমাধ্যম',
  'marker.newsManyPublishers': '{count}টি স্বতন্ত্র সংবাদমাধ্যম',
  'marker.flagAria': '{statement}। {tier}',
  'marker.flagAriaScheduled': 'পূর্বনির্ধারিত। {statement}। {tier}',
  'marker.flagConfirmed': '{count}টি স্বতন্ত্র সূত্রে যাচাই হয়েছে।',
  'marker.flagUnconfirmed': 'যাচাই হয়নি, একটি সূত্র।',
  'marker.flagDescription': '{band} · {severity}/100 · {tier}',
  'marker.flagDescriptionScheduled':
    'পূর্বনির্ধারিত · {band} · {severity}/100 · {tier}',
  'marker.flagConfirmedShort': 'যাচাই হয়েছে, {count}টি সূত্র',
  'marker.flagUnconfirmedShort': 'যাচাই হয়নি, একটি সূত্র',
  // ---- আর কয়েকটি লেবেল -------------------------------------------
  'sos.pillAria': '{label}, {percent} শতাংশ। বিস্তারিত দেখতে চাপ দিন।',
  'gd.fileAtAria': '{name}-এ জমা দিন',
  'addReport.dateAria': 'ঘটনার তারিখ: {date}। বদলাতে চাপ দিন।',
  'addReport.timeAria': 'ঘটনার সময়: {time}। বদলাতে চাপ দিন।',
};

/** Every locale this app has strings for. */
export const catalogues = { en, bn } as const;

export type LanguageCode = keyof typeof catalogues;

/** For a language picker. Each name written in its own language, as it should be. */
export const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  en: 'English',
  bn: 'বাংলা',
};
