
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
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ChemVibe Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDoBJMiGxHT0XbO6xTsbp41yLzYdYSwM8o",
  authDomain: "chemvibe.firebaseapp.com",
  projectId: "chemvibe",
  storageBucket: "chemvibe.firebasestorage.app",
  messagingSenderId: "842828658625",
  appId: "1:842828658625:web:c64090fd556804cef1a140",
  measurementId: "G-3JQMDPJ55E"
};

// Initialize Firebase
export const configured = true;

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

// Administrator identification
export function isAdmin(user) {
  const email = user?.email?.trim().toLowerCase() || "";

  return email === "muhumuzatrevormbabazi@gmail.com";
}

// Create student account
export async function createAccount(email, password, displayName = "") {
  const cred = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  if (displayName && cred.user) {
    await updateProfile(cred.user, { displayName });
  }

  return cred;
}

// Sign in
export async function signIn(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

// Sign out
export async function signOutCurrentUser() {
  await signOut(auth);
}

// Monitor authentication state
export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}
// Change the password of the currently signed-in user
export async function changeCurrentPassword(currentPassword, newPassword) {
  const user = auth.currentUser;

  if (!user || !user.email) {
    throw new Error("You must be signed in to change your password.");
  }

  const credential = EmailAuthProvider.credential(
    user.email,
    currentPassword
  );

  // Confirm the user's current password first.
  await reauthenticateWithCredential(user, credential);

  // Save the new password.
  await updatePassword(user, newPassword);
}
