const MODULE_ID = "animated-emojis";

const EMOJIS = [
  "blush", "drool", "grin-swat", "grin", "head-nod", "head-shake",
  "heart-eyes", "joy", "kissing", "laughing", "loudly-crying",
  "melting", "mouth-none", "pensiv", "pleading", "rage",
  "rolling-eyes", "sad", "screaming", "sick", "smile", "wink"
];

let activeWheel = null;
const activeEmojis = [];

// Socket registration
Hooks.once("ready", () => {
  if (game.socket) {
    game.socket.on(`module.${MODULE_ID}`, (data) => {
      if (data.action === "playEmoji") {
        playEmojiAboveToken(data.tokenId, data.emojiName);
      }
    });
  }
});

// Render Token HUD hook
Hooks.on("renderTokenHUD", (hud, html, data) => {
  const token = hud.object;
  // Make sure token exists and current user has control/ownership
  if (!token || !token.isOwner) return;

  // html is a raw HTMLElement in Foundry v14
  const colRight = html.querySelector(".col.right");
  if (!colRight) return;

  const title = game.i18n.localize("ANIMATED_EMOJIS.HUD_Button");
  const button = document.createElement("div");
  button.className = "control-icon animated-emojis-hud-btn";
  button.title = title;
  button.dataset.action = "animated-emojis";
  button.innerHTML = '<i class="fas fa-smile"></i>';

  colRight.appendChild(button);

  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleEmojiWheel(token, hud);
  });
});

function updateAllActiveEmojis() {
  if (activeEmojis.length === 0 && !activeWheel) return;
  if (activeWheel) activeWheel.updatePosition();
  for (const emoji of activeEmojis) {
    emoji.update();
  }
}

// Register tick handler when canvas is ready
Hooks.on("canvasReady", () => {
  if (canvas && canvas.app && canvas.app.ticker) {
    canvas.app.ticker.remove(updateAllActiveEmojis);
    canvas.app.ticker.add(updateAllActiveEmojis);
  }
});

// Clean up when canvas is torn down (e.g. scene change)
Hooks.on("canvasTearDown", () => {
  if (activeWheel) activeWheel.close();
  while (activeEmojis.length > 0) {
    activeEmojis[0].destroy();
  }
});

function toggleEmojiWheel(token, hud) {
  if (activeWheel) {
    const isSameToken = activeWheel.tokenId === token.id;
    activeWheel.close();
    if (isSameToken) {
      activeWheel = null;
      return;
    }
  }

  activeWheel = new EmojiWheel(token, hud);
  activeWheel.open();
}

class EmojiWheel {
  constructor(token, hud) {
    this.token = token;
    this.hud = hud;
    this.tokenId = token.id;
    this.element = null;
  }

  open() {
    const container = document.createElement("div");
    container.className = "emoji-wheel-container";

    const ring = document.createElement("div");
    ring.className = "emoji-wheel-ring";
    container.appendChild(ring);

    // Red close button in the center
    const centerBtn = document.createElement("div");
    centerBtn.className = "emoji-wheel-center";
    centerBtn.innerHTML = '<i class="fas fa-times"></i>';
    centerBtn.title = game.i18n.localize("ANIMATED_EMOJIS.CloseWheel");
    centerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.close();
    });
    container.appendChild(centerBtn);

    // Emojis radial layout
    const radius = 135; // optimal radius in pixels
    EMOJIS.forEach((emoji, index) => {
      const angle = (index / EMOJIS.length) * 2 * Math.PI - Math.PI / 2; // Start from top
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);

      const item = document.createElement("div");
      item.className = "emoji-wheel-item";
      item.style.left = `calc(50% + ${x}px)`;
      item.style.top = `calc(50% + ${y}px)`;
      item.dataset.emoji = emoji;

      const imgPath = `modules/${MODULE_ID}/emoji/${emoji}.webp`;
      item.innerHTML = `<img src="${imgPath}" alt="${emoji}" />`;

      item.addEventListener("click", (e) => {
        e.stopPropagation();
        this.selectEmoji(emoji);
      });

      container.appendChild(item);
    });

    document.body.appendChild(container);
    this.element = container;

    this.updatePosition();

    // Trigger smooth fade-in/scale-in transition
    setTimeout(() => {
      if (this.element) this.element.classList.add("active");
    }, 10);

    // Click outside handler
    this._clickOutsideHandler = (e) => {
      if (this.element && !this.element.contains(e.target) && !e.target.closest(".animated-emojis-hud-btn")) {
        this.close();
      }
    };
    document.addEventListener("pointerdown", this._clickOutsideHandler, { capture: true });

    // Bulletproof HUD visibility checker
    this._hudInterval = setInterval(() => {
      if (!this.hud.element || !document.body.contains(this.hud.element)) {
        this.close();
      }
    }, 100);
  }

  updatePosition() {
    if (!this.element || !this.token) return;
    const center = this.token.center;
    if (!center) return;
    const coords = canvas.clientCoordinatesFromCanvas(center);
    this.element.style.left = `${coords.x}px`;
    this.element.style.top = `${coords.y}px`;
  }

  selectEmoji(emojiName) {
    // Broadcast playing emoji to all clients via socket
    if (game.socket) {
      game.socket.emit(`module.${MODULE_ID}`, {
        action: "playEmoji",
        tokenId: this.tokenId,
        emojiName: emojiName
      });
    }

    // Play locally
    playEmojiAboveToken(this.tokenId, emojiName);
    this.close();
  }

  close() {
    if (!this.element) return;

    const el = this.element;
    this.element = null;
    activeWheel = null;

    if (this._hudInterval) {
      clearInterval(this._hudInterval);
      this._hudInterval = null;
    }

    el.classList.remove("active");
    document.removeEventListener("pointerdown", this._clickOutsideHandler, { capture: true });

    // Wait for transition to complete before removing from DOM
    setTimeout(() => {
      el.remove();
    }, 300);
  }
}

function playEmojiAboveToken(tokenId, emojiName) {
  const token = canvas.tokens.get(tokenId);
  if (!token) return;

  const emojiPath = `modules/${MODULE_ID}/emoji/${emojiName}.webp`;

  // Create floating emoji container
  const el = document.createElement("div");
  el.className = "animated-emoji-floating";
  el.style.position = "fixed";
  el.style.zIndex = "10000";
  el.style.pointerEvents = "none";
  el.innerHTML = `<img src="${emojiPath}" alt="${emojiName}" />`;
  document.body.appendChild(el);

  const activeEmoji = {
    token,
    element: el,
    update() {
      // Validate that token and its canvas references are still active
      if (!this.token.id || !canvas.tokens.get(this.token.id)) {
        this.destroy();
        return;
      }

      const center = this.token.center;
      if (!center) return;
      const coords = canvas.clientCoordinatesFromCanvas(center);

      const scale = canvas.stage.scale.y;
      const tokenHeight = (this.token.h || this.token.document.height * canvas.grid.size) * scale;
      const size = Math.max(48, Math.min(96, tokenHeight * 0.55)); // scale with zoom, clamp between 48px and 96px

      this.element.style.width = `${size}px`;
      this.element.style.height = `${size}px`;
      this.element.style.left = `${coords.x}px`;
      this.element.style.top = `${coords.y - tokenHeight / 2}px`;
    },
    destroy() {
      const idx = activeEmojis.indexOf(this);
      if (idx > -1) activeEmojis.splice(idx, 1);
      this.element.remove();
    }
  };

  activeEmoji.update();
  activeEmojis.push(activeEmoji);

  // Self-destroy after floating animation completes (3.5 seconds)
  setTimeout(() => {
    // Check if it's still in the active list
    if (activeEmojis.includes(activeEmoji)) {
      activeEmoji.destroy();
    }
  }, 3500);
}
