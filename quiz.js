
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  db,
  observeAuth
} from "./firebase.js";

// =====================================
// CHEMVIBE QUIZ SYSTEM
// =====================================

const byId = (id) => document.getElementById(id);

let currentUser = null;
let questions = [];
let currentQuestionIndex = 0;
let selectedAnswers = [];
let timerInterval = null;
let remainingSeconds = 0;
let quizStartedAt = null;
let quizSubmitting = false;

// =====================================
// AUTHENTICATION
// =====================================

observeAuth((user) => {
  currentUser = user;

  const startButton = byId("start-quiz");
  const status = byId("quiz-setup-status");

  if (!user) {
    startButton.disabled = true;
    status.textContent =
      "Please sign in to your ChemVibe account before starting a quiz.";
    status.className = "quiz-status error";
  } else {
    startButton.disabled = false;
    status.textContent =
      `Welcome${user.displayName ? ", " + user.displayName : ""}! You can start practising.`;
    status.className = "quiz-status success";
  }
});

// =====================================
// HELPER FUNCTIONS
// =====================================

function shuffleArray(items) {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] =
      [shuffled[j], shuffled[i]];
  }

  return shuffled;
}

function showStatus(message, type = "") {
  const status = byId("quiz-setup-status");

  status.textContent = message;
  status.className = `quiz-status ${type}`;
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

// =====================================
// LOAD QUESTIONS FROM FIRESTORE
// =====================================

async function loadQuestions() {
  const snapshot = await getDocs(
    collection(db, "quizQuestions")
  );

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data()
  }));
}

// =====================================
// FILTER QUESTIONS
// =====================================

function filterQuestions(allQuestions) {
  const year = byId("quiz-year").value;
  const curriculum = byId("quiz-curriculum").value;
  const topic = byId("quiz-topic").value;
  const difficulty = byId("quiz-difficulty").value;

  return allQuestions.filter((question) => {

    if (question.active === false) {
      return false;
    }

    if (
      !question.question ||
      !Array.isArray(question.options) ||
      question.options.length < 2 ||
      !Number.isInteger(question.correctAnswer) ||
      question.correctAnswer < 0 ||
      question.correctAnswer >= question.options.length
    ) {
      return false;
    }

    if (
      year !== "all" &&
      String(question.year) !== year
    ) {
      return false;
    }

    if (
      curriculum !== "both" &&
      question.curriculum !== "both" &&
      question.curriculum !== curriculum
    ) {
      return false;
    }

    if (
      topic !== "all" &&
      question.topic !== topic
    ) {
      return false;
    }

    if (
      difficulty !== "all" &&
      question.difficulty !== difficulty
    ) {
      return false;
    }

    return true;
  });
}

// =====================================
// PREPARE QUESTION ANSWER OPTIONS
// =====================================

function prepareQuestion(question) {
  const originalOptions = question.options.map(
    (option, index) => ({
      text: String(option),
      originalIndex: index
    })
  );

  const shouldShuffle =
    byId("quiz-shuffle").checked;

  const options = shouldShuffle
    ? shuffleArray(originalOptions)
    : originalOptions;

  return {
    ...question,
    preparedOptions: options,
    preparedCorrectAnswer: options.findIndex(
      (option) =>
        option.originalIndex === question.correctAnswer
    )
  };
}

// =====================================
// START QUIZ
// =====================================

async function startQuiz() {
  if (!currentUser) {
    showStatus(
      "Please sign in before starting a quiz.",
      "error"
    );
    return;
  }

  const startButton = byId("start-quiz");

  startButton.disabled = true;
  startButton.textContent = "Loading questions...";

  showStatus("Loading your chemistry questions...");

  try {
    const allQuestions = await loadQuestions();

    const matchingQuestions = filterQuestions(allQuestions);

    const requestedCount = Number(
      byId("quiz-count").value
    );

    if (matchingQuestions.length === 0) {
      showStatus(
        "No questions are currently available for your selected options. Please try another topic or year.",
        "error"
      );
      return;
    }

    const shuffledQuestions = shuffleArray(
      matchingQuestions
    ).slice(0, requestedCount);

    questions = shuffledQuestions.map(
      prepareQuestion
    );

    selectedAnswers = Array(questions.length).fill(null);

    currentQuestionIndex = 0;
    quizStartedAt = Date.now();
    quizSubmitting = false;

    const durationMinutes = Number(
      byId("quiz-duration").value
    );

    remainingSeconds = durationMinutes * 60;

    byId("quiz-setup").style.display = "none";
    byId("quiz-results").style.display = "none";
    byId("quiz-session").style.display = "block";

    renderQuestion();

    if (durationMinutes > 0) {
      startTimer();
    } else {
      byId("quiz-timer").textContent =
        "No time limit";
    }

  } catch (error) {
    console.error("Quiz loading error:", error);

    showStatus(
      "Unable to load questions. Please check your connection and Firebase settings.",
      "error"
    );

  } finally {
    startButton.disabled = !currentUser;
    startButton.textContent = "Start Practice Quiz";
  }
}

// =====================================
// DISPLAY CURRENT QUESTION
// =====================================

function renderQuestion() {
  const question = questions[currentQuestionIndex];

  if (!question) return;

  byId("quiz-question-counter").textContent =
    `Question ${currentQuestionIndex + 1} of ${questions.length}`;

  byId("quiz-question-text").textContent =
    question.question;

  const progress =
    ((currentQuestionIndex + 1) / questions.length) * 100;

  byId("quiz-progress").style.width =
    `${progress}%`;

  const optionsContainer = byId("quiz-options");

  optionsContainer.replaceChildren();

  question.preparedOptions.forEach((option, index) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "quiz-option";

    button.textContent =
      `${String.fromCharCode(65 + index)}. ${option.text}`;

    button.setAttribute(
      "aria-pressed",
      selectedAnswers[currentQuestionIndex] === index
        ? "true"
        : "false"
    );

    if (selectedAnswers[currentQuestionIndex] === index) {
      button.style.borderColor = "#078d9c";
      button.style.background = "#eaf7f8";
    }

    button.addEventListener("click", () => {
      selectedAnswers[currentQuestionIndex] = index;
      renderQuestion();
    });

    optionsContainer.appendChild(button);
  });

  byId("quiz-question-status").textContent =
    selectedAnswers[currentQuestionIndex] === null
      ? "Choose one answer."
      : "Your answer has been selected.";

  byId("previous-question").disabled =
    currentQuestionIndex === 0;

  byId("next-question").style.display =
    currentQuestionIndex === questions.length - 1
      ? "none"
      : "inline-flex";

  byId("submit-quiz").textContent =
    currentQuestionIndex === questions.length - 1
      ? "Finish Quiz"
      : "Submit Quiz";
}

// =====================================
// NAVIGATION
// =====================================

byId("previous-question").addEventListener("click", () => {
  if (currentQuestionIndex > 0) {
    currentQuestionIndex--;
    renderQuestion();
  }
});

byId("next-question").addEventListener("click", () => {
  if (currentQuestionIndex < questions.length - 1) {
    currentQuestionIndex++;
    renderQuestion();
  }
});

// =====================================
// COUNTDOWN TIMER
// =====================================

function startTimer() {
  stopTimer();

  byId("quiz-timer").textContent =
    formatTime(remainingSeconds);

  timerInterval = setInterval(() => {
    remainingSeconds--;

    byId("quiz-timer").textContent =
      formatTime(remainingSeconds);

    if (remainingSeconds <= 0) {
      stopTimer();

      byId("quiz-timer").textContent =
        "Time is up!";

      submitQuiz();
    }
  }, 1000);
}

// =====================================
// MARK ANSWERS
// =====================================

function calculateScore() {
  let correct = 0;

  questions.forEach((question, index) => {
    if (
      selectedAnswers[index] ===
      question.preparedCorrectAnswer
    ) {
      correct++;
    }
  });

  return {
    correct,
    total: questions.length,
    percentage: Math.round(
      (correct / questions.length) * 100
    )
  };
}

// =====================================
// SUBMIT AND SAVE QUIZ
// =====================================

async function submitQuiz() {
  if (quizSubmitting || questions.length === 0) {
    return;
  }

  quizSubmitting = true;
  stopTimer();

  const submitButton = byId("submit-quiz");
  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";

  const result = calculateScore();

  const elapsedSeconds = Math.max(
    0,
    Math.floor((Date.now() - quizStartedAt) / 1000)
  );

  const attempt = {
    studentUid: currentUser.uid,
    studentName: currentUser.displayName || "Student",
    studentEmail: currentUser.email || "",

    year: byId("quiz-year").value,
    curriculum: byId("quiz-curriculum").value,
    topic: byId("quiz-topic").value,
    difficulty: byId("quiz-difficulty").value,

    totalQuestions: result.total,
    correctAnswers: result.correct,
    scorePercent: result.percentage,

    durationSeconds: elapsedSeconds,

    answers: questions.map((question, index) => ({
      questionId: question.id,
      selectedAnswer: selectedAnswers[index] === null
        ? null
        : question.preparedOptions[
            selectedAnswers[index]
          ].text,
      correctAnswer:
        question.preparedOptions[
          question.preparedCorrectAnswer
        ].text
    })),

    completedAt: serverTimestamp()
  };

  let saved = false;

  try {
    await addDoc(
      collection(db, "quizAttempts"),
      attempt
    );

    saved = true;

  } catch (error) {
    console.error("Saving quiz attempt failed:", error);
  }

  displayResults(result, saved);
}

// =====================================
// DISPLAY RESULTS AND EXPLANATIONS
// =====================================

function displayResults(result, saved) {
  byId("quiz-session").style.display = "none";
  byId("quiz-results").style.display = "block";

  byId("quiz-score").textContent =
    `${result.percentage}%`;

  byId("quiz-result-summary").textContent =
    `You answered ${result.correct} correctly out of ${result.total} questions.`;

  const review = byId("quiz-review");
  review.replaceChildren();

  questions.forEach((question, index) => {
    const section = document.createElement("div");

    section.style.borderTop = "1px solid #e5edf5";
    section.style.padding = "18px 0";

    const title = document.createElement("h3");
    title.textContent =
      `Question ${index + 1}: ${question.question}`;

    const chosen = document.createElement("p");

    chosen.textContent =
      selectedAnswers[index] === null
        ? "Your answer: Not answered"
        : `Your answer: ${question.preparedOptions[selectedAnswers[index]].text}`;

    const correct = document.createElement("p");

    correct.textContent =
      `Correct answer: ${question.preparedOptions[question.preparedCorrectAnswer].text}`;

    const explanation = document.createElement("p");

    explanation.textContent =
      question.explanation ||
      "No explanation has been added for this question yet.";

    const status = document.createElement("p");

    status.textContent =
      selectedAnswers[index] === question.preparedCorrectAnswer
        ? "Correct"
        : "Incorrect";

    status.style.fontWeight = "700";

    status.style.color =
      selectedAnswers[index] === question.preparedCorrectAnswer
        ? "#16834b"
        : "#c0392b";

    section.append(
      title,
      chosen,
      correct,
      explanation,
      status
    );

    review.appendChild(section);
  });

  const saveMessage = document.createElement("p");

  saveMessage.className =
    saved ? "quiz-status success" : "quiz-status error";

  saveMessage.textContent = saved
    ? "Your practice attempt has been saved."
    : "Your result is displayed, but we could not save it. Please check your connection and try again.";

  review.appendChild(saveMessage);

  quizSubmitting = false;
  byId("submit-quiz").disabled = false;
}

// =====================================
// BUTTON EVENTS
// =====================================

byId("start-quiz").addEventListener(
  "click",
  startQuiz
);

byId("submit-quiz").addEventListener(
  "click",
  submitQuiz
);

byId("try-again").addEventListener("click", () => {
  stopTimer();

  questions = [];
  selectedAnswers = [];
  currentQuestionIndex = 0;
  quizSubmitting = false;

  byId("quiz-results").style.display = "none";
  byId("quiz-session").style.display = "none";
  byId("quiz-setup").style.display = "block";

  showStatus("Choose your options to start another quiz.");
});
