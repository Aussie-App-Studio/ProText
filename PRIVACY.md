# Privacy Policy for ProText for Google Messages™

**Last Updated:** December 8, 2026  
**Developer:** Aussie App Studio  
**Feedback & Inquiries:** [Feedback & Bug Report Form](https://forms.gle/Wxa7cr21a7kYGQuM9)

---

## 🔒 Summary: Local-First & Private by Design

ProText for Google Messages™ ("ProText") is built with a **local-first, privacy-by-design** architecture:
- **Your Messages Stay Local:** ProText never transmits your message text, notes, saved contacts, themes, or personal identity to any developer server or cloud database.
- **Optional Open-Directory Lookups:** When **Smart Name Suggestions** is enabled (can be toggled off anytime in ProText Settings), unsaved phone numbers may be queried against two public, open-data directories (**Wikidata** and **OpenStreetMap Overpass**) to suggest public business or organization names. Only the normalized phone number is queried—never your message text, account info, or saved contacts.
- **No Analytics or Trackers:** There are no analytics libraries, advertising trackers, tracking pixels, or telemetry beacons embedded in ProText.
- **No Data Selling:** We do not sell, rent, monetize, or trade your personal information under any circumstances.

---

## 1. What Data ProText Interacts With

All data handled by ProText is stored and processed **exclusively within your local browser**:

| Data Type | How It Is Used | Storage Location |
| :--- | :--- | :--- |
| **Settings & Preferences** | Saves active themes, emoji bars, toggle states, and custom rules | Local Browser Storage (`IndexedDB`) |
| **Custom Themes** | Saves user-designed CSS color palettes and backgrounds | Local Browser Storage (`IndexedDB`) |
| **Contact Notes & Tags** | Stores private CRM notes, nicknames, and follow-up labels | Local Browser Storage (`IndexedDB`) |
| **Message Templates** | Saves quick-response text snippets and templates | Local Browser Storage (`IndexedDB`) |
| **Undo Send Buffer** | Temporarily delays message dispatch by 3 seconds in memory | Temporary Browser Memory (`RAM`) |

---

## 2. Chrome Extension Permissions Declared

ProText complies strictly with the Google Chrome Web Store **Minimum Permissions Policy**:

- **`storage`**: Used solely to persist your local theme preferences, custom folder rules, templates, cached name suggestions, and contact notes inside your browser via `chrome.storage.local` and IndexedDB.
- **`alarms` & `notifications`**: Used solely for the **Schedule Send** feature to trigger scheduled messages at the time you choose and alert you if your Google Messages tab is closed when a scheduled text is ready.
- **Content Script (`https://messages.google.com/web/*`)**: Used solely to inject the ProText user interface (theme engine, folder tabs, settings menu, undo-send bar, and smart name suggestions) into Google Messages for Web.
- **Host Permissions (`https://query.wikidata.org/*`, `https://overpass-api.de/*`)**: Used solely by the optional **Smart Name Suggestions** feature in the background service worker to look up public business/organization names for unsaved phone numbers from Wikidata and OpenStreetMap. Can be disabled at any time in ProText Settings.

---

## 3. Data Retention and Deletion

Because all data resides strictly on your local computer:
- **Exporting Data:** You can export a complete JSON backup of your settings, notes, templates, and themes at any time from **ProText Settings $\rightarrow$ Data Backup & Sync**.
- **Deleting Data:** You can wipe all ProText data at any time by clearing site data for `messages.google.com` in your browser settings, or by simply removing the ProText extension from `chrome://extensions/`.

---

## 4. Third-Party Services

ProText does not integrate with any third-party tracking, advertising, or cloud analytics services. When **Smart Name Suggestions** is enabled, the extension queries public open-data endpoints operated by the Wikimedia Foundation (`query.wikidata.org`) and OpenStreetMap (`overpass-api.de`) using only normalized unsaved phone numbers to identify public businesses and organizations. Results are cached locally in your browser. The only external link provided within the extension is an optional, user-initiated Google Form for submitting feedback and bug reports.

---

## 5. Contact & Support

If you have questions, feedback, or concerns regarding your privacy:
- **Bug Reports & Feature Requests:** [Google Form](https://forms.gle/Wxa7cr21a7kYGQuM9)
- **GitHub Repository:** [https://github.com/Aussie-App-Studio/ProText](https://github.com/Aussie-App-Studio/ProText)
