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

// --- 2. Auth State & Site Gating ---
const currentPage = window.location.pathname.split("/").pop() || "index.html";
const isAuthPage = currentPage === "signin.html" || currentPage === "signup.html";

if (configured && auth) {
  onAuthStateChanged(auth, (user) => {
    if (!user && !isAuthPage) {
      window.location.href = "signin.html";
      return;
    }

    if (user) {
      const isAdmin = ADMIN_EMAILS.includes((user.email || "").toLowerCase());
      const displayName = user.displayName || user.email.split("@")[0];
      const savedPhoto = localStorage.getItem(`chemvibe_avatar_${user.uid}`) || user.photoURL || "";

      // Navigation Visibility
      const adminLink = byId("nav-admin");
      const messagesLink = byId("nav-messages");
      if (adminLink) adminLink.hidden = !isAdmin;
      if (messagesLink) messagesLink.hidden = !isAdmin;

      const navAuthBtn = byId("nav-signin-out");
      if (navAuthBtn) {
        navAuthBtn.textContent = "Sign out";
        navAuthBtn.href = "#";
        navAuthBtn.onclick = async (e) => {
          e.preventDefault();
          await signOut(auth);
          window.location.href = "signin.html";
        };
      }

      // Welcome Banner & Profile Elements
      const welcomeBanner = byId("welcome-banner");
      if (welcomeBanner) {
        welcomeBanner.textContent = `Welcome back, ${displayName}!`;
        welcomeBanner.hidden = false;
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

      loadFirestoreData(user, isAdmin);
    }
  });
}

// --- 3. Profile Picture & Account Updaters ---
const avatarInput = byId("avatar-upload");
const changePicBtn = byId("change-picture-btn");
if (changePicBtn && avatarInput) {
  changePicBtn.addEventListener("click", () => avatarInput.click());
  avatarInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !auth.currentUser) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      localStorage.setItem(`chemvibe_avatar_${auth.currentUser.uid}`, event.target.result);
      const avatarImg = byId("profile-avatar-img");
      if (avatarImg) avatarImg.src = event.target.result;
      const picStatus = byId("picture-status");
      if (picStatus) picStatus.textContent = "Profile picture updated!";
    };
    reader.readAsDataURL(file);
  });
}

const profileNameForm = byId("profile-name-form");
if (profileNameForm) {
  profileNameForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newName = byId("profile-new-name").value.trim();
    const status = byId("name-status");
    if (!auth.currentUser || !newName) return;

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

// --- 4. Firestore Data & Admin Handlers ---
async function loadFirestoreData(user, isAdmin) {
  if (!configured || !db) return;

  try {
    const resSnap = await getDocs(collection(db, "resources"));
    const resources = [];
    resSnap.forEach((d) => resources.push({ id: d.id, ...d.data() }));

    const container = byId("resource-list");
    const countLabel = byId("resource-count");
    if (countLabel) countLabel.textContent = `${resources.length} resources`;
    if (container) {
      container.innerHTML = "";
      resources.forEach((res) => {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `
          <span class="tag">${res.category || "Notes"}</span>
          <h3>${res.title}</h3>
          <p>${res.description}</p>
          <a class="button primary" href="${res.link}" target="_blank" style="margin-top:10px;">View Resource</a>
          ${isAdmin ? `<button class="button secondary delete-btn" data-id="${res.id}" style="margin-top:10px; background:#fee2e2; color:#991b1b;">Delete</button>` : ""}
        `;
        container.appendChild(card);
      });

      if (isAdmin) {
        document.querySelectorAll(".delete-btn").forEach((btn) => {
          btn.addEventListener("click", async (e) => {
            if (confirm("Delete this resource?")) {
              await deleteDoc(doc(db, "resources", e.target.dataset.id));
              window.location.reload();
            }
          });
        });
      }
    }
  } catch (err) {
    console.error("Error loading data:", err);
  }
}

// Admin Resource Form
const adminResForm = byId("admin-resource-form");
if (adminResForm) {
  adminResForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = byId("res-status");
    try {
      if (status) status.textContent = "Publishing...";
      await addDoc(collection(db, "resources"), {
        title: byId("res-title").value.trim(),
        category: byId("res-category").value,
        description: byId("res-desc").value.trim(),
        link: byId("res-link").value.trim(),
        price: byId("res-price").value.trim() || "Free",
        createdAt: Date.now()
      });
      if (status) status.textContent = "Published successfully!";
      adminResForm.reset();
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      if (status) status.textContent = `Error: ${err.message}`;
    }
  });
}
