
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { db, observeAuth } from "./firebase.js";

const $ = id => document.getElementById(id);

// Find the setup section without requiring a particular wrapper ID.
const setup =
  $("quiz-setup") ||
  $("start-quiz")?.closest("section");

const session = $("quiz-session");
const results = $("quiz-results");

let currentUser = null;
let questionBank = [];
let quizQuestions = [];
let selectedAnswers = [];
let currentIndex = 0;
let timerInterval = null;
let timeRemaining = 0;
let quizStartedAt = null;
let quizFinished = false;
let quizSettings = {};

function showStatus(message, type = "") {
  const el = $("quiz-setup-status");
  if (!el) return;

  el.textContent = message;
  el.className = `quiz-status ${type}`;
}

function shuffleArray(array) {
  const result = [...array];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function validQuestion(q) {
  return (
    q &&
    typeof q.question === "string" &&
    q.question.trim() &&
    Array.isArray(q.options) &&
    q.options.length >= 2 &&
    Number.isInteger(q.correctAnswer) &&
    q.correctAnswer >= 0 &&
    q.correctAnswer < q.options.length &&
    q.options.every(option =>
      typeof option === "string" && option.trim()
    )
  );
}

// LOAD QUESTIONS FROM THE CORRECT FIRESTORE COLLECTION.
async function loadQuestionBank() {
  try {
    const snapshot = await getDocs(
      collection(db, "quizQuestions")
    );

    questionBank = snapshot.docs
      .map(document => ({
        id: document.id,
        ...document.data()
      }))
      .filter(q => q.active === true && validQuestion(q));

    return questionBank;

  } catch (error) {
    console.error("Question bank loading failed:", error);
    throw error;
  }
}

function getFilteredQuestions() {
  const year = $("quiz-year").value;
  const curriculum = $("quiz-curriculum").value;
  const topic = $("quiz-topic").value;
  const difficulty = $("quiz-difficulty").value;

  return questionBank.filter(q => {

    if (
      year !== "all" &&
      Number(q.year) !== Number(year)
    ) {
      return false;
    }

    if (
      topic !== "all" &&
      q.topic !== topic
    ) {
      return false;
    }

    if (
      difficulty !== "all" &&
      q.difficulty !== difficulty
    ) {
      return false;
    }

    if (
      curriculum !== "both" &&
      q.curriculum !== "both" &&
      q.curriculum !== curriculum
    ) {
      return false;
    }

    return true;
  });
}

function prepareQuestion(question, shuffleOptions) {
  const options = question.options.map(
    (text, originalIndex) => ({
      text,
      originalIndex
    })
  );

  const preparedOptions = shuffleOptions
    ? shuffleArray(options)
    : options;

  const preparedCorrectAnswer =
    preparedOptions.findIndex(
      option =>
        option.originalIndex === question.correctAnswer
    );

  return {
    ...question,
    preparedOptions,
    preparedCorrectAnswer
  };
}

async function startQuiz() {
  if (!currentUser) {
    showStatus(
      "Please sign in before starting a quiz.",
      "error"
    );
    return;
  }

  const startButton = $("start-quiz");
  startButton.disabled = true;

  showStatus("Loading your chemistry questions...");

  try {
    await loadQuestionBank();

    const filtered = getFilteredQuestions();

    if (!filtered.length) {
      showStatus(
        "No active questions match those filters yet. Try another year, topic or difficulty.",
        "error"
      );
      return;
    }

    const requestedCount = Number(
      $("quiz-count").value
    );

    const duration = Number(
      $("quiz-duration").value
    );

    const shuffle = $("quiz-shuffle").checked;

    const randomized = shuffle
      ? shuffleArray(filtered)
      : [...filtered];

    const chosen = randomized.slice(
      0,
      Math.min(requestedCount, randomized.length)
    );

    quizQuestions = chosen.map(question =>
      prepareQuestion(question, shuffle)
    );

    selectedAnswers =
      new Array(quizQuestions.length).fill(null);

    currentIndex = 0;
    quizFinished = false;
    quizStartedAt = Date.now();

    quizSettings = {
      year: $("quiz-year").value,
      curriculum: $("quiz-curriculum").value,
      topic: $("quiz-topic").value,
      difficulty: $("quiz-difficulty").value,
      requestedCount,
      durationMinutes: duration
    };

    timeRemaining = duration * 60;

    if (setup) setup.hidden = true;

    session.hidden = false;
    results.hidden = true;

    if (duration > 0) {
      startTimer();
    } else {
      $("quiz-timer").textContent = "Untimed practice";
    }

    renderQuestion();

  } catch (error) {
    console.error(error);

    showStatus(
      "Could not load questions. Check your internet connection and Firestore rules.",
      "error"
    );

  } finally {
    startButton.disabled = !currentUser;
  }
}

function startTimer() {
  clearInterval(timerInterval);

  updateTimerDisplay();

  timerInterval = setInterval(() => {

    if (quizFinished) {
      clearInterval(timerInterval);
      return;
    }

    timeRemaining--;

    updateTimerDisplay();

    if (timeRemaining <= 0) {
      clearInterval(timerInterval);
      submitQuiz(true);
    }

  }, 1000);
}

function updateTimerDisplay() {
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;

  $("quiz-timer").textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function renderQuestion() {
  const question = quizQuestions[currentIndex];

  $("quiz-question-counter").textContent =
    `Question ${currentIndex + 1} of ${quizQuestions.length}`;

  $("quiz-progress").style.width =
    `${((currentIndex + 1) / quizQuestions.length) * 100}%`;

  $("quiz-question-text").textContent =
    question.question;

  const optionsContainer = $("quiz-options");
  optionsContainer.replaceChildren();

  question.preparedOptions.forEach((option, index) => {

    const label = document.createElement("label");
    label.className = "quiz-option";

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "quiz-answer";
    radio.value = index;

    radio.checked =
      selectedAnswers[currentIndex] === index;

    radio.addEventListener("change", () => {
      selectedAnswers[currentIndex] = index;
      updateNavigation();
    });

    const text = document.createElement("span");
    text.textContent = option.text;

    label.append(radio, text);
    optionsContainer.appendChild(label);

  });

  $("previous-question").disabled =
    currentIndex === 0;

  $("next-question").hidden =
    currentIndex === quizQuestions.length - 1;

  $("submit-quiz").textContent =
    currentIndex === quizQuestions.length - 1
      ? "Submit Quiz"
      : "Finish Quiz";

  updateNavigation();
}

function updateNavigation() {
  const answered = selectedAnswers.filter(
    answer => answer !== null
  ).length;

  $("quiz-question-status").textContent =
    `${answered} of ${quizQuestions.length} questions answered.`;
}

function previousQuestion() {
  if (currentIndex > 0) {
    currentIndex--;
    renderQuestion();
  }
}

function nextQuestion() {
  if (currentIndex < quizQuestions.length - 1) {
    currentIndex++;
    renderQuestion();
  }
}

async function submitQuiz(timeExpired = false) {
  if (quizFinished) return;

  const unanswered = selectedAnswers.filter(
    answer => answer === null
  ).length;

  if (
    !timeExpired &&
    unanswered > 0 &&
    !window.confirm(
      `You have ${unanswered} unanswered question(s). Submit anyway?`
    )
  ) {
    return;
  }

  quizFinished = true;
  clearInterval(timerInterval);

  const correct = quizQuestions.reduce(
    (total, question, index) => {
      return total +
        (
          selectedAnswers[index] ===
          question.preparedCorrectAnswer
            ? 1
            : 0
        );
    },
    0
  );

  const total = quizQuestions.length;

  const percentage = Math.round(
    (correct / total) * 100
  );

  const durationSeconds = Math.max(
    0,
    Math.round((Date.now() - quizStartedAt) / 1000)
  );

  $("quiz-score").textContent =
    `${correct}/${total}`;

  $("quiz-result-summary").textContent =
    `You scored ${percentage}%. ${
      timeExpired ? "Your time ran out. " : ""
    }Review the explanations below to improve your understanding.`;

  renderReview();

  session.hidden = true;
  results.hidden = false;

  try {
    await addDoc(
      collection(db, "quizAttempts"),
      {
        studentUid: currentUser.uid,
        studentName: currentUser.displayName || "",
        studentEmail: currentUser.email || "",
        filters: quizSettings,
        totalQuestions: total,
        correctAnswers: correct,
        scorePercent: percentage,
        durationSeconds,

        answers: quizQuestions.map(
          (question, index) => ({
            questionId: question.id,
            question: question.question,
            selectedAnswer: selectedAnswers[index],
            correctAnswer:
              question.preparedCorrectAnswer,
            isCorrect:
              selectedAnswers[index] ===
              question.preparedCorrectAnswer
          })
        ),

        completedAt: serverTimestamp()
      }
    );

    $("quiz-result-summary").textContent +=
      " Your practice result has been saved.";

  } catch (error) {
    console.error(
      "Could not save quiz attempt:",
      error
    );

    $("quiz-result-summary").textContent +=
      " Your result could not be saved. Please check your connection.";
  }
}

function renderReview() {
  const review = $("quiz-review");
  review.replaceChildren();

  quizQuestions.forEach((question, index) => {

    const article = document.createElement("article");
    article.className = "quiz-review-item";

    const heading = document.createElement("h3");
    heading.textContent =
      `${index + 1}. ${question.question}`;

    const selected = selectedAnswers[index];
    const correct = question.preparedCorrectAnswer;

    const status = document.createElement("p");
    status.className = "quiz-review-status";

    if (selected === correct) {
      status.textContent = "Correct";
      status.style.color = "#16834b";

    } else if (selected === null) {
      status.textContent = "Not answered";
      status.style.color = "#c0392b";

    } else {
      status.textContent = "Incorrect";
      status.style.color = "#c0392b";
    }

    const answer = document.createElement("p");

    answer.textContent =
      `Correct answer: ${question.preparedOptions[correct].text}`;

    const explanation = document.createElement("p");

    explanation.textContent =
      question.explanation ||
      "No explanation was provided.";

    article.append(
      heading,
      status,
      answer,
      explanation
    );

    if (
      selected !== null &&
      selected !== correct
    ) {
      const yourAnswer = document.createElement("p");

      yourAnswer.textContent =
        `Your answer: ${question.preparedOptions[selected].text}`;

      article.appendChild(yourAnswer);
    }

    review.appendChild(article);
  });
}

function resetQuiz() {
  clearInterval(timerInterval);

  quizFinished = false;
  quizQuestions = [];
  selectedAnswers = [];
  currentIndex = 0;

  results.hidden = true;
  session.hidden = true;

  if (setup) setup.hidden = false;

  showStatus(
    "Choose your settings and start another practice quiz."
  );
}

$("start-quiz").addEventListener(
  "click",
  startQuiz
);

$("previous-question").addEventListener(
  "click",
  previousQuestion
);

$("next-question").addEventListener(
  "click",
  nextQuestion
);

$("submit-quiz").addEventListener(
  "click",
  () => submitQuiz(false)
);

$("try-again").addEventListener(
  "click",
  resetQuiz
);

observeAuth(user => {
  currentUser = user;

  $("start-quiz").disabled = !user;

  if (!user) {
    showStatus(
      "Please sign in to access chemistry quizzes.",
      "error"
    );
  } else {
    showStatus(
      "Choose your quiz settings and start practising."
    );
  }
});
