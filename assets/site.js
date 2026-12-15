/* Sublime Developers: drifting motes, slow reveals, a nav that settles as you scroll. */
(function () {
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // nav background once the painting has scrolled away a little
  var nav = document.querySelector(".nav");
  function onScroll() { if (nav) nav.classList.toggle("scrolled", window.scrollY > 40); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // the sections menu sticks right under the nav, whatever its height (one row on desktop, two on phones)
  function navHeight() { if (nav) document.documentElement.style.setProperty("--nav-h", nav.offsetHeight + "px"); }
  window.addEventListener("resize", navHeight);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(navHeight);
  navHeight();

  // reveal on scroll
  var els = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("seen"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add("seen"); });
  }

  // motes: dust in late light by day, snow by night (data-motes="snow")
  var c = document.getElementById("motes");
  if (!c || reduce) return;
  var ctx = c.getContext("2d");
  var kind = document.body.getAttribute("data-motes") || "dust";
  var W, H, dpr, motes = [];
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    c.width = W * dpr; c.height = H * dpr; c.style.width = W + "px"; c.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.round(Math.min(90, (W * H) / 22000));
    motes = [];
    for (var i = 0; i < n; i++) motes.push(spawn(true));
  }
  function spawn(anywhere) {
    var snow = kind === "snow";
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : (snow ? -10 : H + 10),
      r: snow ? 0.6 + Math.random() * 1.6 : 0.4 + Math.random() * 1.3,
      vx: (Math.random() - 0.5) * (snow ? 0.25 : 0.12),
      vy: snow ? 0.18 + Math.random() * 0.35 : -(0.04 + Math.random() * 0.12),
      ph: Math.random() * Math.PI * 2,
      a: 0.15 + Math.random() * 0.45,
      warm: Math.random() < 0.35
    };
  }
  var t = 0, running = true;
  document.addEventListener("visibilitychange", function () { running = !document.hidden; if (running) requestAnimationFrame(tick); });
  function tick() {
    if (!running) return;
    t += 0.008;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.x += m.vx + Math.sin(t * 1.3 + m.ph) * 0.12;
      m.y += m.vy;
      if (m.y < -12 || m.y > H + 12 || m.x < -12 || m.x > W + 12) { motes[i] = spawn(false); continue; }
      var tw = 0.65 + 0.35 * Math.sin(t * 2.2 + m.ph * 3);
      ctx.beginPath();
      ctx.fillStyle = m.warm && kind !== "snow"
        ? "rgba(240,200,150," + (m.a * tw) + ")"
        : "rgba(242,236,224," + (m.a * tw) + ")";
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }
  var to;
  window.addEventListener("resize", function () { clearTimeout(to); to = setTimeout(size, 200); });
  size();
  requestAnimationFrame(tick);
})();

/* Web app: until the hosted app answers, say so instead of sending people to a dead page. */
(function () {
  var links = document.querySelectorAll("a[data-app]"), notes = document.querySelectorAll("[data-app-note]");
  if ((!links.length && !notes.length) || !window.fetch) return;
  var soon = function () {
    links.forEach(function (a) {
      a.removeAttribute("href");
      a.setAttribute("aria-disabled", "true");
      a.classList.add("soon");
      a.innerHTML = "web app · opening soon";
      a.title = "The hosted version is being set up. The Windows app works today.";
    });
    notes.forEach(function (n) { n.hidden = false; });
  };
  var timer = setTimeout(soon, 6000);
  fetch("https://app.sublimedevs.io/api/health", { mode: "no-cors", cache: "no-store" })
    .then(function () { clearTimeout(timer); })
    .catch(function () { clearTimeout(timer); soon(); });
})();

/* Page sub-navigation: mark the section being read. */
(function () {
  var links = document.querySelectorAll(".subnav-links a[href^='#']");
  if (!links.length) return;
  document.body.classList.add("has-subnav");
  var map = {}, order = [];
  links.forEach(function (a) {
    var s = document.getElementById(a.getAttribute("href").slice(1));
    if (s) { map[s.id] = a; order.push(s); }
  });
  function update() {
    var y = window.scrollY + window.innerHeight * 0.35, cur = null;
    order.forEach(function (s) { if (s.offsetTop <= y) cur = s.id; });
    links.forEach(function (a) { a.classList.toggle("on", !!cur && map[cur] === a); });
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
})();

/* Contact box: every [data-contact] link opens the same message window; /api/contact delivers it. */
(function () {
  var links = document.querySelectorAll("[data-contact]");
  if (!links.length || !window.fetch || !window.HTMLDialogElement) return;
  var box, form, done, status, send;

  function build() {
    box = document.createElement("dialog");
    box.className = "contact-box";
    box.setAttribute("aria-labelledby", "contact-title");
    box.innerHTML =
      '<div class="contact-head"><h2 id="contact-title">send a <em>message</em></h2>' +
      '<button class="contact-close" type="button" aria-label="Close">&times;</button></div>' +
      '<form novalidate>' +
      '<label>your name (optional)<input name="name" type="text" autocomplete="name" maxlength="100"></label>' +
      '<label>your email, so we can reply<input name="email" type="email" autocomplete="email" maxlength="200" required></label>' +
      '<label>message<textarea name="message" maxlength="5000" required></textarea></label>' +
      '<div class="trap" aria-hidden="true"><label>leave this empty<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="contact-foot"><button class="btn lantern" type="submit">send</button><p class="contact-status" role="alert"></p></div>' +
      '</form>' +
      '<p class="contact-done" role="status" tabindex="-1" hidden>Thank you. Your message is on its way.</p>';
    document.body.appendChild(box);
    form = box.querySelector("form"); done = box.querySelector(".contact-done");
    status = box.querySelector(".contact-status"); send = form.querySelector("[type=submit]");
    box.querySelector(".contact-close").addEventListener("click", function () { box.close(); });
    var downOutside = false; // close on a click outside, but not when a text selection ends outside
    box.addEventListener("pointerdown", function (e) { downOutside = e.target === box && !inside(e); });
    box.addEventListener("click", function (e) { if (downOutside && e.target === box && !inside(e)) box.close(); });
    box.addEventListener("close", function () { document.documentElement.style.overflow = ""; });
    form.addEventListener("submit", submit);
  }
  function inside(e) {
    var r = box.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  function open(e) {
    e.preventDefault();
    if (!box) build();
    if (!done.hidden) { done.hidden = true; form.hidden = false; }
    status.textContent = "";
    document.documentElement.style.overflow = "hidden";
    box.showModal();
    form.elements.name.focus();
  }

  function submit(e) {
    e.preventDefault();
    if (send.disabled) return;
    var f = form.elements;
    if (!f.email.value.trim() || !f.email.checkValidity()) { status.textContent = "Please check your email address, so we can reply."; f.email.focus(); return; }
    if (!f.message.value.trim()) { status.textContent = "Please write a message first."; f.message.focus(); return; }
    status.textContent = ""; send.disabled = true; send.textContent = "sending…";
    fetch("/api/contact", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: f.name.value, email: f.email.value, message: f.message.value, website: f.website.value })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d.ok) throw new Error(d.error || "");
        form.reset(); form.hidden = true; done.hidden = false; done.focus();
      });
    }).catch(function (err) {
      var known = err && err.name === "Error" && err.message;
      status.textContent = known || "Your message didn't go through. Please check your connection and try again.";
    }).then(function () { send.disabled = false; send.textContent = "send"; });
  }

  links.forEach(function (a) { a.addEventListener("click", open); });
})();
