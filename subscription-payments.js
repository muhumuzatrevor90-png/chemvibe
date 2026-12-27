
import {
  collection,
  addDoc,
  doc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  db,
  observeAuth
} from "./firebase.js";

const plans = {
  "Weekly Premium": {
    planKey: "weekly",
    planName: "Weekly Premium",
    amount: 5000,
    durationDays: 7,
    durationMonths: 0
  },

  "Monthly Premium": {
    planKey: "monthly",
    planName: "Monthly Premium",
    amount: 20000,
    durationDays: 30,
    durationMonths: 0
  },

  "Semester Premium": {
    planKey: "semester",
    planName: "Semester Premium",
    amount: 90000,
    durationDays: 0,
    durationMonths: 6
  }
};

const byId = id => document.getElementById(id);

function getCurrentUser() {
  return new Promise((resolve, reject) => {
    let unsubscribe = null;

    unsubscribe = observeAuth(user => {
      if (unsubscribe) unsubscribe();
      resolve(user);
    });

    setTimeout(() => {
      if (unsubscribe) unsubscribe();
      reject(new Error("Unable to verify your sign-in status. Please try again."));
    }, 15000);
  });
}

function showStatus(message, type = "pending") {
  const status = byId("payment-status");

  status.style.display = "block";
  status.textContent = message;

  if (type === "success") {
    status.style.background = "#e8f8ef";
    status.style.color = "#176b3a";
  } else if (type === "error") {
    status.style.background = "#fff0f0";
    status.style.color = "#a12626";
  } else {
    status.style.background = "#fff7e6";
    status.style.color = "#8a5a00";
  }
}

function normaliseUgandanPhone(phone) {
  return phone.replace(/[\s-]/g, "");
}

function validUgandanPhone(phone) {
  return /^(0(7[0-9]{8}|3[0-9]{8})|\+256(7[0-9]{8}|3[0-9]{8})|256(7[0-9]{8}|3[0-9]{8}))$/.test(phone);
}

async function submitPaymentRequest() {
  const button = byId("submit-payment");

  if (button.disabled) return;

  const reference = byId("transaction-reference").value.trim();
  const phone = normaliseUgandanPhone(
    byId("student-phone").value.trim()
  );

  const selectedPlanName = byId("selected-plan").textContent.trim();
  const plan = plans[selectedPlanName];

  if (!plan) {
    showStatus("Please select a valid subscription plan.", "error");
    return;
  }

  if (!reference || reference.length < 4) {
    showStatus("Please enter a valid MTN transaction reference.", "error");
    return;
  }

  if (!validUgandanPhone(phone)) {
    showStatus(
      "Please enter a valid Ugandan phone number, for example 077XXXXXXXX or +25677XXXXXXXX.",
      "error"
    );
    return;
  }

  button.disabled = true;
  button.textContent = "Submitting...";

  try {
    const user = await getCurrentUser();

    if (!user) {
      throw new Error("Please sign in before submitting your payment reference.");
    }

    if (!user.email) {
      throw new Error("Your account email could not be verified. Please sign in again.");
    }

    let studentName = user.displayName || "ChemVibe Student";

    const profileRef = doc(db, "users", user.uid);
    const profileSnapshot = await getDoc(profileRef);

    if (profileSnapshot.exists()) {
      const profile = profileSnapshot.data();

      if (profile.name) {
        studentName = profile.name;
      }
    }

    const paymentRequest = {
      studentUid: user.uid,
      studentName,
      studentEmail: user.email,

      planKey: plan.planKey,
      planName: plan.planName,
      amount: plan.amount,
      durationDays: plan.durationDays,
      durationMonths: plan.durationMonths,

      paymentMethod: "MTN_MOBILE_MONEY",
      transactionReference: reference,
      studentPhone: phone,

      status: "pending",
      submittedAt: serverTimestamp()
    };

    await addDoc(collection(db, "paymentRequests"), paymentRequest);

    byId("transaction-reference").value = "";
    byId("student-phone").value = "";

    showStatus(
      "Your payment reference has been submitted successfully. Your request is now PENDING verification. Premium access will only be activated after the ChemVibe administrator confirms your payment.",
      "success"
    );

    button.textContent = "Reference submitted";

  } catch (error) {
    console.error("Subscription payment submission error:", error);

    showStatus(
      error.message || "Something went wrong. Please try again.",
      "error"
    );

    button.disabled = false;
    button.textContent = "Submit reference";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const button = byId("submit-payment");

  if (!button) return;

  button.addEventListener("click", submitPaymentRequest);
});
