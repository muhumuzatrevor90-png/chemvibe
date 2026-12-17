
import {
  configured,
  observeAuth,
  isAdmin
} from "./firebase.js";

// Identify the page currently being opened.
const currentPage = window.location.pathname.endsWith("/")
  ? "index.html"
  : window.location.pathname.split("/").pop();

// Pages visitors may access before signing in.
const publicPages = [
  "signin.html",
  "signup.html"
];

// Pages reserved for the administrator.
const adminPages = [
  "admin.html",
  "add-questions.html"
];

// If Firebase is not configured, send visitors
// to the sign-in page unless they are already there.
if (!configured) {
  if (!publicPages.includes(currentPage)) {
    window.location.replace("./signin.html");
  }
} else {

  observeAuth((user) => {

    // 1. Signed-out visitors cannot access protected pages.
    if (!user) {
      if (!publicPages.includes(currentPage)) {
        window.location.replace("./signin.html");
      }
      return;
    }

    // 2. Signed-in users should not remain on
    //    the sign-in or registration pages.
    if (publicPages.includes(currentPage)) {
      window.location.replace(
        isAdmin(user) ? "./admin.html" : "./profile.html"
      );
      return;
    }

    // 3. Only the administrator can access admin pages.
    if (
      adminPages.includes(currentPage) &&
      !isAdmin(user)
    ) {
      window.location.replace("./profile.html");
    }

  });

}
