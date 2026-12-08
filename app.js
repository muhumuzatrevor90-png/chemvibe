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

function initMenu() {
  byId("menu-toggle")?.addEventListener("click", () => {
    byId("main-nav")?.classList.toggle("open");
  });
}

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

async function loadFirestoreResources(listEl) {
  if (!configured || !db || !listEl) return null;
  try {
    const snap = await getDocs(query(collection(db, "resources"), orderBy("createdAt", "desc")));
    if (snap.empty) return null;
    snap.forEach((doc) => {
      const item = doc.data();
      const card = document.createElement("article");
      card.className = "card resource-card";
      card.dataset.type = item.type || "Notes";
      card.dataset.search = `${item.title || ""} ${item.type || ""} ${item.price || ""}`.toLowerCase();

      const meta = document.createElement("div");
      meta.className = "card-meta";
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (item.type || "RESOURCE").toUpperCase();
      const price = document.createElement("span");
      price.className = "price";
      price.textContent = item.price || "Free";
      meta.append(tag, price);

      const h3 = document.createElement("h3");
      h3.textContent = item.title || "Untitled resource";

      const p = document.createElement("p");
      p.textContent = item.link ? `Resource link: ${item.link}` : "Study material";

      const linkBtn = document.createElement("a");
      linkBtn.className = "button secondary";
      linkBtn.href = item.link || "#library";
      linkBtn.target = "_blank";
      linkBtn.rel = "noopener noreferrer";
      linkBtn.textContent = "Open resource";
      linkBtn.style.marginTop = "auto";

      card.append(meta, h3, p, linkBtn);
      listEl.prepend(card);
    });
    return true;
  } catch (err) {
    console.warn("Could not load Firestore resources:", err);
    return null;
  }
}

async function initLibrary() {
  const search = byId("resource-search");
  if (!search) return;
  const listEl = byId("resource-list");
  await loadFirestoreResources(listEl);

  const cards = [...document.querySelectorAll(".resource-card")];
  const count = byId("resource-count");
  const empty = byId("resource-empty");
  let type = "all";

  function render() {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    cards.forEach((card) => {
      const matchesType = type === "all" || card.dataset.type === type;
      const matchesText = !term || `${card.dataset.search} ${card.innerText}`.toLowerCase().includes(term);
      card.hidden = !(matchesType && matchesText);
      if (!card.hidden) visible++;
    });
    if (count) count.textContent = `${visible} resources`;
    if (empty) empty.hidden = visible > 0;
  }

  document.querySelectorAll("#resource-filters .chip").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("#resource-filters .chip").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      type = button.dataset.type;
      render();
    });
  });

  search.addEventListener("input", render);
  document.querySelectorAll(".purchase-button").forEach((button) => {
    button.addEventListener("click", () => alert("Demo listing only. Secure checkout and file delivery will be added after backend setup."));
  });
  render();
}

async function initClasses() {
  const container = byId("classes-list");
  if (!container || !configured || !db) return;
  try {
    const snap = await getDocs(query(collection(db, "classes"), orderBy("createdAt", "desc")));
    if (snap.empty) return;
    container.innerHTML = "";
    container.className = "card-grid";
    snap.forEach((doc) => {
      const item = doc.data();
      const card = document.createElement("article");
      card.className = "card resource-card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = "LIVE SESSION";

      const h3 = document.createElement("h3");
      h3.textContent = item.topic || "Chemistry Session";

      const p = document.createElement("p");
      p.textContent = item.time || "Schedule TBA";

      const link = document.createElement("a");
      link.className = "button primary";
      link.href = item.link || "#";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Join class";
      link.style.marginTop = "auto";

      card.append(tag, h3, p, link);
      container.appendChild(card);
    });
  } catch (err) {
    console.warn("Could not load Firestore classes:", err);
  }
}

async function loadFirestorePosts(blogList) {
  if (!configured || !db || !blogList) return;
  try {
    const snap = await getDocs(query(collection(db, "posts"), orderBy("createdAt", "desc")));
    if (snap.empty) return;
    snap.forEach((doc) => {
      const item = doc.data();
      const article = document.createElement("article");
      article.className = "card blog-card";
      article.dataset.search = `${item.tag || ""} ${item.title || ""} ${item.summary || ""}`.toLowerCase();

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (item.tag || "ARTICLE").toUpperCase();

      const h2 = document.createElement("h2");
      h2.textContent = item.title || "Untitled article";

      const p = document.createElement("p");
      p.textContent = item.summary || "";

      article.append(tag, h2, p);
      blogList.prepend(article);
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
  if (!search) return;
  const cards = [...document.querySelectorAll(".blog-card")];
  const empty = byId("blog-empty");
  search.addEventListener("input", () => {
    const term = search.value.trim().toLowerCase();
    let shown = 0;
    cards.forEach((card) => {
      card.hidden = Boolean(term) && !`${card.dataset.search} ${card.innerText}`.toLowerCase().includes(term);
      if (!card.hidden) shown++;
    });
    if (empty) empty.hidden = shown > 0;
  });
}

async function initNotifications() {
  const listEl = byId("notifications-list");
  if (!listEl || !configured || !db) return;
  try {
    const snap = await getDocs(query(collection(db, "notifications"), orderBy("createdAt", "desc")));
    if (snap.empty) return;
    listEl.innerHTML = "";
    listEl.className = "card-grid";
    snap.forEach((doc) => {
      const item = doc.data();
      const card = document.createElement("article");
      card.className = "card";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = (item.tag || "UPDATE").toUpperCase();

      const h3 = document.createElement("h3");
      h3.textContent = item.title || "Update";

      const p = document.createElement("p");
      p.textContent = item.message || "";

      card.append(tag, h3, p);
      listEl.appendChild(card);
    });
  } catch (err) {
    console.warn("Could not load Firestore notifications:", err);
  }
}

function initAuthForms() {
  const signInForm = byId("signin-form");
  signInForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = byId("signin-status");
    const submit = byId("signin-submit");
    if (!configured) { status.textContent = "Firebase setup is not finished. Add your web app config first."; return; }
    submit.disabled = true;
    status.textContent = "Signing in…";
    try {
      const cred = await signIn(byId("signin-email").value.trim(), byId("signin-password").value);
      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";
    } catch (error) {
      console.error(error);
      status.textContent = error.code === "auth/invalid-credential" ? "Email or password is incorrect." : "Sign-in failed. Check Firebase Authentication setup.";
    } finally { submit.disabled = false; }
  });

  const signUpForm = byId("signup-form");
  signUpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = byId("signup-status");
    const submit = byId("signup-submit");
    const password = byId("signup-password").value;
    if (password !== byId("signup-confirm").value) { status.textContent = "Passwords do not match."; return; }
    if (!configured) { status.textContent = "Firebase setup is not finished. Add your web app config first."; return; }
    submit.disabled = true;
    status.textContent = "Creating account…";
    try {
      const cred = await createAccount(byId("signup-email").value.trim(), password, byId("signup-name").value.trim());
      location.href = isAdmin(cred.user) ? "admin.html" : "profile.html";
    } catch (error) {
      console.error(error);
      status.textContent = error.code === "auth/email-already-in-use" ? "That email already has an account." : "Sign-up failed. Check Firebase Authentication setup.";
    } finally { submit.disabled = false; }
  });
}

function listenStudentMessages(uid) {
  const listEl = byId("student-messages-list");
  if (!listEl || !db || !uid) return () => {};

  const q = query(collection(db, "messages"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const visibleItems = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter(
          (item) =>
            item.studentUid === uid ||
            item.recipientUid === uid ||
            item.recipientUid === "ALL"
        );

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
          tag.textContent = item.recipientUid === "ALL" ? "ADMIN ANNOUNCEMENT" : "FROM ADMIN";
        } else {
          tag.textContent = item.reply ? "REPLIED" : "SENT";
        }

        const h3 = document.createElement("h3");
        h3.textContent = item.subject || "Message";

        const p = document.createElement("p");
        p.textContent = item.message || "";

        card.append(tag, h3, p);

        if (item.senderRole !== "admin") {
          const replyEl = document.createElement("p");
          replyEl.style.marginTop = "10px";
          replyEl.textContent = item.reply ? `Admin reply: ${item.reply}` : "Awaiting admin reply.";
          card.appendChild(replyEl);
        }

        listEl.appendChild(card);
      });
    },
    (err) => {
      console.warn("Could not listen to student messages:", err);
      listEl.innerHTML = `<p class="muted">Could not load your messages right now.</p>`;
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
        listEl.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">Sign in to view your messages and admin replies.</div>`;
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
      if (statusEl) statusEl.textContent = "Please sign in first to send a message.";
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
      if (statusEl) statusEl.textContent = `Could not send message: ${err.message}`;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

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

initMenu();
initAuthNav();
initLibrary();
initClasses();
initBlog();
initNotifications();
initAuthForms();
initProfile();
initStudentMessaging();
```[cite: 1]

---

### Firestore Rules for Instant Student & Admin Messaging
Paste this into **Firebase Console > Firestore Database > Rules** and publish:

```javascript
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    function isAdmin() {
      return isSignedIn() &&
        request.auth.token.email != null &&
        request.auth.token.email.lower() == "muhumuzatrevormbabazi@gmail.com";
    }

    match /resources/{docId} {
      allow read: if true;
      allow create, update, delete: if isAdmin();
    }

    match /classes/{docId} {
      allow read: if true;
      allow create, update, delete: if isAdmin();
    }

    match /posts/{docId} {
      allow read: if true;
      allow create, update, delete: if isAdmin();
    }

    match /notifications/{docId} {
      allow read: if true;
      allow create, update, delete: if isAdmin();
    }

    match /messages/{docId} {
      allow create: if isSignedIn() && (
        isAdmin() ||
        request.resource.data.studentUid == request.auth.uid
      );
      allow read: if isAdmin() || (
        isSignedIn() && (
          resource.data.studentUid == request.auth.uid ||
          resource.data.recipientUid == request.auth.uid ||
          resource.data.recipientUid == "ALL"
        )
      );
      allow update, delete: if isAdmin();
    }
  }
}
