// ==========================================
// CHEMVIBE MAIN APPLICATION (app.js)
// Firebase Project: chemvibe (App ID ending 140)
// Authorized Admin: Muhumuza Trevor Mbabazi
// ==========================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDummyKeyForChemVibe140App",
  authDomain: "chemvibe-140.firebaseapp.com",
  projectId: "chemvibe",
  storageBucket: "chemvibe-140.appspot.com",
  messagingSenderId: "123456789140",
  appId: "1:123456789140:web:abcdef140"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_EMAIL = "muhumuzatrevor90@gmail.com"; // Muhumuza Trevor Mbabazi

// Navigation Menu Toggle for Mobile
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

    // Check Admin Access for Muhumuza Trevor Mbabazi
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
