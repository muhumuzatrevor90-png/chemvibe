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
    const file = e.
