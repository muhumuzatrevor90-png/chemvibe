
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

import {
  createWorker
} from "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js";

const byId = (id) => document.getElementById(id);

const PAYMENT_CONFIG = {
  method: "mtn_mobile_money",
  provider: "mtn",
  currency: "UGX",
  recipientName: "Ruth Mbabazi",
  recipientNumber: "0775096290",
  maximumScreenshotSize: 5 * 1024 * 1024
};

const plans = {
  weekly: {
    name: "Weekly Premium",
    amount: 7000,
    durationDays: 7,
    durationMonths: 0
  },
  monthly: {
    name: "Monthly Premium",
    amount: 25000,
    durationDays: 30,
    durationMonths: 0
  },
  semester: {
    name: "Semester Premium",
    amount: 120000,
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

function setSubmitButtonLoading(loading, label = "") {
  const button = byId("submit-payment");
  if (!button) return;

  button.disabled = loading;
  button.textContent = loading
    ? label || "Processing payment..."
    : "Submit payment details";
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
  let profileUsername = "";

  const profileSnap = await getDoc(doc(db, "users", user.uid));

  if (profileSnap.exists()) {
    const profile = profileSnap.data();

    studentName = profile.name || studentName;
    studentEmail = profile.email || studentEmail;

    profileUsername =
      profile.username ||
      profile.userName ||
      profile.chemvibeUsername ||
      "";
  }

  return {
    studentName,
    studentEmail,
    profileUsername
  };
}

function normalizeDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function normalizeReference(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function checkPaymentScreenshot(ocrText, reference, amount) {
  const text = String(ocrText || "").toLowerCase();

  const digits = normalizeDigits(text);

  const recipientNameFound =
    /ruth[\s\S]{0,20}mbabazi/i.test(text);

  const recipientNumber = normalizeDigits(
    PAYMENT_CONFIG.recipientNumber
  );

  const internationalNumber = "256" + recipientNumber.slice(1);

  const recipientNumberFound =
    digits.includes(recipientNumber) ||
    digits.includes(internationalNumber);

  // Match the amount as a separate numeric value rather than
  // accepting an arbitrary occurrence inside a longer number.
  const amountText = String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  const amountPattern = new RegExp(
    `(?:^|[^0-9])${amountText.replace(/,/g, "[,\\s.]?")}(?:$|[^0-9])`
  );

  const amountFound = amountPattern.test(text);

  const submittedReference = normalizeReference(reference);

  const referenceFound =
    submittedReference.length > 0 &&
    normalizeReference(text).includes(submittedReference);

  const successWordingFound =
    /\bsuccessful\b|\bsuccess\b|\bcompleted\b|\bsent\b|\btransferred\b|\btransaction\s+complete\b|\byou\s+have\s+sent\b/i
      .test(text);

  const checks = {
    recipientNameFound,
    recipientNumberFound,
    amountFound,
    referenceFound,
    successWordingFound
  };

  const passed = Object.values(checks).every(Boolean);

  return {
    checks,
    result: passed
      ? "ocr_checks_passed"
      : "manual_review_required"
  };
}

async function readPaymentScreenshot(file) {
  let worker;

  try {
    showStatus(
      "Preparing screenshot recognition...",
      "info"
    );

    worker = await createWorker("eng");

    const result = await worker.recognize(file);

    return String(result?.data?.text || "").trim();

  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}

function validateForm() {
  const username =
    byId("student-username")?.value.trim() || "";

  const reference =
    byId("transaction-reference")?.value.trim() || "";

  const phone =
    byId("student-phone")?.value.trim() || "";

  const proof =
    byId("payment-proof")?.files?.[0];

  const overlay = byId("payment-overlay");

  const planKey =
    overlay?.dataset.selectedPlan || "";

  const plan = plans[planKey];

  if (!plan) {
    throw new Error(
      "Please select a valid subscription plan."
    );
  }

  if (!/^[a-zA-Z0-9._-]{2,60}$/.test(username)) {
    throw new Error(
      "Enter your ChemVibe username using letters, numbers, dots, underscores or hyphens."
    );
  }

  if (reference.length < 5 || reference.length > 80) {
    throw new Error(
      "Enter a valid transaction reference."
    );
  }

  if (!/^[0-9+\s()-]{9,15}$/.test(phone)) {
    throw new Error(
      "Enter a valid phone number used to make the payment."
    );
  }

  if (!proof) {
    throw new Error(
      "Please select your payment confirmation screenshot."
    );
  }

  if (!["image/jpeg", "image/png", "image/webp"].includes(proof.type)) {
    throw new Error(
      "Please upload a JPG, PNG or WebP screenshot."
    );
  }

  if (proof.size > PAYMENT_CONFIG.maximumScreenshotSize) {
    throw new Error(
      "Your screenshot must not exceed 5 MB."
    );
  }

  return {
    username,
    reference,
    phone,
    proof,
    planKey,
    plan
  };
}

async function submitPaymentRequest() {
  if (submitting) return;

  if (!configured || !db) {
    showStatus(
      "ChemVibe payment services are unavailable. Please try again later.",
      "error"
    );
    return;
  }

  let form;

  try {
    form = validateForm();
  } catch (error) {
    showStatus(error.message, "error");
    return;
  }

  submitting = true;
  setSubmitButtonLoading(true, "Checking screenshot...");

  try {
    const user = currentUser || await getAuthenticatedUser();

    if (!user) {
      throw new Error(
        "Please sign in to your ChemVibe account before submitting payment."
      );
    }

    const {
      studentName,
      studentEmail,
      profileUsername
    } = await getStudentDetails(user);

    // If the profile already has a username, check that the
    // submitted username matches it.
    if (
      profileUsername &&
      profileUsername.toLowerCase() !== form.username.toLowerCase()
    ) {
      throw new Error(
        "The username you entered does not match the username on your ChemVibe account. Please correct it."
      );
    }

    showStatus(
      "Reading your payment screenshot. This may take a moment...",
      "info"
    );

    const ocrText = await readPaymentScreenshot(form.proof);

    if (!ocrText || ocrText.length < 10) {
      throw new Error(
        "We could not read enough text from your screenshot. Please upload a clearer, original payment confirmation."
      );
    }

    const ocrResult = checkPaymentScreenshot(
      ocrText,
      form.reference,
      form.plan.amount
    );

    setSubmitButtonLoading(
      true,
      "Submitting payment request..."
    );

    const paymentRequest = {
      studentUid: user.uid,
      studentName,
      studentEmail,
      studentUsername: form.username,

      planKey: form.planKey,
      planName: form.plan.name,
      amount: form.plan.amount,
      currency: PAYMENT_CONFIG.currency,
      durationDays: form.plan.durationDays,
      durationMonths: form.plan.durationMonths,

      paymentMethod: PAYMENT_CONFIG.method,
      paymentProvider: PAYMENT_CONFIG.provider,
      recipientName: PAYMENT_CONFIG.recipientName,
      recipientNumber: PAYMENT_CONFIG.recipientNumber,

      transactionReference: form.reference,
      studentPhone: form.phone,

      ocrText: ocrText.slice(0, 8000),
      ocrChecks: ocrResult.checks,
      ocrResult: ocrResult.result,

      status: "pending",
      verificationStatus: "awaiting_admin_review",

      submittedAt: serverTimestamp()
    };

    const requestRef = await addDoc(
      collection(db, "paymentRequests"),
      paymentRequest
    );

    showStatus(
      ocrResult.result === "ocr_checks_passed"
        ? "Your screenshot passed the initial text checks. Your payment request has been submitted and is awaiting administrator verification. Premium access has NOT yet been activated."
        : "Your payment request has been submitted. Some screenshot details could not be confirmed automatically, so an administrator must review it. Premium access has NOT yet been activated.",
      "success"
    );

    const button = byId("submit-payment");

    if (button) {
      button.disabled = true;
      button.textContent = "Payment request submitted";
    }

    console.log(
      "ChemVibe payment request submitted:",
      requestRef.id
    );

  } catch (error) {
    console.error("Payment submission error:", error);

    showStatus(
      error.code === "permission-denied"
        ? "Firebase rejected this request. Check that your published Firestore rules accept the payment fields being submitted."
        : error.message || "Payment submission failed. Please try again.",
      "error"
    );

    setSubmitButtonLoading(false);

  } finally {
    submitting = false;
  }
}

async function initSubscriptionPayments() {
  const submitButton = byId("submit-payment");

  if (!submitButton) return;

  currentUser = await getAuthenticatedUser();

  submitButton.addEventListener("click", (event) => {
    event.preventDefault();
    submitPaymentRequest();
  });
}

initSubscriptionPayments();
