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

import { configured, db, observeAuth, isAdmin } from "./firebase.js";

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
  if (postStatus) postStatus.textContent = message;
}

function displayDate(timestamp) {
  if (!timestamp?.toDate) return "Just now";
  return timestamp.toDate().toLocaleString();
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderPosts() {
  if (!postsList) return;

  const selectedTopic = filterSelect?.value || "all";
  const visiblePosts = allPosts.filter(post =>
    selectedTopic === "all" || post.category === selectedTopic
  );

  postsList.innerHTML = "";

  if (!visiblePosts.length) {
    postsList.appendChild(makeElement(
      "div",
      "empty-state forum-empty",
      allPosts.length
        ? "There are no discussions in this topic yet."
        : "No discussions yet. Start the first conversation!"
    ));
    return;
  }

  visiblePosts.forEach(post => postsList.appendChild(buildPostCard(post)));
}

function buildPostCard(post) {
  const card = makeElement("article", "card forum-post");

  const head = makeElement("div", "forum-post-head");
  head.append(
    makeElement("span", "tag", post.category || "CHEMISTRY"),
    makeElement("span", "forum-small", displayDate(post.createdAt))
  );

  const title = makeElement("h2", "", post.title || "Untitled discussion");
  const meta = makeElement(
    "p",
    "forum-post-meta",
    `Posted by ${post.authorName || "ChemVibe student"}`
  );
  const body = makeElement("p", "forum-post-body", post.body || "");

  const actions = makeElement("div", "forum-actions");
  const repliesButton = makeElement("button", "button secondary", "View / reply");
  repliesButton.type = "button";

  actions.appendChild(repliesButton);
  card.append(head, title, meta, body, actions);

  const repliesArea = makeElement("div", "forum-replies");
  repliesArea.hidden = true;
  card.appendChild(repliesArea);

  repliesButton.addEventListener("click", async () => {
    repliesArea.hidden = !repliesArea.hidden;
    if (!repliesArea.hidden && !repliesArea.dataset.loaded) {
      repliesArea.dataset.loaded = "loading";
      await loadReplies(post.id, repliesArea);
    }
  });

  if (currentUser && (currentUser.uid === post.authorUid || isAdmin(currentUser))) {
    const note = makeElement("p", "forum-small", "You can ask an administrator to remove inappropriate or outdated content.");
    card.appendChild(note);
  }

  return card;
}

async function loadReplies(postId, container) {
  container.innerHTML = "";
  container.appendChild(makeElement("p", "muted", "Loading replies…"));

  try {
    const repliesQuery = query(
      collection(db, "forumPosts", postId, "replies"),
      orderBy("createdAt", "asc")
    );
    const snapshot = await getDocs(repliesQuery);
    container.innerHTML = "";

    const heading = makeElement("h3", "", `Replies (${snapshot.size})`);
    container.appendChild(heading);

    if (snapshot.empty) {
      container.appendChild(makeElement("p", "muted", "No replies yet. Be the first to respond."));
    } else {
      snapshot.forEach(replyDoc => {
        const reply = replyDoc.data();
        const item = makeElement("div", "forum-reply");
        item.append(
          makeElement("strong", "", reply.authorName || "ChemVibe student"),
          makeElement("span", "forum-small", ` · ${displayDate(reply.createdAt)}`),
          makeElement("p", "", reply.body || "")
        );
        container.appendChild(item);
      });
    }

    if (!currentUser) return;

    const replyForm = makeElement("form", "forum-form");
    replyForm.style.marginTop = "16px";

    const label = makeElement("label", "", "Write a reply");
    const textarea = document.createElement("textarea");
    textarea.rows = 3;
    textarea.maxLength = 2000;
    textarea.required = true;
    textarea.placeholder = "Share a helpful explanation or ask a follow-up question.";

    const button = makeElement("button", "button primary", "Post reply");
    button.type = "submit";

    const status = makeElement("p", "forum-status");
    status.setAttribute("role", "status");

    replyForm.append(label, textarea, button, status);
    container.appendChild(replyForm);

    replyForm.addEventListener("submit", async event => {
      event.preventDefault();
      const body = textarea.value.trim();

      if (!body) {
        status.textContent = "Please write a reply first.";
        return;
      }

      button.disabled = true;
      status.textContent = "Posting reply…";

      try {
        await addDoc(collection(db, "forumPosts", postId, "replies"), {
          authorUid: currentUser.uid,
          authorName: currentUser.displayName || "ChemVibe student",
          body,
          createdAt: serverTimestamp()
        });

        status.textContent = "Reply posted.";
        textarea.value = "";
        container.dataset.loaded = "";
        await loadReplies(postId, container);
      } catch (error) {
        console.error("Forum reply failed:", error);
        status.textContent = `Could not post reply: ${error.message}`;
        button.disabled = false;
      }
    });

    container.dataset.loaded = "yes";
  } catch (error) {
    console.error("Could not load forum replies:", error);
    container.innerHTML = "";
    container.appendChild(makeElement(
      "p",
      "muted",
      `Could not load replies: ${error.message}`
    ));
    container.dataset.loaded = "";
  }
}

function startPostsListener() {
  if (stopPostsListener) stopPostsListener();

  const postsQuery = query(
    collection(db, "forumPosts"),
    orderBy("createdAt", "desc"),
    limit(30)
  );

  stopPostsListener = onSnapshot(postsQuery, snapshot => {
    allPosts = snapshot.docs.map(docSnap => ({
      id: docSnap.id,
      ...docSnap.data()
    }));

    if (loadStatus) {
      loadStatus.textContent = `${allPosts.length} recent discussion${allPosts.length === 1 ? "" : "s"}`;
    }
    renderPosts();
  }, error => {
    console.error("Forum listener failed:", error);
    if (loadStatus) {
      loadStatus.textContent = `Could not load discussions: ${error.message}`;
    }
  });
}

if (form && postsList) {
  observeAuth(user => {
    currentUser = user;

    if (!configured || !db) {
      if (submitButton) submitButton.disabled = true;
      showPostStatus("The discussion forum is temporarily unavailable.");
      return;
    }

    if (!user) {
      if (submitButton) submitButton.disabled = true;
      showPostStatus("Please sign in to start a discussion or reply.");
      return;
    }

    if (submitButton) submitButton.disabled = false;
    showPostStatus("");
    startPostsListener();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !configured || !db) {
      showPostStatus("Please sign in before publishing.");
      return;
    }

    const category = $("forum-category").value;
    const title = $("forum-title").value.trim();
    const body = $("forum-body").value.trim();

    if (!title || !body) {
      showPostStatus("Please enter both a title and discussion text.");
      return;
    }

    submitButton.disabled = true;
    showPostStatus("Publishing your discussion…");

    try {
      await addDoc(collection(db, "forumPosts"), {
        authorUid: currentUser.uid,
        authorName: currentUser.displayName || "ChemVibe student",
        category,
        title,
        body,
        createdAt: serverTimestamp()
      });

      form.reset();
      showPostStatus("Your discussion has been published.");
    } catch (error) {
      console.error("Forum post failed:", error);
      showPostStatus(`Could not publish discussion: ${error.message}`);
    } finally {
      submitButton.disabled = !currentUser;
    }
  });

  filterSelect?.addEventListener("change", renderPosts);
}
