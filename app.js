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

      const welcomeBanner = byId("welcome-banner");
      if (welcomeBanner) {
        welcomeBanner.textContent = `Welcome back, ${displayName}!`;
        welcomeBanner.hidden = false;
      }

      loadFirestoreData(user, isAdmin);
    }
  });
}

// --- 3. Data & Form Handlers ---
async function loadFirestoreData(user, isAdmin) {
  if (!configured || !db) return;

  // Resources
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
