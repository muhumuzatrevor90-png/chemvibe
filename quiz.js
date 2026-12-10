
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db, observeAuth } from "./firebase.js";

// --------------------------------------------------
// CHEMVIBE QUIZ ENGINE
// Question bank: quizQuestions
// Results collection: quizAttempts
// --------------------------------------------------

const $ = (id) => document.getElementById(id);

const setup = $("quiz-setup");
const session = $("quiz-session");
const results = $("quiz-results");

const startButton = $("start-quiz");
const previousButton = $("previous-question");
const nextButton = $("next-question");
const submitButton = $("submit-quiz");
const tryAgainButton = $("try-again");

let currentUser = null;
let questionBank = [];
let quizQuestions = [];
let userAnswers = {};
let currentQuestionIndex = 0;
let timerInterval = null;
let remainingSeconds = 0;
let quizStartedAt = null;
let quizFinished = false;

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function showStatus(message, type = "info") {
  const status = $("quiz-setup-status");

  if (!status) return;

  status.textContent = message;
  status.dataset.type = type;
}

function shuffleArray(items) {
  const array = [...items];

  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function normaliseText(value) {
  return String(value || "").trim().toLowerCase();
}

function getSelectedValue(id) {
  return $(id)?.value || "";
}

// --------------------------------------------------
// QUESTION VALIDATION
// --------------------------------------------------

function validQuestion(question) {
  if (!question || typeof question !== "object") {
    return false;
  }

  if (typeof question.question !== "string") {
    return false;
  }

  if (!question.question.trim()) {
    return false;
  }

  if (!Array.isArray(question.options)) {
    return false;
  }

  if (question.options.length < 2) {
    return false;
  }

  if (
    !Number.isInteger(question.correctAnswer) ||
    question.correctAnswer < 0 ||
    question.correctAnswer >= question.options.length
  ) {
    return false;
  }

  if (
    question.options.some(
      option => typeof option !== "string" || !option.trim()
    )
  ) {
    return false;
  }

  if (
    typeof question.explanation !== "string" ||
    !question.explanation.trim()
  ) {
    return false;
  }

  if (![1, 2, 3, 4].includes(Number(question.year))) {
    return false;
  }

  if (
    !["both", "uganda", "international"].includes(
      normaliseText(question.curriculum)
    )
  ) {
    return false;
  }

  if (
    ![
      "general",
      "physical",
      "organic",
      "inorganic",
      "analytical",
      "instrumental",
      "biochemistry",
      "environmental",
      "research"
    ].includes(normaliseText(question.topic))
  ) {
    return false;
  }

  if (
    !["easy", "medium", "hard"].includes(
      normaliseText(question.difficulty)
    )
  ) {
    return false;
  }

  return question.active === true;
}

// --------------------------------------------------
// LOAD QUESTION BANK FROM FIRESTORE
// --------------------------------------------------

async function loadQuestionBank() {
  showStatus("Loading chemistry questions...", "info");

  try {
    // IMPORTANT:
    // Questions are loaded from quizQuestions.
    // Do not change this to tasks.

    const snapshot = await getDocs(
      collection(db, "quizQuestions")
    );

    questionBank = snapshot.docs
      .map(document => ({
        id: document.id,
        ...document.data()
      }))
      .filter(validQuestion);

    if (questionBank.length === 0) {
      showStatus(
        "No active questions were found. Please ask the administrator to add questions.",
        "error"
      );

      return false;
    }

    showStatus(
      `${questionBank.length} chemistry questions are available. Choose your quiz settings.`,
      "success"
    );

    return true;

  } catch (error) {
    console.error("Question bank error:", error);

    showStatus(
      "Unable to load questions. Check your internet connection and Firestore rules.",
      "error"
    );

    return false;
  }
}

// --------------------------------------------------
// FILTER QUESTIONS
// --------------------------------------------------

function filterQuestions() {
  const year = getSelectedValue("quiz-year");
  const curriculum = getSelectedValue("quiz-curriculum");
  const topic = getSelectedValue("quiz-topic");
  const difficulty = getSelectedValue("quiz-difficulty");

  return questionBank.filter(question => {

    const matchesYear =
      year === "all" ||
      String(question.year) === year;

    const matchesCurriculum =
      curriculum === "both" ||
      normaliseText(question.curriculum) === "both" ||
      normaliseText(question.curriculum) === curriculum;

    const matchesTopic =
      topic === "all" ||
      normaliseText(question.topic) === topic;

    const matchesDifficulty =
      difficulty === "all" ||
      normaliseText(question.difficulty) === difficulty;

    return (
      matchesYear &&
      matchesCurriculum &&
      matchesTopic &&
      matchesDifficulty
    );
  });
}

// --------------------------------------------------
// PREPARE QUESTIONS AND SHUFFLE OPTIONS
// --------------------------------------------------

function prepareQuestion(question) {
  const options = question.options.map((option, index) => ({
    text: option,
    originalIndex: index
  }));

  const shuffledOptions = $("quiz-shuffle")?.checked
    ? shuffleArray(options)
    : options;

  return {
    ...question,
    preparedOptions: shuffledOptions,
    correctOption: question.correctAnswer
  };
}

// --------------------------------------------------
// START QUIZ
// --------------------------------------------------

async function startQuiz() {
  if (!currentUser) {
    showStatus(
      "Please sign in before starting a quiz.",
      "error"
    );

    return;
  }

  startButton.disabled = true;

  try {
    if (questionBank.length === 0) {
      const loaded = await loadQuestionBank();

      if (!loaded) return;
    }

    const matchingQuestions = filterQuestions();

    if (matchingQuestions.length === 0) {
      showStatus(
        "No questions match your selected filters. Try changing your topic, year or difficulty.",
        "error"
      );

      return;
    }

    const requestedCount = Number(
      getSelectedValue("quiz-count") || 5
    );

    const count = Math.min(
      Math.max(requestedCount, 1),
      matchingQuestions.length
    );

    const selectedQuestions = shuffleArray(
      matchingQuestions
    ).slice(0, count);

    quizQuestions = selectedQuestions.map(
      prepareQuestion
    );

    userAnswers = {};
    currentQuestionIndex = 0;
    quizFinished = false;
    quizStartedAt = Date.now();

    const durationMinutes = Number(
      getSelectedValue("quiz-duration") || 0
    );

    remainingSeconds = durationMinutes * 60;

    if (setup) setup.hidden = true;
    if (session) session.hidden = false;
    if (results) results.hidden = true;

    renderQuestion();
    updateProgress();

    if (durationMinutes > 0) {
      startTimer();
    } else {
      $("quiz-timer").textContent = "Untimed practice";
    }

    showStatus("Your quiz has started.", "success");

  } catch (error) {
    console.error("Quiz start error:", error);

    showStatus(
      "Something went wrong while starting your quiz.",
      "error"
    );

  } finally {
    startButton.disabled = !currentUser;
  }
}

// --------------------------------------------------
// DISPLAY CURRENT QUESTION
// --------------------------------------------------

function renderQuestion() {
  const question = quizQuestions[currentQuestionIndex];

  if (!question) return;

  $("quiz-question-counter").textContent =
    `Question ${currentQuestionIndex + 1} of ${quizQuestions.length}`;

  $("quiz-question-text").textContent =
    question.question;

  const optionsContainer = $("quiz-options");

  optionsContainer.innerHTML = "";

  question.preparedOptions.forEach((option, index) => {
    const label = document.createElement("label");

    label.className = "quiz-option";

    const input = document.createElement("input");

    input.type = "radio";
    input.name = "quiz-answer";
    input.value = String(index);

    input.checked =
      userAnswers[question.id] === option.originalIndex;

    input.addEventListener("change", () => {
      userAnswers[question.id] = option.originalIndex;

      updateProgress();

      $("quiz-question-status").textContent =
        "Answer saved.";
    });

    const text = document.createElement("span");

    text.textContent = option.text;

    label.appendChild(input);
    label.appendChild(text);

    optionsContainer.appendChild(label);
  });

  $("quiz-question-status").textContent =
    userAnswers[question.id] !== undefined
      ? "You have answered this question."
      : "Choose your answer.";

  previousButton.disabled = currentQuestionIndex === 0;

  nextButton.textContent =
    currentQuestionIndex === quizQuestions.length - 1
      ? "Last question"
      : "Next question";
}

// --------------------------------------------------
// PROGRESS
// --------------------------------------------------

function updateProgress() {
  const answered = Object.keys(userAnswers).length;
  const total = quizQuestions.length;

  const percentage = total
    ? (answered / total) * 100
    : 0;

  $("quiz-progress").style.width =
    `${percentage}%`;
}

// --------------------------------------------------
// QUESTION NAVIGATION
// --------------------------------------------------

function showNextQuestion() {
  if (currentQuestionIndex < quizQuestions.length - 1) {
    currentQuestionIndex++;

    renderQuestion();
  }
}

function showPreviousQuestion() {
  if (currentQuestionIndex > 0) {
    currentQuestionIndex--;

    renderQuestion();
  }
}

// --------------------------------------------------
// TIMER
// --------------------------------------------------

function startTimer() {
  clearInterval(timerInterval);

  updateTimerDisplay();

  timerInterval = setInterval(() => {
    remainingSeconds--;

    updateTimerDisplay();

    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);

      alert("Your quiz time has ended. Your answers will now be submitted.");

      finishQuiz();
    }

  }, 1000);
}

function updateTimerDisplay() {
  const minutes = Math.floor(remainingSeconds / 60);

  const seconds = remainingSeconds % 60;

  $("quiz-timer").textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// --------------------------------------------------
// MARK QUIZ
// --------------------------------------------------

function calculateScore() {
  let correctAnswers = 0;

  const review = quizQuestions.map((question, index) => {
    const selectedIndex = userAnswers[question.id];

    const isCorrect =
      selectedIndex === question.correctOption;

    if (isCorrect) {
      correctAnswers++;
    }

    const selectedOption =
      selectedIndex === undefined
        ? "Not answered"
        : question.options[selectedIndex];

    const correctOption =
      question.options[question.correctOption];

    return {
      number: index + 1,
      question: question.question,
      selectedOption,
      correctOption,
      isCorrect,
      explanation: question.explanation
    };
  });

  const total = quizQuestions.length;

  const percentage = total
    ? Math.round((correctAnswers / total) * 100)
    : 0;

  return {
    correctAnswers,
    total,
    percentage,
    review
  };
}

// --------------------------------------------------
// FINISH QUIZ
// --------------------------------------------------

async function finishQuiz() {
  if (quizFinished) return;

  quizFinished = true;

  clearInterval(timerInterval);

  submitButton.disabled = true;
  previousButton.disabled = true;
  nextButton.disabled = true;

  const score = calculateScore();

  const durationSeconds = Math.max(
    0,
    Math.floor((Date.now() - quizStartedAt) / 1000)
  );

  displayResults(score);

  try {
    await saveAttempt(score, durationSeconds);

    $("quiz-result-summary").textContent +=
      " Your practice attempt has been saved.";

  } catch (error) {
    console.error("Could not save quiz attempt:", error);

    $("quiz-result-summary").textContent +=
      " Your score is shown, but the attempt could not be saved.";
  }
}

// --------------------------------------------------
// DISPLAY RESULTS
// --------------------------------------------------

function displayResults(score) {
  if (session) session.hidden = true;
  if (results) results.hidden = false;

  $("quiz-score").textContent =
    `${score.percentage}%`;

  $("quiz-result-summary").textContent =
    `You answered ${score.correctAnswers} out of ${score.total} questions correctly.`;

  const reviewContainer = $("quiz-review");

  reviewContainer.innerHTML = "";

  score.review.forEach(item => {
    const article = document.createElement("article");

    article.className = "quiz-review-item";

    const heading = document.createElement("h3");

    heading.textContent =
      `Question ${item.number}: ${item.isCorrect ? "Correct" : "Incorrect"}`;

    const questionText = document.createElement("p");

    questionText.textContent = item.question;

    const yourAnswer = document.createElement("p");

    yourAnswer.textContent =
      `Your answer: ${item.selectedOption}`;

    const correctAnswer = document.createElement("p");

    correctAnswer.textContent =
      `Correct answer: ${item.correctOption}`;

    const explanation = document.createElement("p");

    explanation.textContent =
      `Explanation: ${item.explanation}`;

    article.append(
      heading,
      questionText,
      yourAnswer,
      correctAnswer,
      explanation
    );

    reviewContainer.appendChild(article);
  });

  submitButton.disabled = false;
}

// --------------------------------------------------
// SAVE QUIZ ATTEMPT TO FIRESTORE
// --------------------------------------------------

async function saveAttempt(score, durationSeconds) {
  if (!currentUser) {
    throw new Error("No signed-in user.");
  }

  const attempt = {
    studentUid: currentUser.uid,

    studentName:
      currentUser.displayName || "Student",

    studentEmail:
      currentUser.email || "",

    year: getSelectedValue("quiz-year"),

    curriculum:
      getSelectedValue("quiz-curriculum"),

    topic:
      getSelectedValue("quiz-topic"),

    difficulty:
      getSelectedValue("quiz-difficulty"),

    totalQuestions: score.total,

    correctAnswers: score.correctAnswers,

    scorePercent: score.percentage,

    durationSeconds,

    answers: quizQuestions.map(question => ({
      questionId: question.id,

      selectedAnswer:
        userAnswers[question.id] ?? null,

      correctAnswer:
        question.correctOption
    })),

    completedAt: serverTimestamp()
  };

  await addDoc(
    collection(db, "quizAttempts"),
    attempt
  );
}

// --------------------------------------------------
// RESET QUIZ
// --------------------------------------------------

function resetQuiz() {
  clearInterval(timerInterval);

  quizQuestions = [];
  userAnswers = {};
  currentQuestionIndex = 0;
  remainingSeconds = 0;
  quizStartedAt = null;
  quizFinished = false;

  if (results) results.hidden = true;
  if (session) session.hidden = true;
  if (setup) setup.hidden = false;

  submitButton.disabled = false;

  if (currentUser) {
    startButton.disabled = false;
  }

  showStatus(
    "Choose your settings and start another practice quiz.",
    "info"
  );
}

// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

observeAuth(async (user) => {
  currentUser = user;

  if (!user) {
    startButton.disabled = true;

    showStatus(
      "Please sign in to access chemistry practice quizzes.",
      "error"
    );

    return;
  }

  startButton.disabled = false;

  if (questionBank.length === 0) {
    await loadQuestionBank();
  }
});

// --------------------------------------------------
// EVENT LISTENERS
// --------------------------------------------------

startButton.addEventListener("click", startQuiz);

nextButton.addEventListener(
  "click",
  showNextQuestion
);

previousButton.addEventListener(
  "click",
  showPreviousQuestion
);

submitButton.addEventListener(
  "click",
  () => {
    if (
      confirm("Are you sure you want to submit your quiz?")
    ) {
      finishQuiz();
    }
  }
);

tryAgainButton.addEventListener(
  "click",
  resetQuiz
);
