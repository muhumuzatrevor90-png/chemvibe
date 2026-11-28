// ==========================================
// CHEMVIBE STUDENT PLATFORM — MAIN SCRIPT
// Firebase SDKs and Core Routing Logic
// ==========================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
  getAuth, 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  updatePassword 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
  getFirestore, 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  serverTimestamp,
  getDocs,
  addDoc
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// Your real Firebase web app configuration
const firebaseConfig = {
  apiKey: "AIzaSyDoBJMiGxHT0XbO6xTsbp41yLzYdYSwM8o",
  authDomain: "chemvibe.firebaseapp.com",
  projectId: "chemvibe",
  storageBucket: "chemvibe.firebasestorage.app",
  messagingSenderId: "842828658625",
  appId: "1:842828658625:web:797d90fb084d1276f1a140",
  measurementId: "G-HBTZTN90DW"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Admin identity list
const ADMIN_EMAILS = ["muhumuzatrevormbabazi@gmail.com"];

// DOM Loaded / Routing Guardian
document.addEventListener("DOMContentLoaded", () => {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  
  // Public pages that do not force immediate login redirection
  const isPublicPage = currentPage === "signin.html" || 
                       currentPage === "signup.html" || 
                       currentPage === "about.html" || 
                       currentPage === "about-us.html";

  // Auth State Listener
  onAuthStateChanged(auth, async (user) => {
    const navAdmin = document.getElementById("nav-admin");
    const navMessages = document.getElementById("nav-messages");
    const navSigninOut = document.getElementById("nav-signin-out");
    const signoutBtn = document.getElementById("signout-button");
    const welcomeBanner = document.getElementById("welcome-banner");

    if (user) {
      const isAdmin = ADMIN_EMAILS.includes(user.email.toLowerCase());
      
      // Fetch user profile data from Firestore
      let displayName = user.email.split("@")[0];
      try {
        const userDocRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userDocRef);
        if (userSnap.exists() && userSnap.data().name) {
          displayName = userSnap.data().name;
        }
      } catch (err) {
        console.log("Profile fetch note:", err);
      }

      // Update Welcome Banners if present
      if (welcomeBanner) {
        welcomeBanner.textContent = `Welcome back, ${displayName.toUpperCase()}!`;
        welcomeBanner.hidden = false;
      }

      // Handle Header Navigation for Authenticated State
      if (navSigninOut) {
        navSigninOut.textContent = "Sign out";
        navSigninOut.href = "#";
        navSigninOut.onclick = (e) => {
          e.preventDefault();
          signOut(auth).then(() => {
            window.location.href = "signin.html";
          });
        };
      }

      if (signoutBtn) {
        signoutBtn.hidden = false;
        signoutBtn.onclick = () => {
          signOut(auth).then(() => {
            window.location.href = "signin.html";
          });
        };
      }

      // Reveal Admin & Messages links for Admin
      if (isAdmin) {
        if (navAdmin) navAdmin.hidden = false;
        if (navMessages) navMessages.hidden = false;
      } else {
        if (currentPage === "admin.html" || currentPage === "messages.html") {
          window.location.href = "index.html";
          return;
        }
      }

      // Initialize page-specific data listeners
      initPageLogic(user, isAdmin);

    } else {
      // Unauthenticated state
      if (!isPublicPage) {
        window.location.href = "signin.html";
        return;
      }

      if (navSigninOut) {
        navSigninOut.textContent = "Sign in";
        navSigninOut.href = "signin.html";
      }

      initGuestLogic();
    }
  });

  // Mobile menu toggle handler
  const menuToggle = document.getElementById("menu-toggle");
  const mainNav = document.getElementById("main-nav");
  if (menuToggle && mainNav) {
    menuToggle.addEventListener("click", () => {
      mainNav.classList.toggle("show");
    });
  }
});

// ==========================================
// PAGE-SPECIFIC CONTROLLERS
// ==========================================

function initGuestLogic() {
  const signinForm = document.getElementById("signin-form");
  if (signinForm) {
    signinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const emailInput = document.getElementById("signin-email").value.trim();
      const passInput = document.getElementById("signin-password").value;
      const status = document.getElementById("signin-status");
      
      status.style.color = "#475569";
      status.textContent = "Signing in...";
      
      try {
        await signInWithEmailAndPassword(auth, emailInput, passInput);
        status.style.color = "#10b981";
        status.textContent = "Success! Redirecting...";
        setTimeout(() => {
          window.location.href = "index.html";
        }, 500);
      } catch (err) {
        status.style.color = "#ef4444";
        status.textContent = "Sign in failed: " + err.message;
      }
    });
  }

  const signupForm = document.getElementById("signup-form");
  if (signupForm) {
    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("signup-name").value;
      const email = document.getElementById("signup-email").value;
      const pass = document.getElementById("signup-password").value;
      const status = document.getElementById("signup-status");
      status.textContent = "Creating account...";
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        await setDoc(doc(db, "users", cred.user.uid), {
          name: name,
          email: email,
          createdAt: serverTimestamp()
        });
        window.location.href = "index.html";
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    });
  }
}

function initPageLogic(user, isAdmin) {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";

  if (currentPage === "index.html" || currentPage === "") {
    loadLibraryResources(user, isAdmin);
  }
  if (currentPage === "blog.html") {
    loadBlogArticles();
  }
  if (currentPage === "classes.html") {
    loadLiveClasses();
  }
  if (currentPage === "notifications.html") {
    loadNotifications();
  }
  if (currentPage === "profile.html") {
    loadUserProfile(user);
    loadStudentDirectChat(user);
  }
  if (currentPage === "admin.html" && isAdmin) {
    initAdminForms();
    loadAdminManagers();
  }
  if (currentPage === "messages.html" && isAdmin) {
    loadAdminMessagesInbox();
  }
}

// ==========================================
// FEATURE MODULES & FIRESTORE SYNC
// ==========================================

function loadLibraryResources(user, isAdmin) {
  const listContainer = document.getElementById("resource-list");
  const emptyContainer = document.getElementById("resource-empty");
  const countSpan = document.getElementById("resource-count");
  const searchInput = document.getElementById("resource-search");
  const filterBtns = document.querySelectorAll("#resource-filters .chip");

  if (!listContainer) return;

  let currentCategory = "all";
  let searchQuery = "";

  const q = query(collection(db, "resources"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snapshot) => {
    let resources = [];
    snapshot.forEach((docSnap) => {
      resources.push({ id: docSnap.id, ...docSnap.data() });
    });

    renderResources(resources);

    if (searchInput) {
      searchInput.oninput = (e) => {
        searchQuery = e.target.value.toLowerCase();
        renderResources(resources);
      };
    }

    if (filterBtns) {
      filterBtns.forEach(btn => {
        btn.onclick = () => {
          filterBtns.forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          currentCategory = btn.getAttribute("data-type");
          renderResources(resources);
        };
      });
    }
  });

  function renderResources(resources) {
    const filtered = resources.filter(res => {
      const matchesCat = currentCategory === "all" || res.category === currentCategory;
      const matchesSearch = (res.title && res.title.toLowerCase().includes(searchQuery)) || 
                            (res.description && res.description.toLowerCase().includes(searchQuery));
      return matchesCat && matchesSearch;
    });

    if (countSpan) countSpan.textContent = `${filtered.length} resources`;

    if (filtered.length === 0) {
      listContainer.innerHTML = "";
      if (emptyContainer) emptyContainer.hidden = false;
      return;
    }

    if (emptyContainer) emptyContainer.hidden = true;
    listContainer.innerHTML = filtered.map(res => `
      <div class="card">
        <span class="tag">${res.category || "Notes"}</span>
        <h3>${res.title}</h3>
        <p style="margin: 8px 0; color: #475569; font-size: 0.92rem;">${res.description}</p>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; pt: 10px; border-top: 1px solid #f1f5f9;">
          <span style="font-weight: 600; color: #0284c7; font-size: 0.88rem;">${res.price || "Free"}</span>
          <a class="button primary" href="${res.link}" target="_blank" style="padding: 6px 14px; font-size: 0.85rem;">View / Download</a>
        </div>
      </div>
    `).join("");
  }
}

function loadBlogArticles() {
  const blogList = document.getElementById("blog-list");
  const blogEmpty = document.getElementById("blog-empty");
  if (!blogList) return;

  const q = query(collection(db, "blogs"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snapshot) => {
    let blogs = [];
    snapshot.forEach(docSnap => blogs.push({ id: docSnap.id, ...docSnap.data() }));

    if (blogs.length === 0) {
      blogList.innerHTML = "";
      if (blogEmpty) blogEmpty.hidden = false;
      return;
    }

    if (blogEmpty) blogEmpty.hidden = true;
    blogList.innerHTML = blogs.map(b => `
      <div class="card">
        <span class="tag">${b.date || "Article"}</span>
        <h3>${b.title}</h3>
        <p style="margin: 10px 0; color: #475569; font-size: 0.92rem;">${b.summary}</p>
        <a class="button secondary" href="${b.link || '#'}" style="padding: 6px 12px; font-size: 0.85rem; margin-top: 8px; display: inline-block;">Read Full Article →</a>
      </div>
    `).join("");
  });
}

function loadLiveClasses() {
  const classesList = document.getElementById("classes-list");
  const classesEmpty = document.getElementById("classes-empty");
  if (!classesList) return;

  const q = query(collection(db, "classes"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snapshot) => {
    let classes = [];
    snapshot.forEach(docSnap => classes.push({ id: docSnap.id, ...docSnap.data() }));

    if (classes.length === 0) {
      classesList.innerHTML = "";
      if (classesEmpty) classesEmpty.hidden = false;
      return;
    }

    if (classesEmpty) classesEmpty.hidden = true;
    classesList.innerHTML = classes.map(c => `
      <div class="card" style="border-left: 4px solid ${c.type === 'office-hours' ? '#10b981' : '#0284c7'};">
        <span class="tag">${c.type === 'office-hours' ? '🕒 Inquiry Session / Office Hours' : '🎓 Live Lecture'}</span>
        <h3>${c.title}</h3>
        <p style="margin: 6px 0; font-size: 0.9rem;"><strong>Host:</strong> ${c.host}</p>
        <p style="margin: 6px 0; font-size: 0.9rem; color: #0284c7;"><strong>Schedule:</strong> ${c.time}</p>
        ${c.notes ? `<p style="margin: 8px 0; color: #475569; font-size: 0.88rem;">${c.notes}</p>` : ''}
        <div style="margin-top: 14px;">
          <a class="button primary" href="${c.link}" target="_blank" style="width: 100%; text-align: center; display: block; padding: 8px;">Join Live Session</a>
        </div>
      </div>
    `).join("");
  });
}

function loadNotifications() {
  const notifList = document.getElementById("notifications-list");
  const notifEmpty = document.getElementById("notifications-empty");
  if (!notifList) return;

  const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snapshot) => {
    let notifs = [];
    snapshot.forEach(docSnap => notifs.push({ id: docSnap.id, ...docSnap.data() }));

    if (notifs.length === 0) {
      notifList.innerHTML = "";
      if (notifEmpty) notifEmpty.hidden = false;
      return;
    }

    if (notifEmpty) notifEmpty.hidden = true;
    notifList.innerHTML = notifs.map(n => `
      <div class="panel" style="padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <h3 style="margin: 0; font-size: 1.05rem;">${n.title}</h3>
          <span class="muted" style="font-size: 0.8rem;">${n.date}</span>
        </div>
        <p style="margin: 0; color: #475569; font-size: 0.92rem;">${n.message}</p>
      </div>
    `).join("");
  });
}

function loadUserProfile(user) {
  const displayNameEl = document.getElementById("profile-display-name");
  const handleEl = document.getElementById("profile-handle");
  const emailEl = document.getElementById("profile-email-display");
  const avatarImg = document.getElementById("profile-avatar-img");
  const nameForm = document.getElementById("profile-name-form");
  const passForm = document.getElementById("password-change-form");
  const avatarUpload = document.getElementById("avatar-upload");
  const changePicBtn = document.getElementById("change-picture-btn");
  const picStatus = document.getElementById("picture-status");

  if (!displayNameEl) return;

  emailEl.textContent = user.email;

  const userDocRef = doc(db, "users", user.uid);
  onSnapshot(userDocRef, (docSnap) => {
    if (docSnap.exists()) {
      const data = docSnap.data();
      displayNameEl.textContent = data.name || "Student";
      handleEl.textContent = "@" + (data.name ? data.name.toLowerCase().replace(/\s+/g, '') : "student");
      if (data.avatarUrl && avatarImg) {
        avatarImg.src = data.avatarUrl;
      }
    }
  });

  if (changePicBtn && avatarUpload) {
    changePicBtn.onclick = () => avatarUpload.click();
    avatarUpload.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      picStatus.textContent = "Processing image...";
      const reader = new FileReader();
      reader.onload = async (uploadEvent) => {
        const base64Img = uploadEvent.target.result;
        try {
          await updateDoc(userDocRef, { avatarUrl: base64Img });
          picStatus.textContent = "Profile picture updated successfully!";
        } catch (err) {
          picStatus.textContent = "Error updating picture: " + err.message;
        }
      };
      reader.readAsDataURL(file);
    };
  }

  if (nameForm) {
    nameForm.onsubmit = async (e) => {
      e.preventDefault();
      const newName = document.getElementById("profile-new-name").value;
      const status = document.getElementById("name-status");
      status.textContent = "Saving username...";
      try {
        await updateDoc(userDocRef, { name: newName });
        status.textContent = "Username updated successfully!";
        nameForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    };
  }

  if (passForm) {
    passForm.onsubmit = async (e) => {
      e.preventDefault();
      const newPass = document.getElementById("new-password").value;
      const confirmPass = document.getElementById("confirm-password").value;
      const status = document.getElementById("password-status");

      if (newPass !== confirmPass) {
        status.textContent = "Error: Passwords do not match.";
        return;
      }

      status.textContent = "Updating password...";
      try {
        await updatePassword(user, newPass);
        status.textContent = "Password updated successfully!";
        passForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message + " (Try signing out and back in first).";
      }
    };
  }
}

function loadStudentDirectChat(user) {
  const threadContainer = document.getElementById("profile-direct-chat-thread");
  const msgForm = document.getElementById("profile-direct-msg-form");
  const msgInput = document.getElementById("profile-direct-msg-input");
  const msgStatus = document.getElementById("profile-msg-status");

  if (!threadContainer || !msgForm) return;

  const messagesRef = collection(db, "users", user.uid, "messages");
  const q = query(messagesRef, orderBy("createdAt", "asc"));

  onSnapshot(q, (snapshot) => {
    let msgs = [];
    snapshot.forEach(docSnap => msgs.push({ id: docSnap.id, ...docSnap.data() }));

    if (msgs.length === 0) {
      threadContainer.innerHTML = `<p class="muted" style="font-size: 0.88rem; margin: 0;">No messages yet. Send a message to your instructor below!</p>`;
      return;
    }

    threadContainer.innerHTML = msgs.map(m => `
      <div style="margin-bottom: 12px; text-align: ${m.sender === 'admin' ? 'left' : 'right'};">
        <div style="display: inline-block; max-width: 80%; padding: 10px 14px; border-radius: 10px; background: ${m.sender === 'admin' ? '#e0f2fe' : '#0284c7'}; color: ${m.sender === 'admin' ? '#0369a1' : '#ffffff'}; text-align: left; font-size: 0.9rem;">
          <p style="margin: 0; font-weight: 600; font-size: 0.78rem; opacity: 0.85;">${m.sender === 'admin' ? 'Instructor / Admin' : 'You'}</p>
          <p style="margin: 4px 0 0;">${m.text}</p>
        </div>
      </div>
    `).join("");
    threadContainer.scrollTop = threadContainer.scrollHeight;
  });

  msgForm.onsubmit = async (e) => {
    e.preventDefault();
    const text = msgInput.value.trim();
    if (!text) return;

    msgStatus.textContent = "Sending...";
    try {
      await addDoc(collection(db, "users", user.uid, "messages"), {
        text: text,
        sender: "student",
        createdAt: serverTimestamp()
      });
      msgInput.value = "";
      msgStatus.textContent = "";
    } catch (err) {
      msgStatus.textContent = "Error sending message: " + err.message;
    }
  };
}

function initAdminForms() {
  const classForm = document.getElementById("admin-class-form");
  if (classForm) {
    classForm.onsubmit = async (e) => {
      e.preventDefault();
      const status = document.getElementById("class-status");
      status.textContent = "Publishing session...";
      try {
        await addDoc(collection(db, "classes"), {
          type: document.getElementById("class-type").value,
          title: document.getElementById("class-title").value,
          host: document.getElementById("class-host").value,
          time: document.getElementById("class-time").value,
          link: document.getElementById("class-link").value,
          notes: document.getElementById("class-notes").value,
          createdAt: serverTimestamp()
        });
        status.textContent = "Session published successfully!";
        classForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    };
  }

  const resForm = document.getElementById("admin-resource-form");
  if (resForm) {
    resForm.onsubmit = async (e) => {
      e.preventDefault();
      const status = document.getElementById("res-status");
      status.textContent = "Publishing resource...";
      try {
        await addDoc(collection(db, "resources"), {
          title: document.getElementById("res-title").value,
          category: document.getElementById("res-category").value,
          description: document.getElementById("res-desc").value,
          link: document.getElementById("res-link").value,
          price: document.getElementById("res-price").value,
          createdAt: serverTimestamp()
        });
        status.textContent = "Resource published successfully!";
        resForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    };
  }

  const blogForm = document.getElementById("admin-blog-form");
  if (blogForm) {
    blogForm.onsubmit = async (e) => {
      e.preventDefault();
      const status = document.getElementById("blog-status");
      status.textContent = "Publishing article...";
      try {
        await addDoc(collection(db, "blogs"), {
          title: document.getElementById("blog-title").value,
          date: document.getElementById("blog-date").value,
          summary: document.getElementById("blog-summary").value,
          link: document.getElementById("blog-link").value,
          createdAt: serverTimestamp()
        });
        status.textContent = "Article published successfully!";
        blogForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    };
  }

  const notifForm = document.getElementById("admin-notif-form");
  if (notifForm) {
    notifForm.onsubmit = async (e) => {
      e.preventDefault();
      const status = document.getElementById("notif-status");
      status.textContent = "Broadcasting notification...";
      try {
        await addDoc(collection(db, "notifications"), {
          title: document.getElementById("notif-title").value,
          date: document.getElementById("notif-date").value,
          message: document.getElementById("notif-message").value,
          createdAt: serverTimestamp()
        });
        status.textContent = "Notification broadcasted successfully!";
        notifForm.reset();
      } catch (err) {
        status.textContent = "Error: " + err.message;
      }
    };
  }
}

function loadAdminManagers() {
  const classManageList = document.getElementById("admin-classes-manage-list");
  if (classManageList) {
    onSnapshot(query(collection(db, "classes"), orderBy("createdAt", "desc")), (snapshot) => {
      let items = [];
      snapshot.forEach(d => items.push({ id: d.id, ...d.data() }));
      if (items.length === 0) {
        classManageList.innerHTML = `<p class="muted" style="font-size: 0.88rem;">No scheduled classes or inquiry sessions found.</p>`;
        return;
      }
      classManageList.innerHTML = items.map(c => `
        <div style="display: flex; justify-content: space-between; align-items: center; background: #f8fafc; padding: 10px 14px; border-radius: 8px; border: 1px solid #e2e8f0; gap: 10px;">
          <div>
            <strong style="font-size: 0.92rem;">${c.title}</strong>
            <p class="muted" style="margin: 2px 0 0; font-size: 0.8rem;">${c.time} • Host: ${c.host}</p>
          </div>
          <button class="button secondary" onclick="window.deleteItem('classes', '${c.id}')" style="background: #fee2e2; color: #991b1b; padding: 6px 12px; font-size: 0.8rem;">Delete</button>
        </div>
      `).join("");
    });
  }

  const resManageList = document.getElementById("admin-resource-manage-list");
  if (resManageList) {
    onSnapshot(query(collection(db, "resources"), orderBy("createdAt", "desc")), (snapshot) => {
      let items = [];
      snapshot.forEach(d => items.push({ id: d.id, ...d.data() }));
      if (items.length === 0) {
        resManageList.innerHTML = `<p class="muted" style="font-size: 0.88rem;">No published resources found.</p>`;
        return;
      }
      resManageList.innerHTML = items.map(r => `
        <div style="display: flex; justify-content: space-between; align-items: center; background: #f8fafc; padding: 10px 14px; border-radius: 8px; border: 1px solid #e2e8f0; gap: 10px;">
          <div>
            <strong style="font-size: 0.92rem;">${r.title}</strong>
            <p class="muted" style="margin: 2px 0 0; font-size: 0.8rem;">Category: ${r.category} • Price: ${r.price}</p>
          </div>
          <button class="button secondary" onclick="window.deleteItem('resources', '${r.id}')" style="background: #fee2e2; color: #991b1b; padding: 6px 12px; font-size: 0.8rem;">Delete</button>
        </div>
      `).join("");
    });
  }
}

window.deleteItem = async function(colName, docId) {
  if (confirm("Are you sure you want to delete this item?")) {
    try {
      await deleteDoc(doc(db, colName, docId));
    } catch (err) {
      alert("Error deleting item: " + err.message);
    }
  }
};

function loadAdminMessagesInbox() {
  const container = document.getElementById("admin-messages-container");
  const emptyContainer = document.getElementById("admin-messages-empty");
  if (!container) return;

  getDocs(collection(db, "users")).then(async (userSnapshot) => {
    let allUserInquiries = [];

    for (let userDoc of userSnapshot.docs) {
      const userData = userDoc.data();
      const userId = userDoc.id;
      const msgSnap = await getDocs(collection(db, "users", userId, "messages"));
      
      msgSnap.forEach(mDoc => {
        allUserInquiries.push({
          userId: userId,
          userName: userData.name || "Student",
          userEmail: userData.email || "",
          msgId: mDoc.id,
          ...mDoc.data()
        });
      });
    }

    allUserInquiries.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

    if (allUserInquiries.length === 0) {
      container.innerHTML = "";
      if (emptyContainer) emptyContainer.hidden = false;
      return;
    }

    if (emptyContainer) emptyContainer.hidden = true;
    container.innerHTML = allUserInquiries.map(item => `
      <div class="panel" style="margin-bottom: 16px; border-left: 4px solid ${item.sender === 'admin' ? '#10b981' : '#0284c7'};">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <div>
            <h3 style="margin: 0; font-size: 1.05rem;">${item.userName} <span class="muted" style="font-size: 0.82rem; font-weight: normal;">(${item.userEmail})</span></h3>
            <span class="tag" style="margin-top: 4px; display: inline-block;">Sender: ${item.sender === 'admin' ? 'You (Admin)' : 'Student'}</span>
          </div>
        </div>
        <p style="background: #f8fafc; padding: 12px; border-radius: 8px; margin: 10px 0; font-size: 0.92rem; color: #334155;">${item.text}</p>
      </div>
    `).join("");
  }).catch(err => {
    container.innerHTML = `<p class="muted">Error loading messages: ${err.message}</p>`;
  });
}
