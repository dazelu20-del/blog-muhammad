(function () {
  const reactions = document.getElementById("reactions");
  const commentForm = document.getElementById("comment-form");

  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta) return meta.getAttribute("content") || "";
    const input = document.querySelector('input[name="csrf_token"]');
    return input ? input.value : "";
  }

  if (reactions) {
    const postId = reactions.dataset.postId;
    reactions.addEventListener("click", async (e) => {
      const btn = e.target.closest(".reaction-btn");
      if (!btn) return;

      const kind = btn.dataset.kind;
      const res = await fetch(`/api/post/${postId}/react`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
        },
        body: JSON.stringify({ kind }),
      });

      if (!res.ok) return;

      const data = await res.json();
      if (!data.ok) return;

      document.getElementById("like-count").textContent = data.counts.like;
      document.getElementById("dislike-count").textContent = data.counts.dislike;

      reactions.querySelectorAll(".reaction-btn").forEach((b) => b.classList.remove("active"));
      if (data.reaction) {
        const active = reactions.querySelector(`[data-kind="${data.reaction}"]`);
        if (active) active.classList.add("active");
      }
    });
  }

  if (commentForm) {
    const postId = reactions ? reactions.dataset.postId : null;
    commentForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const textarea = document.getElementById("comment-body");
      const body = textarea.value.trim();
      if (!body || !postId) return;

      const res = await fetch(`/api/post/${postId}/comment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
        },
        body: JSON.stringify({ body }),
      });

      if (!res.ok) return;

      const data = await res.json();
      if (!data.ok) return;

      const list = document.querySelector(".comment-list");
      const empty = document.querySelector(".comments-section .muted");
      if (empty) empty.remove();

      let ul = list;
      if (!ul) {
        ul = document.createElement("ul");
        ul.className = "comment-list";
        commentForm.parentElement.insertBefore(ul, commentForm);
      }

      const li = document.createElement("li");
      li.className = "comment";
      const bodyP = document.createElement("p");
      bodyP.className = "comment-body";
      bodyP.textContent = data.comment.body;
      const metaP = document.createElement("p");
      metaP.className = "comment-meta";
      metaP.textContent = `${data.comment.author} · ${data.comment.created_at}`;
      li.appendChild(bodyP);
      li.appendChild(metaP);
      ul.appendChild(li);
      textarea.value = "";
    });
  }
})();
