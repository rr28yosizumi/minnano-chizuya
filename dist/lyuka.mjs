// The atlas and the optional sleep overlay share the portrait's crop coordinates.
const expressions = {
  happy: "smile",
  recommend: "smile",
  surprise: "troubled",
  apology: "troubled",
};

export function createPortrait(assets, initialState) {
  const root = document.createElement("span");
  root.className = "portrait lyuka";
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", "店員のリュカ");
  const stage = document.createElement("span");
  stage.className = "lyuka-stage";
  root.append(stage);
  const base = new Image();
  base.alt = "";
  stage.append(base);
  const parts = new Image();
  for (const part of ["gaze", "blush", "half", "closed", "brows", "mouth", "frown", "startle"]) {
    const patch = document.createElement("span");
    patch.className = "lyuka-" + part;
    if (part === "gaze") patch.append(document.createElement("i"));
    stage.append(patch);
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const options = { signal: events.signal };
  base.addEventListener("load", () => {
    stage.style.setProperty("--portrait-image", 'url("' + base.currentSrc + '")');
  }, options);
  let state = initialState;
  let visible = false;
  let active = false;
  let sleeping = false;
  let wakeTimer;
  let smiling = false;
  let greeted = false;
  let restoreLine;
  let blinkTimer, idleTimer, reactionTimer, frame;

  function prepare() {
    if (!base.src) {
      base.sizes = document.body.dataset.page === "home"
        ? "(max-width: 700px) 47vw, 39vw" : "(max-width: 700px) 62px, 330px";
      base.srcset = assets.get("lyuka-v2-360.webp") + " 360w, " +
        assets.get("lyuka-v2-900.webp") + " 900w";
      base.src = assets.get("lyuka-v2-360.webp");
    }
    if (parts.src) return;
    const sleepUrl = assets.get("lyuka-v2-sleep.webp");
    if (sleepUrl) {
      const sleep = new Image();
      sleep.alt = "";
      sleep.className = "lyuka-sleep";
      sleep.src = sleepUrl;
      // Keep the base visible even with an old manifest or a missing overlay.
      sleep.decode().then(() => {
        if (!events.signal.aborted) stage.append(sleep);
      }).catch(() => {});
    }
    parts.src = assets.get("lyuka-v2-parts.webp");
    Promise.all([base.decode(), parts.decode()]).then(() => {
      if (events.signal.aborted) return;
      stage.style.setProperty("--parts", 'url("' + parts.src + '")');
      showFace();
    }).catch(() => {
      // A failed optional atlas must not hide the static portrait.
      if (!base.naturalWidth) base.removeAttribute("srcset");
    });
  }

  function expression() {
    if (smiling) return "wink";
    if (sleeping) return "sleepy";
    if (wakeTimer) return "waking";
    const face = expressions[state] || "normal";
    return face === "smile" && stage.dataset.attention ? "normal" : face;
  }

  function showFace(talk = false) {
    if (document.body.dataset.clerk === "hidden") return;
    prepare();
    const face = expression();
    stage.dataset.face = face;
    const mouth = stage.querySelector(".lyuka-mouth");
    for (const animation of mouth.getAnimations()) animation.cancel();
    if (active && (talk || !greeted) && face === "normal" && stage.style.getPropertyValue("--parts")) {
      greeted = true;
      mouth.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 0 }], {
        duration: 260, iterations: 3, easing: "steps(1, end)",
      });
    }
  }

  function scheduleBlink() {
    blinkTimer = setTimeout(() => {
      if (stage.dataset.face === "normal") {
        stage.querySelector(".lyuka-half").animate(
          [{ opacity: 1 }, { opacity: 1 }], 180);
        stage.querySelector(".lyuka-closed").animate(
          [{ opacity: 1 }, { opacity: 1 }], { delay: 40, duration: 90 });
      }
      scheduleBlink();
    }, 3200 + Math.random() * 3600);
  }

  function wake() {
    if (!active) return;
    if (sleeping) {
      sleeping = false;
      wakeTimer = setTimeout(() => {
        wakeTimer = null;
        showFace();
      }, 430);
      showFace();
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (state !== "idle" && state !== "welcome") return;
      sleeping = true;
      // A blink already in progress must not show through the transparent crop.
      for (const layer of stage.querySelectorAll(".lyuka-half, .lyuka-closed")) {
        for (const animation of layer.getAnimations()) animation.cancel();
      }
      resetLook();
      showFace();
    }, 45000);
  }

  function endReaction() {
    clearTimeout(reactionTimer);
    smiling = false;
    restoreLine?.();
    restoreLine = null;
  }

  function refresh() {
    const enabled = visible && !document.hidden && !reduced.matches &&
      document.body.dataset.clerk === "full";
    if (active === enabled || (enabled && events.signal.aborted)) return;
    active = enabled;
    root.classList.toggle("moving", active);
    if (active) {
      scheduleBlink();
      wake();
    } else {
      clearTimeout(blinkTimer);
      clearTimeout(idleTimer);
      clearTimeout(wakeTimer);
      wakeTimer = null;
      endReaction();
      sleeping = false;
      resetLook();
      for (const animation of root.getAnimations({ subtree: true })) animation.cancel();
    }
    showFace();
  }

  let pointer, attentionTimer, bookSmile;
  function clearAttention() {
    clearTimeout(attentionTimer);
    bookSmile?.cancel();
    bookSmile = null;
  }
  function resetLook() {
    cancelAnimationFrame(frame);
    frame = null;
    clearAttention();
    delete stage.dataset.attention;
    stage.dataset.face = expression();
    for (const key of ["--lean", "--look-x", "--look-y"]) stage.style.removeProperty(key);
  }

  function attention(next) {
    if (stage.dataset.attention === next) return;
    clearAttention();
    stage.dataset.attention = next;
    stage.dataset.face = expression();
    if (next === "free") return;
    // A quick pass across the shelf shouldn't trigger a smile on every book.
    attentionTimer = setTimeout(() => {
      if (stage.dataset.face !== "normal") return;
      stage.querySelector(".lyuka-closed").animate(
        [{ opacity: 1 }, { opacity: 1 }], next === "shy" ? 190 : 120);
      if (next === "book") bookSmile = stage.querySelector(".lyuka-mouth").animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], 680);
    }, 240);
  }

  function follow(x, y, book) {
    if (!active) return;
    pointer = { x, y, book };
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (document.getElementById("reader")?.open) return;
      wake();
      const bounds = root.getBoundingClientRect();
      const dx = pointer.x - bounds.left - bounds.width * 0.47;
      const dy = pointer.y - bounds.top - bounds.height * 0.36;
      const shy = !pointer.book && Math.hypot(dx, dy) < bounds.width * 0.35;
      attention(shy ? "shy" : pointer.book ? "book" : "free");
      // Saturate smoothly at the edge of the eye opening. Values are atlas percentages.
      const horizontal = Math.tanh(dx / (innerWidth * 0.32));
      const vertical = shy ? 0.95 : Math.tanh(dy / (innerHeight * 0.4));
      stage.style.setProperty("--look-x", (horizontal * 1.95).toFixed(2) + "%");
      stage.style.setProperty("--look-y", (vertical * 1.1).toFixed(2) + "%");
      stage.style.setProperty("--lean", (shy ? -1.35 : horizontal * 1.15).toFixed(2) + "deg");
    });
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  observer.observe(root);
  document.addEventListener("visibilitychange", refresh, options);
  reduced.addEventListener("change", refresh, options);
  document.addEventListener("pointermove", event => {
    if (active && event.pointerType === "mouse")
      follow(event.clientX, event.clientY, !!event.target.closest(".edition-book"));
  }, options);
  document.addEventListener("pointerdown", wake, options);
  window.addEventListener("resize", resetLook, options);
  window.addEventListener("blur", resetLook, options);
  window.addEventListener("scroll", resetLook, options);
  document.addEventListener("pointerout", event => {
    if (!event.relatedTarget) resetLook();
  }, options);
  document.addEventListener("keydown", wake, options);
  document.addEventListener("focusin", event => {
    const card = event.target.closest(".edition-book");
    if (active && card) {
      const bounds = card.getBoundingClientRect();
      follow(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2, true);
    } else resetLook();
  }, options);
  showFace();
  return {
    root,
    setState(next) {
      endReaction();
      // The rotating shelf changes the line without any visitor interaction.
      const unchanged = next === state;
      state = next;
      if (!unchanged) wake();
      showFace(true);
    },
    celebrate(message) {
      if (!active) return;
      endReaction();
      const line = root.parentElement.querySelector(".line");
      const original = line.textContent;
      line.textContent = message;
      restoreLine = () => { line.textContent = original; };
      wake();
      smiling = true;
      showFace();
      stage.animate([{ translate: "0 0" }, { translate: "0 0.8%" }, { translate: "0 0" }],
        { duration: 450, easing: "ease-in-out" });
      reactionTimer = setTimeout(() => {
        endReaction();
        showFace();
      }, 1200);
    },
    updateMode() {
      refresh();
      showFace();
    },
    destroy() {
      events.abort();
      visible = false;
      refresh();
      observer.disconnect();
    },
  };
}
