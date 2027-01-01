import { initCursorRibbon } from "./cursor-ribbon.js";
initCursorRibbon();
import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  setDoc,
  increment,
  orderBy,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  doc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  configured,
  db,
  createAccount,
  signIn,
  signOutCurrentUser,
  observeAuth,
  isAdmin,
  changeCurrentPassword
} from "./firebase.js";

const byId = (id) => document.getElementById(id);


/* =========================================
   SHOW / HIDE PASSWORD
========================================= */

function initPasswordVisibility() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = byId(button.dataset.passwordToggle);
      if (!input) return;

      const showing = input.type === "password";
      input.type = showing ? "text" : "password";
      button.textContent = showing ? "Hide" : "Show";
      button.setAttribute("aria-label", showing ? "Hide password" : "Show password");
      button.setAttribute("aria-pressed", String(showing));
    });
  });
}


/* =========================================
   RESPONSIVE NAVIGATION AND COMMUNITY MENU
========================================= */

function initMenu() {
  const menuToggle = byId("menu-toggle");
  const nav = byId("main-nav");

  if (!menuToggle || !nav) return;

  const dropdown = nav.querySelector(".nav-dropdown");
  const dropdownToggle = nav.querySelector(".nav-dropdown-toggle");

  function closeDropdown() {
    if (!dropdown || !dropdownToggle) return;

    dropdown.classList.remove("open");
    dropdownToggle.setAttribute("aria-expanded", "false");
  }

  function closeMenu() {
    nav.classList.remove("open");

    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Open navigation menu");
    menuToggle.textContent = "MENU ↓";

    closeDropdown();
  }

  menuToggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");

    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute(
      "aria-label",
      isOpen ? "Close navigation menu" : "Open navigation menu"
    );

    menuToggle.textContent = isOpen ? "CLOSE ↑" : "MENU ↓";
  });

  if (dropdown && dropdownToggle) {
    dropdownToggle.addEventListener("click", () => {
      const isOpen = dropdown.classList.toggle("open");
      dropdownToggle.setAttribute("aria-expanded", String(isOpen));
    });
  }

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("click", (event) => {
    if (
      !nav.contains(event.target) &&
      !menuToggle.contains(event.target)
    ) {
      closeMenu();
    } else if (
      dropdown &&
      !dropdown.contains(event.target)
    ) {
      closeDropdown();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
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
    if (adminLink) adminLink.hidden = !isAdmin(user);

    if (authLink) {
      authLink.textContent = user ? "Profile" : "Sign in";
      authLink.href = user ? "profile.html" : "signin.html";
    }
  });
}


/* =========================================
   STUDENT ACCOUNTS AND VISIT TRACKING
========================================= */

let trackingUser = null;

async function markAppInstalled(user) {
  if (!configured || !db || !user || isAdmin(user)) return;

  try {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) return;

    const userData = userSnap.data();
    if (userData.appInstalled === true) return;

    await updateDoc(userRef, {
      appInstalled: true,
      appInstalledAt: serverTimestamp()
    });

    console.log("ChemVibe installation recorded for:", user.uid);
  } catch (error) {
    console.error("Could not record app installation:", error);
  }
}


function initStudentTracking() {
  if (!configured || !db) return;

  observeAuth(async (user) => {
    trackingUser = user || null;

    if (!user || isAdmin(user)) return;

    try {
      const userRef = doc(db, "users", user.uid);
      const userSnapshot = await getDoc(userRef);

      const safeName = (user.displayName || "ChemVibe student").trim();
      const safeEmail = user.email || "";

      if (!userSnapshot.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          name: safeName,
          email: safeEmail,
          role: "student",
          visitCount: 0,
          appInstalled: false,
          createdAt: serverTimestamp(),
          lastSeenAt: serverTimestamp()
        });
      } else {
        await updateDoc(userRef, {
          name: safeName,
          email: safeEmail,
          lastSeenAt: serverTimestamp()
        });
      }

      const visitKey = `chemvibe_visit_${user.uid}`;
      let alreadyCounted = false;

      try {
        alreadyCounted = sessionStorage.getItem(visitKey) === "counted";
      } catch (error) {
        console.warn("Session storage unavailable:", error);
      }

      if (!alreadyCounted) {
        await updateDoc(userRef, {
          visitCount: increment(1),
          lastVisitAt: serverTimestamp()
        });

        try {
          sessionStorage.setItem(visitKey, "counted");
        } catch (error) {
          console.warn("Could not save visit session:", error);
        }
      }

      const runningAsInstalledApp =
        window.matchMedia("(display-mode: standalone)").matches ||
        navigator.standalone === true;

      if (runningAsInstalledApp) {
        await markAppInstalled(user);
      }
    } catch (error) {
      console.error("Student account and visit tracking failed:", error);
    }
  });
}


/* =========================================
   LIBRARY
   FREE AND PREMIUM RESOURCE DISPLAY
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
    const user = await new Promise((resolve) => {
      let unsubscribe = null;

      unsubscribe = observeAuth((authUser) => {
        if (unsubscribe) unsubscribe();
        resolve(authUser || null);
      });
    });

    if (!user) {
      if (count) count.textContent = "Sign in required";

      if (empty) {
        empty.textContent = "Please sign in to access the resource library.";
        empty.hidden = false;
      }

      return false;
    }

    const { resources, isPremiumActive } =
      await getAccessibleResources(user);

    if (resources.length === 0) {
      if (count) count.textContent = "0 resources";

      if (empty) {
        empty.textContent = "No accessible resources have been published yet.";
        empty.hidden = false;
      }

      return true;
    }

    resources.forEach((resourceDoc) => {
      const item = resourceDoc.data();

      const accessLevel =
        item.accessLevel === "premium" ? "premium" : "free";

      const isPremium = accessLevel === "premium";

      const card = document.createElement("article");
      card.className = "card resource-card";
      card.dataset.type = item.type || "Resource";
      card.dataset.accessLevel = accessLevel;

      card.dataset.search = [
        item.title || "",
        item.type || "Resource",
        accessLevel
      ].join(" ").toLowerCase();

      const meta = document.createElement("div");
      meta.className = "card-meta";

      const typeTag = document.createElement("span");
      typeTag.className = "tag";
      typeTag.textContent = (item.type || "RESOURCE").toUpperCase();

      const accessTag = document.createElement("span");
      accessTag.className = "tag";
      accessTag.textContent = isPremium ? "★ PREMIUM" : "✓ FREE";

      meta.append(typeTag, accessTag);

      const heading = document.createElement("h3");
      heading.textContent = item.title || "Untitled resource";

      const description = document.createElement("p");
      description.textContent =
        item.description || "Study resource published by ChemVibe.";

      const action = document.createElement("a");
      action.className = "button secondary";
      action.style.marginTop = "auto";

      if (isPremium && !isPremiumActive && !isAdmin(user)) {
        action.href = "subscription.html";
        action.textContent = "Subscribe to unlock";

        const notice = document.createElement("p");
        notice.className = "muted";
        notice.textContent =
          "This resource is available to active Premium subscribers.";

        card.append(meta, heading, description, notice, action);

      } else {
        action.textContent = "View resource";

        if (item.link) {
          action.href = item.link;
          action.target = "_blank";
          action.rel = "noopener noreferrer";
        } else {
          action.href = "#library";

          action.addEventListener("click", (event) => {
            event.preventDefault();
            alert("This resource does not have a download link yet.");
          });
        }

        card.append(meta, heading, description, action);
      }

      listEl.appendChild(card);
    });

    if (count) {
      count.textContent =
        `${resources.length} accessible resource${resources.length === 1 ? "" : "s"}`;
    }

    return true;

  } catch (error) {
    console.error("Could not load Firestore resources:", error);

    if (count) count.textContent = "Resources unavailable";

    if (empty) {
      empty.textContent =
        "Could not load resources. Please refresh the page.";
      empty.hidden = false;
    }

    return false;
  }
}
/* =========================================
   INITIALISE LIBRARY
   SEARCH AND RESOURCE TYPE FILTERS
========================================= */

async function initLibrary() {
  const listEl = byId("resource-list");
  const searchInput = byId("resource-search");
  const filterContainer = byId("resource-filters");
  const count = byId("resource-count");
  const empty = byId("resource-empty");

  if (!listEl) return;

  await loadFirestoreResources(listEl);

  let activeType = "all";

  function filterResources() {
    const searchTerm = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    const cards = [...listEl.querySelectorAll(".resource-card")];
    let visibleCount = 0;

    cards.forEach((card) => {
      const cardType = (card.dataset.type || "").toLowerCase();
      const searchText = (
        card.dataset.search || card.innerText || ""
      ).toLowerCase();

      const matchesType =
        activeType === "all" ||
        cardType === activeType.toLowerCase();

      const matchesSearch = searchText.includes(searchTerm);
      const visible = matchesType && matchesSearch;

      card.hidden = !visible;

      if (visible) visibleCount++;
    });

    if (count) {
      count.textContent = `${visibleCount} resources`;
    }

    if (empty) {
      empty.hidden = visibleCount > 0;

      if (visibleCount === 0) {
        empty.textContent = cards.length === 0
          ? "No resources have been published yet."
          : "No resources match your search. Try another search or filter.";
      }
    }
  }

  searchInput?.addEventListener("input", filterResources);

  if (filterContainer) {
    const filterButtons = filterContainer.querySelectorAll("[data-type]");

    filterButtons.forEach((button) => {
      button.addEventListener("click", () => {
        activeType = button.dataset.type || "all";

        filterButtons.forEach((item) => {
          item.classList.toggle("active", item === button);
          item.setAttribute("aria-pressed", String(item === button));
        });

        filterResources();
      });
    });
  }

  filterResources();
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

  if (blogList) await loadFirestorePosts(blogList);
  if (!search || !blogList) return;

  const cards = [...blogList.querySelectorAll(".blog-card")];
  const empty = byId("blog-empty");

  search.addEventListener("input", () => {
    const term = search.value.trim().toLowerCase();
    let shown = 0;

    cards.forEach((card) => {
      card.hidden = Boolean(term) &&
        !`${card.dataset.search} ${card.innerText}`.toLowerCase().includes(term);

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
  if (!listEl) return;

  function showMessage(message) {
    listEl.innerHTML = "";
    listEl.className = "empty-state";

    const paragraph = document.createElement("p");
    paragraph.textContent = message;
    listEl.appendChild(paragraph);
  }

  if (!configured || !db) {
    showMessage(
      "Notifications are temporarily unavailable. Please try again later."
    );
    return;
  }

  showMessage("Loading notifications...");

  try {
    const notificationsQuery = query(
      collection(db, "notifications"),
      orderBy("createdAt", "desc")
    );

    const snapshot = await getDocs(notificationsQuery);

    listEl.innerHTML = "";
    listEl.className = "card-grid";

    if (snapshot.empty) {
      showMessage("There are no notifications at the moment.");
      return;
    }

    snapshot.forEach((notificationDoc) => {
      const item = notificationDoc.data();

      const card = document.createElement("article");
      card.className = "card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = item.tag || "ANNOUNCEMENT";

      const heading = document.createElement("h3");
      heading.textContent = item.title || "ChemVibe announcement";

      const message = document.createElement("p");
      message.textContent = item.message || "";

      card.append(tag, heading, message);
      listEl.appendChild(card);
    });
  } catch (error) {
    console.error("Could not load notifications:", error);
    showMessage("Could not load notifications. Please refresh the page.");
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
      if (status) status.textContent =
        "Firebase setup is not finished. Add your web app config first.";
      return;
    }

    if (submit) submit.disabled = true;
    if (status) status.textContent = "Signing in…";

    try {
      const cred = await signIn(
        byId("signin-email").value.trim(),
        byId("signin-password").value
      );

      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";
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
      if (status) status.textContent =
        "Firebase setup is not finished. Add your web app config first.";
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

      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";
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
========================================= */

function listenStudentMessages(uid) {
  const listEl = byId("student-messages-list");
  if (!listEl || !db || !uid) return () => {};

  const messageGroups = [new Map(), new Map(), new Map()];
  const queryErrors = new Set();
  const markingRead = new Set();

  function formatMessageTime(timestamp) {
    if (!timestamp?.toDate) return "";

    return timestamp.toDate().toLocaleString([], {
      dateStyle: "short",
      timeStyle: "short"
    });
  }

  function markAdminMessageAsRead(item) {
    if (
      item.chatVersion !== 2 ||
      item.senderRole !== "admin" ||
      item.studentRead === true ||
      markingRead.has(item.id)
    ) return;

    markingRead.add(item.id);

    updateDoc(doc(db, "messages", item.id), {
      studentRead: true,
      studentReadAt: serverTimestamp()
    })
      .catch((error) => {
        console.warn("Could not update message read receipt:", error);
      })
      .finally(() => markingRead.delete(item.id));
  }

  function renderMessages() {
    const allMessages = new Map();

    messageGroups.forEach((group) => {
      group.forEach((item, id) => allMessages.set(id, item));
    });

    const visibleItems = [...allMessages.values()].sort((a, b) => {
      const aSec = a.createdAt?.seconds ?? 0;
      const bSec = b.createdAt?.seconds ?? 0;
      return aSec - bSec;
    });

    listEl.innerHTML = "";

    if (queryErrors.size > 0) {
      const notice = document.createElement("p");
      notice.className = "muted";
      notice.textContent =
        "Some messages could not be loaded. Check your connection.";
      listEl.appendChild(notice);
    }

    if (visibleItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = queryErrors.size
        ? "Messages are temporarily unavailable."
        : "Your conversation will appear here.";

      listEl.appendChild(empty);
      return;
    }

    visibleItems.forEach((item) => {
      if (item.chatVersion === 2) {
        const isAdminMessage = item.senderRole === "admin";
        const bubble = document.createElement("article");

        bubble.className = isAdminMessage
          ? "chat-message chat-message--incoming"
          : "chat-message chat-message--outgoing";

        const sender = document.createElement("strong");
        sender.className = "chat-message-sender";
        sender.textContent = isAdminMessage ? "ChemVibe Admin" : "You";

        const body = document.createElement("p");
        body.className = "chat-message-body";
        body.textContent = item.message || "";

        const footer = document.createElement("div");
        footer.className = "chat-message-footer";

        const time = document.createElement("small");
        time.textContent = formatMessageTime(item.createdAt);
        footer.appendChild(time);

        if (!isAdminMessage) {
          const receipt = document.createElement("small");
          receipt.className = "chat-message-receipt";
          receipt.textContent =
            item.readByAdmin ? "✓✓ Read by admin" : "✓ Sent";
          footer.appendChild(receipt);
        }

        bubble.append(sender, body, footer);
        listEl.appendChild(bubble);

        if (isAdminMessage) markAdminMessageAsRead(item);
        return;
      }

      const card = document.createElement("article");
      card.className = "card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = item.senderRole === "admin"
        ? (item.recipientUid === "ALL" ? "ADMIN ANNOUNCEMENT" : "FROM ADMIN")
        : (item.reply ? "REPLIED" : "SENT");

      const heading = document.createElement("h3");
      heading.textContent = item.subject || "Message";

      const body = document.createElement("p");
      body.textContent = item.message || "";

      card.append(tag, heading, body);

      if (item.senderRole !== "admin") {
        const reply = document.createElement("p");
        reply.style.marginTop = "10px";
        reply.textContent = item.reply
          ? `Admin reply: ${item.reply}`
          : "Awaiting admin reply.";
        card.appendChild(reply);
      }

      listEl.appendChild(card);
    });
  }

  function handleSnapshot(snapshot, targetMap, errorKey) {
    targetMap.clear();

    snapshot.docs.forEach((messageDoc) => {
      targetMap.set(messageDoc.id, {
        id: messageDoc.id,
        ...messageDoc.data()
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

  const queries = [
    query(messagesRef, where("studentUid", "==", uid)),
    query(messagesRef, where("recipientUid", "==", uid)),
    query(messagesRef, where("recipientUid", "==", "ALL"))
  ];

  const names = ["student", "direct", "announcements"];

  const unsubscribers = queries.map((messageQuery, index) => {
    return onSnapshot(
      messageQuery,
      (snapshot) => handleSnapshot(snapshot, messageGroups[index], names[index]),
      (error) => handleQueryError(error, names[index])
    );
  });

  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}
/* =========================================
   STUDENT MESSAGING
========================================= */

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
          '<div class="empty-state">Sign in to view your messages.</div>';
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
      if (statusEl) statusEl.textContent =
        "Please sign in before sending a message.";
      return;
    }

    const subjectEl = byId("msg-subject");
    const messageEl = byId("msg-body");
    if (!subjectEl || !messageEl) return;

    const subject = subjectEl.value.trim();
    const message = messageEl.value.trim();

    if (!subject || !message) {
      if (statusEl) statusEl.textContent =
        "Please enter both a subject and a message.";
      return;
    }

    const combinedMessage = `${subject}\n\n${message}`;

    if (combinedMessage.length > 5000) {
      if (statusEl) statusEl.textContent = "Your message is too long.";
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (statusEl) statusEl.textContent = "Sending...";

    try {
      await addDoc(collection(db, "messages"), {
        chatVersion: 2,
        senderRole: "student",
        senderUid: currentUser.uid,
        studentUid: currentUser.uid,
        recipientUid: "ADMIN",
        message: combinedMessage,
        createdAt: serverTimestamp(),
        readByAdmin: false,
        readByStudent: true
      });

      form.reset();
      if (statusEl) statusEl.textContent = "Message sent.";
    } catch (error) {
      console.error("Could not send chat message:", error);
      if (statusEl) statusEl.textContent =
        "Message could not be sent. Please try again.";
    } finally {
      if (submitBtn) submitBtn.disabled = !currentUser;
    }
  });
}


/* =========================================
   STUDENT PROFILE AND PASSWORD CHANGE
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

    if (email) email.textContent = user?.email || "";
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

  const changePasswordForm = byId("change-password-form");

  changePasswordForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const currentPasswordEl = byId("current-password");
    const newPasswordEl = byId("new-password");
    const confirmPasswordEl = byId("confirm-new-password");
    const passwordStatus = byId("change-password-status");
    const passwordSubmit = byId("change-password-submit");

    if (!currentPasswordEl || !newPasswordEl ||
        !confirmPasswordEl || !passwordStatus) {
      console.error("Change-password form is missing required elements.");
      return;
    }

    const currentPassword = currentPasswordEl.value;
    const newPassword = newPasswordEl.value;
    const confirmPassword = confirmPasswordEl.value;

    if (newPassword.length < 6) {
      passwordStatus.textContent =
        "Your new password must contain at least 6 characters.";
      return;
    }

    if (newPassword !== confirmPassword) {
      passwordStatus.textContent = "Your new passwords do not match.";
      return;
    }

    if (newPassword === currentPassword) {
      passwordStatus.textContent =
        "Your new password must be different from your current password.";
      return;
    }

    if (passwordSubmit) passwordSubmit.disabled = true;
    passwordStatus.textContent = "Updating your password...";

    try {
      await changeCurrentPassword(currentPassword, newPassword);
      changePasswordForm.reset();
      passwordStatus.textContent =
        "Your password has been changed successfully.";
    } catch (error) {
      console.error("Password change failed:", error);

      if (
        error.code === "auth/invalid-credential" ||
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-login-credentials"
      ) {
        passwordStatus.textContent = "Your current password is incorrect.";
      } else if (error.code === "auth/weak-password") {
        passwordStatus.textContent = "Please choose a stronger password.";
      } else if (error.code === "auth/requires-recent-login") {
        passwordStatus.textContent =
          "For security, sign out and sign in again before changing your password.";
      } else {
        passwordStatus.textContent =
          "Could not change your password. Please try again.";
      }
    } finally {
      if (passwordSubmit) passwordSubmit.disabled = false;
    }
  });
}


/* =========================================
   STUDENT DASHBOARD
========================================= */

function initDashboard() {
  const content = byId("dashboard-content");
  const authNote = byId("dashboard-auth-note");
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
  const quizChart = byId("dashboard-quiz-chart");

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

  function renderQuizChart(attempts) {
    if (!quizChart) return;

    quizChart.innerHTML = "";
    const recentAttempts = attempts.slice(0, 7).reverse();

    if (recentAttempts.length === 0) {
      const message = document.createElement("p");
      message.className = "muted";
      message.textContent =
        "Complete a quiz to see your performance trend here.";
      quizChart.appendChild(message);
      return;
    }

    recentAttempts.forEach((attempt, index) => {
      const score = Number(attempt.scorePercent);
      const validScore = Number.isFinite(score)
        ? Math.max(0, Math.min(100, score))
        : 0;

      const column = document.createElement("div");
      column.className = "quiz-chart-column";

      const value = document.createElement("span");
      value.className = "quiz-chart-value";
      value.textContent = `${validScore}%`;

      const track = document.createElement("div");
      track.className = "quiz-chart-track";

      const bar = document.createElement("div");
      bar.className = "quiz-chart-bar";
      bar.style.height = `${validScore}%`;

      track.appendChild(bar);

      const label = document.createElement("span");
      label.className = "quiz-chart-label";
      label.textContent = `Quiz ${index + 1}`;

      column.append(value, track, label);
      quizChart.appendChild(column);
    });
  }

  async function loadDashboardResources() {
    if (!configured || !db) {
      if (resourceCount) resourceCount.textContent = "Unavailable";
      showEmpty(resourceList, "The resource library is unavailable.");
      return;
    }

    try {
      const snapshot = await getDocs(
        query(collection(db, "resources"), orderBy("createdAt", "desc"))
      );

      if (resourceCount) resourceCount.textContent = snapshot.size;

      if (snapshot.empty) {
        showEmpty(resourceList, "No study resources have been published yet.");
        return;
      }

      if (resourceList) resourceList.innerHTML = "";

      snapshot.docs.slice(0, 3).forEach((resourceDoc) => {
        const item = resourceDoc.data();
        const isPremium = item.accessLevel === "premium";

        const card = document.createElement("article");
        card.className = "card dashboard-item";

        const tag = document.createElement("span");
        tag.className = "tag";
       tag.textContent = isPremium
  ? "🔒 PREMIUM"
  : "✓ FREE";

        const heading = document.createElement("h3");
        heading.textContent = item.title || "Untitled resource";

        const description = document.createElement("p");
        description.textContent =
          item.description || "Study resource published by ChemVibe.";

        card.append(tag, heading, description);

        const link = document.createElement("a");
        link.className = "button secondary";

        if (isPremium) {
          link.href = "subscription.html";
          link.textContent = "Subscribe to unlock";
        } else if (item.link) {
          link.href = item.link;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "View resource";
        } else {
          link.href = "index.html";
          link.textContent = "Open library";
        }

        card.appendChild(link);
        resourceList?.appendChild(card);
      });
    } catch (error) {
      console.error("Dashboard resources failed to load:", error);
      if (resourceCount) resourceCount.textContent = "Unavailable";
      showEmpty(resourceList, "Could not load resources. Please try again.");
    }
  }

  async function loadDashboardClasses() {
    if (!configured || !db) {
      if (classCount) classCount.textContent = "Unavailable";
      showEmpty(classList, "Live classes are unavailable.");
      return;
    }

    try {
      const snapshot = await getDocs(
        query(collection(db, "classes"), orderBy("createdAt", "desc"))
      );

      if (classCount) classCount.textContent = snapshot.size;

      if (snapshot.empty) {
        showEmpty(classList, "No live classes have been scheduled yet.");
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
      showEmpty(classList, "Could not load classes. Please try again.");
    }
  }

  async function loadDashboardQuizHistory(uid) {
    if (quizTotal) quizTotal.textContent = "—";
    if (quizAverage) quizAverage.textContent = "—";
    if (quizBest) quizBest.textContent = "—";

    if (!quizHistory) return;

    if (!configured || !db || !uid) {
      renderQuizChart([]);
      showEmpty(quizHistory, "Your quiz history is currently unavailable.");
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

      if (quizTotal) quizTotal.textContent = snapshot.size;

      if (snapshot.empty) {
        if (quizAverage) quizAverage.textContent = "0%";
        if (quizBest) quizBest.textContent = "0%";

        renderQuizChart([]);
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

      renderQuizChart(attempts);

      const validScores = attempts
        .map((attempt) => Number(attempt.scorePercent))
        .filter((score) => Number.isFinite(score));

      const average = validScores.length
        ? Math.round(
            validScores.reduce((total, score) => total + score, 0) /
            validScores.length
          )
        : 0;

      const best = validScores.length ? Math.max(...validScores) : 0;

      if (quizAverage) quizAverage.textContent = `${average}%`;
      if (quizBest) quizBest.textContent = `${best}%`;

      quizHistory.innerHTML = "";

      attempts.slice(0, 5).forEach((attempt, index) => {
        const card = document.createElement("article");
        card.className = "quiz-history-card";

        const heading = document.createElement("h3");
        heading.textContent = `Quiz attempt ${index + 1}`;

        const score = document.createElement("p");
        score.className = "quiz-history-score";

        const percentage = Number(attempt.scorePercent);
        score.textContent = Number.isFinite(percentage)
          ? `${percentage}%`
          : "Score unavailable";

        const details = document.createElement("p");
        const correct = Number(attempt.correctAnswers) || 0;
        const total = Number(attempt.totalQuestions) || 0;
        details.textContent = `Correct answers: ${correct} out of ${total}`;

        const topic = document.createElement("p");
        topic.textContent = `Topic: ${attempt.topic || "All topics"}`;

        const year = document.createElement("p");
        year.textContent = `University year: ${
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
        duration.textContent = `Time taken: ${minutes} min ${remaining} sec`;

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
      renderQuizChart([]);
      showEmpty(
        quizHistory,
        "Could not load your quiz history. Please refresh the page and try again."
      );
    }
  }

  function listenForDashboardMessages(uid) {
    stopMessageListeners();

    if (!db || !uid || !messageCount) return;

    const messagesRef = collection(db, "messages");
    const messageGroups = [new Map(), new Map(), new Map()];

    function updateMessageCount() {
      const allMessages = new Map();

      messageGroups.forEach((group) => {
        group.forEach((item, id) => allMessages.set(id, item));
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
            messageGroups[index].set(messageDoc.id, messageDoc.data());
          });

          updateMessageCount();
        },
        (error) => {
          console.error("Dashboard message count failed:", error);
          if (messageCount) messageCount.textContent = "Unavailable";
        }
      );

      unsubscribeMessages.push(unsubscribe);
    });
  }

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

    if (userEmail) userEmail.textContent = user.email || "";
    if (questionBankCard) questionBankCard.hidden = !isAdmin(user);

    if (resourceCount) resourceCount.textContent = "Loading...";
    if (classCount) classCount.textContent = "Loading...";
    if (messageCount) messageCount.textContent = "Loading...";

    loadDashboardResources();
    loadDashboardClasses();
    loadDashboardQuizHistory(user.uid);
    listenForDashboardMessages(user.uid);
  });

  signoutButton?.addEventListener("click", async () => {
    signoutButton.disabled = true;
    if (status) status.textContent = "Signing out...";

    try {
      await signOutCurrentUser();
      location.href = "signin.html";
    } catch (error) {
      console.error("Dashboard sign-out failed:", error);
      if (status) status.textContent =
        "Could not sign out. Please try again.";
      signoutButton.disabled = false;
    }
  });
}


/* =========================================
   CHEMVIBE APP INSTALLATION
========================================= */

let deferredInstallPrompt = null;

function initChemVibeInstall() {
  const installButton = byId("install-app-button");
  if (!installButton) return;

  const isInstalled =
    window.matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;

  if (isInstalled) installButton.hidden = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;

    if (!isInstalled) installButton.hidden = false;
  });

  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      alert(
        "To install ChemVibe, open your browser menu and select Install app or Add to Home screen."
      );
      return;
    }

    deferredInstallPrompt.prompt();
    const result = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;

    if (result.outcome === "accepted") {
      installButton.hidden = true;
    }
  });

  window.addEventListener("appinstalled", async () => {
    installButton.hidden = true;
    deferredInstallPrompt = null;

    if (trackingUser) {
      await markAppInstalled(trackingUser);
    }
  });
}


/* =========================================
   PROGRESSIVE WEB APP (PWA)
========================================= */

function registerChemVibeServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    console.log("This browser does not support service workers.");
    return;
  }

  navigator.serviceWorker.register("./service-worker.js")
    .then((registration) => {
      console.log("ChemVibe service worker registered:", registration.scope);
    })
    .catch((error) => {
      console.error("ChemVibe service worker registration failed:", error);
    });
}

/* =========================================
   CHEMVIBE SUBSCRIPTIONS
   STUDENT PAYMENT REFERENCE SUBMISSION
========================================= */

const CHEMVIBE_PLANS = {
  weekly: {
    planKey: "weekly",
    planName: "Weekly",
    amount: 5000,
    durationDays: 7,
    durationMonths: 0
  },
  monthly: {
    planKey: "monthly",
    planName: "Monthly",
    amount: 20000,
    durationDays: 30,
    durationMonths: 0
  },
  semester: {
    planKey: "semester",
    planName: "Semester",
    amount: 90000,
    durationDays: 0,
    durationMonths: 6
  }
};

function initSubscriptionPage() {
  const submitButton = byId("submit-payment");
  const statusElement = byId("payment-status");

  if (!submitButton) return;

  let currentUser = null;
  let submitting = false;

  observeAuth((user) => {
    currentUser = user || null;
  });

  submitButton.addEventListener("click", async (event) => {
    event.preventDefault();

    if (submitting) return;

    if (!configured || !db) {
      if (statusElement) {
        statusElement.textContent =
          "Payment submission is temporarily unavailable.";
      }
      return;
    }

    if (!currentUser) {
      if (statusElement) {
        statusElement.textContent =
          "Please sign in before submitting your payment.";
      }
      return;
    }

    if (isAdmin(currentUser)) {
      if (statusElement) {
        statusElement.textContent =
          "Admin accounts do not need student subscriptions.";
      }
      return;
    }
const paymentOverlay = byId("payment-overlay");
const referenceElement = byId("transaction-reference");
const phoneElement = byId("student-phone");

const planKey = (
  paymentOverlay?.dataset.selectedPlan || ""
).trim().toLowerCase();
    const plan = CHEMVIBE_PLANS[planKey];

    const reference = referenceElement?.value.trim();
    const phone = phoneElement?.value.trim();

    if (!plan) {
      if (statusElement) {
        statusElement.textContent =
          "Please select a valid subscription plan.";
      }
      return;
    }

    if (!reference || reference.length < 5) {
      if (statusElement) {
        statusElement.textContent =
          "Enter your valid Mobile Money transaction reference.";
      }
      referenceElement?.focus();
      return;
    }

    if (!phone || !/^[+0-9\s-]{9,15}$/.test(phone)) {
      if (statusElement) {
        statusElement.textContent =
          "Enter the phone number used to make the payment.";
      }
      phoneElement?.focus();
      return;
    }

    submitting = true;
    submitButton.disabled = true;
    if (statusElement) {
      statusElement.textContent = "Submitting your payment reference...";
    }

    try {
      const profileSnapshot = await getDoc(
        doc(db, "users", currentUser.uid)
      );

      const profile = profileSnapshot.exists()
        ? profileSnapshot.data()
        : {};

      const studentName =
        profile.name ||
        currentUser.displayName ||
        "ChemVibe student";

      await addDoc(collection(db, "paymentRequests"), {
        studentUid: currentUser.uid,
        studentName,
        studentEmail: currentUser.email || "",
        planKey: plan.planKey,
        planName: plan.planName,
        amount: plan.amount,
        durationDays: plan.durationDays,
        durationMonths: plan.durationMonths,
        paymentMethod: "MTN_MOBILE_MONEY",
        transactionReference: reference,
        studentPhone: phone,
        status: "pending",
        submittedAt: serverTimestamp()
      });

      if (referenceElement) referenceElement.value = "";
      if (phoneElement) phoneElement.value = "";

      if (statusElement) {
        statusElement.textContent =
          "Your payment reference has been submitted successfully. " +
          "Your request is pending admin verification. Premium access " +
          "will activate after your payment has been confirmed.";
      }

    } catch (error) {
      console.error("Payment reference submission failed:", error);

      if (statusElement) {
        statusElement.textContent =
          "We could not submit your payment reference. Please try again.";
      }

    } finally {
      submitting = false;
      submitButton.disabled = false;
    }
  });
}


/* =========================================
   CHECK STUDENT PREMIUM SUBSCRIPTION
========================================= */

async function hasActivePremiumSubscription(user) {
  if (!configured || !db || !user || isAdmin(user)) {
    return false;
  }

  try {
    const subscriptionSnapshot = await getDoc(
      doc(db, "subscriptions", user.uid)
    );

    if (!subscriptionSnapshot.exists()) return false;

    const subscription = subscriptionSnapshot.data();

    if (subscription.status !== "active") return false;
    if (!subscription.expiresAt?.toDate) return false;

    return subscription.expiresAt.toDate() > new Date();

  } catch (error) {
    console.error("Could not check subscription:", error);
    return false;
  }
}


/* =========================================
   LOAD ACCESSIBLE RESOURCES
   FIRESTORE SECURITY RULES REQUIRE
   SEPARATE FREE AND PREMIUM QUERIES
========================================= */

async function getAccessibleResources(user) {
  const resourcesRef = collection(db, "resources");

  const freeQuery = query(
    resourcesRef,
    where("accessLevel", "==", "free")
  );

  const freeSnapshot = await getDocs(freeQuery);

  const isPremiumActive =
    user && !isAdmin(user)
      ? await hasActivePremiumSubscription(user)
      : false;

  const premiumQuery = query(
    resourcesRef,
    where("accessLevel", "==", "premium")
  );

  let premiumSnapshot = null;

  if (isAdmin(user) || isPremiumActive) {
    premiumSnapshot = await getDocs(premiumQuery);
  }

  const resources = [
    ...freeSnapshot.docs,
    ...(premiumSnapshot ? premiumSnapshot.docs : [])
  ];

  resources.sort((a, b) => {
    const aTime = a.data().createdAt?.toMillis?.() || 0;
    const bTime = b.data().createdAt?.toMillis?.() || 0;
    return bTime - aTime;
  });

  return {
    resources,
    isPremiumActive
  };
}


/* =========================================
   START WEBSITE FEATURES
========================================= */

initMenu();
initChemVibeInstall();
initStudentTracking();
initAuthNav();
initLibrary();
initClasses();
initBlog();
initNotifications();
initAuthForms();
initProfile();
initStudentMessaging();
initDashboard();
initPasswordVisibility();
initSubscriptionPage();
registerChemVibeServiceWorker();
