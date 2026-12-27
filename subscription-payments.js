
import {
  collection,
  addDoc,
  doc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  configured,
  db,
  observeAuth
} from "./firebase.js";


const byId = (id) => document.getElementById(id);

const plans = {
  weekly: {
    name: "Weekly Premium",
    amount: 5000,
    durationDays: 7,
    durationMonths: 0
  },

  monthly: {
    name: "Monthly Premium",
    amount: 20000,
    durationDays: 30,
    durationMonths: 0
  },

  semester: {
    name: "Semester Premium",
    amount: 90000,
    durationDays: 0,
    durationMonths: 6
  }
};


let currentUser = null;
let submitting = false;


function showStatus(message, type = "info") {
  const status = byId("payment-status");

  if (!status) return;

  status.textContent = message;
  status.style.display = "block";

  status.style.color =
    type === "success" ? "#087a45" :
    type === "error" ? "#c62828" :
    "#174b68";
}


function setSubmitButtonLoading(loading) {
  const button = byId("submit-payment");

  if (!button) return;

  button.disabled = loading;

  button.textContent = loading
    ? "Submitting payment reference..."
    : "Submit payment reference";
}


function getAuthenticatedUser() {
  return new Promise((resolve) => {

    const unsubscribe = observeAuth((user) => {
      unsubscribe();
      resolve(user);
    });

  });
}


async function getStudentDetails(user) {

  let studentName =
    user.displayName ||
    user.email?.split("@")[0] ||
    "ChemVibe Student";

  let studentEmail = user.email || "";

  try {

    const profileRef = doc(db, "users", user.uid);
    const profileSnap = await getDoc(profileRef);

    if (profileSnap.exists()) {

      const profile = profileSnap.data();

      studentName =
        profile.name ||
        studentName;

      studentEmail =
        profile.email ||
        studentEmail;

    }

  } catch (error) {

    console.warn("Could not load student profile:", error);

  }

  return {
    studentName,
    studentEmail
  };
}


async function submitPaymentReference() {

  if (submitting) return;

  if (!configured || !db) {
    showStatus(
      "ChemVibe payment services are currently unavailable. Please try again later.",
      "error"
    );
    return;
  }

  const reference = byId("transaction-reference")?.value.trim() || "";
  const phone = byId("student-phone")?.value.trim() || "";

  const overlay = byId("payment-overlay");

  const planKey = overlay?.dataset.selectedPlan || "";

  const plan = plans[planKey];


  if (!plan) {
    showStatus(
      "Please select a valid subscription plan before submitting.",
      "error"
    );
    return;
  }

  if (reference.length < 3 || reference.length > 80) {
    showStatus(
      "Enter a valid MTN transaction reference.",
      "error"
    );
    return;
  }

  if (!/^[0-9+ ]{9,15}$/.test(phone)) {
    showStatus(
      "Enter a valid phone number used for the payment.",
      "error"
    );
    return;
  }


  submitting = true;
  setSubmitButtonLoading(true);

  try {

    const user = currentUser || await getAuthenticatedUser();

    if (!user) {
      throw new Error(
        "Please sign in to your ChemVibe account before submitting your payment reference."
      );
    }

    const {
      studentName,
      studentEmail
    } = await getStudentDetails(user);


    const paymentRequest = {

      studentUid: user.uid,

      studentName,
      studentEmail,

      planKey,
      planName: plan.name,

      amount: plan.amount,

      durationDays: plan.durationDays,
      durationMonths: plan.durationMonths,

      paymentMethod: "MTN_MOBILE_MONEY",

      transactionReference: reference,
      studentPhone: phone,

      status: "pending",

      submittedAt: serverTimestamp()

    };


    // Save the request for administrator verification.
    const requestRef = await addDoc(
      collection(db, "paymentRequests"),
      paymentRequest
    );


    showStatus(
      "Your payment reference has been successfully submitted to ChemVibe. Your request is now PENDING verification. The administrator will verify the MTN transaction before activating your Premium subscription. Keep your transaction confirmation message.",
      "success"
    );


    // Prevent accidental repeat submission.
    const submitButton = byId("submit-payment");

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Reference submitted";
    }

    console.log(
      "ChemVibe payment request submitted:",
      requestRef.id
    );


  } catch (error) {

    console.error("Payment submission error:", error);

    showStatus(
      error.code === "permission-denied"
        ? "Firebase rejected this payment request. Check that your Firestore security rules allow valid student payment submissions."
        : error.message || "Payment submission failed. Please try again.",
      "error"
    );

    submitting = false;
    setSubmitButtonLoading(false);

    return;

  }

  submitting = false;

}


// INITIALISE PAYMENT PAGE

async function initSubscriptionPayments() {

  const submitButton = byId("submit-payment");

  if (!submitButton) return;

  currentUser = await getAuthenticatedUser();

  submitButton.addEventListener("click", (event) => {

    event.preventDefault();

    submitPaymentReference();

  });

}


initSubscriptionPayments();
