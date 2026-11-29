// ==========================================
// CHEMVIBE MAIN APPLICATION (app.js)
// Authorized Admin: Muhumuza Trevor Mbabazi
// ==========================================

import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { auth } from "./firebase-config.js";

const ADMIN_EMAIL = "muhumuzatrevor90@gmail.com";

// Mobile Navigation Menu Toggle
const menuToggle = document.getElementById("menuToggle");
const navMenu = document.getElementById("navMenu");
if (menuToggle && navMenu) {
  menuToggle.addEventListener("click", () => {
    navMenu.classList.toggle("show");
  });
}

// Auth State & Admin Visibility Listener
onAuthStateChanged(auth, (user) => {
  const authBtn = document.getElementById("authBtn");
  const adminLink = document.getElementById("adminLink");

  if (user) {
    if (authBtn) {
      authBtn.textContent = "Sign Out";
      authBtn.href = "#";
      authBtn.onclick = (e) => {
        e.preventDefault();
        signOut(auth).then(() => {
          window.location.href = "index.html";
        });
      };
    }

    if (adminLink && user.email === ADMIN_EMAIL) {
      adminLink.style.display = "inline-block";
    }
  } else {
    if (authBtn) {
      authBtn.textContent = "Sign In";
      authBtn.href = "signin.html";
      authBtn.onclick = null;
    }
    if (adminLink) {
      adminLink.style.display = "none";
    }
  }
});
