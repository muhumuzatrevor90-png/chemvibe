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
// Automatic question-based timing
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
let allocatedTimeSeconds = 0;
let quizStartedAt = null;

let quizFinished = false;
let timeExpired = false;
let isLoadingQuestions = false;
let questionLoadPromise = null;

// --------------------------------------------------
// AUTOMATIC TIMING SETTINGS
// --------------------------------------------------

// Base time allocated to each question.
const DIFFICULTY_TIME = {
  easy: 45,
  medium: 75,
  hard: 120
};

// Academic year adjustment.
// Earlier years receive slightly more time.
const YEAR_TIME_FACTOR = {
  1: 1.15,
  2: 1.10,
  3: 1.05,
  4: 1.00
};

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function showStatus(message, type = "info") {
  const status = $("quiz-setup-status");

  if (!status) return;

  status.textContent = message;
  status.dataset.type = type;

  status.classList.remove("error", "success");

  if (type === "error") {
    status.classList.add("error");
  }

  if (type === "success") {
    status.classList.add("success");
  }
}

function shuffleArray(items) {
  const array = [...items];

  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
}

function normaliseText(value) {
  return String(value || "").trim().toLowerCase();
}

function getSelectedValue(id) {
  return $(id)?.value || "";
}

function formatDurationLabel(seconds) {
  const totalSeconds = Math.max(0, Math.ceil(seconds));

  const minutes = Math.floor(totalSeconds / 60);
  const remaining = totalSeconds % 60;

  if (minutes === 0) {
    return `${remaining} seconds`;
  }

  if (remaining === 0) {
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }

  return `${minutes} min ${remaining} sec`;
}

function updateButtonStates() {
  if (previousButton) {
    previousButton.disabled =
      currentQuestionIndex === 0;
  }

  if (nextButton) {
    nextButton.disabled =
      currentQuestionIndex >= quizQuestions.length - 1;
  }
}

// --------------------------------------------------
// AUTOMATIC QUESTION TIME CALCULATION
// --------------------------------------------------

function estimateQuestionSeconds(question) {
  const difficulty = normaliseText(
    question.difficulty || "medium"
  );

  let seconds = DIFFICULTY_TIME[difficulty] || 75;

  // Adjust according to the question's academic year.
  const year = Number(question.year);

  seconds *= YEAR_TIME_FACTOR[year] || 1;

  const questionText = String(question.question || "");

  // Identify questions likely to require calculations.
  const calculationKeywords =
    /\b(calculate|determine|compute|molar|concentration|volume|mass|moles|enthalpy|entropy|equilibrium|oxidation state|pH|rate constant|energy|percentage|yield|titration|kinetics|standard deviation|mean|molecular weight|molarity)\b/i;

  if (calculationKeywords.test(questionText)) {
    seconds += 25;
  }

  // Longer question statements may require more reading time.
  if (questionText.length > 180) {
    seconds += 10;
  }

  // Additional numerical information can indicate calculations.
  const numbers = questionText.match(/\d+(?:\.\d+)?/g) || [];

  if (numbers.length >= 3) {
    seconds += 15;
  }

  // Detect common mathematical and chemical notation.
  if (/[=±√∑∫^₀₁₂₃₄₅₆₇₈₉]/.test(questionText)) {
    seconds += 10;
  }

  // Optional advanced timing metadata.
  const estimatedSteps = Number(question.estimatedSteps);

  if (
    Number.isFinite(estimatedSteps) &&
    estimatedSteps > 1
  ) {
    seconds += Math.min(estimatedSteps - 1, 5) * 15;
  }

  const timeWeight = Number(question.timeWeight);

  if (
    Number.isFinite(timeWeight) &&
    timeWeight >= 0.75 &&
    timeWeight <= 2
  ) {
    seconds *= timeWeight;
  }

  // Minimum 30 seconds and maximum 5 minutes per question.
  return Math.min(
    300,
    Math.max(30, Math.ceil(seconds))
  );
}

// Add the time for every selected question.
// There is no overall 60-minute limit.
function calculateQuizDuration(questions) {
  return questions.reduce(
    (total, question) => {
      return total + estimateQuestionSeconds(question);
    },
    0
  );
}

// --------------------------------------------------
// SETUP TIME PREVIEW
// --------------------------------------------------

function updateTimeEstimate() {
  const estimateElement = $("quiz-time-estimate");

  if (!estimateElement) return;

  const count = Number(getSelectedValue("quiz-count")) || 10;

  const difficulty = getSelectedValue("quiz-difficulty");

  const year = getSelectedValue("quiz-year");

  let baseTime;

  if (difficulty === "all") {
    baseTime = (
      DIFFICULTY_TIME.easy +
      DIFFICULTY_TIME.medium +
      DIFFICULTY_TIME.hard
    ) / 3;
  } else {
    baseTime = DIFFICULTY_TIME[difficulty] || 75;
  }

  let yearFactor;

  if (year === "all") {
    yearFactor = (
      YEAR_TIME_FACTOR[1] +
      YEAR_TIME_FACTOR[2] +
      YEAR_TIME_FACTOR[3] +
      YEAR_TIME_FACTOR[4]
    ) / 4;
  } else {
    yearFactor = YEAR_TIME_FACTOR[Number(year)] || 1;
  }

  // This is only an estimate before the questions are loaded.
  const estimatedSeconds = Math.ceil(
    count * baseTime * yearFactor * 1.15
  );

  estimateElement.textContent =
    `Approximately ${formatDurationLabel(estimatedSeconds)} for ${count} questions. Final time will depend on the actual questions selected.`;
}

// --------------------------------------------------
// QUESTION VALIDATION
// --------------------------------------------------

function validQuestion(question) {
  if (!question || typeof question !== "object") {
    return false;
  }

  if (
    typeof question.question !== "string" ||
    !question.question.trim()
  ) {
    return false;
  }

  if (
    !Array.isArray(question.options) ||
    question.options.length < 2
  ) {
    return false;
  }

  if (
    question.options.some(
      option =>
        typeof option !== "string" ||
        !option.trim()
    )
  ) {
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
  if (isLoadingQuestions && questionLoadPromise) {
    return questionLoadPromise;
  }

  isLoadingQuestions = true;

  showStatus("Loading chemistry questions...", "info");

  questionLoadPromise = (async () => {
    try {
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

      updateTimeEstimate();

      return true;

    } catch (error) {
      console.error("Question bank error:", error);

      showStatus(
        "Unable to load questions. Check your internet connection and Firestore rules.",
        "error"
      );

      return false;

    } finally {
      isLoadingQuestions = false;
      questionLoadPromise = null;
    }
  })();

  return questionLoadPromise;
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

    const questionCurriculum =
      normaliseText(question.curriculum);

    const matchesCurriculum =
      curriculum === "both" ||
      questionCurriculum === "both" ||
      questionCurriculum === curriculum;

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
// PREPARE QUESTIONS AND ANSWER OPTIONS
// --------------------------------------------------

function prepareQuestion(question) {
  const options = question.options.map((option, index) => ({
    text: option,
    originalIndex: index
  }));

  const shouldShuffle =
    $("quiz-shuffle")?.checked === true;

  const preparedOptions = shouldShuffle
    ? shuffleArray(options)
    : options;

  return {
    ...question,
    preparedOptions,

    // Keep the original answer index for accurate marking.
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

  if (!startButton) return;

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

    const requestedCount = Math.max(
      1,
      Number(getSelectedValue("quiz-count")) || 5
    );

    const count = Math.min(
      requestedCount,
      matchingQuestions.length
    );

    // Shuffle question order only when requested.
    const selectedQuestions =
      $("quiz-shuffle")?.checked
        ? shuffleArray(matchingQuestions).slice(0, count)
        : matchingQuestions.slice(0, count);

    quizQuestions = selectedQuestions.map(
      prepareQuestion
    );

    userAnswers = {};
    currentQuestionIndex = 0;
    quizFinished = false;
    timeExpired = false;

    quizStartedAt = Date.now();

    // Calculate the final time from the actual selected questions.
    allocatedTimeSeconds = calculateQuizDuration(
      quizQuestions
    );

    remainingSeconds = allocatedTimeSeconds;

    if (setup) setup.hidden = true;
    if (session) session.hidden = false;
    if (results) results.hidden = true;

    if (submitButton) submitButton.disabled = false;

    renderQuestion();
    updateProgress();

    // Every quiz now has an automatically calculated timer.
    startTimer();

    showStatus(
      "Your quiz has started.",
      "success"
    );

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
  if (quizFinished) return;

  const question = quizQuestions[currentQuestionIndex];

  if (!question) return;

  const counter = $("quiz-question-counter");
  const questionText = $("quiz-question-text");
  const optionsContainer = $("quiz-options");
  const questionStatus = $("quiz-question-status");

  if (
    !counter ||
    !questionText ||
    !optionsContainer
  ) {
    console.error("Some quiz HTML elements are missing.");
    return;
  }

  counter.textContent =
    `Question ${currentQuestionIndex + 1} of ${quizQuestions.length}`;

  questionText.textContent = question.question;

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
      if (quizFinished) return;

      // Save the original option index, not the shuffled index.
      userAnswers[question.id] = option.originalIndex;

      updateProgress();

      if (questionStatus) {
        questionStatus.textContent = "Answer saved.";
      }
    });

    const text = document.createElement("span");

    text.textContent = option.text;

    label.append(input, text);

    optionsContainer.appendChild(label);
  });

  if (questionStatus) {
    questionStatus.textContent =
      userAnswers[question.id] !== undefined
        ? "You have answered this question."
        : "Choose your answer.";
  }

  updateButtonStates();

  if (nextButton) {
    nextButton.textContent =
      currentQuestionIndex === quizQuestions.length - 1
        ? "Last question"
        : "Next question";
  }
}

// --------------------------------------------------
// PROGRESS TRACKING
// --------------------------------------------------

function updateProgress() {
  const answered = quizQuestions.filter(
    question => userAnswers[question.id] !== undefined
  ).length;

  const total = quizQuestions.length;

  const percentage = total
    ? (answered / total) * 100
    : 0;

  const progress = $("quiz-progress");

  if (progress) {
    progress.style.width = `${percentage}%`;
  }
}

// --------------------------------------------------
// QUESTION NAVIGATION
// --------------------------------------------------

function showNextQuestion() {
  if (quizFinished) return;

  if (currentQuestionIndex < quizQuestions.length - 1) {
    currentQuestionIndex++;

    renderQuestion();
  }
}

function showPreviousQuestion() {
  if (quizFinished) return;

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
    if (quizFinished) {
      clearInterval(timerInterval);
      return;
    }

    remainingSeconds--;

    updateTimerDisplay();

    if (remainingSeconds <= 0) {
      remainingSeconds = 0;
      timeExpired = true;

      clearInterval(timerInterval);

      updateTimerDisplay();

      alert(
        "Your quiz time has ended. Your answers will now be submitted."
      );

      finishQuiz();
    }

  }, 1000);
}

function updateTimerDisplay() {
  const timer = $("quiz-timer");

  if (!timer) return;

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  timer.textContent =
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
      selectedIndex !== undefined &&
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
  if (quizFinished || quizQuestions.length === 0) {
    return;
  }

  // Prevent duplicate submissions.
  quizFinished = true;

  clearInterval(timerInterval);

  if (submitButton) submitButton.disabled = true;
  if (previousButton) previousButton.disabled = true;
  if (nextButton) nextButton.disabled = true;

  const score = calculateScore();

  const durationSeconds = quizStartedAt
    ? Math.max(
        0,
        Math.floor((Date.now() - quizStartedAt) / 1000)
      )
    : 0;

  // Display results immediately, even if saving fails.
  displayResults(score);

  try {
    await saveAttempt(score, durationSeconds);

    const summary = $("quiz-result-summary");

    if (summary) {
      summary.textContent +=
        " Your practice attempt has been saved.";
    }

  } catch (error) {
    console.error(
      "Could not save quiz attempt:",
      error
    );

    const summary = $("quiz-result-summary");

    if (summary) {
      summary.textContent +=
        " Your score is shown, but the attempt could not be saved.";
    }
  }
}

// --------------------------------------------------
// DISPLAY RESULTS
// --------------------------------------------------

function displayResults(score) {
  if (session) session.hidden = true;
  if (results) results.hidden = false;

  const scoreElement = $("quiz-score");
  const summary = $("quiz-result-summary");
  const reviewContainer = $("quiz-review");

  if (scoreElement) {
    scoreElement.textContent =
      `${score.percentage}%`;
  }

  const answeredCount = quizQuestions.filter(
    question => userAnswers[question.id] !== undefined
  ).length;

  if (summary) {
    summary.textContent =
      `You answered ${answeredCount} out of ${score.total} questions. You got ${score.correctAnswers} correct (${score.percentage}%).`;
  }

  if (!reviewContainer) return;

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
}

// --------------------------------------------------
// SAVE QUIZ ATTEMPT TO FIRESTORE
// --------------------------------------------------

async function saveAttempt(score, durationSeconds) {
  if (!currentUser) {
    throw new Error("No signed-in user.");
  }

  const answeredQuestions = quizQuestions.filter(
    question => userAnswers[question.id] !== undefined
  ).length;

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

    answeredQuestions,

    unansweredQuestions:
      score.total - answeredQuestions,

    correctAnswers: score.correctAnswers,

    scorePercent: score.percentage,

    durationSeconds,

    allocatedTimeSeconds,

    timeExpired,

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
  allocatedTimeSeconds = 0;
  quizStartedAt = null;
  quizFinished = false;
  timeExpired = false;

  if (results) results.hidden = true;
  if (session) session.hidden = true;
  if (setup) setup.hidden = false;

  if (submitButton) submitButton.disabled = false;
  if (previousButton) previousButton.disabled = true;
  if (nextButton) nextButton.disabled = false;

  const progress = $("quiz-progress");

  if (progress) {
    progress.style.width = "0%";
  }

  if (currentUser && startButton) {
    startButton.disabled = false;
  }

  updateTimeEstimate();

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
    if (startButton) {
      startButton.disabled = true;
    }

    showStatus(
      "Please sign in to access chemistry practice quizzes.",
      "error"
    );

    return;
  }

  if (startButton) {
    startButton.disabled = false;
  }

  if (questionBank.length === 0) {
    await loadQuestionBank();
  }
});

// --------------------------------------------------
// EVENT LISTENERS
// --------------------------------------------------

if (startButton) {
  startButton.addEventListener("click", startQuiz);
}

if (nextButton) {
  nextButton.addEventListener(
    "click",
    showNextQuestion
  );
}

if (previousButton) {
  previousButton.addEventListener(
    "click",
    showPreviousQuestion
  );
}

if (submitButton) {
  submitButton.addEventListener("click", () => {
    if (quizFinished) return;

    if (
      confirm("Are you sure you want to submit your quiz?")
    ) {
      finishQuiz();
    }
  });
}

if (tryAgainButton) {
  tryAgainButton.addEventListener(
    "click",
    resetQuiz
  );
}

// Update the estimated time whenever these settings change.
["quiz-year", "quiz-difficulty", "quiz-count"].forEach(id => {
  const field = $(id);

  if (field) {
    field.addEventListener("change", updateTimeEstimate);
  }
});

// Show an estimate when the page first loads.
updateTimeEstimate();
