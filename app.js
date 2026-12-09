
import {
  collection,
  addDoc,
  getDocs,
  orderBy,
  query,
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

  // Always remove old or hardcoded cards first.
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

    // Do not display sample content when Firestore has no resources.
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
      description.textContent = item.description || "Study resource published by ChemVibe.";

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
          alert("This resource does not have a file link yet. Please contact the administrator.");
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
      const searchText = `${card.dataset.search || ""} ${card.innerText}`.toLowerCase();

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
      status.textContent = "Firebase setup is not finished. Add your web app config first.";
      return;
    }

    submit.disabled = true;
    status.textContent = "Signing in…";

    try {
      const cred = await signIn(
        byId("signin-email").value.trim(),
        byId("signin-password").value
      );

      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";

    } catch (error) {
      console.error(error);

      status.textContent =
        error.code === "auth/invalid-credential"
          ? "Email or password is incorrect."
          : "Sign-in failed. Check Firebase Authentication setup.";

    } finally {
      submit.disabled = false;
    }
  });


  const signUpForm = byId("signup-form");

  signUpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const status = byId("signup-status");
    const submit = byId("signup-submit");
    const password = byId("signup-password").value;

    if (password !== byId("signup-confirm").value) {
      status.textContent = "Passwords do not match.";
      return;
    }

    if (!configured) {
      status.textContent = "Firebase setup is not finished. Add your web app config first.";
      return;
    }

    submit.disabled = true;
    status.textContent = "Creating account…";

    try {
      const cred = await createAccount(
        byId("signup-email").value.trim(),
        password,
        byId("signup-name").value.trim()
      );

      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";

    } catch (error) {
      console.error(error);

      status.textContent =
        error.code === "auth/email-already-in-use"
          ? "That email already has an account."
          : "Sign-up failed. Check Firebase Authentication setup.";

    } finally {
      submit.disabled = false;
    }
  });
}


/* =========================================
   STUDENT MESSAGES
========================================= */

function listenStudentMessages(uid) {
  const listEl = byId("student-messages-list");

  if (!listEl || !db || !uid) return () => {};

  const q = query(collection(db, "messages"));

  return onSnapshot(
    q,
    (snap) => {
      const visibleItems = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((item) =>
          item.studentUid === uid ||
          item.recipientUid === uid ||
          item.recipientUid === "ALL"
        )
        .sort((a, b) => {
          const aSec = a.createdAt?.seconds ?? Date.now() / 1000;
          const bSec = b.createdAt?.seconds ?? Date.now() / 1000;
          return bSec - aSec;
        });

      listEl.innerHTML = "";

      if (visibleItems.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.style.gridColumn = "1 / -1";
        empty.textContent = "No messages yet.";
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
    },
    (err) => {
      console.warn("Could not listen to student messages:", err);
      listEl.innerHTML =
        '<p class="muted">Could not load your messages right now.</p>';
    }
  );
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

    if (submitBtn) submitBtn.disabled = true;
    if (statusEl) statusEl.textContent = "Sending message…";

    try {
      await addDoc(collection(db, "messages"), {
        senderRole: "student",
        studentUid: currentUser.uid,
        studentName: currentUser.displayName || "ChemVibe student",
        studentEmail: currentUser.email || "",
        recipientUid: "ADMIN",
        subject: byId("msg-subject").value.trim(),
        message: byId("msg-body").value.trim(),
        reply: "",
        createdAt: serverTimestamp()
      });

      form.reset();

      if (statusEl) statusEl.textContent = "Message sent.";

    } catch (err) {
      console.error(err);

      if (statusEl) {
        statusEl.textContent = `Could not send message: ${err.message}`;
      }

    } finally {
      if (submitBtn) submitBtn.disabled = false;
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

    email.textContent = user?.email || "";
  });

  byId("signout-button")?.addEventListener("click", async () => {
    await signOutCurrentUser();
    location.href = "index.html";
  });
}


/* =========================================
   START WEBSITE FEATURES
========================================= */

initMenu();
initAuthNav();
initLibrary();
initClasses();
initBlog();
initNotifications();
initAuthForms();
initProfile();
initStudentMessaging();
