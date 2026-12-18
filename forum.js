
import {
  addDoc,
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  configured,
  db,
  observeAuth
} from "./firebase.js";

const $ = (id) => document.getElementById(id);

const form = $("forum-post-form");
const postsList = $("forum-posts-list");
const postStatus = $("forum-post-status");
const loadStatus = $("forum-load-status");
const filterSelect = $("forum-filter");
const submitButton = $("forum-post-submit");

let currentUser = null;
let allPosts = [];
let stopPostsListener = null;

function showPostStatus(message) {
  if (postStatus) {
    postStatus.textContent = message;
  }
}

function displayDate(timestamp) {
  if (!timestamp?.toDate) return "Just now";

  return timestamp.toDate().toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;

  return element;
}

// Give users a clearer explanation of Firebase errors.
function getFriendlyError(error, action) {
  console.error(`Forum ${action} error:`, error);

  if (error.code === "permission-denied") {
    return action === "reply"
      ? "Firebase blocked this reply. Your Firestore rules must allow signed-in students to create replies under forumPosts."
      : "Firebase blocked this action. Please check your Firestore security rules.";
  }

  if (error.code === "unauthenticated") {
    return "Your sign-in session has expired. Please sign in again.";
  }

  if (error.code === "unavailable") {
    return "The service is temporarily unavailable. Check your internet connection and try again.";
  }

  return `Could not ${action === "reply" ? "post your reply" : "complete this action"}: ${error.message || "Unknown error"}`;
}

function renderPosts() {
  if (!postsList) return;

  const selectedTopic = filterSelect?.value || "all";

  const visiblePosts = allPosts.filter(post =>
    selectedTopic === "all" || post.category === selectedTopic
  );

  postsList.innerHTML = "";

  if (!visiblePosts.length) {
    postsList.appendChild(
      makeElement(
        "div",
        "forum-empty",
        allPosts.length
          ? "There are no discussions in this category yet."
          : "No discussions yet. Start the first conversation!"
      )
    );

    return;
  }

  visiblePosts.forEach(post => {
    postsList.appendChild(buildPostCard(post));
  });
}

function buildPostCard(post) {
  const card = makeElement("article", "forum-discussion-card");

  // Category and date
  const top = makeElement("div", "forum-card-top");

  const category = makeElement(
    "span",
    "forum-category-badge",
    post.category || "General Chemistry"
  );

  const date = makeElement(
    "span",
    "forum-card-date",
    displayDate(post.createdAt)
  );

  top.append(category, date);

  // Title
  const title = makeElement(
    "h2",
    "forum-card-title",
    post.title || "Untitled discussion"
  );

  // Author
  const authorRow = makeElement("div", "forum-author-row");

  const authorName = post.authorName || "ChemVibe student";
  const initials = authorName.trim().charAt(0).toUpperCase() || "S";

  const avatar = makeElement(
    "span",
    "forum-author-avatar",
    initials
  );

  const authorInfo = makeElement("div", "forum-author-info");

  authorInfo.append(
    makeElement("span", "forum-author-name", authorName),
    makeElement("span", "forum-author-caption", "Discussion author")
  );

  authorRow.append(avatar, authorInfo);

  // Discussion body
  const body = makeElement(
    "p",
    "forum-card-body",
    post.body || ""
  );

  // Actions
  const footer = makeElement("div", "forum-card-footer");

  const repliesButton = makeElement(
    "button",
    "button primary forum-reply-button",
    "View discussion & reply"
  );

  repliesButton.type = "button";
  repliesButton.setAttribute("aria-expanded", "false");

  footer.appendChild(repliesButton);

  // Replies container
  const repliesArea = makeElement("div", "forum-replies-area");
  repliesArea.hidden = true;

  card.append(
    top,
    title,
    authorRow,
    body,
    footer,
    repliesArea
  );

  repliesButton.addEventListener("click", async () => {
    const opening = repliesArea.hidden;

    repliesArea.hidden = !opening;

    repliesButton.setAttribute(
      "aria-expanded",
      String(opening)
    );

    repliesButton.textContent = opening
      ? "Hide replies"
      : "View discussion & reply";

    if (opening && !repliesArea.dataset.loaded) {
      repliesArea.dataset.loaded = "loading";
      await loadReplies(post.id, repliesArea);
    }
  });

  return card;
}

async function loadReplies(postId, container) {
  container.innerHTML = "";

  container.appendChild(
    makeElement("p", "muted", "Loading replies…")
  );

  try {
    const repliesQuery = query(
      collection(db, "forumPosts", postId, "replies"),
      orderBy("createdAt", "asc")
    );

    const snapshot = await getDocs(repliesQuery);

    container.innerHTML = "";

    const heading = makeElement(
      "h3",
      "forum-replies-heading",
      `Replies (${snapshot.size})`
    );

    container.appendChild(heading);

    if (snapshot.empty) {
      container.appendChild(
        makeElement(
          "p",
          "forum-no-replies",
          "No replies yet. Be the first to respond."
        )
      );
    } else {
      snapshot.forEach(replyDoc => {
        const reply = replyDoc.data();

        const item = makeElement("div", "forum-reply-card");
        const replyHead = makeElement("div", "forum-reply-head");

        replyHead.append(
          makeElement(
            "strong",
            "forum-reply-author",
            reply.authorName || "ChemVibe student"
          ),
          makeElement(
            "span",
            "forum-reply-date",
            displayDate(reply.createdAt)
          )
        );

        const replyBody = makeElement(
          "p",
          "forum-reply-body",
          reply.body || ""
        );

        item.append(replyHead, replyBody);
        container.appendChild(item);
      });
    }

    // Only signed-in users can reply.
    if (!currentUser) {
      container.dataset.loaded = "yes";
      return;
    }

    const replyForm = makeElement("form", "forum-reply-form");

    const label = makeElement(
      "label",
      "forum-reply-label",
      "Add your reply"
    );

    const textarea = document.createElement("textarea");

    textarea.rows = 4;
    textarea.maxLength = 2000;
    textarea.required = true;
    textarea.placeholder =
      "Share a helpful explanation or ask a follow-up question.";

    const button = makeElement(
      "button",
      "button primary",
      "Post reply"
    );

    button.type = "submit";

    const status = makeElement("p", "forum-status");

    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    replyForm.append(label, textarea, button, status);
    container.appendChild(replyForm);

    replyForm.addEventListener("submit", async event => {
      event.preventDefault();

      const replyBody = textarea.value.trim();

      if (!replyBody) {
        status.textContent = "Please write a reply first.";
        return;
      }

      const replyingUser = currentUser;

      if (!replyingUser) {
        status.textContent =
          "Please sign in again before posting a reply.";
        return;
      }

      if (!configured || !db) {
        status.textContent =
          "The discussion forum is temporarily unavailable.";
        return;
      }

      button.disabled = true;
      status.textContent = "Posting your reply…";

      try {
        await addDoc(
          collection(db, "forumPosts", postId, "replies"),
          {
            authorUid: replyingUser.uid,
            authorName:
              replyingUser.displayName || "ChemVibe student",
            body: replyBody,
            createdAt: serverTimestamp()
          }
        );

        status.textContent = "Your reply has been posted.";
        textarea.value = "";

        container.dataset.loaded = "";
        await loadReplies(postId, container);

      } catch (error) {
        status.textContent = getFriendlyError(error, "reply");
        button.disabled = false;
      }
    });

    container.dataset.loaded = "yes";

  } catch (error) {
    console.error("Could not load forum replies:", error);

    container.innerHTML = "";

    container.appendChild(
      makeElement(
        "p",
        "forum-error",
        `Could not load replies: ${error.message}`
      )
    );

    container.dataset.loaded = "";
  }
}

function startPostsListener() {
  if (stopPostsListener) {
    stopPostsListener();
    stopPostsListener = null;
  }

  const postsQuery = query(
    collection(db, "forumPosts"),
    orderBy("createdAt", "desc"),
    limit(30)
  );

  stopPostsListener = onSnapshot(
    postsQuery,

    snapshot => {
      allPosts = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      }));

      if (loadStatus) {
        loadStatus.textContent =
          `${allPosts.length} recent discussion${allPosts.length === 1 ? "" : "s"}`;
      }

      renderPosts();
    },

    error => {
      console.error("Forum listener failed:", error);

      if (loadStatus) {
        loadStatus.textContent =
          `Could not load discussions: ${error.message}`;
      }
    }
  );
}

// Authentication
if (form && postsList) {
  observeAuth(user => {
    currentUser = user;

    if (!configured || !db) {
      if (submitButton) submitButton.disabled = true;

      showPostStatus(
        "The discussion forum is temporarily unavailable."
      );

      return;
    }

    if (!user) {
      if (stopPostsListener) {
        stopPostsListener();
        stopPostsListener = null;
      }

      if (submitButton) submitButton.disabled = true;

      showPostStatus(
        "Please sign in to start a discussion or reply."
      );

      return;
    }

    if (submitButton) submitButton.disabled = false;

    showPostStatus("");
    startPostsListener();
  });

  // Publish a discussion
  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !configured || !db) {
      showPostStatus("Please sign in before publishing.");
      return;
    }

    const category = $("forum-category").value;
    const title = $("forum-title").value.trim();
    const body = $("forum-body").value.trim();

    if (!category || !title || !body) {
      showPostStatus(
        "Please select a category and enter both a title and discussion text."
      );

      return;
    }

    const postingUser = currentUser;

    submitButton.disabled = true;
    showPostStatus("Publishing your discussion…");

    try {
      await addDoc(collection(db, "forumPosts"), {
        authorUid: postingUser.uid,
        authorName:
          postingUser.displayName || "ChemVibe student",
        category,
        title,
        body,
        createdAt: serverTimestamp()
      });

      form.reset();

      showPostStatus(
        "Your discussion has been published successfully."
      );

    } catch (error) {
      showPostStatus(getFriendlyError(error, "publish"));

    } finally {
      submitButton.disabled = !currentUser;
    }
  });

  filterSelect?.addEventListener("change", renderPosts);
}
