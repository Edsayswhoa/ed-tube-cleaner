import { useState } from "react";

// Full YouTube scope required to delete playlists and unsubscribe
const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube";

// Reads your Client ID from .env (variables must start with VITE_)
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function App() {
  const [accessToken, setAccessToken] = useState(null);
  const [activeTab, setActiveTab] = useState("subscriptions"); // "subscriptions" | "playlists"
  const [subscriptions, setSubscriptions] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [selectedSubs, setSelectedSubs] = useState(new Set());
  const [selectedPlaylists, setSelectedPlaylists] = useState(new Set());
  const [status, setStatus] = useState("Signed out");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [quotaUsed, setQuotaUsed] = useState(0);

  // Helper to fetch ALL pages of a YouTube API list endpoint
  async function fetchAllPages(baseUrl, token) {
    let allItems = [];
    let nextPageToken = "";

    do {
      const url = nextPageToken
        ? `${baseUrl}&pageToken=${nextPageToken}`
        : baseUrl;

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error?.message || `HTTP ${response.status}`);
      }

      allItems = allItems.concat(data.items || []);
      nextPageToken = data.nextPageToken || "";
    } while (nextPageToken);

    return allItems;
  }

  // Loads both subscriptions and custom playlists (1 quota unit per page)
  async function loadAllData(token) {
    setLoading(true);
    setError("");
    setStatus("Loading your YouTube data...");

    try {
      const [subs, lists] = await Promise.all([
        fetchAllPages(
          "https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50",
          token
        ),
        fetchAllPages(
          "https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50",
          token
        ),
      ]);

      setSubscriptions(subs);
      setPlaylists(lists);
      setSelectedSubs(new Set());
      setSelectedPlaylists(new Set());
      setQuotaUsed((q) => q + 2);
      setStatus(`Loaded ${subs.length} subscriptions & ${lists.length} playlists`);
    } catch (err) {
      setError(`Could not load data: ${err.message}`);
      setStatus("Signed in (error loading data)");
    } finally {
      setLoading(false);
    }
  }

  function handleSignIn() {
    setError("");

    if (!CLIENT_ID) {
      setError("Missing VITE_GOOGLE_CLIENT_ID in .env (restart npm run dev after editing .env).");
      return;
    }

    if (!window.google?.accounts?.oauth2) {
      setError("Google Sign-In script has not loaded yet. Refresh the page and try again.");
      return;
    }

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: YOUTUBE_SCOPE,
      callback: (tokenResponse) => {
        if (tokenResponse.error) {
          setError(`Google Sign-In error: ${tokenResponse.error}`);
          setStatus("Sign-in failed");
          return;
        }
        setAccessToken(tokenResponse.access_token);
        loadAllData(tokenResponse.access_token);
      },
      error_callback: (err) => {
        setError(`Popup error: ${err.type || "popup closed or blocked"}`);
      },
    });

    tokenClient.requestAccessToken({ prompt: "consent" });
  }

  function handleSignOut() {
    if (accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
    setAccessToken(null);
    setSubscriptions([]);
    setPlaylists([]);
    setSelectedSubs(new Set());
    setSelectedPlaylists(new Set());
    setError("");
    setStatus("Signed out");
  }

  const isSubs = activeTab === "subscriptions";
  const items = isSubs ? subscriptions : playlists;
  const selectedIds = isSubs ? selectedSubs : selectedPlaylists;
  const setSelectedIds = isSubs ? setSelectedSubs : setSelectedPlaylists;

  function setItemChoice(id, shouldDelete) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shouldDelete) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  function selectAllDelete() {
    setSelectedIds(new Set(items.map((item) => item.id)));
  }

  function selectAllKeep() {
    setSelectedIds(new Set());
  }

  // Sequential DELETE loop (50 quota units each)
  async function handleBulkDelete() {
    if (selectedIds.size === 0 || !accessToken) return;

    const label = isSubs ? "unsubscribe from" : "delete";
    const confirmed = window.confirm(
      `Ready to ${label} ${selectedIds.size} item(s)?\nThis uses ~${selectedIds.size * 50} daily quota units.`
    );
    if (!confirmed) return;

    setLoading(true);
    setError("");
    const idsToDelete = Array.from(selectedIds);
    const deletedIds = new Set();

    try {
      for (const id of idsToDelete) {
        const endpoint = isSubs
          ? `https://www.googleapis.com/youtube/v3/subscriptions?id=${encodeURIComponent(id)}`
          : `https://www.googleapis.com/youtube/v3/playlists?id=${encodeURIComponent(id)}`;

        const res = await fetch(endpoint, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error?.message || `HTTP ${res.status}`);
        }

        deletedIds.add(id);
        setQuotaUsed((q) => q + 50);
        setStatus(`Deleted ${deletedIds.size} / ${idsToDelete.length}...`);
      }

      if (isSubs) {
        setSubscriptions((prev) => prev.filter((item) => !deletedIds.has(item.id)));
      } else {
        setPlaylists((prev) => prev.filter((item) => !deletedIds.has(item.id)));
      }
      setSelectedIds(new Set());
      setStatus(`Done! Removed ${deletedIds.size} item(s).`);
    } catch (err) {
      setError(`Stopped early: ${err.message}`);
      // Sync out any items that already succeeded before the error
      if (isSubs) {
        setSubscriptions((prev) => prev.filter((item) => !deletedIds.has(item.id)));
      } else {
        setPlaylists((prev) => prev.filter((item) => !deletedIds.has(item.id)));
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "24px 16px" }}>
      {/* Hero Title */}
      <header style={{ textAlign: "center", marginBottom: "24px" }}>
        <h1 style={{ fontSize: "2rem", color: "#facc15", textShadow: "4px 4px 0 #ff3b5c" }}>
          EDTUBE CLEANER
        </h1>
        <p className="desc-text" style={{ maxWidth: "680px", margin: "12px auto 0" }}>
          Do you get annoyed with YouTube not allowing you to mass delete &amp; mass unsubscribe?
          Not anymore—this webpage allows you to do both.
        </p>
      </header>

      {/* Sign-In Box (white box + gray text + Enter button) */}
      {!accessToken ? (
        <div
          className="nes-container is-rounded"
          style={{
            backgroundColor: "#ffffff",
            color: "#6b7280",
            maxWidth: "560px",
            margin: "0 auto 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            padding: "16px 20px",
          }}
        >
          <span style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
            Sign in with Google
          </span>
          <button
            className="nes-btn is-primary"
            onClick={handleSignIn}
            disabled={loading}
          >
            Enter
          </button>
        </div>
      ) : (
        <>
          {/* Silver Metallic Nav Bar */}
          <nav className="metallic-nav" style={{ marginBottom: "20px" }}>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              <div className="nes-select is-success" style={{ width: "220px" }}>
                <select
                  value={activeTab}
                  onChange={(e) => setActiveTab(e.target.value)}
                >
                  <option value="playlists">
                    Playlist ({playlists.length})
                  </option>
                  <option value="subscriptions">
                    Subscribed to ({subscriptions.length})
                  </option>
                </select>
              </div>
              <button
                className="nes-btn"
                onClick={() => loadAllData(accessToken)}
                disabled={loading}
                style={{ fontSize: "0.65rem" }}
              >
                Refresh
              </button>
            </div>

            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              <span style={{ color: "#111827", fontSize: "0.6rem" }}>
                Quota: ~{quotaUsed}/10000
              </span>
              <button
                className="nes-btn is-warning"
                onClick={handleSignOut}
                style={{ fontSize: "0.65rem" }}
              >
                Sign out
              </button>
            </div>
          </nav>

          {/* Status & Action Bar */}
          <div
            className="nes-container is-dark"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "20px",
              padding: "14px 18px",
            }}
          >
            <span style={{ fontSize: "0.65rem" }}>Status: {status}</span>
            <button
              className={`nes-btn ${selectedIds.size > 0 ? "is-error trash-cursor" : "is-disabled"}`}
              onClick={handleBulkDelete}
              disabled={loading || selectedIds.size === 0}
              style={{ fontSize: "0.65rem" }}
            >
              {isSubs ? "Unsubscribe" : "Mass Delete"} ({selectedIds.size})
            </button>
          </div>
        </>
      )}

      {error && (
        <div className="nes-container is-rounded" style={{ borderColor: "#ff3b5c", marginBottom: "16px" }}>
          <p className="delete-text" style={{ margin: 0, fontSize: "0.7rem" }}>
            {error}
          </p>
        </div>
      )}

      {/* Two-Column Header & List */}
      {accessToken && items.length > 0 && (
        <div className="nes-container is-dark with-title">
          <p className="title">{isSubs ? "Subscribed to" : "Playlists"}</p>

          {/* Column Toggles */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              textAlign: "center",
              paddingBottom: "14px",
              borderBottom: "4px solid #374151",
              marginBottom: "14px",
              fontSize: "0.75rem",
            }}
          >
            <div className="column-divider">
              <label style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="nes-checkbox is-dark"
                  checked={items.length > 0 && selectedIds.size === items.length}
                  onChange={(e) =>
                    e.target.checked ? selectAllDelete() : selectAllKeep()
                  }
                />
                <span className="delete-text">
                  {isSubs ? "Unsubscribe All" : "Mass Delete All"}
                </span>
              </label>
            </div>
            <div>
              <label style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="nes-checkbox is-dark"
                  checked={selectedIds.size === 0}
                  onChange={(e) =>
                    e.target.checked ? selectAllKeep() : selectAllDelete()
                  }
                />
                <span className="keep-text">
                  Keep All <i className="nes-icon is-small heart"></i>
                </span>
              </label>
            </div>
          </div>

          {/* Item Rows */}
          <div style={{ display: "grid", gap: "12px" }}>
            {items.map((item) => {
              const snippet = item.snippet;
              const thumbUrl = snippet?.thumbnails?.default?.url;
              const isMarkedDelete = selectedIds.has(item.id);

              return (
                <div
                  key={item.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    alignItems: "center",
                    padding: "10px",
                    backgroundColor: isMarkedDelete
                      ? "rgba(255, 59, 92, 0.14)"
                      : "rgba(34, 255, 136, 0.08)",
                    border: `2px solid ${isMarkedDelete ? "#ff3b5c" : "#22ff88"}`,
                  }}
                >
                  {/* LEFT: Red Delete / Unsubscribe */}
                  <div
                    className="column-divider"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      paddingRight: "12px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isMarkedDelete}
                      onChange={() => setItemChoice(item.id, true)}
                      style={{ transform: "scale(1.4)", accentColor: "#ff3b5c", cursor: "pointer" }}
                      title={isSubs ? "Mark to Unsubscribe" : "Mark to Delete"}
                    />
                    {thumbUrl && (
                      <img
                        src={thumbUrl}
                        alt={snippet?.title}
                        width="44"
                        height="44"
                        style={{ borderRadius: isSubs ? "50%" : "4px", border: "2px solid #fff" }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.7rem", wordBreak: "break-word" }}>
                        {snippet?.title}
                      </div>
                      {snippet?.description && (
                        <div className="desc-text" style={{ marginTop: "4px" }}>
                          {snippet.description.slice(0, 90)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* RIGHT: Green Keep + Heart */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "12px",
                      paddingLeft: "12px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!isMarkedDelete}
                      onChange={() => setItemChoice(item.id, false)}
                      style={{ transform: "scale(1.4)", accentColor: "#22ff88", cursor: "pointer" }}
                      title="Keep"
                    />
                    <span className="keep-text" style={{ fontSize: "0.7rem" }}>
                      Keep <i className="nes-icon is-small heart"></i>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/*
==============================================================================
  SYNTAX & KEYWORD DIRECTORY (Quick Reference for Reading This File)
==============================================================================

  --- JAVASCRIPT & REACT KEYWORDS ---
  import          Pulls in tools or functions from another file or library
                  (like importing useState from React).

  export default  Makes this App component available so src/main.jsx can
                  load and display it on the page.

  const           Creates a variable whose assignment cannot be changed
                  (e.g., const CLIENT_ID = ...).

  useState(...)   A React "hook" that gives a component memory. When state
                  changes, React automatically re-renders the screen.

  function        Defines a reusable block of code that runs when called.

  async function  A function that can wait for slow tasks (like internet API
                  requests) without freezing the webpage.

  await           Pauses inside an async function until a request finishes
                  and sends back its response.

  fetch(...)      Built-in browser tool for sending HTTP requests (GET/DELETE)
                  to an API like YouTube Data API v3.

  try / catch /   Runs code in `try`. If an error happens, `catch` handles it
  finally         gracefully. `finally` always runs at the end (e.g., turning
                  off the loading state).

  for...of        A loop that processes items one at a time in order (used
                  here for sequential DELETE requests so we don't hit rate
                  limits).

  return          Inside a React component, `return (...)` outputs the JSX
                  (HTML-like layout) that appears on the screen.

  .map(...)       Loops over an array and turns each item into a piece of UI
                  (each YouTube subscription or playlist row).

  .filter(...)    Creates a new array keeping only items that pass a test
                  (used after deleting to remove deleted items from screen).

  new Set()       A special list that only stores unique values—handy for
                  tracking checked IDs with fast .add(), .delete(), and .has().

  --- JSX / HTML TAGS ---
  <div>           A generic box/container used to group elements and apply
                  layout styles (like rows, columns, and borders).

  <header>        Semantic container for the top hero/title section.

  <nav>           Semantic container for the navigation bar (your metallic bar).

  <h1> / <p>      Heading text (<h1>) and paragraph text (<p>).

  <button>        A clickable button that runs a function via `onClick={...}`.

  <select> /      Creates a dropdown menu and each selectable choice inside it.
  <option>

  <input>         An interactive form control—used here with type="checkbox"
                  for the red Delete/Unsubscribe and green Keep boxes.

  <label>         Links text to an <input> so clicking the words also checks
                  or unchecks the box.

  <img>           Displays an image (channel avatar or playlist thumbnail).

  <span>          An inline wrapper for styling a small piece of text without
                  starting a new line.

  <i>             Used by NES.css to render 8-bit pixel icons (like the heart).

  --- REACT & CSS ATTRIBUTES ---
  className       The React version of HTML's `class` attribute (used to apply
                  CSS rules from nes.css and src/index.css).

  style={{ ... }} Inline CSS written as a JavaScript object (double curly
                  braces: outer = JS expression, inner = object).

  onClick /       Event listeners that run your JavaScript functions when a
  onChange        user clicks a button or toggles a checkbox/dropdown.

  {condition ?    Ternary operator: a compact if/else inside JSX. If the
   A : B}         condition is true, render A; otherwise render B.
==============================================================================
*/