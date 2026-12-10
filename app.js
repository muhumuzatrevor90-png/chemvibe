
import {
  collection,
  addDoc,
  getDocs,
  orderBy,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  configured,
  db,
  createAccount,
  signIn,
  signOutCurrentUser,
  observeAuth,
  isAdmin
} from "./firebase.js";

const byId = (id) => document.getElementById(id);

// Avoid briefly showing protected page content while Firebase restores the session.
document.documentElement.style.visibility = "hidden";


/* =========================================
   SIGN-IN-FIRST ACCESS GATE
   Public pages: signin.html and signup.html.
   All other pages require an authenticated user.
========================================= */

function getSafeNextPath() {
  const requested = new URLSearchParams(location.search).get("next");
  if (!requested) return null;

  try {
    const target = new URL(requested, location.href);
    if (target.origin !== location.origin) return null;

    const targetPage = target.pathname.split("/").pop().toLowerCase();
    if (["signin.html", "signup.html"].includes(targetPage)) return null;

    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

function getDefaultDestination(user) {
  return isAdmin(user) ? "admin.html" : "profile.html";
}

function initAuthenticationGate() {
  const currentPage = location.pathname.endsWith("/")
    ? "index.html"
    : (location.pathname.split("/").pop().toLowerCase() || "index.html");
  const isPublicAuthPage = ["signin.html", "signup.html"].includes(currentPage);
  const nextPath = getSafeNextPath();

  // Keep the intended destination when a visitor switches between sign-in
  // and account creation.
  if (isPublicAuthPage && nextPath) {
    document.querySelectorAll('a[href="signin.html"], a[href="signup.html"]').forEach((link) => {
      const targetPage = link.getAttribute("href");
      link.href = `${targetPage}?next=${encodeURIComponent(nextPath)}`;
    });
  }

  observeAuth((user) => {
    if (!user && !isPublicAuthPage) {
      const requestedPage = `${location.pathname}${location.search}${location.hash}`;
      location.replace(`signin.html?next=${encodeURIComponent(requestedPage)}`);
      return;
    }

    if (user && isPublicAuthPage) {
      location.replace(nextPath || getDefaultDestination(user));
      return;
    }

    // Admin-only pages should not be available to ordinary student accounts.
    if (user && ["admin.html", "add-questions.html"].includes(currentPage) && !isAdmin(user)) {
      location.replace("dashboard.html");
      return;
    }

    document.documentElement.style.visibility = "";
  });
}


/* =========================================
   UNREAD NAVIGATION INDICATORS
   Read status is stored per signed-in user
   in this browser (no Firestore schema changes).
========================================= */

function initUnreadNavigationBadges() {
  const nav = byId("main-nav");
  if (!nav || !configured || !db) return;

  // Add the small badge styling once, without changing style.css.
  if (!document.getElementById("chemvibe-unread-badge-style")) {
    const style = document.createElement("style");
    style.id = "chemvibe-unread-badge-style";
    style.textContent = `
      #main-nav a { position: relative; }
      #main-nav .nav-unread-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 17px;
        height: 17px;
        margin-left: 6px;
        padding: 0 5px;
        border-radius: 999px;
        background: #e5484d;
        color: #fff;
        font-size: 10px;
        font-weight: 800;
        line-height: 1;
        vertical-align: middle;
      }
      #main-nav .nav-unread-badge[hidden] { display: none !important; }
    `;
    document.head.appendChild(style);
  }

  const notificationsLink = nav.querySelector('a[href="notifications.html"]');
  const profileLink = nav.querySelector('a[href="profile.html"]');

  function ensureBadge(link, id, label) {
    if (!link) return null;

    let badge = link.querySelector(`#${id}`);
    if (!badge) {
      badge = document.createElement("span");
      badge.id = id;
      badge.className = "nav-unread-badge";
      badge.hidden = true;
      badge.setAttribute("aria-label", label);
      badge.setAttribute("aria-live", "polite");
      link.appendChild(badge);
    }
    return badge;
  }

  const notificationBadge = ensureBadge(
    notificationsLink,
    "nav-notification-unread",
    "Unread notifications"
  );
  const messageBadge = ensureBadge(
    profileLink,
    "nav-message-unread",
    "Unread messages"
  );

  // On pages without a separate Profile link, the auth link becomes Profile
  // after sign-in; attach the message badge there as a fallback.
  const authLink = byId("nav-auth-link");
  const fallbackMessageBadge = !profileLink
    ? ensureBadge(authLink, "nav-message-unread-fallback", "Unread messages")
    : null;

  function readSeenSet(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveSeenSet(key, values) {
    try {
      localStorage.setItem(key, JSON.stringify([...values]));
    } catch (error) {
      console.warn("Could not save ChemVibe read status in this browser:", error);
    }
  }

  function setBadge(badge, count) {
    if (!badge) return;
    badge.textContent = count > 9 ? "9+" : String(count);
    badge.hidden = count <= 0;
  }

  let stopListeners = [];

  observeAuth((user) => {
    stopListeners.forEach((stop) => stop());
    stopListeners = [];

    setBadge(notificationBadge, 0);
    setBadge(messageBadge || fallbackMessageBadge, 0);

    if (!user) return;

    const notificationSeenKey = `chemvibe_seen_notifications_${user.uid}`;
    const messageSeenKey = `chemvibe_seen_messages_${user.uid}`;
    const notificationSeen = readSeenSet(notificationSeenKey);
    const messageSeen = readSeenSet(messageSeenKey);

    const isNotificationsPage = Boolean(byId("notifications-list"));
    const isProfilePage = Boolean(byId("student-messages-list"));

    // Announcements published through the admin Notifications form.
    const stopNotifications = onSnapshot(
      query(collection(db, "notifications"), orderBy("createdAt", "desc")),
      (snapshot) => {
        const ids = snapshot.docs.map((docSnap) => docSnap.id);

        if (isNotificationsPage) {
          ids.forEach((id) => notificationSeen.add(id));
          saveSeenSet(notificationSeenKey, notificationSeen);
        }

        const unread = ids.filter((id) => !notificationSeen.has(id)).length;
        setBadge(notificationBadge, unread);
      },
      (error) => {
        console.warn("Unread notification indicator could not update:", error);
      }
    );
    stopListeners.push(stopNotifications);

    // Student's own message threads, direct admin messages, and broadcasts.
    const messageGroups = [new Map(), new Map(), new Map()];

    function makeMessageReadKey(item) {
      if (item.senderRole === "admin") {
        const created = item.createdAt?.seconds || item.createdAt?.toMillis?.() || 0;
        return `${item.id}:admin:${created}`;
      }

      const replied = item.repliedAt?.seconds || item.repliedAt?.toMillis?.() || item.reply || "";
      return `${item.id}:reply:${replied}`;
    }

    function refreshMessageBadge() {
      const all = new Map();
      messageGroups.forEach((group) => {
        group.forEach((item, id) => all.set(id, item));
      });

      const unreadItems = [...all.values()].filter((item) => {
        if (item.senderRole === "admin") return true;
        return Boolean(item.reply && String(item.reply).trim());
      });

      if (isProfilePage) {
        unreadItems.forEach((item) => messageSeen.add(makeMessageReadKey(item)));
        saveSeenSet(messageSeenKey, messageSeen);
      }

      const unreadCount = unreadItems.filter(
        (item) => !messageSeen.has(makeMessageReadKey(item))
      ).length;

      setBadge(messageBadge || fallbackMessageBadge, unreadCount);
    }

    const messagesRef = collection(db, "messages");
    const messageQueries = [
      query(messagesRef, where("studentUid", "==", user.uid)),
      query(messagesRef, where("recipientUid", "==", user.uid)),
      query(messagesRef, where("recipientUid", "==", "ALL"))
    ];

    messageQueries.forEach((messageQuery, index) => {
      const stop = onSnapshot(
        messageQuery,
        (snapshot) => {
          messageGroups[index].clear();

          snapshot.docs.forEach((docSnap) => {
            messageGroups[index].set(docSnap.id, {
              id: docSnap.id,
              ...docSnap.data()
            });
          });

          refreshMessageBadge();
        },
        (error) => {
          console.warn("Unread message indicator could not update:", error);
        }
      );

      stopListeners.push(stop);
    });
  });
}


/* =========================================
   MOBILE MENU
========================================= */

function initMenu() {
  byId("menu-toggle")?.addEventListener("click", () => {
    byId("main-nav")?.classList.toggle("open");
  });
}


/* =========================================
   AUTHENTICATION NAVIGATION
========================================= */

function initAuthNav() {
  const nav = byId("main-nav");
  if (!nav) return;

  const adminLink = nav.querySelector('a[href="admin.html"]');
  const authLink = byId("nav-auth-link") || nav.querySelector(".nav-button");

  observeAuth((user) => {
    if (adminLink) {
      adminLink.hidden = !isAdmin(user);
    }

    if (authLink) {
      if (user) {
        authLink.textContent = "Profile";
        authLink.href = "profile.html";
      } else {
        authLink.textContent = "Sign in";
        authLink.href = "signin.html";
      }
    }
  });
}


/* =========================================
   LIBRARY
   LOAD ONLY REAL FIRESTORE RESOURCES
========================================= */

async function loadFirestoreResources(listEl) {
  if (!listEl) return false;

  listEl.innerHTML = "";

  const count = byId("resource-count");
  const empty = byId("resource-empty");

  if (count) count.textContent = "Loading resources...";

  if (empty) {
    empty.hidden = true;
    empty.textContent = "No resources have been published yet.";
  }

  if (!configured || !db) {
    if (count) count.textContent = "0 resources";

    if (empty) {
      empty.textContent = "The resource library is temporarily unavailable.";
      empty.hidden = false;
    }

    return false;
  }

  try {
    const resourcesQuery = query(
      collection(db, "resources"),
      orderBy("createdAt", "desc")
    );

    const snap = await getDocs(resourcesQuery);

    if (snap.empty) {
      if (count) count.textContent = "0 resources";

      if (empty) {
        empty.textContent = "No resources have been published yet.";
        empty.hidden = false;
      }

      return true;
    }

    snap.forEach((resourceDoc) => {
      const item = resourceDoc.data();

      const card = document.createElement("article");
      card.className = "card resource-card";

      const resourceType = item.type || "Resource";

      card.dataset.type = resourceType;
      card.dataset.search = [
        item.title || "",
        resourceType,
        item.price || "",
        item.link || ""
      ].join(" ").toLowerCase();

      const meta = document.createElement("div");
      meta.className = "card-meta";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = resourceType.toUpperCase();

      const price = document.createElement("span");
      price.className = "price";
      price.textContent = item.price || "Free";

      meta.append(tag, price);

      const heading = document.createElement("h3");
      heading.textContent = item.title || "Untitled resource";

      const description = document.createElement("p");
      description.textContent =
        item.description || "Study resource published by ChemVibe.";

      const linkButton = document.createElement("a");
      linkButton.className = "button secondary";
      linkButton.textContent = "View resource";
      linkButton.style.marginTop = "auto";

      if (item.link) {
        linkButton.href = item.link;
        linkButton.target = "_blank";
        linkButton.rel = "noopener noreferrer";
      } else {
        linkButton.href = "#library";

        linkButton.addEventListener("click", (event) => {
          event.preventDefault();

          alert(
            "This resource does not have a file link yet. Please contact the administrator."
          );
        });
      }

      card.append(meta, heading, description, linkButton);
      listEl.appendChild(card);
    });

    if (count) {
      count.textContent = `${snap.size} resources`;
    }

    return true;

  } catch (err) {
    console.error("Could not load Firestore resources:", err);

    if (count) count.textContent = "Unable to load resources";

    if (empty) {
      empty.textContent = "Could not load resources. Please refresh the page.";
      empty.hidden = false;
    }

    return false;
  }
}


async function initLibrary() {
  const search = byId("resource-search");
  const listEl = byId("resource-list");

  if (!listEl) return;

  const loaded = await loadFirestoreResources(listEl);

  const cards = [...listEl.querySelectorAll(".resource-card")];
  const count = byId("resource-count");
  const empty = byId("resource-empty");

  let selectedType = "all";

  function render() {
    const term = search ? search.value.trim().toLowerCase() : "";
    let visible = 0;

    cards.forEach((card) => {
      const cardType = card.dataset.type || "";
      const searchText =
        `${card.dataset.search || ""} ${card.innerText}`.toLowerCase();

      const matchesType =
        selectedType === "all" || cardType === selectedType;

      const matchesSearch =
        !term || searchText.includes(term);

      card.hidden = !(matchesType && matchesSearch);

      if (!card.hidden) visible++;
    });

    if (count && loaded) {
      count.textContent = `${visible} resources`;
    }

    if (empty && loaded) {
      if (cards.length === 0) {
        empty.textContent = "No resources have been published yet.";
        empty.hidden = false;
      } else if (visible === 0) {
        empty.textContent = "No matching resources found.";
        empty.hidden = false;
      } else {
        empty.hidden = true;
      }
    }
  }

  document.querySelectorAll("#resource-filters .chip").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("#resource-filters .chip").forEach((item) => {
        item.classList.remove("active");
      });

      button.classList.add("active");
      selectedType = button.dataset.type || "all";

      render();
    });
  });

  search?.addEventListener("input", render);

  render();
}


/* =========================================
   LIVE CLASSES
========================================= */

async function initClasses() {
  const container = byId("classes-list");

  if (!container || !configured || !db) return;

  try {
    const snap = await getDocs(
      query(collection(db, "classes"), orderBy("createdAt", "desc"))
    );

    container.innerHTML = "";
    container.className = "card-grid";

    if (snap.empty) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No live classes have been scheduled yet.";

      container.appendChild(empty);
      return;
    }

    snap.forEach((docSnap) => {
      const item = docSnap.data();

      const card = document.createElement("article");
      card.className = "card resource-card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = "LIVE SESSION";

      const heading = document.createElement("h3");
      heading.textContent = item.topic || "Chemistry Session";

      const description = document.createElement("p");
      description.textContent = item.time || "Schedule TBA";

      const link = document.createElement("a");
      link.className = "button primary";
      link.href = item.link || "#";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Join class";
      link.style.marginTop = "auto";

      card.append(tag, heading, description, link);
      container.appendChild(card);
    });

  } catch (err) {
    console.warn("Could not load Firestore classes:", err);
  }
}


/* =========================================
   BLOG POSTS
========================================= */

async function loadFirestorePosts(blogList) {
  if (!configured || !db || !blogList) return;

  try {
    const snap = await getDocs(
      query(collection(db, "posts"), orderBy("createdAt", "desc"))
    );

    blogList.innerHTML = "";

    if (snap.empty) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No blog articles have been published yet.";

      blogList.appendChild(empty);
      return;
    }

    snap.forEach((docSnap) => {
      const item = docSnap.data();

      const article = document.createElement("article");
      article.className = "card blog-card";

      article.dataset.search = [
        item.tag || "",
        item.title || "",
        item.summary || ""
      ].join(" ").toLowerCase();

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (item.tag || "ARTICLE").toUpperCase();

      const heading = document.createElement("h2");
      heading.textContent = item.title || "Untitled article";

      const description = document.createElement("p");
      description.textContent = item.summary || "";

      article.append(tag, heading, description);
      blogList.appendChild(article);
    });

  } catch (err) {
    console.warn("Could not load Firestore blog posts:", err);
  }
}


async function initBlog() {
  const search = byId("blog-search");
  const blogList = byId("blog-list");

  if (blogList) {
    await loadFirestorePosts(blogList);
  }

  if (!search || !blogList) return;

  const cards = [...blogList.querySelectorAll(".blog-card")];
  const empty = byId("blog-empty");

  search.addEventListener("input", () => {
    const term = search.value.trim().toLowerCase();
    let shown = 0;

    cards.forEach((card) => {
      card.hidden = Boolean(term) &&
        !`${card.dataset.search} ${card.innerText}`
          .toLowerCase()
          .includes(term);

      if (!card.hidden) shown++;
    });

    if (empty) empty.hidden = shown > 0;
  });
}


/* =========================================
   NOTIFICATIONS
========================================= */

async function initNotifications() {
  const listEl = byId("notifications-list");

  if (!listEl || !configured || !db) return;

  try {
    const snap = await getDocs(
      query(collection(db, "notifications"), orderBy("createdAt", "desc"))
    );

    listEl.innerHTML = "";
    listEl.className = "card-grid";

    if (snap.empty) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No notifications have been published yet.";

      listEl.appendChild(empty);
      return;
    }

    snap.forEach((docSnap) => {
      const item = docSnap.data();

      const card = document.createElement("article");
      card.className = "card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (item.tag || "UPDATE").toUpperCase();

      const heading = document.createElement("h3");
      heading.textContent = item.title || "Update";

      const description = document.createElement("p");
      description.textContent = item.message || "";

      card.append(tag, heading, description);
      listEl.appendChild(card);
    });

  } catch (err) {
    console.warn("Could not load Firestore notifications:", err);
  }
}


/* =========================================
   SIGN-IN AND SIGN-UP FORMS
========================================= */

function initAuthForms() {
  const signInForm = byId("signin-form");

  signInForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const status = byId("signin-status");
    const submit = byId("signin-submit");

    if (!configured) {
      if (status) {
        status.textContent =
          "Firebase setup is not finished. Add your web app config first.";
      }
      return;
    }

    if (submit) submit.disabled = true;
    if (status) status.textContent = "Signing in…";

    try {
      const cred = await signIn(
        byId("signin-email").value.trim(),
        byId("signin-password").value
      );

      location.href = getSafeNextPath() || getDefaultDestination(cred.user);

    } catch (error) {
      console.error(error);

      if (status) {
        status.textContent =
          error.code === "auth/invalid-credential"
            ? "Email or password is incorrect."
            : "Sign-in failed. Check Firebase Authentication setup.";
      }

    } finally {
      if (submit) submit.disabled = false;
    }
  });


  const signUpForm = byId("signup-form");

  signUpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const status = byId("signup-status");
    const submit = byId("signup-submit");
    const password = byId("signup-password").value;

    if (password !== byId("signup-confirm").value) {
      if (status) status.textContent = "Passwords do not match.";
      return;
    }

    if (!configured) {
      if (status) {
        status.textContent =
          "Firebase setup is not finished. Add your web app config first.";
      }
      return;
    }

    if (submit) submit.disabled = true;
    if (status) status.textContent = "Creating account…";

    try {
      const cred = await createAccount(
        byId("signup-email").value.trim(),
        password,
        byId("signup-name").value.trim()
      );

      location.href = getSafeNextPath() || getDefaultDestination(cred.user);

    } catch (error) {
      console.error(error);

      if (status) {
        status.textContent =
          error.code === "auth/email-already-in-use"
            ? "That email already has an account."
            : "Sign-up failed. Check Firebase Authentication setup.";
      }

    } finally {
      if (submit) submit.disabled = false;
    }
  });
}


/* =========================================
   STUDENT MESSAGES
   REAL-TIME FIRESTORE LISTENERS
========================================= */

function listenStudentMessages(uid) {
  const listEl = byId("student-messages-list");

  if (!listEl || !db || !uid) return () => {};

  const studentMessages = new Map();
  const directMessages = new Map();
  const announcements = new Map();

  const queryErrors = new Set();

  function renderMessages() {
    const allMessages = new Map([
      ...studentMessages,
      ...directMessages,
      ...announcements
    ]);

    const visibleItems = [...allMessages.values()].sort((a, b) => {
      const aSec = a.createdAt?.seconds ?? 0;
      const bSec = b.createdAt?.seconds ?? 0;

      return bSec - aSec;
    });

    listEl.innerHTML = "";

    if (queryErrors.size > 0) {
      const errorNotice = document.createElement("p");
      errorNotice.className = "muted";
      errorNotice.textContent =
        "Some messages could not be loaded. Please check your connection or contact the administrator.";

      listEl.appendChild(errorNotice);
    }

    if (visibleItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = queryErrors.size > 0
        ? "Messages are temporarily unavailable."
        : "No messages yet.";

      listEl.appendChild(empty);
      return;
    }

    visibleItems.forEach((item) => {
      const card = document.createElement("article");
      card.className = "card";

      const tag = document.createElement("span");
      tag.className = "tag";

      if (item.senderRole === "admin") {
        tag.textContent =
          item.recipientUid === "ALL"
            ? "ADMIN ANNOUNCEMENT"
            : "FROM ADMIN";
      } else {
        tag.textContent = item.reply ? "REPLIED" : "SENT";
      }

      const heading = document.createElement("h3");
      heading.textContent = item.subject || "Message";

      const description = document.createElement("p");
      description.textContent = item.message || "";

      card.append(tag, heading, description);

      if (item.senderRole !== "admin") {
        const replyEl = document.createElement("p");
        replyEl.style.marginTop = "10px";

        replyEl.textContent = item.reply
          ? `Admin reply: ${item.reply}`
          : "Awaiting admin reply.";

        card.appendChild(replyEl);
      }

      listEl.appendChild(card);
    });
  }


  function handleSnapshot(snapshot, targetMap, errorKey) {
    targetMap.clear();

    snapshot.docs.forEach((document) => {
      targetMap.set(document.id, {
        id: document.id,
        ...document.data()
      });
    });

    queryErrors.delete(errorKey);
    renderMessages();
  }


  function handleQueryError(error, errorKey) {
    console.error(`Student messages listener (${errorKey}) failed:`, error);

    queryErrors.add(errorKey);
    renderMessages();
  }


  const messagesRef = collection(db, "messages");

  const unsubscribeStudent = onSnapshot(
    query(messagesRef, where("studentUid", "==", uid)),
    (snapshot) => {
      handleSnapshot(snapshot, studentMessages, "student");
    },
    (error) => {
      handleQueryError(error, "student");
    }
  );


  const unsubscribeDirect = onSnapshot(
    query(messagesRef, where("recipientUid", "==", uid)),
    (snapshot) => {
      handleSnapshot(snapshot, directMessages, "direct");
    },
    (error) => {
      handleQueryError(error, "direct");
    }
  );


  const unsubscribeAnnouncements = onSnapshot(
    query(messagesRef, where("recipientUid", "==", "ALL")),
    (snapshot) => {
      handleSnapshot(snapshot, announcements, "announcements");
    },
    (error) => {
      handleQueryError(error, "announcements");
    }
  );


  return () => {
    unsubscribeStudent();
    unsubscribeDirect();
    unsubscribeAnnouncements();
  };
}


function initStudentMessaging() {
  const form = byId("student-message-form");
  const authNote = byId("message-auth-note");
  const submitBtn = byId("msg-submit");
  const statusEl = byId("message-status");
  const listEl = byId("student-messages-list");

  if (!form) return;

  let currentUser = null;
  let unsubscribe = null;

  observeAuth((user) => {
    currentUser = user;

    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }

    if (!configured || !user) {
      if (submitBtn) submitBtn.disabled = true;
      if (authNote) authNote.hidden = false;

      if (listEl) {
        listEl.innerHTML =
          '<div class="empty-state" style="grid-column: 1 / -1;">Sign in to view your messages and admin replies.</div>';
      }

      return;
    }

    if (submitBtn) submitBtn.disabled = false;
    if (authNote) authNote.hidden = true;

    unsubscribe = listenStudentMessages(user.uid);
  });


  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!configured || !db || !currentUser) {
      if (statusEl) {
        statusEl.textContent = "Please sign in first to send a message.";
      }
      return;
    }

    const subjectEl = byId("msg-subject");
    const messageEl = byId("msg-body");

    if (!subjectEl || !messageEl) {
      if (statusEl) {
        statusEl.textContent = "The message form is incomplete.";
      }
      return;
    }

    const subject = subjectEl.value.trim();
    const message = messageEl.value.trim();

    if (!subject || !message) {
      if (statusEl) {
        statusEl.textContent = "Please enter both a subject and a message.";
      }
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (statusEl) statusEl.textContent = "Sending message…";

    try {
      await addDoc(collection(db, "messages"), {
        senderRole: "student",
        studentUid: currentUser.uid,
        studentName: currentUser.displayName || "ChemVibe student",
        studentEmail: currentUser.email || "",
        recipientUid: "ADMIN",
        subject,
        message,
        reply: "",
        createdAt: serverTimestamp()
      });

      form.reset();

      if (statusEl) {
        statusEl.textContent = "Message sent successfully.";
      }

    } catch (err) {
      console.error("Could not send student message:", err);

      if (statusEl) {
        statusEl.textContent =
          `Could not send message: ${err.message}`;
      }

    } finally {
      if (submitBtn) {
        submitBtn.disabled = !currentUser;
      }
    }
  });
}


/* =========================================
   STUDENT PROFILE
========================================= */

function initProfile() {
  if (!byId("profile-status")) return;

  const status = byId("profile-status");
  const email = byId("profile-email");

  if (!configured) {
    status.textContent = "Firebase is not connected yet.";
    return;
  }

  observeAuth((user) => {
    status.textContent = user
      ? `Signed in as ${user.displayName || "ChemVibe student"}${isAdmin(user) ? " (Admin)" : ""}.`
      : "Not signed in.";

    if (email) {
      email.textContent = user?.email || "";
    }
  });

  byId("signout-button")?.addEventListener("click", async () => {
    try {
      await signOutCurrentUser();
      location.href = "signin.html";
    } catch (error) {
      console.error("Sign-out failed:", error);
      alert("Could not sign out. Please try again.");
    }
  });
}



/* =========================================
   STUDENT DASHBOARD
========================================= */

function initDashboard() {
  const content = byId("dashboard-content");
  const authNote = byId("dashboard-auth-note");

  // Do nothing on pages that are not the dashboard.
  if (!content || !authNote) return;

  const userName = byId("dashboard-user");
  const userEmail = byId("dashboard-email");

  const resourceCount = byId("dashboard-resource-count");
  const classCount = byId("dashboard-class-count");
  const messageCount = byId("dashboard-message-count");

  const resourceList = byId("dashboard-resource-list");
  const classList = byId("dashboard-class-list");

  const quizTotal = byId("dashboard-quiz-total");
  const quizAverage = byId("dashboard-quiz-average");
  const quizBest = byId("dashboard-quiz-best");
  const quizHistory = byId("dashboard-quiz-history");

  const questionBankCard = byId("dashboard-question-bank");

  const signoutButton = byId("dashboard-signout");
  const status = byId("dashboard-status");

  let unsubscribeMessages = [];

  function stopMessageListeners() {
    unsubscribeMessages.forEach((unsubscribe) => unsubscribe());
    unsubscribeMessages = [];
  }

  function showEmpty(container, message) {
    if (!container) return;

    container.innerHTML = "";

    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = message;

    container.appendChild(empty);
  }

  /* LOAD DASHBOARD RESOURCES */

  async function loadDashboardResources() {
    if (!configured || !db) {
      if (resourceCount) resourceCount.textContent = "Unavailable";

      showEmpty(resourceList, "The resource library is unavailable.");
      return;
    }

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "resources"),
          orderBy("createdAt", "desc")
        )
      );

      if (resourceCount) {
        resourceCount.textContent = snapshot.size;
      }

      if (snapshot.empty) {
        showEmpty(
          resourceList,
          "No study resources have been published yet."
        );
        return;
      }

      resourceList.innerHTML = "";

      snapshot.docs.slice(0, 3).forEach((resourceDoc) => {
        const item = resourceDoc.data();

        const card = document.createElement("article");
        card.className = "card dashboard-item";

        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = (item.type || "RESOURCE").toUpperCase();

        const heading = document.createElement("h3");
        heading.textContent = item.title || "Untitled resource";

        const description = document.createElement("p");
        description.textContent =
          item.description || "Study resource published by ChemVibe.";

        card.append(tag, heading, description);

        if (item.link) {
          const link = document.createElement("a");
          link.className = "button secondary";
          link.href = item.link;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "View resource";

          card.appendChild(link);
        }

        resourceList.appendChild(card);
      });

    } catch (error) {
      console.error("Dashboard resources failed to load:", error);

      if (resourceCount) resourceCount.textContent = "Unavailable";

      showEmpty(
        resourceList,
        "Could not load resources. Please try again."
      );
    }
  }

  /* LOAD DASHBOARD LIVE CLASSES */

  async function loadDashboardClasses() {
    if (!configured || !db) {
      if (classCount) classCount.textContent = "Unavailable";

      showEmpty(classList, "Live classes are unavailable.");
      return;
    }

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "classes"),
          orderBy("createdAt", "desc")
        )
      );

      if (classCount) {
        classCount.textContent = snapshot.size;
      }

      if (snapshot.empty) {
        showEmpty(
          classList,
          "No live classes have been scheduled yet."
        );
        return;
      }

      classList.innerHTML = "";

      snapshot.docs.slice(0, 3).forEach((classDoc) => {
        const item = classDoc.data();

        const card = document.createElement("article");
        card.className = "card dashboard-item";

        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = "LIVE SESSION";

        const heading = document.createElement("h3");
        heading.textContent = item.topic || "Chemistry Session";

        const description = document.createElement("p");
        description.textContent = item.time || "Schedule TBA";

        card.append(tag, heading, description);

        if (item.link) {
          const link = document.createElement("a");
          link.className = "button primary";
          link.href = item.link;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Join class";

          card.appendChild(link);
        }

        classList.appendChild(card);
      });

    } catch (error) {
      console.error("Dashboard classes failed to load:", error);

      if (classCount) classCount.textContent = "Unavailable";

      showEmpty(
        classList,
        "Could not load classes. Please try again."
      );
    }
  }

  /* LOAD THE SIGNED-IN STUDENT'S QUIZ HISTORY */

  async function loadDashboardQuizHistory(uid) {
    if (quizTotal) quizTotal.textContent = "—";
    if (quizAverage) quizAverage.textContent = "—";
    if (quizBest) quizBest.textContent = "—";

    if (!quizHistory) return;

    if (!configured || !db || !uid) {
      showEmpty(
        quizHistory,
        "Your quiz history is currently unavailable."
      );
      return;
    }

    quizHistory.innerHTML =
      '<div class="empty-state">Loading your quiz history...</div>';

    try {
      const attemptsQuery = query(
        collection(db, "quizAttempts"),
        where("studentUid", "==", uid),
        orderBy("completedAt", "desc")
      );

      const snapshot = await getDocs(attemptsQuery);

      if (quizTotal) {
        quizTotal.textContent = snapshot.size;
      }

      if (snapshot.empty) {
        if (quizAverage) quizAverage.textContent = "0%";
        if (quizBest) quizBest.textContent = "0%";

        showEmpty(
          quizHistory,
          "You have not completed a quiz yet. Start practising to build your quiz history."
        );

        return;
      }

      const attempts = snapshot.docs.map((attemptDoc) => ({
        id: attemptDoc.id,
        ...attemptDoc.data()
      }));

      const validScores = attempts
        .map((attempt) => Number(attempt.scorePercent))
        .filter((score) => Number.isFinite(score));

      const average = validScores.length
        ? Math.round(
            validScores.reduce((total, score) => total + score, 0) /
            validScores.length
          )
        : 0;

      const best = validScores.length
        ? Math.max(...validScores)
        : 0;

      if (quizAverage) {
        quizAverage.textContent = `${average}%`;
      }

      if (quizBest) {
        quizBest.textContent = `${best}%`;
      }

      quizHistory.innerHTML = "";

      attempts.slice(0, 5).forEach((attempt, index) => {
        const card = document.createElement("article");
        card.className = "quiz-history-card";

        const heading = document.createElement("h3");
        heading.textContent =
          `Quiz attempt ${index + 1}`;

        const score = document.createElement("p");
        score.className = "quiz-history-score";

        const percentage = Number(attempt.scorePercent);
        score.textContent = Number.isFinite(percentage)
          ? `${percentage}%`
          : "Score unavailable";

        const details = document.createElement("p");

        const correct = Number(attempt.correctAnswers) || 0;
        const total = Number(attempt.totalQuestions) || 0;

        details.textContent =
          `Correct answers: ${correct} out of ${total}`;

        const topic = document.createElement("p");
        topic.textContent =
          `Topic: ${attempt.topic || "All topics"}`;

        const year = document.createElement("p");
        year.textContent =
          `University year: ${
            attempt.year && attempt.year !== "all"
              ? `Year ${attempt.year}`
              : "All years"
          }`;

        const curriculum = document.createElement("p");
        curriculum.textContent =
          `Curriculum: ${attempt.curriculum || "Not specified"}`;

        const difficulty = document.createElement("p");
        difficulty.textContent =
          `Difficulty: ${attempt.difficulty || "All levels"}`;

        const duration = document.createElement("p");
        const seconds = Number(attempt.durationSeconds) || 0;
        const minutes = Math.floor(seconds / 60);
        const remaining = seconds % 60;

        duration.textContent =
          `Time taken: ${minutes} min ${remaining} sec`;

        const date = document.createElement("p");
        let completedDate = null;

        if (attempt.completedAt?.toDate) {
          completedDate = attempt.completedAt.toDate();
        }

        date.textContent = completedDate
          ? `Completed: ${completedDate.toLocaleString()}`
          : "Completion date unavailable";

        card.append(
          heading,
          score,
          details,
          topic,
          year,
          curriculum,
          difficulty,
          duration,
          date
        );

        quizHistory.appendChild(card);
      });

    } catch (error) {
      console.error("Dashboard quiz history failed to load:", error);

      showEmpty(
        quizHistory,
        "Could not load your quiz history. Please refresh the page and try again."
      );
    }
  }

  /* REAL-TIME DASHBOARD MESSAGE COUNT */

  function listenForDashboardMessages(uid) {
    stopMessageListeners();

    if (!db || !uid || !messageCount) return;

    const messagesRef = collection(db, "messages");

    const messageGroups = [
      new Map(),
      new Map(),
      new Map()
    ];

    function updateMessageCount() {
      const allMessages = new Map();

      messageGroups.forEach((group) => {
        group.forEach((item, id) => {
          allMessages.set(id, item);
        });
      });

      messageCount.textContent = allMessages.size;
    }

    const messageQueries = [
      query(messagesRef, where("studentUid", "==", uid)),
      query(messagesRef, where("recipientUid", "==", uid)),
      query(messagesRef, where("recipientUid", "==", "ALL"))
    ];

    messageQueries.forEach((messageQuery, index) => {
      const unsubscribe = onSnapshot(
        messageQuery,
        (snapshot) => {
          messageGroups[index].clear();

          snapshot.docs.forEach((messageDoc) => {
            messageGroups[index].set(
              messageDoc.id,
              messageDoc.data()
            );
          });

          updateMessageCount();
        },
        (error) => {
          console.error("Dashboard message count failed:", error);

          if (messageCount) {
            messageCount.textContent = "Unavailable";
          }
        }
      );

      unsubscribeMessages.push(unsubscribe);
    });
  }

  /* CHECK SIGN-IN STATUS */

  observeAuth((user) => {
    stopMessageListeners();

    if (!user) {
      content.hidden = true;
      authNote.hidden = false;
      return;
    }

    authNote.hidden = true;
    content.hidden = false;

    if (userName) {
      userName.textContent =
        `Welcome, ${user.displayName || "ChemVibe student"}!`;
    }

    if (userEmail) {
      userEmail.textContent = user.email || "";
    }

    // Only administrators should see the question-upload shortcut.
    if (questionBankCard) {
      questionBankCard.hidden = !isAdmin(user);
    }

    if (resourceCount) resourceCount.textContent = "Loading...";
    if (classCount) classCount.textContent = "Loading...";
    if (messageCount) messageCount.textContent = "Loading...";

    loadDashboardResources();
    loadDashboardClasses();
    loadDashboardQuizHistory(user.uid);
    listenForDashboardMessages(user.uid);
  });

  /* DASHBOARD SIGN OUT */

  signoutButton?.addEventListener("click", async () => {
    signoutButton.disabled = true;

    if (status) {
      status.textContent = "Signing out...";
    }

    try {
      await signOutCurrentUser();
      location.href = "signin.html";

    } catch (error) {
      console.error("Dashboard sign-out failed:", error);

      if (status) {
        status.textContent = "Could not sign out. Please try again.";
      }

      signoutButton.disabled = false;
    }
  });
}


/* =========================================
   START WEBSITE FEATURES
========================================= */

initAuthenticationGate();
initMenu();
initAuthNav();
initUnreadNavigationBadges();
initLibrary();
initClasses();
initBlog();
initNotifications();
initAuthForms();
initProfile();
initStudentMessaging();
initDashboard();
