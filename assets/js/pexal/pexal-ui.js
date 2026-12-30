(() => {
    const STYLE_ID = "pexal-ui-style";
    const CHAT_ID = "pexal-chat-widget";
    const LAB_ID = "pexal-lab-dropdown";
    const SESSION_KEY = "pexal_chat_session_v1";
    const SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes

    let pendingChat = false;
    let pendingLab = false;
    let ready = false;
    let api = null;
    let springRaf = null;
    let bootPromise = null;

    const CSS = `
  #${CHAT_ID} {
    position: fixed;
    right: 16px;
    bottom: calc(92px + env(safe-area-inset-bottom, 0px));
    width: min(380px, calc(100vw - 24px));
    max-height: min(520px, calc(100dvh - 120px));
    display: flex;
    flex-direction: column;
    border-radius: 28px;
    corner-shape: squircle;
    overflow: hidden;
    font-family: inherit;
    z-index: 2147483000;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform-origin: 100% 100%;
    will-change: transform, opacity;
    background: linear-gradient(180deg, rgba(255, 240, 246, 0.88), rgba(255, 224, 235, 0.82));
    border: 1px solid rgba(252, 143, 176, 0.45);
    box-shadow: var(--lg-ombre, 0 18px 50px rgba(216, 124, 152, 0.28));
    -webkit-backdrop-filter: blur(20px) saturate(150%);
    backdrop-filter: var(--lg-filtre, blur(20px) saturate(150%));
  }
  #${CHAT_ID}.open, #${CHAT_ID}.animating {
    visibility: visible;
    pointer-events: auto;
  }
  @media (min-width: 768px) {
    #${CHAT_ID} {
      right: 24px;
      bottom: 24px;
      max-height: min(560px, calc(100vh - 48px));
    }
  }
  @media (prefers-color-scheme: dark) {
    #${CHAT_ID} {
      color: #fff;
      background: linear-gradient(180deg, rgba(46, 16, 29, 0.9), rgba(26, 10, 18, 0.88));
      border-color: rgba(252, 143, 176, 0.28);
    }
  }

  .pexal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    border-bottom: 1px solid rgba(252, 143, 176, 0.25);
    font-size: 13px;
    font-weight: 700;
    gap: 8px;
  }
  .pexal-title { display: flex; align-items: center; gap: 8px; }
  .pexal-dot { width: 8px; height: 8px; border-radius: 50%; background: #FC8FB0; }
  .pexal-actions { display: flex; align-items: center; gap: 4px; }
  .pexal-btn-icon {
    appearance: none; background: transparent; border: none; color: inherit;
    font-size: 13px; font-weight: 700; line-height: 1; cursor: pointer;
    padding: 5px 8px; border-radius: 999px;
  }
  .pexal-btn-icon:hover { background: rgba(252, 143, 176, 0.28); }
  .pexal-close { font-size: 18px; padding: 3px 8px; }

  .pexal-log {
    flex: 1; overflow-y: auto; padding: 12px;
    display: flex; flex-direction: column; gap: 8px; overscroll-behavior: contain;
  }
  .pexal-msg {
    max-width: 85%; padding: 9px 13px; border-radius: 18px;
    font-size: 13px; line-height: 1.35; word-break: break-word;
  }
  .pexal-msg.user {
    align-self: flex-end;
    background: #FC8FB0;
    color: #fff;
    border-bottom-right-radius: 6px;
    box-shadow: 0 6px 16px rgba(252, 143, 176, 0.35);
  }
  .pexal-msg.bot {
    align-self: flex-start;
    background: rgba(252, 143, 176, 0.22);
    border: 1px solid rgba(252, 143, 176, 0.38);
    color: #4a1226;
    border-bottom-left-radius: 6px;
  }
  @media (prefers-color-scheme: dark) {
    .pexal-msg.bot {
      background: rgba(252, 143, 176, 0.2);
      border-color: rgba(252, 143, 176, 0.32);
      color: #ffe6ef;
    }
  }

  .pexal-message-actions {
    display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;
  }
  .pexal-message-action {
    appearance: none; border: 1px solid rgba(252, 143, 176, 0.45);
    border-radius: 999px; padding: 5px 10px; background: rgba(255, 255, 255, 0.7);
    color: inherit; font-size: 11px; font-weight: 700; cursor: pointer;
  }
  .pexal-message-action:hover { background: #FC8FB0; color: #fff; }
  .pexal-message-action:disabled { opacity: .55; cursor: default; }

  .pexal-form {
    display: flex; gap: 8px; padding: 10px;
    border-top: 1px solid rgba(252, 143, 176, 0.25);
  }
  .pexal-input {
    flex: 1; min-width: 0; border: 1px solid rgba(252, 143, 176, 0.45);
    border-radius: 999px; padding: 9px 13px; font-size: 13px;
    background: rgba(255, 255, 255, 0.85); color: #111; outline: none;
  }
  @media (prefers-color-scheme: dark) {
    .pexal-input { background: rgba(255, 255, 255, 0.08); color: #fff; }
  }
  .pexal-send {
    appearance: none; border: none; border-radius: 999px;
    padding: 0 14px; font-size: 13px; font-weight: 700;
    background: #FC8FB0; color: #fff; cursor: pointer;
  }

  .pexal-clarify {
    flex: none; padding: 10px; border-top: 1px solid rgba(252, 143, 176, 0.25);
    background: rgba(255, 255, 255, 0.35); color: #4a1226;
  }
  .pexal-clarify[hidden] { display: none; }
  .pexal-clarify-title { display: block; font-size: 12px; font-weight: 700; }
  .pexal-clarify-options {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px; margin-top: 8px; max-height: 160px; overflow-y: auto;
  }
  .pexal-clarify-option {
    appearance: none; border: 1px solid rgba(252, 143, 176, 0.45);
    border-radius: 12px; padding: 7px 9px; background: rgba(255, 255, 255, 0.75);
    color: inherit; font-size: 12px; line-height: 1.25; cursor: pointer; text-align: left;
  }
  .pexal-clarify-option:hover { background: #FC8FB0; color: #fff; }
  @media (prefers-color-scheme: dark) {
    .pexal-clarify { background: rgba(255, 255, 255, 0.06); color: #ffe6ef; }
    .pexal-clarify-option { background: rgba(255, 255, 255, 0.08); }
  }

  #${LAB_ID} {
    position: fixed; right: 16px; top: 16px;
    width: min(320px, calc(100vw - 32px));
    display: none; flex-direction: column; gap: 8px; padding: 12px;
    border-radius: 20px; corner-shape: squircle;
    background: rgba(28, 12, 20, 0.94); color: #ffe6ef;
    border: 1px solid rgba(252, 143, 176, 0.35);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
    z-index: 2147483001;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px;
  }
  #${LAB_ID}.open { display: flex; }
  #${LAB_ID} select, #${LAB_ID} input, #${LAB_ID} button {
    font-family: inherit; font-size: 11px; border-radius: 10px;
    border: 1px solid rgba(252, 143, 176, 0.35);
    background: rgba(255, 255, 255, 0.08); color: #fff; padding: 6px 8px;
  }
  #${LAB_ID} button { background: #FC8FB0; color: #111; font-weight: 700; border: none; cursor: pointer; }
  #${LAB_ID} pre {
    margin: 0; max-height: 180px; overflow: auto;
    background: rgba(0, 0, 0, 0.45); padding: 8px; border-radius: 10px;
  }
  `;

    // ─── Mascotte Pexal ───
    const MASCOT_CSS = `
  .pexal-stage { display: flex; justify-content: center; flex: none; height: 114px; padding-top: 4px; }
  .pexal-mascot { width: 136px; height: 114px; overflow: visible; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .pexal-mascot .fx { display: none; }
  .pexal-mascot .fx * { transform-box: fill-box; transform-origin: center; }
  .pexal-mascot[data-emo="triste"] .fx-larme, .pexal-mascot[data-emo="amour"] .fx-coeur,
  .pexal-mascot[data-emo="rire"] .fx-eclat, .pexal-mascot[data-emo="surpris"] .fx-eclat,
  .pexal-mascot[data-emo="inquiet"] .fx-sueur, .pexal-mascot[data-emo="confus"] .fx-question,
  .pexal-mascot[data-emo="colere"] .fx-rage, .pexal-mascot[data-emo="reflechit"] .fx-points,
  .pexal-mascot[data-emo="dodo"] .fx-zzz { display: inline; }
  .pexal-mascot .fx-joue { transform-box: fill-box; transform-origin: center; }
  .pexal-mascot[data-emo="amour"] .fx-joue, .pexal-mascot[data-emo="content"] .fx-joue,
  .pexal-mascot[data-emo="rire"] .fx-joue { display: inline; animation: pxBlush .45s ease-out both; }
  .fx-larme path { animation: pxTombe 1.3s ease-in infinite; }
  .fx-sueur path { animation: pxTombe 1.8s ease-in infinite; }
  .fx-coeur path, .fx-zzz text { animation: pxMonte 2s ease-out infinite both; }
  .fx-eclat path, .fx-rage path, .fx-question text { animation: pxPouls .9s ease-in-out infinite; }
  .fx-points circle { animation: pxPouls .9s ease-in-out infinite; }
  .pexal-mascot .fx :nth-child(2) { animation-delay: .35s; }
  .pexal-mascot .fx :nth-child(3) { animation-delay: .7s; }
  @keyframes pxBlush { 0% { opacity: 0; transform: scale(.72); } 100% { opacity: .75; transform: scale(1); } }
  @keyframes pxTombe { 0% { transform: translateY(-4px) scale(.4); opacity: 0; } 30% { opacity: 1; } 100% { transform: translateY(46px); opacity: 0; } }
  @keyframes pxMonte { 0% { transform: translateY(18px) scale(.4); opacity: 0; } 35% { opacity: 1; } 100% { transform: translateY(-30px) scale(1.1); opacity: 0; } }
  @keyframes pxPouls { 0%, 100% { transform: scale(.8); opacity: .6; } 50% { transform: scale(1.15); opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .pexal-mascot .fx, .pexal-mascot .fx * { animation: none !important; } }
  `;

    const HEART = "M0 20C-34 -2 -26 -32 -10 -30C-4 -29 0 -24 0 -19C0 -24 4 -29 10 -30C26 -32 34 -2 0 20Z";
    const MASCOT_SVG = `
  <svg class="pexal-mascot" viewBox="-30 -30 266 250" role="img" aria-label="Mascotte Pexal" data-emo="neutre">
    <defs>
      <radialGradient id="pexal-portal-blush-gradient">
        <stop offset="0%" stop-color="#F2618F" stop-opacity=".5"/>
        <stop offset="55%" stop-color="#F2618F" stop-opacity=".22"/>
        <stop offset="100%" stop-color="#F2618F" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <g data-body>
      <!-- Tête ronde -->
      <circle data-head cx="103" cy="103" r="103" fill="#FC8FB0"/>
      <g class="fx fx-joue">
        <ellipse cx="34" cy="140" rx="25" ry="15" fill="url(#pexal-portal-blush-gradient)"/>
        <ellipse cx="172" cy="140" rx="25" ry="15" fill="url(#pexal-portal-blush-gradient)"/>
      </g>

      <!-- Visage d'origine -->
      <g data-face>
        ${[0, 1].map(i => `<g data-eye="${i}" fill="#fff">
          <rect x="-26.5" y="-41.5" width="53" height="83" rx="26.5"/>
          <path data-arc style="display:none" fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round" d="M-25 12Q0 -28 25 12"/>
          <path data-heart style="display:none" d="${HEART}" transform="scale(1.15)"/>
        </g><path data-brow="${i}" style="opacity:0" d="M-22 0Q0 -7 22 0" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/>`).join("")}
      </g>

      <g class="fx fx-larme" fill="#7CC8FF"><path d="M50 122q-13 18 0 24q13-6 0-24"/><path d="M156 122q-13 18 0 24q13-6 0-24"/></g>
      <g class="fx fx-sueur" fill="#9BD6FF"><path d="M184 30q-17 24 0 32q17-8 0-32"/></g>
    </g>
    <g class="fx fx-coeur" fill="#FF4F86"><path transform="translate(4 30) scale(.7)" d="${HEART}"/><path transform="translate(208 50) scale(.55)" d="${HEART}"/><path transform="translate(190 0) scale(.45)" d="${HEART}"/></g>
    <g class="fx fx-eclat" stroke="#FFC94D" stroke-width="8" stroke-linecap="round" fill="none"><path d="M-12 24l22 12M2 2l14 18"/><path d="M218 24l-22 12M204 2l-14 18"/></g>
    <g class="fx fx-rage" stroke="#E5345F" stroke-width="8" stroke-linecap="round" fill="none"><path d="M180 6q10 10 0 20M214 6q-10 10 0 20M187 -1q10 10 20 0M187 33q10-10 20 0"/></g>
    <g class="fx fx-question" fill="#E95F8C" font-size="62" font-weight="800"><text x="188" y="42">?</text></g>
    <g class="fx fx-points" fill="#E95F8C"><circle cx="180" cy="28" r="7"/><circle cx="201" cy="14" r="9"/><circle cx="224" cy="0" r="11"/></g>
    <g class="fx fx-zzz" fill="#E95F8C" font-weight="800"><text x="174" y="40" font-size="30">z</text><text x="194" y="18" font-size="40">z</text><text x="212" y="0" font-size="48">Z</text></g>
  </svg>`;

    // w/h : yeux, y : hauteur du regard, by/ba/bo : sourcils
    const BASE = { w: 53, h: 83, y: 100, by: 36, ba: 0, bo: 0, tilt: 0 };
    const EMOTIONS = {
        neutre: {},
        content: { y: 85 },
        rire: { eye: "arc", y: 88 },
        amour: { eye: "heart", y: 88 },
        triste: { h: 62, w: 48, y: 100, by: 50, ba: -20, bo: 1, tilt: -6 },
        colere: { h: 46, y: 100, by: 62, ba: 24, bo: 1 },
        surpris: { w: 58, h: 94, y: 88, by: 24, bo: 1 },
        inquiet: { w: 44, h: 64, y: 96, by: 45, ba: -15, bo: 1 },
        confus: { y: 92, by: 36, bo: 1, tilt: 9 },
        reflechit: { h: 66, y: 82, bo: 1, by: 34, tilt: -5 },
        dodo: { h: 9, y: 105, tilt: 8 }
    };

    function createMascot(chat) {
        const svg = chat.querySelector(".pexal-mascot");
        const q = (s) => svg.querySelector(s);
        const body = q("[data-body]");
        const face = q("[data-face]");
        const eyes = [0, 1].map(i => q(`[data-eye="${i}"]`));
        const brows = [0, 1].map(i => q(`[data-brow="${i}"]`));
        const calm = matchMedia("(prefers-reduced-motion: reduce)");

        const cur = { ...BASE };
        let emo = "neutre", raf = null, revertAt = 0, lastActive = performance.now();
        let blinkAt = lastActive + 1500, blinkStart = -1e4, winkUntil = 0, hopStart = -1e4;
        let spinStart = -1e4, spinTurns = 1, spinDir = 1;
        let pokeStart = -1e4, pokeDir = 1;
        let gx = 0, gy = 0, tx = 0, ty = 0, wanderAt = 0, lockGazeUntil = 0;
        let drawnAt = 0;

        const triggerSpin = (now, turns = 1) => {
            if (calm.matches) return;
            if (now - spinStart < 1450 * spinTurns) return;
            spinStart = now;
            spinTurns = turns;
            spinDir = Math.random() < 0.5 ? -1 : 1;
        };

        const triggerPoke = (now, dir = null) => {
            if (calm.matches) return;
            pokeStart = now;
            pokeDir = dir ?? (Math.random() < 0.5 ? -1 : 1);
            lastActive = now;
            winkUntil = now + 450;
        };

        const set = (name, ms = 4200) => {
            const now = performance.now();
            emo = EMOTIONS[name] ? name : "neutre";
            svg.dataset.emo = emo;
            revertAt = emo === "neutre" || emo === "dodo" ? 0 : now + ms;
            if (emo !== "dodo") lastActive = now;
            if (["rire", "surpris", "amour", "content"].includes(emo)) hopStart = now;
            if (["rire", "surpris", "amour"].includes(emo) && Math.random() < 0.2) triggerSpin(now, 1);
            else if (emo === "colere" && Math.random() < 0.2) triggerSpin(now, 1);
            start();
        };

        function schedule() {
            if (raf) return;
            const delay = calm.matches ? 250 : emo === "dodo" ? 150 : 33;
            raf = setTimeout(() => {
                raf = null;
                frame(performance.now());
            }, delay);
        }

        const frame = (now) => {
            if (document.hidden || !svg.isConnected || !(chat.classList.contains("open") || chat.classList.contains("animating"))) {
                raf = null;
                return;
            }
            const k60 = Math.min(6, (now - drawnAt) / (1000 / 60));
            drawnAt = now;
            if (revertAt && now > revertAt) set("neutre");
            if (emo === "neutre" && now - lastActive > 40000) set("dodo");

            const target = { ...BASE, ...EMOTIONS[emo] };
            const ease = 1 - Math.pow(1 - 0.18, k60);
            for (const k in BASE) cur[k] += (target[k] - cur[k]) * ease;

            if (now > blinkAt) {
                blinkStart = now;
                blinkAt = now + (Math.random() < 0.2 ? 280 : 2200 + Math.random() * 3600);
            }
            const b = (now - blinkStart) / 140;
            const lid = b < 1 ? Math.abs(1 - 2 * b) : 1;

            if (now > wanderAt && now > lockGazeUntil) {
                const still = Math.random() < 0.4;
                tx = still ? 0 : (Math.random() - 0.5) * 22;
                ty = still ? 0 : (Math.random() - 0.5) * 12;
                wanderAt = now + 900 + Math.random() * 2200;
            }
            const gaze = 1 - Math.pow(1 - 0.08, k60);
            gx += (tx - gx) * gaze;
            gy += (ty - gy) * gaze;

            const move = calm.matches ? 0 : 1;
            const t = now / 1000;
            const hop = (now - hopStart) / 600;
            const jump = hop < 1 ? -Math.abs(Math.sin(hop * Math.PI * 2)) * 10 * (1 - hop) : 0;
            const shake = emo === "colere" ? Math.sin(t * 32) * 1.5 : emo === "rire" ? Math.sin(t * 18) * 1 : 0;
            const bob = Math.sin(t * (emo === "dodo" ? 1.1 : 1.8)) * 2.5;
            const breathe = Math.sin(t * 1.8) * 0.008 * move;

            const pokeDur = 620;
            const pk = (now - pokeStart) / pokeDur;
            let pokeX = 0, pokeTilt = 0, squashX = 1, squashY = 1;
            if (move && pk < 1) {
                const env = Math.exp(-pk * 4.5);
                const wave = Math.sin(pk * Math.PI * 3.5);
                pokeX = wave * 12 * pokeDir * env;
                pokeTilt = wave * 7 * pokeDir * env;
                const impact = Math.sin(Math.min(1, pk * 3) * Math.PI);
                squashX = 1 + impact * 0.08 * (1 - pk);
                squashY = 1 - impact * 0.06 * (1 - pk);
            }

            const spinDur = 1800 * spinTurns;
            const sp = (now - spinStart) / spinDur;
            let cosT = 1, sinT = 0;
            if (move && sp < 1) {
                const sEnv = sp < 0.5 ? 2 * sp * sp : 1 - Math.pow(-2 * sp + 2, 2) / 2;
                const theta = sEnv * Math.PI * 2 * spinTurns * spinDir;
                cosT = Math.cos(theta);
                sinT = Math.sin(theta);
            }

            const faceTilt = Math.max(-12, Math.min(12,
                Math.sin(t * 0.8) * 3 + gx * 0.35 + pokeTilt * 0.25 + cur.tilt * 0.35
            )) * move;

            body.setAttribute("transform",
                `translate(${shake * move + pokeX} ${(bob + jump) * move}) rotate(${cur.tilt + Math.sin(t * 0.8) * 1.2 * move + pokeTilt} 103 103) ` +
                `translate(103 206) scale(${(1 - breathe) * squashX} ${(1 + breathe) * squashY}) translate(-103 -206)`);


            if (cosT >= 0) {
                face.style.display = "";
                const faceScaleX = Math.max(0.16, cosT);
                face.setAttribute("transform", `translate(${103 + gx + sinT * 24} ${gy}) scale(${faceScaleX} 1) translate(-103 0) rotate(${faceTilt} 103 103)`);
            } else {
                face.style.display = "none";
            }

            const winking = now < winkUntil;
            eyes.forEach((g, i) => {
                const x = i ? 143 : 63;
                const type = winking && i === 1 ? "arc" : EMOTIONS[emo].eye || "pill";
                const big = emo === "confus" && i === 1 ? 0.75 : 1;
                const h = Math.max(7, cur.h * big * (emo === "dodo" ? 1 : lid));
                const w = cur.w * big;
                const beat = type === "heart" ? 1 + Math.sin(t * 8) * 0.08 * move : 1;
                const squash = type === "pill" ? 1 : Math.max(0.15, lid);
                g.setAttribute("transform", `translate(${x} ${cur.y}) scale(${beat} ${beat * squash})`);
                const [rect, arc, heart] = g.children;
                rect.setAttribute("x", -w / 2);
                rect.setAttribute("y", -h / 2);
                rect.setAttribute("width", w);
                rect.setAttribute("height", h);
                rect.setAttribute("rx", Math.min(w, h) / 2);
                rect.style.display = type === "pill" ? "" : "none";
                arc.style.display = type === "arc" ? "" : "none";
                heart.style.display = type === "heart" ? "" : "none";

                const side = i ? -1 : 1;
                const raised = emo === "confus" && i === 0 ? -14 : 0;
                brows[i].setAttribute("transform", `translate(${x} ${cur.by + raised}) rotate(${cur.ba * side})`);
                brows[i].style.opacity = cur.bo;
            });

            schedule();
        };

        function start() {
            schedule();
        }

        document.addEventListener("visibilitychange", () => {
            if (document.hidden) {
                clearTimeout(raf);
                raf = null;
                return;
            }
            if (chat.classList.contains("open") || chat.classList.contains("animating")) start();
        });

        const look = (x, y, ms) => {
            tx = x;
            ty = y;
            lockGazeUntil = wanderAt = performance.now() + ms;
        };

        const wake = () => {
            lastActive = performance.now();
            if (emo === "dodo") set("surpris", 900);
        };

        chat.addEventListener("pointermove", (e) => {
            const r = svg.getBoundingClientRect();
            const clamp = (v, m) => Math.max(-m, Math.min(m, v));
            wake();
            look(clamp((e.clientX - r.left - r.width / 2) / 10, 13), clamp((e.clientY - r.top - r.height / 2) / 16, 9), 1200);
        });
        chat.querySelector(".pexal-input").addEventListener("input", (e) => {
            wake();
            look(Math.min(13, -10 + e.target.value.length * 0.7), 10, 1500);
        });
        svg.addEventListener("click", (e) => {
            const now = performance.now();
            const r = svg.getBoundingClientRect();
            const dir = e.clientX < r.left + r.width / 2 ? 1 : -1;
            triggerPoke(now, dir);
            set(["rire", "amour", "surpris", "content"][Math.floor(Math.random() * 4)], 2200);
            if (Math.random() < 0.25) triggerSpin(now, 1);
        });

        return {
            set,
            poke(dir) {
                triggerPoke(performance.now(), dir);
                start();
            },
            spin(turns = 1) {
                triggerSpin(performance.now(), turns);
                start();
            },
            wink(delay = 350) {
                set("content", delay + 1800);
                setTimeout(() => {
                    winkUntil = performance.now() + 650;
                    start();
                }, delay);
            }
        };
    }

    function feelingFromText(text) {
        const raw = String(text);
        const t = ` ${raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ")} `;
        const has = (words) => new RegExp(` (${words}) `).test(t);
        if (/😂|🤣/u.test(raw) || has("mdr|ptdr|lol|xptdr|ha(ha)+|trop drole")) return "rire";
        if (/❤|😍|🥰|<3/u.test(raw) || has("je t aime|jtm|j adore|bisous?|calin")) return "amour";
        if (/😡|🤬/u.test(raw) || has("enerve[es]?|marre|rage|furieux|furieuse|saoule|soule|chiant|arnaque")) return "colere";
        if (/😢|😭|🙁|:\(/u.test(raw) || has("triste|deprime[es]?|je pleure|decue?|dommage|pas bien|pas content[es]?|ca va pas")) return "triste";
        if (has("stress|stressee?|peur|inquiete?|bug|bugue|erreur|marche pas|fonctionne pas|probleme|bloquee?|plante")) return "inquiet";
        if (has("bonne nuit|dodo|fatiguee?|je dors")) return "dodo";
        if (/😮|😲|\?!|!!/u.test(raw) || has("wow|waouh|omg|incroyable|serieux|no way")) return "surpris";
        if (/😀|😄|😊|🙂|🎉|🔥|:\)/u.test(raw) || has("genial|super|cool|trop bien|parfait|top|merci|mrc|bravo|content[es]?|heureux|heureuse")) return "content";
        return null;
    }

    const INTENT_FEELINGS = {
        AMOUR: "amour", BLAGUE: "rire", INSULTE: "triste", PROBLEME: "inquiet",
        SALUTATION: "content", CA_VA: "content", MERCI: "content", AIDE: "content", IDENTITE: "content", INFO: "content",
        PRECISER: "confus", HORS_SUJET: "confus", CHELOU: "confus",
        PROPOSITION: "surpris", REFUS: "neutre", ECRAN: "content", CLIC: "content", COPIER: "content",
        MEDIA: "content", COMPTE: "content", SORTIE: "content", THEME: "content", COLLER: "content",
        CONFIRMATION: "inquiet", ACTION: "content"
    };

    function makeSessionId() {
        return `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    }

    function defaultSession(open = false) {
        return {
            sessionId: makeSessionId(),
            open: Boolean(open),
            updatedAt: Date.now(),
            messages: []
        };
    }

    function loadSession() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            if (!raw) return defaultSession(false);
            const parsed = JSON.parse(raw);
            const updatedAt = Number(parsed?.updatedAt || 0);
            if (!updatedAt || Date.now() - updatedAt > SESSION_TTL_MS) {
                localStorage.removeItem(SESSION_KEY);
                return defaultSession(false);
            }
            return {
                sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : makeSessionId(),
                open: Boolean(parsed.open),
                updatedAt,
                messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-60) : []
            };
        } catch {
            return defaultSession(false);
        }
    }

    function saveSession(session) {
        try {
            session.updatedAt = Date.now();
            session.messages = (session.messages || []).slice(-60);
            localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        } catch {
            // Ignore quota / accès bloqué
        }
    }

    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement("style");
        s.id = STYLE_ID;
        s.textContent = CSS + MASCOT_CSS;
        (document.head || document.documentElement).appendChild(s);
    }

    function closeMoreMenu() {
        if (typeof window.MMCPMoreMenu?.setOpen === "function") {
            window.MMCPMoreMenu.setOpen(false);
            return;
        }
        const menu = document.getElementById("more-links-menu");
        const wrapper = document.querySelector(".more-dropdown-wrapper");
        if (menu) menu.classList.remove("open", "is-open");
        if (wrapper) wrapper.classList.remove("open");
    }

    async function refreshLiquidGlass() {
        try {
            const mod = await import("/portail/js/liquid-glass.js");
            mod.initLiquidGlassForChromium?.();
        } catch {
            // Ignore si absent
        }
    }

    function ensureEngineBoot(intentsUrl = "/assets/js/pexal/intents.json") {
        if (window.Pexal?.bridge) return Promise.resolve(window.Pexal);
        if (bootPromise) return bootPromise;

        bootPromise = (async () => {
            if (typeof initPexalPortal !== "function") {
                await new Promise((resolve) => {
                    const existing = document.querySelector('script[src*="pexal.js"]');
                    if (existing) {
                        existing.addEventListener("load", resolve, { once: true });
                        existing.addEventListener("error", resolve, { once: true });
                        return;
                    }
                    const s = document.createElement("script");
                    s.src = "/assets/js/pexal/pexal.js";
                    s.onload = resolve;
                    s.onerror = resolve;
                    (document.body || document.documentElement).appendChild(s);
                });
            }
            if (typeof initPexalPortal === "function") {
                try {
                    return await initPexalPortal(intentsUrl);
                } catch {
                    return null;
                }
            }
            return null;
        })().finally(() => {
            bootPromise = null;
        });

        return bootPromise;
    }

    function applyInstantState(chat, open) {
        cancelAnimationFrame(springRaf);
        chat.classList.remove("animating");
        chat.classList.toggle("open", open);
        chat.style.opacity = open ? "1" : "0";
        chat.style.transform = open ? "translate3d(0, 0, 0) scale(1)" : "translate3d(0, 16px, 0) scale(0.84)";
        chat.style.borderRadius = "28px";
    }

    function animateSpring(chat, open, onDone) {
        cancelAnimationFrame(springRaf);
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const from = open ? { s: 0.72, y: 22, r: 44, o: 0 } : { s: 1, y: 0, r: 28, o: 1 };
        const to = open ? { s: 1, y: 0, r: 28, o: 1 } : { s: 0.84, y: 16, r: 40, o: 0 };

        if (reduced) {
            applyInstantState(chat, open);
            onDone?.();
            return;
        }

        const k = open ? 290 : 340;
        const c = open ? 22 : 2 * Math.sqrt(340);
        const st = {
            s: { x: from.s, v: 0, t: to.s },
            y: { x: from.y, v: 0, t: to.y },
            r: { x: from.r, v: 0, t: to.r },
            o: { x: from.o, v: 0, t: to.o }
        };
        let last = performance.now();
        chat.classList.add("animating");
        if (open) chat.classList.add("open");

        const step = (now) => {
            const dt = Math.min((now - last) / 1000, 0.032) / 4;
            last = now;
            let settled = true;
            for (const key of Object.keys(st)) {
                const p = st[key];
                for (let i = 0; i < 4; i++) {
                    const acc = k * (p.t - p.x) - c * p.v;
                    p.v += acc * dt;
                    p.x += p.v * dt;
                }
                if (Math.abs(p.t - p.x) > 0.015 || Math.abs(p.v) > 0.08) settled = false;
            }
            chat.style.opacity = String(Math.max(0, Math.min(1, st.o.x)));
            chat.style.transform = `translate3d(0, ${st.y.x.toFixed(2)}px, 0) scale(${Math.max(0.5, st.s.x).toFixed(3)})`;
            chat.style.borderRadius = `${Math.max(12, st.r.x).toFixed(1)}px`;

            if (!settled) {
                springRaf = requestAnimationFrame(step);
                return;
            }
            chat.style.opacity = String(to.o);
            chat.style.transform = `translate3d(0, ${to.y}px, 0) scale(${to.s})`;
            chat.style.borderRadius = `${to.r}px`;
            chat.classList.remove("animating");
            chat.classList.toggle("open", open);
            onDone?.();
        };

        chat.style.opacity = String(from.o);
        chat.style.transform = `translate3d(0, ${from.y}px, 0) scale(${from.s})`;
        chat.style.borderRadius = `${from.r}px`;
        springRaf = requestAnimationFrame(step);
    }

    function ensureDom(runtime = null) {
        ensureStyle();
        let session = loadSession();

        let chat = document.getElementById(CHAT_ID);
        if (!chat) {
            chat = document.createElement("section");
            chat.id = CHAT_ID;
            chat.setAttribute("aria-label", "Pexal AI");
            chat.innerHTML = `
        <div class="pexal-head">
          <span class="pexal-title"><span class="pexal-dot"></span>Pexal AI (Ctrl + P)</span>
          <div class="pexal-actions">
            <button type="button" class="pexal-btn-icon" data-pexal-new title="Nouvelle conv">↻</button>
            <button type="button" class="pexal-btn-icon pexal-close" aria-label="Fermer">×</button>
          </div>
        </div>
        <div class="pexal-stage">${MASCOT_SVG}</div>
        <div class="pexal-log"></div>
        <div class="pexal-clarify" role="group" aria-label="Préciser la demande" hidden>
          <span class="pexal-clarify-title"></span>
          <div class="pexal-clarify-options"></div>
        </div>
        <form class="pexal-form">
          <input class="pexal-input" type="text" placeholder="Ex: ouvre mes sorties, portefeuille..." autocomplete="off" />
          <button class="pexal-send" type="submit">OK</button>
        </form>
      `;
            (document.body || document.documentElement).appendChild(chat);
        }

        let lab = document.getElementById(LAB_ID);
        if (!lab) {
            lab = document.createElement("div");
            lab.id = LAB_ID;
            lab.setAttribute("aria-hidden", "true");
            const opts = (runtime?.engine?.intents || []).map(i => `<option value="${i.name}">${i.name}</option>`).join("");
            lab.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>Pexal Lab (Ctrl+Alt+P)</strong>
          <button type="button" data-lab-close style="padding:3px 8px;">×</button>
        </div>
        <select data-lab-intent>${opts}</select>
        <input type="text" data-lab-example placeholder="Nouvelle phrase d'exemple..." />
        <div style="display:flex;gap:6px;">
          <button type="button" data-lab-learn style="flex:1;">Apprendre</button>
          <button type="button" data-lab-export style="flex:1;">Copier JSON</button>
        </div>
        <pre data-lab-trace>${runtime ? "Prêt." : "Chargement du moteur..."}</pre>
      `;
            (document.body || document.documentElement).appendChild(lab);
        }

        const mascot = chat._mascot || (chat._mascot = createMascot(chat));
        let insults = 0;
        const logEl = chat.querySelector(".pexal-log");
        const formEl = chat.querySelector(".pexal-form");
        let clarifyEl = chat.querySelector(".pexal-clarify");
        if (!clarifyEl) {
            clarifyEl = document.createElement("div");
            clarifyEl.className = "pexal-clarify";
            clarifyEl.setAttribute("role", "group");
            clarifyEl.setAttribute("aria-label", "Préciser la demande");
            clarifyEl.hidden = true;
            clarifyEl.innerHTML = '<span class="pexal-clarify-title"></span><div class="pexal-clarify-options"></div>';
            chat.insertBefore(clarifyEl, formEl);
        }
        const inputEl = chat.querySelector(".pexal-input");
        const closeBtn = chat.querySelector(".pexal-close");
        const newBtn = chat.querySelector("[data-pexal-new]");
        const traceEl = lab.querySelector("[data-lab-trace]");

        const renderMsg = (text, role) => {
            const div = document.createElement("div");
            div.className = `pexal-msg ${role}`;
            div.textContent = text;
            logEl.appendChild(div);
            logEl.scrollTop = logEl.scrollHeight;
            return div;
        };

        const pushMsg = (text, role) => {
            session.messages.push({ role, text, ts: Date.now() });
            saveSession(session);
            return renderMsg(text, role);
        };

        const restoreMessages = () => {
            session = loadSession();
            logEl.innerHTML = "";
            if (session.messages.length) {
                for (const m of session.messages) renderMsg(m.text, m.role);
                return null;
            }
            const welcome = renderMsg(
                window.Pexal?.bridge ? "Pexal AI prêt." : "Chargement du moteur Pexal...",
                "bot"
            );
            return welcome;
        };

        const startNewConversation = () => {
            session = defaultSession(true);
            saveSession(session);
            logEl.innerHTML = "";
            clarifyEl.hidden = true;
            clarifyEl.querySelector(".pexal-clarify-options").innerHTML = "";
            const welcome = renderMsg(
                window.Pexal?.bridge ? "Nouvelle conv démarrée." : "Chargement du moteur Pexal...",
                "bot"
            );
            if (!window.Pexal?.bridge) {
                ensureEngineBoot().then((booted) => {
                    if (booted?.bridge) welcome.textContent = "Nouvelle conv démarrée.";
                });
            }
            traceEl.textContent = `sessionId: ${session.sessionId}`;
            mascot.wink(100);
            setTimeout(() => inputEl.focus(), 30);
            const bridge = window.Pexal?.bridge || runtime?.bridge;
            if (bridge?.data?.context) {
                bridge.data.context = { sortie: null, artiste: null };
                bridge.data.choices = null;
                bridge.pendingAction = null;
                bridge.pendingInput = null;
                bridge.screenTargets = [];
                bridge.lastCopyText = null;
            }
        };

        const toggleChat = (force, { instant = false } = {}) => {
            session = loadSession();
            const next = typeof force === "boolean" ? force : !chat.classList.contains("open");
            session.open = next;
            saveSession(session);
            closeMoreMenu();

            if (next) {
                const welcome = restoreMessages();
                if (welcome && !window.Pexal?.bridge) {
                    ensureEngineBoot().then((booted) => {
                        if (booted?.bridge && welcome.isConnected) welcome.textContent = "Pexal AI prêt.";
                    });
                }
            }

            const wasOpen = chat.classList.contains("open");
            const done = () => {
                if (next) {
                    refreshLiquidGlass();
                    chat.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true }));
                    if (!instant) setTimeout(() => inputEl.focus(), 30);
                }
            };

            if (instant) {
                applyInstantState(chat, next);
                done();
            } else {
                animateSpring(chat, next, done);
            }
            if (next && !wasOpen) mascot.wink(450);
        };

        const toggleLab = (force) => {
            const next = typeof force === "boolean" ? force : !lab.classList.contains("open");
            lab.classList.toggle("open", next);
            lab.setAttribute("aria-hidden", String(!next));
            if (next) refreshLiquidGlass();
        };

        const renderClarification = (panel) => {
            const optionsEl = clarifyEl.querySelector(".pexal-clarify-options");
            optionsEl.innerHTML = "";
            clarifyEl.hidden = !panel?.options?.length;
            if (!panel?.options?.length) return;
            clarifyEl.querySelector(".pexal-clarify-title").textContent = panel.title || "Précise ta demande";
            panel.options.forEach((option, index) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "pexal-clarify-option";
                button.textContent = option.label;
                button.addEventListener("click", () => sendMessage(option.value || String(index + 1), option.label));
                optionsEl.appendChild(button);
            });
        };

        const renderMessageActions = (messageEl, res = {}) => {
            const actions = [...(res.actions || [])];
            if (res.copyText) actions.push({ label: "Copier", copyText: res.copyText });
            if (!actions.length) return;
            const bar = document.createElement("div");
            bar.className = "pexal-message-actions";
            actions.forEach(action => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "pexal-message-action";
                button.textContent = action.label;
                button.addEventListener("click", async () => {
                    if (action.copyText) {
                        const bridge = window.Pexal?.bridge || runtime?.bridge;
                        try {
                            if (!bridge) throw new Error("bridge");
                            await bridge._writeClipboard(action.copyText);
                            button.textContent = "Copié";
                        } catch {
                            window.prompt("Copie manuellement :", action.copyText);
                        }
                        button.disabled = false;
                        return;
                    }
                    bar.querySelectorAll("button").forEach(item => { item.disabled = true; });
                    await sendMessage(action.command, action.label);
                });
                bar.appendChild(button);
            });
            messageEl.appendChild(bar);
        };

        const sendMessage = async (text, label = text) => {
            if (!text) return;
            clarifyEl.hidden = true;
            pushMsg(label || text, "user");
            const felt = feelingFromText(text);
            mascot.set(felt || "reflechit", felt ? 4500 : 15000);

            let bridge = window.Pexal?.bridge || runtime?.bridge;
            if (!bridge) {
                const booted = await ensureEngineBoot();
                bridge = booted?.bridge;
            }
            if (!bridge) {
                pushMsg("Impossible de charger le moteur Pexal.", "bot");
                mascot.set("triste");
                return;
            }

            let res;
            try {
                res = await bridge.execute(text);
            } catch (error) {
                pushMsg(`Je n'ai pas pu traiter cette action : ${error.message}`, "bot");
                mascot.set("inquiet");
                return;
            }
            const reply = res.reply || "Commande traitée.";
            const messageEl = pushMsg(reply, "bot");
            renderMessageActions(messageEl, res);
            renderClarification(res.clarification);
            if (res.intent === "INSULTE") mascot.set(++insults > 1 ? "colere" : "triste", 5000);
            else if (res.status === "ERROR") mascot.set("inquiet");
            else if (res.intent === "NAVIGUER") mascot.wink(100);
            else mascot.set(felt || INTENT_FEELINGS[res.intent] || (res.status === "UNKNOWN" ? "confus" : "content"));
            traceEl.textContent = JSON.stringify({ sessionId: session.sessionId, ...res }, null, 2);
        };

        if (!ready) {
            formEl.addEventListener("submit", (e) => {
                e.preventDefault();
                const text = inputEl.value.trim();
                if (!text) return;
                inputEl.value = "";
                sendMessage(text);
            });

            closeBtn.addEventListener("click", () => toggleChat(false));
            newBtn.addEventListener("click", startNewConversation);
            lab.querySelector("[data-lab-close]").addEventListener("click", () => toggleLab(false));

            lab.querySelector("[data-lab-learn]").addEventListener("click", () => {
                const engine = window.Pexal?.engine || runtime?.engine;
                if (!engine) return;
                const intentName = lab.querySelector("[data-lab-intent]").value;
                const exInput = lab.querySelector("[data-lab-example]");
                const ok = engine.learnExample(intentName, exInput.value);
                traceEl.textContent = ok ? `Appris "${exInput.value}" -> ${intentName}` : "Déjà connu ou vide.";
                if (ok) exInput.value = "";
            });

            lab.querySelector("[data-lab-export]").addEventListener("click", async () => {
                const engine = window.Pexal?.engine || runtime?.engine;
                if (!engine) return;
                const json = engine.exportDataset();
                try {
                    await navigator.clipboard.writeText(json);
                    traceEl.textContent = "Dataset copié.";
                } catch {
                    traceEl.textContent = json.slice(0, 600);
                }
            });

            ready = true;
        }

        api = {
            openChat: () => toggleChat(true),
            closeChat: () => toggleChat(false),
            newConversation: startNewConversation,
            toggleChat,
            toggleLab,
            isChatOpen: () => chat.classList.contains("open"),
            isLabOpen: () => lab.classList.contains("open")
        };
        window.PexalUI = api;

        refreshLiquidGlass();

        if (pendingChat) {
            pendingChat = false;
            toggleChat(true);
        } else if (session.open) {
            toggleChat(true, { instant: true });
        }
        if (pendingLab) {
            pendingLab = false;
            toggleLab(true);
        }
    }

    window.addEventListener("keydown", (e) => {
        const isP = e.code === "KeyP" || String(e.key || "").toLowerCase() === "p";
        if (!isP || e.metaKey) return;

        if (e.ctrlKey && e.altKey) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (api) api.toggleLab();
            else { pendingLab = true; ensureDom(window.Pexal || null); }
            return;
        }

        if (e.ctrlKey && !e.altKey) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (api) api.toggleChat();
            else { pendingChat = true; ensureDom(window.Pexal || null); }
            return;
        }

        if (e.key === "Escape" && api) {
            if (api.isLabOpen()) api.toggleLab(false);
            else if (api.isChatOpen()) api.toggleChat(false);
        }
    }, true);

    document.addEventListener("click", (e) => {
        const trigger = e.target.closest("#btn-pexal-ai, [data-pexal-open]");
        if (!trigger) return;
        e.preventDefault();
        e.stopPropagation();
        if (api) api.toggleChat();
        else { pendingChat = true; ensureDom(window.Pexal || null); }
    }, true);

    window.initPexalProd = async (intentsUrl = "/assets/js/pexal/intents.json") => {
        const runtime = await ensureEngineBoot(intentsUrl);
        ensureDom(runtime || null);
        return window.PexalUI;
    };
    function autoBootPexalUI() {
        const s = loadSession();
        if (s.open) {
            ensureDom(window.Pexal || null);
            requestAnimationFrame(() => {
                const chat = document.getElementById(CHAT_ID);
                if (chat) applyInstantState(chat, true);
                ensureEngineBoot("/assets/js/pexal/intents.json").then((runtime) => {
                    if (runtime) ensureDom(runtime);
                });
            });
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", autoBootPexalUI, { once: true });
    } else {
        autoBootPexalUI();
    }
})();