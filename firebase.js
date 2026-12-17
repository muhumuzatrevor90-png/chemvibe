
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";


/* =========================================
   CHEMVIBE FIREBASE CONFIGURATION
========================================= */

const firebaseConfig = {
  apiKey: "AIzaSyDoBJMiGxHT0XbO6xTsbp41yLzYdYSwM8o",
  authDomain: "chemvibe.firebaseapp.com",
  projectId: "chemvibe",
  storageBucket: "chemvibe.firebasestorage.app",
  messagingSenderId: "842828658625",
  appId: "1:842828658625:web:c64090fd556804cef1a140",
  measurementId: "G-3JQMDPJ55E"
};


/* =========================================
   INITIALIZE FIREBASE
========================================= */

export const configured = true;

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);


/* =========================================
   ADMINISTRATOR IDENTIFICATION
========================================= */

export function isAdmin(user) {
  const email = user?.email?.trim().toLowerCase() || "";

  return email === "muhumuzatrevormbabazi@gmail.com";
}


/* =========================================
   CREATE STUDENT ACCOUNT
========================================= */

export async function createAccount(email, password, displayName = "") {
  const cred = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  if (displayName && cred.user) {
    await updateProfile(cred.user, {
      displayName
    });
  }

  return cred;
}


/* =========================================
   SIGN IN
========================================= */

export async function signIn(email, password) {
  return signInWithEmailAndPassword(
    auth,
    email,
    password
  );
}


/* =========================================
   SIGN OUT
========================================= */

export async function signOutCurrentUser() {
  await signOut(auth);
}


/* =========================================
   MONITOR AUTHENTICATION
========================================= */

export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}


/* =========================================
   CHANGE CURRENT USER PASSWORD
========================================= */

export async function changeCurrentPassword(
  currentPassword,
  newPassword
) {
  const user = auth.currentUser;

  if (!user || !user.email) {
    throw new Error(
      "You must be signed in to change your password."
    );
  }

  if (!currentPassword || !newPassword) {
    throw new Error(
      "Please enter both your current and new passwords."
    );
  }

  if (newPassword.length < 6) {
    throw new Error(
      "Your new password must contain at least 6 characters."
    );
  }

  // Create credentials using the signed-in user's email
  // and the current password supplied in the form.
  const credential = EmailAuthProvider.credential(
    user.email,
    currentPassword
  );

  // Verify the current password.
  await reauthenticateWithCredential(
    user,
    credential
  );

  // Update the password in Firebase Authentication.
  await updatePassword(
    user,
    newPassword
  );

  return true;
}
