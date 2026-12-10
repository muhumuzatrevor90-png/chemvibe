
import {
  collection,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  db,
  observeAuth
} from "./firebase.js";

// --------------------------------------------------
// CHEMVIBE STUDENT QUIZ HISTORY
// Reads only the signed-in student's quiz attempts.
// --------------------------------------------------

const $ = (id) => document.getElementById(id);

const historyList = $("quiz-history-list");
const totalElement = $("quiz-history-total");
const averageElement = $("quiz-history-average");
const bestElement = $("quiz-history-best");
const statusElement = $("quiz-history-status");

function showMessage(message) {
  if (!historyList) return;

  historyList.innerHTML = "";

  const empty = document.createElement("div");
  empty.className = "quiz-history-empty";
  empty.textContent = message;

  historyList.appendChild(empty);
}

function getAttemptDate(timestamp) {
  if (!timestamp) return null;

  if (typeof timestamp.toDate === "function") {
    return timestamp.toDate();
  }

  if (timestamp instanceof Date) {
    return timestamp;
  }

  return null;
}

function formatDate(timestamp) {
  const date = getAttemptDate(timestamp);

  if (!date) return "Date unavailable";

  return date.toLocaleString("en-UG", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatDuration(seconds) {
  const value = Number(seconds);

  if (!Number.isFinite(value) || value < 0) {
    return "Not recorded";
  }

  const minutes = Math.floor(value / 60);
  const remainingSeconds = value % 60;

  if (minutes === 0) {
    return `${remainingSeconds} seconds`;
  }

  return `${minutes} min ${remainingSeconds} sec`;
}

function renderSummary(attempts) {
  if (totalElement) {
    totalElement.textContent = attempts.length;
  }

  if (attempts.length === 0) {
    if (averageElement) averageElement.textContent = "—";
    if (bestElement) bestElement.textContent = "—";
    return;
  }

  const scores = attempts
    .map(attempt => Number(attempt.scorePercent))
    .filter(score => Number.isFinite(score));

  if (scores.length === 0) {
    if (averageElement) averageElement.textContent = "—";
    if (bestElement) bestElement.textContent = "—";
    return;
  }

  const average = Math.round(
    scores.reduce((sum, score) => sum + score, 0) / scores.length
  );

  const best = Math.max(...scores);

  if (averageElement) {
    averageElement.textContent = `${average}%`;
  }

  if (bestElement) {
    bestElement.textContent = `${best}%`;
  }
}

function createHistoryCard(attempt) {
  const card = document.createElement("article");
  card.className = "quiz-history-card";

  const top = document.createElement("div");
  top.className = "quiz-history-top";

  const information = document.createElement("div");

  const heading = document.createElement("h3");

  const topic = attempt.topic || "All topics";

  heading.textContent =
    `${topic.charAt(0).toUpperCase()}${topic.slice(1)} Quiz`;

  const date = document.createElement("p");
  date.className = "quiz-history-date";
  date.textContent = formatDate(attempt.completedAt);

  information.append(heading, date);

  const score = document.createElement("div");
  score.className = "quiz-history-score";

  const percentage = Number(attempt.scorePercent);

  score.textContent = Number.isFinite(percentage)
    ? `${percentage}%`
    : "—";

  top.append(information, score);

  const details = document.createElement("div");
  details.className = "quiz-history-details";

  const correct = document.createElement("span");

  correct.textContent =
    `Correct answers: ${Number(attempt.correctAnswers) || 0} / ${Number(attempt.totalQuestions) || 0}`;

  const year = document.createElement("span");

  year.textContent =
    `Academic year: ${attempt.year === "all" ? "All years" : `Year ${attempt.year || "N/A"}`}`;

  const curriculum = document.createElement("span");

  curriculum.textContent =
    `Curriculum: ${attempt.curriculum || "N/A"}`;

  const difficulty = document.createElement("span");

  difficulty.textContent =
    `Difficulty: ${attempt.difficulty || "All levels"}`;

  const duration = document.createElement("span");

  duration.textContent =
    `Time taken: ${formatDuration(attempt.durationSeconds)}`;

  details.append(
    correct,
    year,
    curriculum,
    difficulty,
    duration
  );

  card.append(top, details);

  return card;
}

function renderHistory(attempts) {
  if (!historyList) return;

  historyList.innerHTML = "";

  if (attempts.length === 0) {
    showMessage(
      "You haven't completed a quiz yet. Start practising chemistry to build your learning history."
    );

    return;
  }

  attempts.forEach(attempt => {
    historyList.appendChild(
      createHistoryCard(attempt)
    );
  });
}

async function loadQuizHistory(user) {
  if (!user || !db) return;

  if (statusElement) {
    statusElement.textContent = "Loading your quiz history...";
  }

  showMessage("Loading your quiz history...");

  try {
    // Only retrieve attempts belonging to this signed-in student.
    const attemptsQuery = query(
      collection(db, "quizAttempts"),
      where("studentUid", "==", user.uid)
    );

    const snapshot = await getDocs(attemptsQuery);

    const attempts = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    // Sort newest first without requiring a composite Firestore index.
    attempts.sort((a, b) => {
      const dateA = getAttemptDate(a.completedAt)?.getTime() || 0;
      const dateB = getAttemptDate(b.completedAt)?.getTime() || 0;

      return dateB - dateA;
    });

    renderSummary(attempts);
    renderHistory(attempts);

    if (statusElement) {
      statusElement.textContent =
        `${attempts.length} quiz attempt${attempts.length === 1 ? "" : "s"} found.`;
    }

  } catch (error) {
    console.error("Quiz history error:", error);

    showMessage(
      "We couldn't load your quiz history. Please refresh the page and try again."
    );

    if (statusElement) {
      statusElement.textContent =
        "Check your internet connection and Firestore permissions.";
    }
  }
}

// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

observeAuth(user => {
  if (!user) {
    if (totalElement) totalElement.textContent = "—";
    if (averageElement) averageElement.textContent = "—";
    if (bestElement) bestElement.textContent = "—";

    showMessage("Sign in to view your personal quiz history.");

    if (statusElement) {
      statusElement.textContent = "";
    }

    return;
  }

  loadQuizHistory(user);
});
