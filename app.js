import { 
  auth, db, configured, 
  signOut, onAuthStateChanged, updatePassword 
} from "./firebase.js";
import { 
  collection, 
  getDocs,
  addDoc,
  doc,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const byId = (id) => document.getElementById(id);
const ADMIN_EMAILS = ["muhumuzatrevormbabazi@gmail.com"];

// --- 1. Mobile Navigation Toggle ---
function initMobileMenu() {
  const menuToggle = byId("menu-toggle");
  const mainNav = byId("main-nav");
  if (menuToggle && mainNav) {
    menuToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      mainNav.classList.toggle("open");
    });
    document.addEventListener("click", (e) => {
      if (mainNav.classList.contains("open") && !mainNav.contains(e.target) && e.target !== menuToggle) {
        mainNav.classList.remove("open");
      }
    });
  }
}
initMobileMenu();

// --- 2. Sign-In-First Gate & Auth State Management ---
const currentPage = window.location.pathname.split("/").pop() || "index.html";
const isAuthPage = currentPage === "signin.html" || currentPage === "signup.html";

if (configured && auth) {
  onAuthStateChanged(auth, (user) => {
    if (!user && !isAuthPage) {
      window.location.href = "signin.html";
      return;
    }

    const adminLink = byId("nav-admin");
    const messagesLink = byId("nav-messages");
    const signoutBtn = byId("signout-button");
    const navAuthBtn = byId("nav-signin-out");
    const welcomeBanner = byId("welcome-banner");

    if (user) {
      const isAdmin = ADMIN_EMAILS.includes((user.email || "").toLowerCase());
      const displayName = user.displayName || (user.email ? user.email.split("@")[0] : "Student");
      const savedPhoto = localStorage.getItem(`chemvibe_avatar_${user.uid}`) || user.photoURL || "";

      if (welcomeBanner) {
        welcomeBanner.textContent = `Welcome back, ${displayName}!`;
        welcomeBanner.hidden = false;
      }

      if (adminLink) adminLink.hidden = !isAdmin;
      if (messagesLink) messagesLink.hidden = !isAdmin;

      if (signoutBtn) signoutBtn.hidden = false;
      if (navAuthBtn) {
        navAuthBtn.textContent = "Sign out";
        navAuthBtn.href = "#";
        navAuthBtn.onclick = async (e) => {
          e.preventDefault();
          await signOut(auth);
          window.location.href = "signin.html";
        };
      }

      const profileNameDisplay = byId("profile-display-name");
      const profileHandleDisplay = byId("profile-handle");
      const profileEmailDisplay = byId("profile-email-display");
      const profileAvatarImg = byId("profile-avatar-img");
      const nameInput = byId("profile-new-name");

      if (profileNameDisplay) profileNameDisplay.textContent = displayName;
      if (profileHandleDisplay) profileHandleDisplay.textContent = `@${displayName.toLowerCase().replace(/\s+/g, "")}`;
      if (profileEmailDisplay) profileEmailDisplay.textContent = user.email;
      if (nameInput && !nameInput.value) nameInput.value = displayName;
      if (profileAvatarImg && savedPhoto) {
        profileAvatarImg.src = savedPhoto;
      }

      loadDataFromFirestore(user, isAdmin);
      loadNotificationsFromFirestore();
      loadPrivateMessages(user, isAdmin);

      if (isAdmin && currentPage === "admin.html") {
        loadAdminResourceManagement();
      }
    }
  });

  const signoutBtn = byId("signout-button");
  if (signoutBtn) {
    signoutBtn.addEventListener("click", async () => {
      try {
        await signOut(auth);
        window.location.href = "signin.html";
      } catch (err) {
        console.error("Sign out error:", err);
      }
    });
  }
}

// --- 3. Profile Picture Upload ---
const avatarInput = byId("avatar-upload");
const changePicBtn = byId("change-picture-btn");
if (changePicBtn && avatarInput) {
  changePicBtn.addEventListener("click", () => avatarInput.click());
  avatarInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !auth.currentUser) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 180;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.8);

        localStorage.setItem(`chemvibe_avatar_${auth.currentUser.uid}`, compressedDataUrl);
        const avatarImg = byId("profile-avatar-img");
        if (avatarImg) avatarImg.src = compressedDataUrl;

        const picStatus = byId("picture-status");
        if (picStatus) picStatus.textContent = "Profile picture updated!";
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// --- 4. Profile Username & Password Update ---
const profileNameForm = byId("profile-name-form");
if (profileNameForm) {
  profileNameForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newName = byId("profile-new-name").value.trim();
    const status = byId("name-status");
    if (!configured || !auth.currentUser || !newName) return;

    try {
      status.textContent = "Updating username...";
      await updateProfile(auth.currentUser, { displayName: newName });
      status.textContent = "Username updated successfully!";
      setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      status.textContent = `Error: ${error.message}`;
    }
  });
}

const passwordForm = byId("password-change-form");
if (passwordForm) {
  passwordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newPassword = byId("new-password").value;
    const confirmPassword = byId("confirm-password") ? byId("confirm-password").value : newPassword;
    const status = byId("password-status");

    if (!configured || !auth.currentUser) return;
    if (newPassword.length < 6) {
      status.textContent = "Password must be at least 6 characters long.";
      return;
    }
    if (newPassword !== confirmPassword) {
      status.textContent = "Passwords do not match.";
      return;
    }

    try {
      status.textContent = "Updating password...";
      await updatePassword(auth.currentUser, newPassword);
      status.textContent = "Password updated successfully!";
      passwordForm.reset();
    } catch (error) {
      if (error.code === "auth/requires-recent-login") {
        status.textContent = "Please sign out and sign back in before changing your password.";
      } else {
        status.textContent = `Failed: ${error.message}`;
      }
    }
  });
}

// --- 5. Admin Publishing & Deletion Handlers ---
const adminResForm = byId("admin-resource-form");
if (adminResForm) {
  adminResForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = byId("res-status");
    if (!configured || !db) return;

    try {
      status.textContent = "Publishing resource...";
      await addDoc(collection(db, "resources"), {
        title: byId("res-title").value.trim(),
        category: byId("res-category").value,
        description: byId("res-desc").value.trim(),
        link: byId("res-link").value.trim(),
        price: byId("res-price").value.trim() || "Free",
        createdAt: Date.now()
      });
      status.textContent = "Resource published successfully!";
      adminResForm.reset();
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      status.textContent = `Error: ${err.message}`;
    }
  });
}

const adminBlogForm = byId("admin-blog-form");
if (adminBlogForm) {
  adminBlogForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = byId("blog-status");
    if (!configured || !db) return;

    try {
      status.textContent = "Publishing blog post...";
      await addDoc(collection(db, "blogs"), {
        title: byId("blog-title").value.trim(),
        date: byId("blog-date").value.trim(),
        summary: byId("blog-summary").value.trim(),
        link: byId("blog-link").value.trim() || "#",
        createdAt: Date.now()
      });
      status.textContent = "Blog post published successfully!";
      adminBlogForm.reset();
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      status.textContent = `Error: ${err.message}`;
    }
  });
}

const adminNotifForm = byId("admin-notif-form");
if (adminNotifForm) {
  adminNotifForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = byId("notif-status");
    if (!configured || !db) return;

    try {
      status.textContent = "Broadcasting notification...";
      await addDoc(collection(db, "notifications"), {
        title: byId("notif-title").value.trim(),
        date: byId("notif-date").value.trim(),
        message: byId("notif-message").value.trim(),
        createdAt: Date.now()
      });
      status.textContent = "Notification broadcasted successfully!";
      adminNotifForm.reset();
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      status.textContent = `Error: ${err.message}`;
    }
  });
}

async function loadAdminResourceManagement() {
  const container = byId("admin-resource-manage-list");
  if (!container || !configured || !db) return;

  try {
    const snapshot = await getDocs(collection(db, "resources"));
    container.innerHTML = "";
    if (snapshot.empty) {
      container.innerHTML = `<p class="muted">No resources found in Firestore.</p>`;
      return;
    }

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const item = document.createElement("div");
      item.style.cssText = "display: flex; justify-content: space-between; align-items: center; background: #f8fafc; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0;";
      item.innerHTML = `
        <div>
          <strong>${escapeHTML(data.title)}</strong> <span class="tag" style="margin-left: 8px;">${escapeHTML(data.category)}</span>
          <p class="muted" style="margin: 2px 0 0; font-size: 0.82rem;">${escapeHTML(data.description)}</p>
        </div>
        <button class="button secondary delete-res-btn" data-id="${docSnap.id}" style="background: #fee2e2; color: #b91c1c; font-size: 0.82rem; padding: 6px 12px;">Delete</button>
      `;
      container.appendChild(item);
    });

    document.querySelectorAll(".delete-res-btn").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        const id = e.target.dataset.id;
        if (confirm("Are you sure you want to delete this resource?")) {
          try {
            await deleteDoc(doc(db, "resources", id));
            window.location.reload();
          } catch (err) {
            alert(`Failed to delete: ${err.message}`);
          }
        }
      });
    });
  } catch (err) {
    console.error("Error loading admin resources:", err);
  }
}

function escapeHTML(str) {
  return String(str || "")
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;")
    .split("'").join("&#039;");
}

let resources = [];
let blogPosts = [];
let liveClasses = [];
let privateMessages = [];

async function loadDataFromFirestore(user, isAdmin) {
  if (!configured || !db) return;

  try {
    const resSnapshot = await getDocs(collection(db, "resources"));
    resources = [];
    resSnapshot.forEach((docSnap) => {
      resources.push({ id: docSnap.id, ...docSnap.data() });
    });
    renderResources(resources, user, isAdmin);
    renderBookmarks();

    const blogSnapshot = await getDocs(collection(db, "blogs"));
    blogPosts = [];
    blogSnapshot.forEach((docSnap) => {
      blogPosts.push({ id: docSnap.id, ...docSnap.data() });
    });
    renderBlog();

    const classSnapshot = await getDocs(collection(db, "classes"));
    liveClasses = [];
    classSnapshot.forEach((docSnap) => {
      liveClasses.push({ id: docSnap.id, ...docSnap.data() });
    });
    renderClasses();
  } catch (error) {
    console.error("Error fetching data from Firestore:", error);
  }
}

async function loadPrivateMessages(user, isAdmin) {
  if (!configured || !db || !user) return;

  try {
    const msgSnapshot = await getDocs(collection(db, "private_messages"));
    privateMessages = [];
    msgSnapshot.forEach((docSnap) => {
