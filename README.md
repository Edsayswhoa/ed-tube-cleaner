# EDTUBE CLEANER

> Do you get annoyed with YouTube not allowing you to mass delete & mass unsubscribe? Not anymore—this webpage allows you to do both.

A local React web app built with a retro 80's arcade UI (`NES.css` + custom neon/metallic CSS) for bulk-unsubscribing from YouTube channels and mass-deleting custom playlists using the official **YouTube Data API v3**.

---

## Original Concept Sketch

<!-- Save your reMarkable sketch image in this project folder (e.g., as concept-sketch.png) and uncomment the line below -->
<!-- ![EdTube Cleaner reMarkable Concept Sketch](./concept-sketch.png) -->

---

## Features

* **Google OAuth 2.0 Sign-In** using the full `https://www.googleapis.com/auth/youtube` scope (required for delete/unsubscribe actions).
* **Full Pagination** (`maxResults=50` + `nextPageToken` loop) to load all subscriptions and custom playlists.
* **Two-Column Arcade Interface:**
  * Left column: Red **Mass Delete / Unsubscribe** checkboxes + "All" toggle.
  * Right column: Green **Keep** checkboxes with 8-bit `NES.css` heart icons + "All" toggle.
* **Safe Sequential Deletes:** Uses a `for...of` loop with `await fetch(..., { method: 'DELETE' })` instead of `Promise.all` to avoid rate-limiting.
* **Built-In Quota Tracker:** Estimates daily quota usage (10,000 shared units/day; resets midnight PT / 2:00 AM CT).
* **Self-Documenting Code:** Includes a **Syntax & Keyword Directory** comment block at the bottom of `src/App.jsx`.

---

## Tech Stack

* **React** + **Vite**
* **YouTube Data API v3** (`$0` / free, no billing required)
* **Google Identity Services (OAuth 2.0)**
* **NES.css** + Google Fonts (`Press Start 2P`, `VT323`)

---

## API Endpoints & Quota Costs

Base URL: `https://www.googleapis.com/youtube/v3`

| Action | Method | Endpoint | Quota Cost |
| :--- | :--- | :--- | :--- |
| Fetch your playlists | `GET` | `/playlists?part=snippet&mine=true&maxResults=50` | 1 unit |
| Delete a playlist | `DELETE` | `/playlists?id={PLAYLIST_ID}` | 50 units |
| Fetch your subscriptions | `GET` | `/subscriptions?part=snippet&mine=true&maxResults=50` | 1 unit |
| Unsubscribe from a channel | `DELETE` | `/subscriptions?id={SUBSCRIPTION_ID}` | 50 units |

---

## Local Setup

1. **Google Cloud Console:**
   * Create a project (e.g., `youtube-cleaner`) at `console.cloud.google.com`.
   * Enable **YouTube Data API v3**.
   * Configure **Google Auth Platform** (External, add your Gmail under **Audience > Test users**, keep status on **Testing**).
   * Create a **Web application** OAuth 2.0 Client ID with Authorized JavaScript origin `http://localhost:5173`.
2. **Environment Variable:**
   * Create a `.env` file in the project root:
     ```env
     VITE_GOOGLE_CLIENT_ID=your_client_id_here.apps.googleusercontent.com
     ```
3. **Install & Run:**
   ```bash
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

## Key Gotchas & Limitations

* **Subscription ID vs. Channel ID:** Unsubscribing requires passing `item.id` (the subscription ID), *not* `item.snippet.resourceId.channelId`, otherwise YouTube returns a `404`.
* **System Playlists:** `DELETE /playlists` only removes custom playlists (IDs starting with `PL`); it will not touch **Watch Later** or **Liked Videos**. Trim Watch Later manually at [youtube.com/playlist?list=WL](https://youtube.com/playlist?list=WL) (`⋮ → Remove watched videos`).

---

## 2nd Edition Ideas / Next Tweaks

* Widen the left description column in `src/App.jsx` (`gridTemplateColumns: "3fr 1fr"` instead of `"1fr 1fr"`) so channel titles and descriptions have more breathing room.
* Add `@media print` styling if exporting clean dark-mode PDFs.