/*
 * خدمة ألبومي: الحسابات (Supabase)، الاشتراكات، لوحة المدير
 * كتالوج الطوابع السورية
 */

/* ===== ألبومي: ألبوم شخصي لكل مستخدم ===== */
(function () {
  let SB_CFG = window.__SB || {},
    CLOUD = !!(SB_CFG.url && SB_CFG.key);
  window.__SBready = () => {
    SB_CFG = window.__SB || {};
    CLOUD = !!(SB_CFG.url && SB_CFG.key);
    updBtn();
    if (CLOUD && !sb) initCloud();
    if (typeof M !== "undefined" && M) route();
  };
  const GUEST = "syr-album-v1",
    MHU = [
      ["M", "جديد (Mint)"],
      ["H", "جديد بأثر مفصلة (Hinged)"],
      ["U", "مستعمل (Used)"],
    ];
  const normC = (c) => {
    c = String(c || "");
    if (c === "mint") c = "M";
    else if (c === "used" || c === "cover") c = "U";
    return "MHU"
      .split("")
      .filter((x) => c.includes(x))
      .join("");
  };
  let plan = null;
  /* بدون إعدادات Supabase (نسخة على الجهاز): ألبومي يعمل محلياً بلا حساب */
  const ON = () => !CLOUD || !!(user && plan && plan.member);
  let ALB = {},
    sb = null,
    user = null,
    pend = new Map(),
    flushT = null,
    filt = "all",
    tab = "have",
    missB = null,
    sbLoading = null;
  const lsGet = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || "null");
    } catch (e) {
      return null;
    }
  };
  const lsSet = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  const key = () => (user ? GUEST + ":" + user.id : GUEST);
  const save = () => lsSet(key(), ALB);
  ALB = lsGet(GUEST) || {};

  let byId = null,
    byIdN = -1;
  function stampById(id) {
    if (typeof M === "undefined" || !M) return null;
    if (byIdN !== M.stamps.length) {
      byId = new Map(M.stamps.map((s) => [s.id, s]));
      byIdN = M.stamps.length;
    }
    const s = byId.get(id);
    return s && !s.hidden && M.catBy[s.cat] ? s : null;
  }
  const kindOfS = (s) => kindOf(M.bookBy[M.catBy[s.cat].b]);
  const stOf = (s) => (ALB[s.id] ? ALB[s.id].s : "");

  /* ---------- تخزين وسحابة ---------- */
  /* طوابع كانت مكررة ودُمجت في غيرها: تُنقل علاماتها إلى الطابع الباقي */
  function aliasFix() {
    const A = typeof M !== "undefined" && M && M.alias;
    if (!A) return false;
    let ch = false;
    const live = ON() && sb && user;
    for (const [o, n] of Object.entries(A)) {
      if (!ALB[o]) continue;
      if (!ALB[n]) {
        ALB[n] = Object.assign({}, ALB[o], { u: Date.now() });
        if (live) pend.set(n, ALB[n]);
      }
      delete ALB[o];
      if (live) pend.set(o, null);
      ch = true;
    }
    if (ch) save();
    return ch;
  }
  function setEntry(id, e) {
    if (e) {
      e.u = Date.now();
      ALB[id] = e;
    } else delete ALB[id];
    save();
    updBtn();
    if (ON() && sb) {
      pend.set(id, e || null);
      clearTimeout(flushT);
      flushT = setTimeout(flush, 700);
    }
  }
  async function flush() {
    if (!user || !sb || !pend.size) return;
    const items = [...pend];
    pend.clear();
    const ups = items
      .filter(([, e]) => e)
      .map(([id, e]) => ({
        user_id: user.id,
        stamp_id: id,
        status: e.s,
        cond: normC(e.c) || null,
        qty: e.q || 1,
        note: e.n || null,
        updated_at: new Date(e.u).toISOString(),
      }));
    const dels = items.filter(([, e]) => !e).map(([id]) => id);
    try {
      if (ups.length) {
        const { error } = await sb.from("album").upsert(ups, { onConflict: "user_id,stamp_id" });
        if (error) throw error;
      }
      if (dels.length) {
        const { error } = await sb.from("album").delete().in("stamp_id", dels);
        if (error) throw error;
      }
    } catch (err) {
      console.error(err);
      items.forEach(([id, e]) => {
        if (!pend.has(id)) pend.set(id, e);
      });
      toast("تعذّر الحفظ في حسابك الآن. سيُعاد الحفظ تلقائياً عند عودة الاتصال.");
    }
  }
  addEventListener("online", () => flush());

  function loadSB() {
    if (sbLoading) return sbLoading;
    sbLoading = new Promise((res, rej) => {
      if (window.supabase) return res();
      const sc = document.createElement("script");
      sc.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.97.0";
      sc.onload = res;
      sc.onerror = () => rej(new Error("net"));
      document.head.appendChild(sc);
    });
    return sbLoading;
  }
  async function initCloud() {
    if (!CLOUD) return;
    try {
      await loadSB();
    } catch (e) {
      console.warn("supabase-js not loaded");
      return;
    }
    sb = supabase.createClient(SB_CFG.url, SB_CFG.key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "syr-album-auth" },
    });
    loadCloudEdits();
    mkLoadForSale();
    trkFlush();
    sb.auth.onAuthStateChange((ev, session) => {
      const u = session ? session.user : null;
      if ((u && u.id) !== (user && user.id)) setUser(u);
    });
    const { data } = await sb.auth.getSession();
    setUser(data.session ? data.session.user : null);
  }
  async function setUser(u) {
    user = u;
    plan = null;
    mkUser(u);
    if (!u) {
      if (typeof M !== "undefined" && M && M.baseBooks.some((b) => b.priv)) {
        location.hash = "";
        location.reload();
        return;
      }
      ALB = {};
      authMode = "in";
      updBtn();
      rerender();
      return;
    }
    plan = lsGet("syr-album-plan:" + u.id);
    ALB = lsGet(key()) || {};
    updBtn();
    rerender();
    if (plan && plan.admin) privLoad();
    try {
      const [m, a] = await Promise.all([
        sb.from("members").select("active,until").eq("user_id", u.id).maybeSingle(),
        sb.from("admins").select("user_id").eq("user_id", u.id).maybeSingle(),
      ]);
      if (m.error) throw m.error;
      const today = todayS(),
        md = m.data || {};
      plan = { admin: !!(a.data && !a.error), active: !!md.active, until: md.until || null };
      plan.member = plan.admin || (plan.active && (!plan.until || plan.until >= today));
      lsSet("syr-album-plan:" + u.id, plan);
      updBtn();
      rerender();
      maybeMigrateEdits();
      if (plan.admin) privLoad();
    } catch (err) {
      console.error(err);
      if (!plan) {
        toast("تعذّر التحقق من اشتراكك. تأكد من الاتصال بالإنترنت.");
        return;
      }
    }
    if (!ON()) return;
    try {
      const remote = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb
          .from("album")
          .select("stamp_id,status,cond,qty,note,updated_at")
          .range(from, from + 999);
        if (error) throw error;
        data.forEach(
          (r) =>
            (remote[r.stamp_id] = {
              s: r.status,
              c: normC(r.cond),
              q: r.qty || 1,
              n: r.note || "",
              u: Date.parse(r.updated_at) || 0,
            }),
        );
        if (data.length < 1000) break;
      }
      const cache = ALB;
      ALB = remote;
      Object.entries(cache).forEach(([id, e]) => {
        if (!remote[id] || (e.u || 0) > (remote[id].u || 0)) {
          ALB[id] = e;
          pend.set(id, e);
        }
      });
      const guest = lsGet(GUEST) || {},
        gk = Object.keys(guest);
      if (gk.length) {
        gk.forEach((id) => {
          if (!ALB[id]) {
            ALB[id] = guest[id];
            pend.set(id, guest[id]);
          }
        });
        lsSet(GUEST, {});
        toast("نُقلت الطوابع المحفوظة على هذا الجهاز إلى حسابك");
      }
      aliasFix();
      save();
      updBtn();
      rerender();
      flush();
    } catch (err) {
      console.error(err);
      toast("تعذّر تحميل ألبومك من الحساب. يُعرض آخر نسخة محفوظة على هذا الجهاز.");
    }
  }
  function rerender() {
    if (typeof M === "undefined" || !M) return;
    if ($("#lb").hidden) {
      const y = scrollY;
      route();
      scrollTo(0, y);
    }
  }

  /* ---------- زر الرأس ---------- */
  /* وضع التحرير للمدير فقط (عند تفعيل الحسابات) */
  window.albEditOK = () => !CLOUD || !!(user && plan && plan.admin);
  function hdrFit() {
    const many =
      ["#admbtn", "#editbtn"].filter((q) => {
        const e = $(q);
        return e && !e.hidden;
      }).length >= 1 && !!(user || !CLOUD);
    document.body.classList.toggle("hdr-many", many);
    if (typeof setTopH === "function") setTopH();
  }
  window.albGateEdit = function () {
    if (!CLOUD) return;
    const ok = albEditOK();
    editAllowed = ok;
    $("#editbtn").hidden = !ok;
    if (!ok && editing) setEditing(false);
    hdrFit();
  };
  function updBtn() {
    try {
      albGateEdit();
    } catch (e) {}
    try {
      subBanner();
    } catch (e) {}
    try {
      const ab = $("#admbtn");
      if (ab) ab.hidden = !(user && plan && plan.admin);
    } catch (e) {}
    try {
      hdrFit();
    } catch (e) {}
    const b = $("#albbtn");
    if (!b) return;
    const n = Object.values(ALB).filter((e) => e.s === "have").length;
    if (!user && CLOUD) {
      b.innerHTML = '<span class="hdr-l">تسجيل الدخول</span><span class="hdr-s">دخول</span>';
      b.title = "سجّل الدخول لاستخدام ألبومي";
      return;
    }
    if (!ON()) {
      b.textContent = "حسابي";
      b.title = "مسجّل الدخول: " + (user.email || "");
      return;
    }
    b.innerHTML =
      '<span class="dot" aria-hidden="true"></span>ألبومي' +
      (n ? ` <span class="num">(${n.toLocaleString("en")})</span>` : "");
    b.title = user ? "مسجّل الدخول: " + (user.email || "") : "ألبومك على هذا الجهاز";
  }
  $("#admbtn").onclick = () => {
    $("#q").value = "";
    go("admin");
  };
  $("#albbtn").onclick = () => {
    $("#q").value = "";
    go("album");
  };

  /* ---------- بطاقات الطوابع ---------- */
  function decoCard(b) {
    const s = M.stamps[+b.dataset.k];
    if (!s) return;
    const e = ALB[s.id] || {},
      c = e.s === "have" ? normC(e.c) : "";
    let r = b.querySelector(".albrow");
    if (!r) {
      r = document.createElement("span");
      r.className = "albrow";
      r.dir = "ltr";
      r.innerHTML = MHU.map(
        ([k, t]) =>
          `<span class="albq" role="button" data-aq="${k}" title="${t}" aria-label="${t}">${k}</span>`,
      ).join("");
      b.appendChild(r);
    }
    r.querySelectorAll("[data-aq]").forEach((q) =>
      q.setAttribute("aria-pressed", String(c.includes(q.dataset.aq))),
    );
    let w = b.querySelector(".wchip");
    if (e.s === "want" && !w) {
      w = document.createElement("span");
      w.className = "wchip";
      w.setAttribute("role", "button");
      w.dataset.wrm = "1";
      w.title = "إزالة من قائمة الرغبات";
      w.setAttribute("aria-label", "إزالة من قائمة الرغبات");
      w.innerHTML = '★ أبحث عنه <i aria-hidden="true">✕</i>';
      b.appendChild(w);
    }
    if (e.s !== "want" && w) w.remove();
    b.classList.toggle("own", e.s === "have");
    b.classList.toggle("wish", e.s === "want");
  }
  const keepScroll = (f) => {
    const y = scrollY;
    f();
    scrollTo(0, y);
  };
  function toggleC(id, k) {
    const cur = ALB[id] || {};
    let c = cur.s === "have" ? normC(cur.c) : "";
    c = c.includes(k) ? c.replace(k, "") : normC(c + k);
    if (!c && cur.s === "have") {
      setEntry(id, null);
      return "";
    }
    setEntry(id, Object.assign({ q: 1, n: "" }, cur, { s: "have", c }));
    return c;
  }
  window.albPost = function (el) {
    if (!ON()) return;
    if (el.id === "body" || el.id === "albbody") el.querySelectorAll(".st[data-k]").forEach(decoCard);
    if (!el.__alb) {
      el.__alb = 1;
      el.addEventListener(
        "click",
        (e) => {
          if (editing) return;
          const hit = (sel) =>
            (e.target.closest && e.target.closest(sel)) ||
            (document.elementsFromPoint
              ? document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.matches && x.matches(sel))
              : null);
          const wr = hit("[data-wrm]");
          if (wr && el.contains(wr)) {
            e.preventDefault();
            e.stopPropagation();
            const b = wr.closest(".st"),
              s = M.stamps[+b.dataset.k];
            setEntry(s.id, null);
            toast("أُزيل الطابع من قائمة الرغبات");
            if (el.id === "albbody") return keepScroll(showAlbum);
            decoCard(b);
            updBar();
            return;
          }
          const q = hit("[data-aq]");
          if (!q || !el.contains(q)) return;
          e.preventDefault();
          e.stopPropagation();
          const b = q.closest(".st"),
            s = M.stamps[+b.dataset.k];
          const c = toggleC(s.id, q.dataset.aq);
          toast(c ? "في ألبومك: " + c.split("").join(" ") : "أُزيل الطابع من ألبومك");
          decoCard(b);
          updBar();
        },
        true,
      );
    }
  };
  window.albStOf = (s) => {
    try {
      return ON() ? stOf(s) : "";
    } catch (e) {
      return "";
    }
  };
  window.albPre = function (el, list) {
    if (!ON()) return list;
    if (el.id !== "body" || editing) return list;
    let bar = el.previousElementSibling;
    if (!bar || !bar.classList.contains("albbar")) {
      bar = document.createElement("div");
      bar.className = "albbar";
      el.parentNode.insertBefore(bar, el);
    }
    bar.__list = list;
    updBar(bar);
    if (filt === "have") return list.filter((s) => stOf(s) === "have");
    if (filt === "miss") return list.filter((s) => stOf(s) !== "have");
    if (filt === "want") return list.filter((s) => stOf(s) === "want");
    return list;
  };
  function updBar(bar) {
    bar = bar || document.querySelector(".albbar");
    if (!bar || !bar.__list) return;
    const L = bar.__list,
      h = L.filter((s) => stOf(s) === "have").length;
    bar.innerHTML =
      `<span class="lbl">أظهر:</span>` +
      [
        ["all", "الكل", L.length],
        ["have", "عندي", h],
        ["miss", "ناقصني", L.length - h],
      ]
        .map(
          ([k, t, n]) =>
            `<button data-af="${k}" aria-pressed="${filt === k}">${t}<span class="num">${n}</span></button>`,
        )
        .join("");
    bar.querySelectorAll("[data-af]").forEach(
      (b) =>
        (b.onclick = () => {
          filt = b.dataset.af;
          rerender();
        }),
    );
  }

  /* ---------- لوحة العارض ---------- */
  window.albSide = function (s) {
    const side = $("#lb-side");
    if (!side) return;
    side.querySelector(".albside")?.remove();
    if (editing || !ON()) return;
    const e = ALB[s.id] || {},
      st = e.s || "",
      c = st === "have" ? normC(e.c) : "";
    const d = document.createElement("div");
    d.className = "albside";
    d.innerHTML = `<h4>في ألبومي</h4>
    <div class="mhu" dir="ltr" role="group" aria-label="عندي بحالة">${MHU.map(([k, t]) => `<button type="button" data-mc="${k}" aria-pressed="${c.includes(k)}"><b>${k}</b><small>${t.split(" (")[0]}</small></button>`).join("")}</div>
    ${
      st === "have"
        ? `<div class="qty"><span>العدد</span><div class="stp"><button type="button" data-q="-1" aria-label="أقل">−</button><output>${e.q || 1}</output><button type="button" data-q="1" aria-label="أكثر">+</button></div></div>`
        : `<button type="button" class="wish" data-wish aria-pressed="${st === "want"}">${st === "want" ? "★ في قائمة الرغبات" : "☆ أضفه إلى قائمة الرغبات"}</button>`
    }
    ${st ? `<details class="nt" ${e.n ? "open" : ""}><summary>${e.n ? "ملاحظة" : "أضف ملاحظة"}</summary><textarea data-af="n" rows="2" maxlength="500" placeholder="مثال: ختم دمشق 1956">${esc(e.n || "")}</textarea></details>` : ""}
    ${st ? `<button type="button" class="rm" data-rm>${st === "have" ? "إزالة الطابع من ألبومي" : "إزالة من قائمة الرغبات"}</button>` : ""}
    <div class="sv" aria-live="polite"></div>`;
    side.insertBefore(d, side.querySelector(".hint"));
    const rm = d.querySelector("[data-rm]");
    if (rm)
      rm.onclick = () => {
        setEntry(s.id, null);
        toast(st === "have" ? "أُزيل الطابع من ألبومك" : "أُزيل الطابع من قائمة الرغبات");
        albDirty = true;
        done();
      };
    const done = () => {
      albSide(s);
      syncCard(s);
      if (view && view.kind === "album") albDirty = true;
    };
    d.querySelectorAll("[data-mc]").forEach(
      (b) =>
        (b.onclick = () => {
          toggleC(s.id, b.dataset.mc);
          done();
        }),
    );
    d.querySelectorAll("[data-q]").forEach(
      (b) =>
        (b.onclick = () => {
          const cur = Object.assign({}, ALB[s.id]);
          cur.q = Math.max(1, Math.min(999, (cur.q || 1) + +b.dataset.q));
          setEntry(s.id, cur);
          done();
        }),
    );
    const w = d.querySelector("[data-wish]");
    if (w)
      w.onclick = () => {
        setEntry(s.id, st === "want" ? null : { s: "want", c: "", q: 1, n: (ALB[s.id] || {}).n || "" });
        done();
      };
    const t = d.querySelector('[data-af="n"]');
    if (t)
      t.onchange = () => {
        const cur = Object.assign({}, ALB[s.id]);
        if (!cur.s) return;
        cur.n = t.value.trim();
        setEntry(s.id, cur);
        d.querySelector(".sv").textContent = "حُفظت الملاحظة";
      };
  };
  function syncCard(s) {
    document.querySelectorAll(`#body .st[data-k="${s.k}"],#albbody .st[data-k="${s.k}"]`).forEach(decoCard);
    updBar();
  }

  /* ---------- نسب الاكتمال على البطاقات ---------- */
  function counts() {
    const C = { c: {}, b: {}, k: {}, all: 0 };
    for (const [id, e] of Object.entries(ALB)) {
      if (e.s !== "have") continue;
      const s = stampById(id);
      if (!s) continue;
      C.all++;
      let c = M.catBy[s.cat];
      const seen = new Set();
      while (c && !seen.has(c.i)) {
        seen.add(c.i);
        C.c[c.i] = (C.c[c.i] || 0) + 1;
        c = c.parent != null ? M.catBy[c.parent] : null;
      }
      const b = M.catBy[s.cat].b;
      C.b[b] = (C.b[b] || 0) + 1;
      const k = kindOfS(s);
      C.k[k] = (C.k[k] || 0) + 1;
    }
    return C;
  }
  const pbar = (n, t) =>
    `<span class="albp"><i><b style="width:${t ? Math.max(2, Math.round((n / t) * 100)) : 0}%"></b></i><span class="num">في ألبومي ${n.toLocaleString("en")} من ${t.toLocaleString("en")}</span></span>`;
  window.albAfter = function () {
    if (!window.__aliasDone && typeof M !== "undefined" && M) {
      window.__aliasDone = 1;
      if (aliasFix()) updBtn();
    }
    const b = $("#albbtn");
    if (b) b.setAttribute("aria-current", String(location.hash === "#album"));
    const ab = $("#admbtn");
    if (ab) ab.setAttribute("aria-current", String(location.hash === "#admin"));
    if (!ON() || editing || typeof M === "undefined" || !M) return;
    const C = counts();
    if (!C.all) return;
    document.querySelectorAll("#app .card[data-c]").forEach((el) => {
      const c = M.catBy[+el.dataset.c],
        n = C.c[c.i];
      if (n) el.querySelector(".bd")?.insertAdjacentHTML("beforeend", pbar(n, c.tot ?? c.cnt));
    });
    document.querySelectorAll("#app .card[data-b]").forEach((el) => {
      const bk = M.bookBy[+el.dataset.b],
        n = C.b[bk.i];
      if (n) el.querySelector(".bd")?.insertAdjacentHTML("beforeend", pbar(n, bk.cnt));
    });
    document.querySelectorAll("#app .card[data-kind]").forEach((el) => {
      const k = el.dataset.kind,
        n = C.k[k];
      if (n)
        el.querySelector(".bd")?.insertAdjacentHTML(
          "beforeend",
          pbar(
            n,
            kindBooks(k).reduce((a, x) => a + x.cnt, 0),
          ),
        );
    });
  };

  /* ---------- صفحة ألبومي ---------- */
  let albBook = null,
    albDirty = false;
  /* عند إغلاق العارض في صفحة ألبومي: حدّث القائمة إذا تغيّر شيء */
  new MutationObserver(() => {
    if ($("#lb").hidden && albDirty && view && view.kind === "album") {
      albDirty = false;
      keepScroll(showAlbum);
    }
  }).observe(document.getElementById("lb"), { attributes: true, attributeFilter: ["hidden"] });
  window.showAlbum = function () {
    if (CLOUD && !user) return showLogin();
    if (!ON()) return showPending();
    view = { kind: "album" };
    document.body.classList.remove("home");
    const C = counts(),
      ents = Object.entries(ALB);
    const qty = ents.reduce((a, [id, e]) => a + (e.s === "have" && stampById(id) ? e.q || 1 : 0), 0);
    const total = M.stamps.length,
      pct = total ? (C.all / total) * 100 : 0;
    const books = M.books.filter((b) => b.cnt);
    if (albBook != null && !M.bookBy[albBook]) albBook = null;
    const inBook = (s) => !s.hidden && !!M.catBy[s.cat] && (albBook == null || M.catBy[s.cat].b === albBook);
    const wantN = ents.filter(([id, e]) => e.s === "want" && stampById(id) && inBook(stampById(id))).length;
    const scopeTot = albBook == null ? total : M.bookBy[albBook].cnt,
      haveN = albBook == null ? C.all : C.b[albBook] || 0;
    const kinds = KORDER.filter((k) => KIND[k] && kindBooks(k).some((b) => b.cnt));
    const tile = (b) => {
      const n = b ? C.b[b.i] || 0 : C.all,
        t = b ? b.cnt : total,
        on = (b ? b.i : null) === albBook;
      return `<button type="button" class="bk${on ? " on" : ""}" data-bk="${b ? b.i : ""}" aria-pressed="${on}"><span class="nm">${b ? esc(b.n) : "كل الكتالوجات"}</span><span class="bar"><b style="width:${t ? (n / t) * 100 : 0}%"></b></span><span class="n num">${n.toLocaleString("en")} / ${t.toLocaleString("en")}</span></button>`;
    };
    $("#app").innerHTML = `<div class="wrap alb">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span><span>ألبومي</span></div>
    <section class="alb-hero">
      <div><h1>ألبومي</h1>
        <p class="big">عندك <b class="num">${C.all.toLocaleString("en")}</b> طابع من <span class="num">${total.toLocaleString("en")}</span>${qty > C.all ? ` <span class="mut">(${qty.toLocaleString("en")} نسخة)</span>` : ""}</p>
        <div class="tbar" role="img" aria-label="نسبة الاكتمال ${pct.toFixed(1)}%"><b style="width:${Math.max(pct ? 1 : 0, pct)}%"></b></div>
        <p class="mut sm">اكتمال مجموعتك <b class="num">${pct.toFixed(1)}%</b>${subLine() ? " · " + subLine() : ""}</p></div>
    </section>
    <section class="bks"><h2>اختر كتالوجاً</h2>
      <div class="bk-all">${tile(null)}</div>
      ${kinds
        .map(
          (k) =>
            `<h3>${esc(T("k:" + k + ":n", KIND[k].n))}</h3><div class="bk-grid">${kindBooks(k)
              .filter((b) => b.cnt)
              .map(tile)
              .join("")}</div>`,
        )
        .join("")}
    </section>
    <section class="lst">
      <div class="seg3" role="tablist" aria-label="عرض">
        <button type="button" role="tab" data-t="have" aria-selected="${tab === "have"}">عندي <span class="num">${haveN.toLocaleString("en")}</span></button>
        <button type="button" role="tab" data-t="miss" aria-selected="${tab === "miss"}">ناقصني <span class="num">${(scopeTot - haveN).toLocaleString("en")}</span></button>
        <button type="button" role="tab" data-t="want" aria-selected="${tab === "want"}">أبحث عنه <span class="num">${wantN}</span></button>
      </div>
      <p class="mut sm scope">${albBook == null ? "من كل الكتالوجات" : "من " + esc(M.bookBy[albBook].n)}</p>
      <div id="albbody"></div><p class="note" id="al-cap"></p>
    </section>
    <section class="acct2"><h2>حسابي</h2>
      <p>${user ? `<span dir="ltr">${esc(user.email || "")}</span>` : "ألبومك محفوظ في هذا المتصفح على هذا الجهاز. نزّل نسخة احتياطية من وقت لآخر."}</p>
      <div class="btns"><button class="pbtn" id="al-x">تنزيل نسخة احتياطية</button><label class="pbtn" style="cursor:pointer">استرجاع نسخة<input id="al-i" type="file" accept=".json,application/json" hidden></label>${user ? '<button class="pbtn" id="al-cp" aria-expanded="false">تغيير كلمة المرور</button><button class="pbtn" id="al-out">تسجيل الخروج</button>' : ""}</div>
      <form class="cpw" id="al-cpf" hidden novalidate>
        <label>كلمة المرور الجديدة<input id="al-np" type="password" dir="ltr" minlength="6" autocomplete="new-password" required></label>
        <label>تأكيدها<input id="al-np2" type="password" dir="ltr" minlength="6" autocomplete="new-password" required></label>
        <button class="pri" type="submit">حفظ كلمة المرور</button><p class="cpm" id="al-cpm" role="alert"></p></form>
    </section></div>`;
    $("#app")
      .querySelectorAll("[data-h]")
      .forEach((x) => (x.onclick = () => go(x.dataset.h)));
    $("#app")
      .querySelectorAll("[data-bk]")
      .forEach(
        (x) =>
          (x.onclick = () => {
            albBook = x.dataset.bk === "" ? null : +x.dataset.bk;
            showAlbum();
            $(".lst")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }),
      );
    $("#app")
      .querySelectorAll("[data-t]")
      .forEach(
        (x) =>
          (x.onclick = () => {
            tab = x.dataset.t;
            showAlbum();
            $(".lst")?.scrollIntoView({ block: "start" });
          }),
      );
    wireAcct();
    const ord = (a, b) => a.k - b.k;
    let list =
      tab === "miss"
        ? M.stamps.filter((s) => inBook(s) && stOf(s) !== "have").sort(ord)
        : ents
            .filter(([, e]) => e.s === tab)
            .map(([id]) => stampById(id))
            .filter((s) => s && inBook(s))
            .sort(ord);
    const cap = 600;
    if (list.length > cap) {
      $("#al-cap").textContent =
        `يُعرض أول ${cap} طابع من ${list.length.toLocaleString("en")}. اختر كتالوجاً من فوق لترى الباقي.`;
      list = list.slice(0, cap);
    }
    if (!list.length) {
      $("#albbody").innerHTML =
        `<p class="empty">${tab === "have" ? "لم تعلّم أي طابع هنا بعد. افتح أي قسم من الكتالوج، واضغط <b>M</b> أو <b>H</b> أو <b>U</b> تحت الطابع الذي عندك." : tab === "want" ? "قائمة الرغبات فارغة. افتح أي طابع واضغط «أضفه إلى قائمة الرغبات»." : "مبروك، اكتملت مجموعتك هنا."}</p>`;
      return;
    }
    renderStamps($("#albbody"), list, { catSep: true });
  };

  /* ---------- تعديلات الموقع: تُحفظ في Supabase وتظهر للجميع ---------- */
  let pendingLocal = false;
  let edT = null,
    edBusy = false,
    edAgain = false,
    cloudEdLoaded = false,
    cloudEdExists = false;
  const waitM = () =>
    new Promise((res) => {
      const t = () => (typeof M !== "undefined" && M ? res() : setTimeout(t, 150));
      t();
    });
  async function loadCloudEdits() {
    if (!sb) return;
    const { data, error } = await sb
      .from("site_edits")
      .select("data,updated_at")
      .eq("id", "main")
      .maybeSingle();
    if (error) {
      console.warn("site_edits", error.message);
      return;
    }
    await waitM();
    cloudEdLoaded = true;
    cloudEdExists = !!data;
    if (!data || !data.data) return maybeMigrateEdits();
    /* تعديلات محلية لم تُنشر بعد: لا تُستبدل بالنسخة القديمة من السحابة، وتُنشر عند تسجيل دخول المدير */
    if (isDirty()) {
      pendingLocal = true;
      edStatus("wait");
      if (plan && plan.admin) {
        pendingLocal = false;
        pushEdits();
      }
      return;
    }
    const txt = JSON.stringify(data.data);
    /* إذا كانت نسخة GitHub (Data/edits.js) مطابقة لما في Supabase، نُبقيها حتى تُحمَّل الصور من GitHub */
    const pre = String(SB_CFG.url || "").replace(/\/+$/, "") + "/storage/v1/object/public/site-images/";
    const asGh = txt
      .split(pre)
      .map((part, i) =>
        i ? DD() + "edit-images/" + part.replace(/^([^"]*)/, (m) => m.replace(/\//g, "_")) : part,
      )
      .join("");
    const canon = (o) =>
      JSON.stringify(o, (k, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.keys(v)
              .sort()
              .reduce((r, x) => {
                const y = v[x];
                if (!(y && typeof y === "object" && !Array.isArray(y) && !Object.keys(y).length)) r[x] = y;
                return r;
              }, {})
          : v,
      );
    const cur = canon(ED);
    if (canon(data.data) === cur) return;
    if (canon(JSON.parse(asGh)) === cur) return;
    ED = data.data;
    try {
      localStorage.setItem(EDKEY, txt);
    } catch (e) {}
    applyEdits();
    try {
      applyStaticTexts();
    } catch (e) {}
    if ($("#lb").hidden) keepScroll(route);
  }
  /* أول مرة: إذا لم توجد تعديلات في السحابة والمدير عنده تعديلات محلية، انشرها */
  function maybeMigrateEdits() {
    if (pendingLocal && plan && plan.admin) {
      pendingLocal = false;
      pushEdits();
      return;
    }
    if (
      cloudEdLoaded &&
      !cloudEdExists &&
      plan &&
      plan.admin &&
      ED &&
      Object.values(ED).some((o) => o && Object.keys(o).length)
    )
      pushEdits();
  }
  const DIRTY = "syr-ed-dirty";
  const setDirty = (v) => {
    try {
      v ? localStorage.setItem(DIRTY, String(Date.now())) : localStorage.removeItem(DIRTY);
    } catch (e) {}
  };
  const isDirty = () => {
    try {
      return !!localStorage.getItem(DIRTY);
    } catch (e) {
      return false;
    }
  };
  window.albSaveEdits = function () {
    if (CLOUD) setDirty(true);
    if (!CLOUD || !sb || !plan || !plan.admin) return;
    edStatus("wait");
    clearTimeout(edT);
    edT = setTimeout(() => {
      edT = null;
      pushEdits();
    }, 1200);
  };
  async function uploadDataImages(o) {
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === "string" && v.startsWith("data:image/")) {
        const blob = await (await fetch(v)).blob(),
          ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const path = "edits/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + "." + ext;
        const up = await sb.storage
          .from("site-images")
          .upload(path, blob, { contentType: blob.type, upsert: false });
        if (up.error) throw up.error;
        o[k] = sb.storage.from("site-images").getPublicUrl(path).data.publicUrl;
      } else if (v && typeof v === "object") await uploadDataImages(v);
    }
  }
  async function pushEdits() {
    if (!sb || !plan || !plan.admin) return;
    if (edBusy) {
      edAgain = true;
      return;
    }
    edBusy = true;
    edStatus("busy");
    try {
      await uploadDataImages(ED);
      try {
        localStorage.setItem(EDKEY, JSON.stringify(ED));
      } catch (e) {}
      const { error } = await sb
        .from("site_edits")
        .upsert({ id: "main", data: ED, updated_at: new Date().toISOString() });
      if (error) throw error;
      cloudEdExists = true;
      if (!edAgain && !edT) setDirty(false);
      edStatus("ok");
    } catch (err) {
      console.error(err);
      edStatus("err");
      toast(
        /site_edits|schema cache|does not exist|bucket/i.test(err.message || "")
          ? "شغّل ملف site-edits.sql على Supabase حتى تُنشر التعديلات للجميع"
          : "تعذّر نشر التعديلات الآن. ستُنشر مع التعديل التالي.",
      );
    } finally {
      edBusy = false;
      if (edAgain) {
        edAgain = false;
        pushEdits();
      }
    }
  }
  function edStatus(k) {
    const bar = document.querySelector("#ebar .wrap");
    if (!bar) return;
    let el = document.getElementById("edsync");
    if (!el) {
      el = document.createElement("span");
      el.id = "edsync";
      el.className = "edsync";
      el.setAttribute("aria-live", "polite");
      bar.appendChild(el);
    }
    el.dataset.k = k;
    el.textContent =
      { wait: "تعديلات غير منشورة…", busy: "جارٍ النشر…", ok: "نُشرت للجميع ✓", err: "لم تُنشر بعد" }[k] ||
      "";
  }

  /* ---------- تواريخ الاشتراك ---------- */
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtD = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  const todayS = () => fmtD(new Date());
  const daysLeft = (u) =>
    u ? Math.round((new Date(u + "T00:00:00") - new Date(todayS() + "T00:00:00")) / 864e5) : null;
  function addMonths(base, n) {
    const d = new Date(base + "T00:00:00"),
      day = d.getDate();
    d.setMonth(d.getMonth() + n);
    if (d.getDate() < day) d.setDate(0);
    return fmtD(d);
  }
  const dayWord = (n) => (n === 1 ? "يوم واحد" : n === 2 ? "يومان" : n <= 10 ? n + " أيام" : n + " يوماً");
  const leftTxt = (n) => (n < 0 ? "منتهٍ" : n === 0 ? "ينتهي اليوم" : "باقٍ " + dayWord(n));
  const arDate = (u) => {
    try {
      return new Date(u + "T00:00:00").toLocaleDateString("ar-SY-u-nu-latn", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    } catch (e) {
      return u;
    }
  };
  function subState() {
    if (!user || !plan) return null;
    if (plan.admin) return { k: "admin" };
    if (!plan.active) return { k: "pending" };
    if (!plan.until) return { k: "forever" };
    const n = daysLeft(plan.until);
    return { k: n < 0 ? "expired" : "active", n, until: plan.until };
  }

  /* ---------- التواصل وواتساب ---------- */
  const WA_DEFAULT = "201090142951",
    CT_DEFAULT = "+20 109 014 2951";
  const contactTxt = () => (SB_CFG.contact ? String(SB_CFG.contact) : CT_DEFAULT);
  const waNum = () => String(SB_CFG.whatsapp || WA_DEFAULT).replace(/\D/g, "");
  const WA_IC =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 8.6c.2-.5.6-.6.9-.6h.5c.2 0 .4.1.5.4l.7 1.6c.1.3 0 .5-.1.7l-.5.6c-.1.1-.1.3 0 .5.6 1 1.4 1.8 2.4 2.3.2.1.4.1.5 0l.6-.6c.2-.2.4-.2.7-.1l1.5.7c.3.1.4.3.4.6v.4c0 .4-.2.8-.6 1-.7.4-1.6.5-2.6.1-2.1-.8-3.9-2.6-4.7-4.7-.4-1-.4-1.9-.1-2.6z" fill="currentColor" stroke="none"/></svg>';
  function waLink(text) {
    return "https://wa.me/" + waNum() + "?text=" + encodeURIComponent(text);
  }
  window.siteWaLink = (t) => waLink(t);
  function waBtn(text, label, cls) {
    return `<a class="wa ${cls || ""}" href="${waLink(text)}" target="_blank" rel="noopener">${WA_IC}<span>${label || "تواصل عبر واتساب"}</span></a>`;
  }
  const waMsg = (k) => {
    const em = user && user.email ? " حسابي: " + user.email : "";
    return k === "expired"
      ? "مرحباً، أريد تجديد اشتراكي في خدمة «ألبومي» على موقع الطوابع السورية." + em
      : k === "pending"
        ? "مرحباً، أريد الاشتراك في خدمة «ألبومي» على موقع الطوابع السورية." + em
        : k === "renew"
          ? "مرحباً، أريد تجديد اشتراكي في خدمة «ألبومي» قبل انتهائه." + em
          : "مرحباً، أحتاج مساعدة في حسابي على موقع الطوابع السورية.";
  };

  /* شريط تنبيه الاشتراك تحت الرأس */
  function subBanner() {
    document.getElementById("subnote")?.remove();
    const st = subState();
    if (!st) return;
    let msg = "",
      cls = "";
    if (st.k === "expired") {
      msg =
        "لقد انتهى اشتراكك في خدمة «ألبومي» بتاريخ " +
        arDate(st.until) +
        ". جدّد اشتراكك ليعود ألبومك كما تركته.";
      cls = "bad";
    } else if (st.k === "active" && st.n <= 7) {
      msg =
        (st.n === 0
          ? "ينتهي اشتراكك في خدمة «ألبومي» اليوم."
          : "سينتهي اشتراكك في خدمة «ألبومي» بعد " + dayWord(st.n) + "، في " + arDate(st.until) + ".") +
        " جدّد اشتراكك حتى لا تتوقف الخدمة.";
      cls = "warn";
    }
    if (!msg) return;
    const key = "subnote:" + st.k + ":" + st.until + ":" + todayS();
    try {
      if (sessionStorage.getItem(key)) return;
    } catch (e) {}
    const el = document.createElement("div");
    el.id = "subnote";
    el.className = "subnote " + cls;
    el.setAttribute("role", "status");
    el.innerHTML = `<div class="wrap"><span class="ic" aria-hidden="true">${cls === "bad" ? "!" : "⏳"}</span><p>${esc(msg)}</p>${waBtn(waMsg(cls === "bad" ? "expired" : "renew"), "جدّد عبر واتساب", "sm")}<button type="button" aria-label="إغلاق">✕</button></div>`;
    el.querySelector("button").onclick = () => {
      try {
        sessionStorage.setItem(key, "1");
      } catch (e) {}
      el.remove();
    };
    const top = document.querySelector(".top");
    top ? top.after(el) : document.body.prepend(el);
  }

  /* ---------- صفحة الدخول وإنشاء الحساب ---------- */
  const EYE =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path class="o" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle class="o" cx="12" cy="12" r="3"/><path class="x" d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  let authMode = "in";
  function showLogin() {
    view = { kind: "album" };
    document.body.classList.remove("home");
    const pw = (id, ac) =>
      `<div class="pw"><input id="${id}" type="password" dir="ltr" autocomplete="${ac}" minlength="6" required><button type="button" class="eye" data-eye="${id}" aria-label="إظهار كلمة المرور" aria-pressed="false">${EYE}</button></div>`;
    $("#app").innerHTML = `<div class="wrap authpg"><div class="auth">
    <aside class="auth-side">
      <span class="auth-stamp" aria-hidden="true"><b>ط</b></span>
      <h2>ألبومي</h2>
      <p>ألبومك الشخصي داخل كتالوج الطوابع السورية.</p>
      <ul>
        <li>علّم كل طابع بحالته: <bdi>M</bdi> جديد، <bdi>H</bdi> بأثر مفصلة، <bdi>U</bdi> مستعمل.</li>
        <li>اعرف ما ينقص مجموعتك في كل فترة وكتالوج.</li>
        <li>ألبومك محفوظ في حسابك ويظهر على كل أجهزتك.</li>
      </ul>
      <small>الخدمة متاحة للمشتركين. بعد إنشاء الحساب تُفعّله إدارة الموقع.</small>
    </aside>
    <section class="auth-main">
      ${
        CLOUD
          ? `<div class="auth-tabs" role="tablist" aria-label="الدخول أو إنشاء حساب">
        <button type="button" role="tab" data-m="in">تسجيل الدخول</button><button type="button" role="tab" data-m="up">إنشاء حساب</button></div>
      <h1 id="au-h"></h1><p class="au-sub" id="au-s"></p>
      <form id="al-f" novalidate>
        <label class="fld"><span>البريد الإلكتروني</span><input id="al-e" type="email" dir="ltr" autocomplete="email" inputmode="email" placeholder="name@example.com" required></label>
        <label class="fld"><span>كلمة المرور</span>${pw("al-p", "current-password")}</label>
        <label class="fld up"><span>تأكيد كلمة المرور</span>${pw("al-p2", "new-password")}</label>
        <p class="fld-hint up">6 أحرف على الأقل.</p>
        <div class="au-msg" id="al-m" role="alert"></div>
        <button class="au-go" type="submit" id="al-go"></button>
      </form>
      <p class="au-switch"><span id="au-q"></span> <button type="button" id="au-sw"></button></p>
      <div class="au-foot"><span class="in">نسيت كلمة المرور؟</span><span class="up">تريد الاشتراك أو لديك سؤال؟</span> ${waBtn(waMsg("help"), "تواصل معنا عبر واتساب", "link")}</div>`
          : `<h1>تسجيل الدخول</h1><p class="au-sub">خدمة الحسابات غير مفعّلة بعد. يجب إضافة إعدادات الحسابات في الملف <bdi dir="ltr">data/config.js</bdi>.</p>`
      }
    </section></div></div>`;
    if (!CLOUD) return;
    $("#app")
      .querySelectorAll("[data-m]")
      .forEach((b) => (b.onclick = () => setAuthMode(b.dataset.m)));
    $("#au-sw").onclick = () => setAuthMode(authMode === "in" ? "up" : "in");
    $("#app")
      .querySelectorAll("[data-eye]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            const on = b.getAttribute("aria-pressed") !== "true";
            $("#app")
              .querySelectorAll("[data-eye]")
              .forEach((x) => {
                x.setAttribute("aria-pressed", String(on));
                x.setAttribute("aria-label", on ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
                document.getElementById(x.dataset.eye).type = on ? "text" : "password";
              });
          }),
      );
    $("#al-f").onsubmit = (e) => {
      e.preventDefault();
      doAuth();
    };
    setAuthMode(authMode);
    if (!sb) setMsg("جارٍ الاتصال بخدمة الحسابات…", "info");
  }
  function setAuthMode(m) {
    authMode = m;
    const up = m === "up",
      box = $(".auth-main");
    if (!box) return;
    box.classList.toggle("is-up", up);
    box
      .querySelectorAll("[data-m]")
      .forEach((b) => b.setAttribute("aria-selected", String(b.dataset.m === m)));
    $("#au-h").textContent = up ? "أنشئ حسابك" : "أهلاً بعودتك";
    $("#au-s").textContent = up
      ? "أنشئ حساباً بالبريد الإلكتروني، ثم تواصل مع إدارة الموقع لتفعيل اشتراكك."
      : "سجّل الدخول للوصول إلى ألبومك.";
    $("#al-go").textContent = up ? "إنشاء الحساب" : "تسجيل الدخول";
    $("#au-q").textContent = up ? "لديك حساب؟" : "ليس لديك حساب؟";
    $("#au-sw").textContent = up ? "سجّل الدخول" : "أنشئ حساباً";
    $("#al-p").autocomplete = up ? "new-password" : "current-password";
    $("#al-p2").required = up;
    setMsg("");
  }
  function setMsg(t, k) {
    const m = $("#al-m");
    if (!m) return;
    m.textContent = t || "";
    m.className = "au-msg" + (t ? " show " + (k || "err") : "");
  }
  async function doAuth() {
    if (!sb) {
      setMsg("خدمة الحسابات غير متاحة الآن. تأكد من الاتصال بالإنترنت ثم أعد تحميل الصفحة.");
      return;
    }
    const up = authMode === "up",
      email = $("#al-e").value.trim(),
      password = $("#al-p").value;
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setMsg("اكتب بريداً إلكترونياً صحيحاً.");
      $("#al-e").focus();
      return;
    }
    if (password.length < 6) {
      setMsg("كلمة المرور يجب أن تكون 6 أحرف على الأقل.");
      $("#al-p").focus();
      return;
    }
    if (up && password !== $("#al-p2").value) {
      setMsg("كلمتا المرور غير متطابقتين.");
      $("#al-p2").focus();
      return;
    }
    const go = $("#al-go"),
      lbl = go.textContent;
    go.disabled = true;
    go.classList.add("busy");
    go.textContent = up ? "جارٍ إنشاء الحساب…" : "جارٍ تسجيل الدخول…";
    setMsg("");
    let r;
    try {
      r = up
        ? await sb.auth.signUp({ email, password })
        : await sb.auth.signInWithPassword({ email, password });
    } catch (err) {
      r = { error: { message: String((err && err.message) || err) } };
    }
    if (go.isConnected) {
      go.disabled = false;
      go.classList.remove("busy");
      go.textContent = lbl;
    }
    if (r.error) {
      const t = r.error.message || "";
      setMsg(
        /Invalid login/i.test(t)
          ? "البريد الإلكتروني أو كلمة المرور غير صحيحة."
          : /already registered|already exists/i.test(t)
            ? "هذا البريد مسجّل من قبل. سجّل الدخول بدلاً من ذلك."
            : /not confirmed|confirm/i.test(t)
              ? "لم يُؤكَّد البريد بعد. افتح رسالة التأكيد في بريدك ثم سجّل الدخول."
              : /rate|seconds|too many/i.test(t)
                ? "محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة."
                : /signups? not allowed|disabled/i.test(t)
                  ? "إنشاء الحسابات متوقف حالياً."
                  : /fetch|network/i.test(t)
                    ? "تعذّر الاتصال. تأكد من الإنترنت ثم أعد المحاولة."
                    : "تعذّر الإكمال: " + t,
      );
      return;
    }
    if (up && !r.data.session) {
      setMsg("أُنشئ الحساب. افتح رسالة التأكيد في بريدك، ثم عد إلى هنا وسجّل الدخول.", "ok");
      setAuthMode("in");
      setMsg("أُنشئ الحساب. افتح رسالة التأكيد في بريدك، ثم سجّل الدخول.", "ok");
      return;
    }
    toast(up ? "أُنشئ حسابك وسُجّل دخولك" : "تم تسجيل الدخول");
  }

  /* ---------- صفحة الحساب غير المفعّل أو المنتهي ---------- */
  function showPending() {
    view = { kind: "album" };
    document.body.classList.remove("home");
    const st = subState() || { k: "checking" },
      ct = contactTxt();
    const T2 = {
      checking: ["جارٍ التحقق من اشتراكك…", ""],
      expired: [
        "لقد انتهى اشتراكك",
        "انتهى اشتراكك في خدمة «ألبومي» بتاريخ " +
          (st.until ? arDate(st.until) : "") +
          ". طوابعك محفوظة، وتعود كما تركتها فور تجديد الاشتراك.",
      ],
      pending: [
        "حسابك بانتظار التفعيل",
        "خدمة «ألبومي» متاحة للمشتركين. بعد دفع الاشتراك تُفعّل إدارة الموقع حسابك، وتظهر لك أزرار M وH وU على كل طابع.",
      ],
    }[st.k] || ["حسابي", ""];
    $("#app").innerHTML = `<div class="wrap authpg"><div class="auth single"><section class="auth-main">
    <span class="sub-ic ${st.k === "expired" ? "bad" : ""}" aria-hidden="true">${st.k === "expired" ? "!" : "⏳"}</span>
    <h1>${T2[0]}</h1><p class="au-sub">${esc(T2[1])}</p>
    <dl class="sub-dl"><div><dt>الحساب</dt><dd dir="ltr">${esc(user.email || "")}</dd></div>${ct ? `<div><dt>${st.k === "expired" ? "للتجديد" : "للاشتراك"}</dt><dd><bdi dir="ltr">${esc(ct)}</bdi></dd></div>` : ""}</dl>
    ${st.k === "checking" ? "" : waBtn(waMsg(st.k === "expired" ? "expired" : "pending"), st.k === "expired" ? "جدّد اشتراكك عبر واتساب" : "اشترك عبر واتساب", "big")}
    <button class="au-go" id="al-re" type="button">تحقّق من الاشتراك مرة أخرى</button>
    <p class="au-switch"><button type="button" id="al-out">تسجيل الخروج</button></p>
  </section></div></div>`;
    $("#al-re").onclick = async () => {
      const b = $("#al-re");
      b.disabled = true;
      b.textContent = "جارٍ التحقق…";
      await setUser(user);
    };
    $("#al-out").onclick = async () => {
      await sb.auth.signOut();
      toast("تم تسجيل الخروج");
    };
  }

  /* ---------- كتالوجات خاصة بالمدير: ملفات مشفّرة في Data/priv على جيت هب ---------- */
  let privState = null; // null | 'loading' | 'done'
  const PRIV_ITER = 250000,
    PKEY = "syr-priv-key:";
  const b64e = (u) => {
    let s = "";
    const a = new Uint8Array(u);
    for (let i = 0; i < a.length; i += 0x8000)
      s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const b64d = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  async function privDerive(pass, salt) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, [
      "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64d(salt), iterations: PRIV_ITER, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
  }
  async function privEnc(key, bytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return out;
  }
  async function privDec(key, buf) {
    const a = new Uint8Array(buf);
    return new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: a.subarray(0, 12) }, key, a.subarray(12)),
    );
  }
  async function privFetch(path) {
    const r = await fetch(DD() + "priv/" + path, { cache: "no-cache" });
    if (!r.ok) throw new Error(path + " " + r.status);
    return r;
  }
  async function privIndex() {
    try {
      return await (await privFetch("index.json")).json();
    } catch (e) {
      return null;
    }
  }
  const privKeys = {};
  async function privKeyFor(c) {
    if (privKeys[c.dir]) return privKeys[c.dir];
    const t = lsGet(PKEY + c.dir);
    if (!t) return null;
    try {
      return (privKeys[c.dir] = await crypto.subtle.importKey("raw", b64d(t), "AES-GCM", true, [
        "encrypt",
        "decrypt",
      ]));
    } catch (e) {
      return null;
    }
  }
  async function privOpenFile(key, path) {
    return JSON.parse(await privDec(key, await (await privFetch(path)).arrayBuffer()));
  }
  function privMerge(dir, key, meta, slot) {
    // skip a private catalogue that is now public (its stamps are already in the site)
    const have = new Set(M.stamps.map((s) => s.id));
    const pk = meta.book && meta.book.key;
    if (
      (pk && M.baseBooks.some((b) => b.pubOf === pk)) ||
      (meta.stamps.length && meta.stamps.filter((s) => have.has(s.id)).length > meta.stamps.length / 2)
    )
      return false;
    const bi = 900 + slot,
      cb = 20000 + slot * 2000,
      tb = 900000 + slot * 1000;
    const book = Object.assign({}, meta.book, { i: bi, kind: "priv", priv: true });
    if (!KIND0.priv) {
      KIND0.priv = { n: "كتالوجات خاصة", d: "لا يراها أحد غير مدير الموقع" };
      KORDER0.push("priv");
    }
    M.baseBooks.push(book);
    meta.cats.forEach((c) =>
      M.baseCats.push({ i: cb + c.i, n: c.n, d: c.d || "", p: c.p || undefined, b: bi, cnt: 0, cover: "" }),
    );
    const g0 = M.baseGroups.length;
    meta.groups.forEach((g) => M.baseGroups.push(Object.assign({}, g, { cat: cb + g.cat })));
    M.stamps = M.stamps.filter((s) => !s.custom);
    meta.stamps.forEach((st) => {
      const s = Object.assign({}, st);
      s.g = s.g0 = g0 + st.g;
      s.k = M.stamps.length;
      if (Number.isInteger(st.t)) s.t = tb + st.t;
      if (Number.isInteger(st.i)) s.i = tb + st.i;
      M.stamps.push(s);
    });
    window.__PRIVP = window.__PRIVP || {};
    new Set(meta.stamps.filter((st) => Number.isInteger(st.t)).map((st) => st.t)).forEach((n) => {
      window.__PRIVP["t" + (tb + n)] = () =>
        privOpenFile(key, dir + "/t" + n + ".bin").catch((e) => {
          privWarn();
          throw e;
        });
      window.__PRIVP["f" + (tb + n)] = () => loadPack("t" + (tb + n));
    });
  }
  let privLocked = [],
    privSlot = 0;
  let privWarned = false;
  function privWarn() {
    if (privWarned) return;
    privWarned = true;
    toast(
      "بعض صور الكتالوج الخاص ما انفتحت. غالباً ملفاته مرفوعة من تشفيرين مختلفين: شفّره مرة وحدة وارفع كل الملفات سوا.",
    );
  }
  async function privLoad() {
    if (privState || !CLOUD || !user || !plan || !plan.admin) return;
    if (typeof M === "undefined" || !M) {
      setTimeout(privLoad, 400);
      return;
    }
    privState = "loading";
    privLocked = [];
    const idx = await privIndex();
    let n = 0;
    for (const c of (idx && idx.cats) || []) {
      const key = await privKeyFor(c);
      if (!key) {
        privLocked.push(c);
        continue;
      }
      try {
        if (privMerge(c.dir, key, await privOpenFile(key, c.dir + "/meta.bin"), privSlot) !== false) {
          privSlot++;
          n++;
        }
      } catch (e) {
        console.warn("private", c.dir, e);
        privLocked.push(c);
      }
    }
    privState = "done";
    if (n) {
      applyEdits();
      rerender();
    }
    if (privLocked.length && location.hash !== "#admin")
      toast("في كتالوج خاص مقفل. افتحه من «لوحة المدير» بكلمة السر.");
  }

  /* ---------- لوحة المشتركين للمدير ---------- */
  let admFilt = "all",
    admQ = "";
  window.showAdminPg = function () {
    if (!user) return showLogin();
    if (!plan) {
      return showPending();
    }
    if (!plan.admin) {
      go("album");
      return;
    }
    view = { kind: "admin" };
    document.body.classList.remove("home");
    $("#app").innerHTML = `<div class="wrap alb admpg">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span><span>لوحة المدير</span></div>
    <div class="phead"><div><h1>لوحة المدير</h1><p>فعّل اشتراكات المستخدمين وجدّدها وأوقفها. يتوقف الاشتراك تلقائياً بعد تاريخ انتهائه.</p></div></div>
    <section class="admin" id="al-admin"></section></div>`;
    $("#app")
      .querySelectorAll("[data-h]")
      .forEach((x) => (x.onclick = () => go(x.dataset.h)));
    adminPanel();
    privPanel();
    statsPanel();
  };
  async function privPanel() {
    const wrap = $("#app .admpg");
    if (!wrap) return;
    let box = $("#al-priv");
    if (!box) {
      box = document.createElement("section");
      box.className = "admin priv";
      box.id = "al-priv";
      wrap.appendChild(box);
    }
    const idx = await privIndex();
    const cats = (idx && idx.cats) || [];
    if (!box.isConnected) return;
    const open = M ? M.baseBooks.filter((b) => b.priv).map((b) => b.n) : [];
    box.innerHTML = `<h2>الكتالوجات الخاصة</h2>
    <p class="note">ملفاتها مشفّرة بكلمة سر في مجلد <b dir="ltr">Data/priv</b> على جيت هب. أي أحد يفتحها يرى حروفاً بلا معنى، والموقع يفكّها عندك فقط.</p>
    <p class="note">${cats.length ? `على الموقع ${cats.length} كتالوج خاص.${open.length ? " مفتوح الآن: <b>" + open.map(esc).join("، ") + "</b>." : ""}${privLocked.length ? " <b>مقفل: " + privLocked.length + "</b>." : ""}` : "لا توجد كتالوجات خاصة على الموقع بعد."}</p>
    ${
      privLocked.length
        ? `<div class="pv-box"><h3>فتح الكتالوج الخاص</h3><label>كلمة السر<input id="pv-pass" type="password" autocomplete="current-password"></label>
      <label class="chk"><input id="pv-rem" type="checkbox" checked> تذكّرها على هذا الجهاز</label><button class="btn" id="pv-open" type="button">فتح</button><div class="msg" id="pv-omsg"></div></div>`
        : ""
    }
    <details class="pv-box"${cats.length ? "" : " open"}><summary>تشفير كتالوج جديد وتجهيزه للرفع</summary>
      <p class="note">اختر ملفات الكتالوج (meta.json وملفات t وf)، واكتب كلمة سر من 10 أحرف على الأقل. يتم التشفير على جهازك، ثم ينزل ملف zip فيه مجلد <b dir="ltr">Data</b> ترفعه على جيت هب كالمعتاد.</p>
      ${cats.length ? `<label>المكان<select id="pv-dir"><option value="">كتالوج خاص جديد</option>${cats.map((c) => `<option value="${esc(c.dir)}"${cats.length === 1 ? " selected" : ""}>استبدال الكتالوج الخاص الموجود (${esc(c.dir)})</option>`).join("")}</select></label>` : ""}
      <label>ملفات الكتالوج<input id="pv-files" type="file" accept=".json,application/json" multiple></label>
      <label>كلمة السر<input id="pv-p1" type="password" autocomplete="new-password"></label>
      <label>أعد كتابة كلمة السر<input id="pv-p2" type="password" autocomplete="new-password"></label>
      <button class="btn" id="pv-enc" type="button">شفّر وجهّز ملف الرفع</button><div class="msg" id="pv-emsg"></div></details>`;
    const ob = $("#pv-open");
    if (ob)
      ob.onclick = async () => {
        const pass = $("#pv-pass").value,
          msg = $("#pv-omsg");
        if (!pass) {
          msg.textContent = "اكتب كلمة السر";
          return;
        }
        ob.disabled = true;
        msg.textContent = "جارٍ الفتح…";
        let n = 0,
          bad = 0;
        for (const c of privLocked.slice()) {
          try {
            const key = await privDerive(pass, c.salt);
            const meta = await privOpenFile(key, c.dir + "/meta.bin");
            privKeys[c.dir] = key;
            if ($("#pv-rem").checked) lsSet(PKEY + c.dir, b64e(await crypto.subtle.exportKey("raw", key)));
            privMerge(c.dir, key, meta, privSlot++);
            privLocked = privLocked.filter((x) => x !== c);
            n++;
          } catch (e) {
            bad++;
          }
        }
        ob.disabled = false;
        if (n) {
          applyEdits();
          toast("فُتح " + n + " كتالوج خاص");
          privPanel();
        } else msg.textContent = bad ? "كلمة السر غير صحيحة" : "";
      };
    $("#pv-enc").onclick = async () => {
      const files = [...$("#pv-files").files],
        p1 = $("#pv-p1").value,
        msg = $("#pv-emsg"),
        btn = $("#pv-enc");
      if (!files.length) {
        msg.textContent = "اختر ملفات الكتالوج";
        return;
      }
      if (!files.some((f) => f.name === "meta.json")) {
        msg.textContent = "لازم تختار meta.json مع باقي الملفات";
        return;
      }
      if (p1.length < 10) {
        msg.textContent = "كلمة السر قصيرة. اكتب 10 أحرف على الأقل";
        return;
      }
      if (p1 !== $("#pv-p2").value) {
        msg.textContent = "كلمتا السر غير متطابقتين";
        return;
      }
      btn.disabled = true;
      try {
        msg.textContent = "جارٍ تحميل أداة الضغط…";
        if (!window.JSZip)
          await new Promise((ok, bad) => {
            const t = document.createElement("script");
            t.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
            t.onload = ok;
            t.onerror = bad;
            document.head.appendChild(t);
          });
        const rep = ($("#pv-dir") || {}).value || "";
        const used = new Set(cats.map((c) => c.dir));
        let k = 1;
        while (used.has("p" + k)) k++;
        const dir = rep || "p" + k;
        const salt = b64e(crypto.getRandomValues(new Uint8Array(16)));
        const key = await privDerive(p1, salt);
        const zip = new JSZip();
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          msg.textContent = `جارٍ التشفير ${i + 1} من ${files.length}…`;
          zip.file(
            "Data/priv/" + dir + "/" + f.name.replace(/\.json$/, ".bin"),
            await privEnc(key, new Uint8Array(await f.arrayBuffer())),
          );
        }
        zip.file(
          "Data/priv/index.json",
          JSON.stringify({
            v: 1,
            iter: PRIV_ITER,
            cats: cats.filter((c) => c.dir !== dir).concat([{ dir, salt }]),
          }),
        );
        msg.textContent = "جارٍ تجهيز ملف zip…";
        const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "private-catalog-" + dir + ".zip";
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(a.href);
          a.remove();
        }, 60000);
        privKeys[dir] = key;
        lsSet(PKEY + dir, b64e(await crypto.subtle.exportKey("raw", key)));
        msg.textContent =
          "جاهز. نزل ملف zip: فك ضغطه وارفع مجلد Data كله برفعة وحدة على جيت هب، ثم أعد تحميل الموقع. لا تخلط ملفاته مع ملفات تشفير قديم.";
      } catch (e) {
        console.error(e);
        msg.textContent = "تعذّر التشفير: " + ((e && e.message) || e);
      }
      btn.disabled = false;
    };
  }
  async function adminPanel() {
    const box = $("#al-admin");
    if (!box || !plan || !plan.admin) return;
    box.innerHTML = '<h2>المشتركون</h2><p class="note">جارٍ التحميل…</p>';
    const { data, error } = await sb
      .from("members")
      .select("user_id,email,active,until,note,created_at")
      .order("created_at", { ascending: false });
    if (!box.isConnected) return;
    if (error) {
      box.innerHTML =
        '<h2>المشتركون</h2><p class="note">تعذّر تحميل قائمة المشتركين: ' + esc(error.message || "") + "</p>";
      return;
    }
    const info = (m) => {
      if (!m.active) return ["غير مفعّل", "off"];
      if (!m.until) return ["دائم", "on"];
      const n = daysLeft(m.until);
      return n < 0 ? ["منتهٍ منذ " + dayWord(-n), "bad"] : [leftTxt(n), n <= 7 ? "warn" : "on"];
    };
    const cnt = { on: 0, warn: 0, bad: 0, off: 0 };
    data.forEach((m) => cnt[info(m)[1]]++);
    box.innerHTML = `<div class="adm-h"><h2>المشتركون <span class="num">(${data.length})</span></h2>
      <div class="adm-sum" role="group" aria-label="تصفية">${[
        ["all", "الكل", data.length],
        ["on", "فعّال", cnt.on],
        ["warn", "ينتهي قريباً", cnt.warn],
        ["bad", "منتهٍ", cnt.bad],
        ["off", "غير مفعّل", cnt.off],
      ]
        .map(
          ([k, t, n]) =>
            `<button type="button" class="${k}" data-fl="${k}" aria-pressed="${admFilt === k}">${t} ${n}</button>`,
        )
        .join("")}</div></div>
    <input id="al-ms" type="search" placeholder="ابحث بالبريد الإلكتروني" dir="ltr">
    <div class="mlist">${
      data
        .map((m) => {
          const [t, c] = info(m);
          return `<div class="mrow" data-c="${c}" data-u="${esc(m.user_id)}" data-e="${esc((m.email || "").toLowerCase())}">
      <div class="m1"><span class="em" dir="ltr">${esc(m.email || "")}</span><span class="ms ${c}">${t}</span>${m.active && m.until ? `<span class="mu">حتى ${arDate(m.until)}</span>` : ""}</div>
      <div class="m2"><span class="ql">تفعيل لمدة:</span>${[
        [1, "شهر"],
        [2, "شهرين"],
        [3, "3 أشهر"],
        [6, "6 أشهر"],
        [12, "سنة"],
      ]
        .map(([n, l]) => `<button class="qb" data-add="${n}">+ ${l}</button>`)
        .join(
          "",
        )}<button class="qb" data-forever>دائم</button>${m.active ? '<button class="qb stop" data-stop>إيقاف</button>' : ""}</div>
      <details class="m3"><summary>تعديل يدوي</summary><div class="m3b">
        <label>ينتهي في<input type="date" data-f="until" value="${esc(m.until || "")}"></label>
        <label>ملاحظة<input data-f="note" value="${esc(m.note || "")}" maxlength="200" placeholder="مثال: دفع شهرين"></label>
        <button class="pri" data-save>حفظ</button></div>
        <div class="m3b pwr"><label>كلمة مرور جديدة<input data-f="pw" type="text" dir="ltr" minlength="6" autocomplete="off" placeholder="6 أحرف على الأقل"></label>
        <button class="qb" data-gen type="button">اقترح كلمة</button><button class="pri" data-pw type="button">تعيين كلمة المرور</button></div></details></div>`;
        })
        .join("") || '<p class="note">لا يوجد مستخدمون بعد.</p>'
    }</div>
    <p class="note">«+ شهر» يضيف المدة إلى نهاية الاشتراك الحالي إن كان فعّالاً، أو تبدأ من اليوم. يرى المشترك تنبيهاً قبل انتهاء اشتراكه بـ 7 أيام، ورسالة «لقد انتهى اشتراكك» عند انتهائه. يبقى ألبومه محفوظاً.</p>`;
    const applyF = () => {
      const q = box.querySelector("#al-ms").value.trim().toLowerCase();
      box
        .querySelectorAll(".mrow")
        .forEach(
          (r) =>
            (r.hidden = (!!q && !r.dataset.e.includes(q)) || (admFilt !== "all" && r.dataset.c !== admFilt)),
        );
    };
    box.querySelector("#al-ms").oninput = applyF;
    box.querySelector("#al-ms").value = admQ;
    box.querySelector("#al-ms").addEventListener("input", (e) => (admQ = e.target.value));
    box.querySelectorAll("[data-fl]").forEach(
      (b) =>
        (b.onclick = () => {
          admFilt = b.dataset.fl;
          box.querySelectorAll("[data-fl]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          applyF();
        }),
    );
    applyF();
    const byU = Object.fromEntries(data.map((m) => [m.user_id, m]));
    const iso = (t) => "\u2068" + t + "\u2069";
    const save = async (r, patch, msg) => {
      r.querySelectorAll("button").forEach((b) => (b.disabled = true));
      const { error } = await sb.from("members").update(patch).eq("user_id", r.dataset.u);
      if (error) {
        r.querySelectorAll("button").forEach((b) => (b.disabled = false));
        toast("تعذّر الحفظ: " + (error.message || ""));
        return;
      }
      toast(msg);
      adminPanel();
    };
    box.querySelectorAll("[data-add]").forEach(
      (b) =>
        (b.onclick = () => {
          const r = b.closest(".mrow"),
            m = byU[r.dataset.u],
            n = +b.dataset.add,
            t = todayS();
          const base = m.active && m.until && m.until >= t ? m.until : t,
            until = addMonths(base, n);
          save(r, { active: true, until }, "فُعّل " + iso(m.email || "") + " حتى " + arDate(until));
        }),
    );
    box.querySelectorAll("[data-forever]").forEach(
      (b) =>
        (b.onclick = () => {
          const r = b.closest(".mrow");
          save(r, { active: true, until: null }, "فُعّل اشتراك دائم لـ " + iso(byU[r.dataset.u].email));
        }),
    );
    box.querySelectorAll("[data-stop]").forEach(
      (b) =>
        (b.onclick = () => {
          const r = b.closest(".mrow");
          save(r, { active: false }, "أُوقف اشتراك " + iso(byU[r.dataset.u].email));
        }),
    );
    box.querySelectorAll("[data-gen]").forEach(
      (b) =>
        (b.onclick = () => {
          const a = "abcdefghjkmnpqrstuvwxyz23456789";
          let t = "";
          const r = new Uint32Array(8);
          crypto.getRandomValues(r);
          r.forEach((x) => (t += a[x % a.length]));
          b.closest(".mrow").querySelector('[data-f="pw"]').value = t;
        }),
    );
    box.querySelectorAll("[data-pw]").forEach(
      (b) =>
        (b.onclick = async () => {
          const r = b.closest(".mrow"),
            m = byU[r.dataset.u],
            pw = r.querySelector('[data-f="pw"]').value.trim();
          if (pw.length < 6) {
            toast("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
            return;
          }
          b.disabled = true;
          const { error } = await sb.rpc("admin_set_password", { target: r.dataset.u, new_password: pw });
          b.disabled = false;
          if (error) {
            toast(
              /function|does not exist|schema cache/i.test(error.message || "")
                ? "شغّل ملف password-reset.sql على Supabase أولاً"
                : "تعذّر التغيير: " + (error.message || ""),
            );
            return;
          }
          toast("تغيّرت كلمة مرور " + iso(m.email || "") + ". أرسلها له عبر واتساب");
        }),
    );
    box.querySelectorAll("[data-save]").forEach(
      (b) =>
        (b.onclick = () => {
          const r = b.closest(".mrow"),
            v = (f) => r.querySelector(`[data-f="${f}"]`),
            u = v("until").value || null;
          save(
            r,
            { active: true, until: u, note: v("note").value.trim() || null },
            "حُفظ اشتراك " + iso(byU[r.dataset.u].email),
          );
        }),
    );
  }
  function subLine() {
    const st = subState() || {};
    if (st.k === "admin") return '<span class="subp on">مدير الموقع</span>';
    if (st.k === "forever") return '<span class="subp on">اشتراك دائم</span>';
    if (st.k === "active")
      return `<span class="subp ${st.n <= 7 ? "warn" : "on"}">اشتراكك ${leftTxt(st.n)}، حتى ${arDate(st.until)}</span>`;
    return "";
  }
  function btns(extra) {
    return `<div class="btns">${extra || ""}<button class="pbtn" id="al-x">تصدير</button><label class="pbtn" style="cursor:pointer">استيراد<input id="al-i" type="file" accept=".json,application/json" hidden></label></div>`;
  }
  function wireAcct() {
    const cp = $("#al-cp"),
      cf = $("#al-cpf");
    if (cp && cf) {
      cp.onclick = () => {
        cf.hidden = !cf.hidden;
        cp.setAttribute("aria-expanded", String(!cf.hidden));
        if (!cf.hidden) $("#al-np").focus();
      };
      cf.onsubmit = async (e) => {
        e.preventDefault();
        const a = $("#al-np").value,
          b = $("#al-np2").value,
          m = $("#al-cpm");
        if (a.length < 6) {
          m.textContent = "كلمة المرور يجب أن تكون 6 أحرف على الأقل.";
          return;
        }
        if (a !== b) {
          m.textContent = "كلمتا المرور غير متطابقتين.";
          return;
        }
        m.textContent = "جارٍ الحفظ…";
        const { error } = await sb.auth.updateUser({ password: a });
        if (error) {
          m.textContent = /different from the old|same/i.test(error.message || "")
            ? "اختر كلمة مرور مختلفة عن الحالية."
            : "تعذّر الحفظ: " + (error.message || "");
          return;
        }
        cf.reset();
        cf.hidden = true;
        cp.setAttribute("aria-expanded", "false");
        m.textContent = "";
        toast("تغيّرت كلمة المرور");
      };
    }
    const o = $("#al-out");
    if (o)
      o.onclick = async () => {
        await flush();
        await sb.auth.signOut();
        toast("تم تسجيل الخروج");
      };
    if (!$("#al-x")) return;
    $("#al-x").onclick = () => {
      const blob = new Blob(
        [JSON.stringify({ type: "syr-album", v: 1, at: new Date().toISOString(), items: ALB }, null, 1)],
        { type: "application/json" },
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ألبومي-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1000);
    };
    $("#al-i").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const j = JSON.parse(await file.text()),
          it = j && j.type === "syr-album" ? j.items : null;
        if (!it || typeof it !== "object") throw 0;
        let n = 0;
        Object.entries(it).forEach(([id, x]) => {
          if (!x || !["have", "want"].includes(x.s)) return;
          const cur = ALB[id];
          if (!cur || (x.u || 0) > (cur.u || 0)) {
            setEntry(id, {
              s: x.s,
              c: normC(x.c),
              q: Math.max(1, Math.min(999, +x.q || 1)),
              n: String(x.n || "").slice(0, 500),
            });
            n++;
          }
        });
        toast("استُورد " + n + " طابع");
        showAlbum();
      } catch (_) {
        toast("هذا الملف ليس نسخة من ألبومي");
      }
    };
  }

  updBtn();
  initCloud();
  /* ===== سوق الطوابع: إعلانات التجار + علامة «للبيع» + «نبّهني» ===== */
  const MK_CONDS = { M: "جديد", H: "جديد بأثر مفصلة", U: "مستعمل", X: "مختلط" };
  const MK_CUR = "ليرة سورية جديدة";
  const MK_TERMS = `<details class="mk-terms"><summary>شروط السوق</summary><ul>
<li>الموقع مكان لعرض الطوابع بس. ما بيستلم أي مبلغ، وما بيضمن الطوابع ولا التاجر، والبيع والدفع والتوصيل بين الشاري والتاجر مباشرة.</li>
<li>التاجر مسؤول عن صحة الصور والوصف والسعر، ولازم تكون الصور للقطعة نفسها اللي عم يبيعها.</li>
<li>ممنوع عرض طوابع مزوّرة أو مقلّدة إلا إذا انكتب بوضوح إنها نسخة.</li>
<li>إدارة الموقع بيحقلها تحذف أي إعلان أو توقف أي تاجر بدون إنذار.</li>
<li>نصيحة للشاري: شوف الطابع أو اطلب صور إضافية قبل ما تدفع، وإذا شفت إعلان مشبوه اضغط «إبلاغ».</li></ul></details>`;

  const MK_COUNTRIES = [
    "سوريا",
    "لبنان",
    "الأردن",
    "العراق",
    "فلسطين",
    "مصر",
    "السعودية",
    "تركيا",
    "فرنسا",
    "بريطانيا",
    "ألمانيا",
    "الولايات المتحدة",
    "دول متعددة",
  ];
  let FORSALE = new Set(),
    dealerMe = null,
    WATCH = new Set(),
    mkUserId = null;
  const mkFmt = (p) => Number(p).toLocaleString("en") + " " + MK_CUR;
  const mkTel = (s) => String(s || "").replace(/[^0-9+]/g, "");
  const mkWa = (s) => {
    let d = String(s || "").replace(/\D/g, "");
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0")) d = "963" + d.slice(1);
    return d;
  };
  const mkSafeUrl = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");
  function mkContact(L) {
    const d = L.dealers || {},
      w = d.whatsapp || d.phone,
      t = d.phone;
    const msg = `مرحباً، رأيت إعلانك «${L.title}» بسعر ${mkFmt(L.price)} على موقع الطوابع السورية. هل ما زال متوفراً؟`;
    return `<div class="mk-ct">${w ? `<a class="wa" href="https://wa.me/${mkWa(w)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">واتساب</a>` : ""}${t ? `<a class="mk-tel" href="tel:${esc(mkTel(t))}" title="اتصال"><bdi dir="ltr">${esc(t)}</bdi></a>` : ""}</div>`;
  }
  async function mkLoadForSale() {
    if (!sb) return;
    try {
      const { data, error } = await sb
        .from("listings")
        .select("stamp_id")
        .not("stamp_id", "is", null)
        .eq("status", "active")
        .limit(5000);
      if (error) throw error;
      FORSALE = new Set(data.map((r) => r.stamp_id));
      mkDeco(document);
    } catch (e) {
      console.warn("market", e);
    }
  }
  function mkDeco(root) {
    if (!FORSALE.size || typeof M === "undefined" || !M) return;
    (root || document).querySelectorAll(".st[data-k],.mount[data-k],tr[data-k]").forEach((el) => {
      const s = M.stamps[+el.dataset.k];
      if (!s || !FORSALE.has(s.id) || el.querySelector(".sale")) return;
      const b = document.createElement("span");
      b.className = "sale";
      b.textContent = "للبيع";
      const host = el.matches("tr") ? el.querySelector(".tv") : el.querySelector(".mw") || el;
      host.appendChild(b);
    });
  }
  window.mkDeco = mkDeco;
  async function mkUser(u) {
    dealerMe = null;
    WATCH = new Set();
    mkUserId = u ? u.id : null;
    if (!u || !sb) return;
    try {
      const [d, w] = await Promise.all([
        sb.from("dealers").select("*").eq("user_id", u.id).maybeSingle(),
        sb.from("watches").select("stamp_id"),
      ]);
      if (mkUserId !== u.id) return;
      dealerMe = d.data || null;
      WATCH = new Set((w.data || []).map((r) => r.stamp_id));
      mkAlerts();
    } catch (e) {
      console.warn("market user", e);
    }
  }
  async function mkAlerts() {
    if (!WATCH.size || !mkUserId) return;
    const k = "syr-mk-seen:" + mkUserId;
    let seen = 0;
    try {
      seen = +localStorage.getItem(k) || 0;
    } catch (e) {}
    const since = new Date(seen || Date.now() - 14 * 864e5).toISOString();
    const { data } = await sb
      .from("listings")
      .select("id,stamp_id,created_at")
      .eq("status", "active")
      .in("stamp_id", [...WATCH].slice(0, 300))
      .gt("created_at", since);
    if (!data || !data.length) return;
    const t = document.createElement("div");
    t.className = "mk-alert";
    t.setAttribute("role", "status");
    t.innerHTML = `<span>صار في <b>${data.length}</b> ${data.length > 2 && data.length < 11 ? "طوابع" : "طابع"} من تنبيهاتك معروض للبيع</span><button type="button" class="mk-a-go">شوفهن</button><button type="button" class="mk-a-x" aria-label="إغلاق">✕</button>`;
    document.body.appendChild(t);
    const done = () => {
      try {
        localStorage.setItem(k, String(Date.now()));
      } catch (e) {}
      t.remove();
    };
    t.querySelector(".mk-a-go").onclick = () => {
      done();
      MKF.w = true;
      go("market");
    };
    t.querySelector(".mk-a-x").onclick = done;
  }
  const MKF = { q: "", c: "", cond: "", w: false };
  let mkRows = [];
  window.showMarket = async function () {
    view = { kind: "market" };
    document.body.classList.remove("home");
    $("#app").innerHTML = `<div class="wrap mk">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span><span>سوق الطوابع</span></div>
    <div class="phead"><div><h1>سوق الطوابع</h1><p>طوابع ومجموعات معروضة للبيع من تجار وافق عليهم الموقع. التواصل والدفع بينك وبين التاجر مباشرة، والموقع ما بيستلم أي مبلغ.</p></div></div>
    <div id="mk-me" class="mk-me"></div>${MK_TERMS}
    <div class="mk-bar"><label class="vf"><input id="mk-q" type="search" placeholder="ابحث بالعنوان أو الوصف…" value="${esc(MKF.q)}" aria-label="بحث في الإعلانات"></label>
      <select id="mk-c" aria-label="البلد"><option value="">كل البلدان</option></select>
      <select id="mk-cond" aria-label="الحالة"><option value="">كل الحالات</option>${Object.entries(MK_CONDS)
        .map(([k, n]) => `<option value="${k}" ${MKF.cond === k ? "selected" : ""}>${n}</option>`)
        .join("")}</select>
      ${mkUserId ? `<button class="vbtn" id="mk-w" aria-pressed="${MKF.w}">تنبيهاتي بس</button>` : ""}</div>
    <div class="mk-grid" id="mk-grid"><p class="empty">جارٍ تحميل الإعلانات…</p></div></div>`;
    $("#app")
      .querySelectorAll("[data-h]")
      .forEach((x) => (x.onclick = () => go(x.dataset.h)));
    scrollTo(0, 0);
    if (!sb) {
      $("#mk-grid").innerHTML =
        '<p class="empty">السوق يحتاج اتصال بالإنترنت وحساب الموقع. جرّب بعد قليل.</p>';
      return;
    }
    mkMe();
    const { data, error } = await sb
      .from("listings")
      .select(
        "id,user_id,title,country,price,currency,cond,descr,images,stamp_id,status,created_at,dealers(name,phone,whatsapp,city)",
      )
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(500);
    if (!$("#mk-grid")) return;
    if (error) {
      $("#mk-grid").innerHTML =
        '<p class="empty">تعذّر تحميل الإعلانات. إذا كنت المدير، تأكد أنك شغّلت ملف market-setup.sql في Supabase.</p>';
      return;
    }
    mkRows = data || [];
    const cs = [...new Set(mkRows.map((r) => r.country))].sort();
    $("#mk-c").insertAdjacentHTML(
      "beforeend",
      cs.map((c) => `<option ${MKF.c === c ? "selected" : ""}>${esc(c)}</option>`).join(""),
    );
    let t = 0;
    $("#mk-q").oninput = (e) => {
      MKF.q = e.target.value;
      clearTimeout(t);
      t = setTimeout(mkDraw, 150);
    };
    $("#mk-c").onchange = (e) => {
      MKF.c = e.target.value;
      mkDraw();
    };
    $("#mk-cond").onchange = (e) => {
      MKF.cond = e.target.value;
      mkDraw();
    };
    if ($("#mk-w"))
      $("#mk-w").onclick = (e) => {
        MKF.w = !MKF.w;
        e.currentTarget.setAttribute("aria-pressed", String(MKF.w));
        mkDraw();
      };
    mkDraw();
    if (MKF.w && mkUserId) {
      try {
        localStorage.setItem("syr-mk-seen:" + mkUserId, String(Date.now()));
      } catch (e) {}
    }
  };
  function mkDraw() {
    const g = $("#mk-grid");
    if (!g) return;
    const q = norm(MKF.q);
    const L = mkRows.filter(
      (r) =>
        (!MKF.c || r.country === MKF.c) &&
        (!MKF.cond || r.cond === MKF.cond) &&
        (!MKF.w || (r.stamp_id && WATCH.has(r.stamp_id))) &&
        (!q || norm(r.title + " " + (r.descr || "")).includes(q)),
    );
    if (!L.length) {
      g.innerHTML = `<p class="empty">${mkRows.length ? "ما في إعلانات بهالفلترة." : "لسا ما في إعلانات بالسوق."}</p>`;
      return;
    }
    g.innerHTML = L.map((r) => {
      const d = r.dealers || {},
        im = mkSafeUrl((r.images || [])[0]);
      return `<article class="mk-card"><button class="mk-im" data-mk="${esc(r.id)}" aria-label="تفاصيل الإعلان">${im ? `<img src="${esc(im)}" alt="" loading="lazy">` : ""}${(r.images || []).length > 1 ? `<span class="mk-n">${r.images.length} صور</span>` : ""}</button>
    <div class="mk-b"><h3>${esc(r.title)}</h3><div class="mk-meta"><span class="mk-ctry">${esc(r.country)}</span><span>${MK_CONDS[r.cond] || ""}</span></div>
    <div class="mk-p num">${esc(mkFmt(r.price))}</div><div class="mk-d">${esc(d.name || "")}${d.city ? " · " + esc(d.city) : ""}</div>${mkContact(r)}</div></article>`;
    }).join("");
    g.querySelectorAll("[data-mk]").forEach(
      (b) => (b.onclick = () => mkDetail(mkRows.find((r) => r.id === b.dataset.mk))),
    );
  }
  function mkOverlay(html) {
    let ov = document.getElementById("mkov");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "mkov";
      ov.className = "cmpov";
      document.body.appendChild(ov);
    }
    ov.innerHTML = `<div class="cmp-box mk-box" role="dialog">${html}</div>`;
    ov.hidden = false;
    const close = () => {
      ov.hidden = true;
      document.removeEventListener("keydown", k, true);
    };
    const k = (e) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        close();
      }
    };
    document.addEventListener("keydown", k, true);
    ov.onclick = (e) => {
      if (e.target === ov) close();
    };
    ov.querySelector("[data-x]")?.addEventListener("click", close);
    return { ov, close };
  }
  function mkDetail(r) {
    if (!r) return;
    const d = r.dealers || {},
      ims = (r.images || []).map(mkSafeUrl).filter(Boolean);
    const { ov } =
      mkOverlay(`<div class="cmp-h"><h2>${esc(r.title)}</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div>
    <div class="mk-dt"><div class="mk-gal"><div class="mk-main">${ims[0] ? `<img src="${esc(ims[0])}" alt="">` : ""}</div>${ims.length > 1 ? `<div class="mk-th">${ims.map((u, n) => `<button data-i="${n}" class="${n ? "" : "on"}"><img src="${esc(u)}" alt=""></button>`).join("")}</div>` : ""}</div>
    <div class="mk-info"><div class="mk-p num">${esc(mkFmt(r.price))}</div><dl><dt>البلد</dt><dd>${esc(r.country)}</dd><dt>الحالة</dt><dd>${MK_CONDS[r.cond] || ""}</dd><dt>التاجر</dt><dd>${esc(d.name || "")}${d.city ? " · " + esc(d.city) : ""}</dd><dt>تاريخ النشر</dt><dd><bdi dir="ltr">${esc(String(r.created_at).slice(0, 10))}</bdi></dd></dl>
    ${r.descr ? `<p class="mk-desc">${esc(r.descr)}</p>` : ""}${mkContact(r)}${r.stamp_id && M.stamps.some((s) => s.id === r.stamp_id) ? `<button class="vbtn" id="mk-open-st">افتح الطابع بالكتالوج</button>` : ""}
    <div class="mk-rep"><a class="vbtn" href="${waLink("إبلاغ عن إعلان بسوق الطوابع: «" + r.title + "» (رقم " + r.id + ")")}" target="_blank" rel="noopener">إبلاغ عن الإعلان</a>${plan && plan.admin ? '<button class="vbtn del" id="mk-adel">حذف الإعلان (مدير)</button>' : ""}</div></div></div>`);
    const ad = ov.querySelector("#mk-adel");
    if (ad)
      ad.onclick = async () => {
        if (!window.confirm("حذف هذا الإعلان نهائياً؟")) return;
        ad.disabled = true;
        await mkDelListing(r);
        ov.hidden = true;
        showMarket();
      };
    ov.querySelectorAll(".mk-th [data-i]").forEach(
      (b) =>
        (b.onclick = () => {
          ov.querySelector(".mk-main").innerHTML = `<img src="${esc(ims[+b.dataset.i])}" alt="">`;
          ov.querySelectorAll(".mk-th button").forEach((x) => x.classList.toggle("on", x === b));
        }),
    );
    const os = ov.querySelector("#mk-open-st");
    if (os)
      os.onclick = () => {
        ov.hidden = true;
        go("s-" + encodeURIComponent(r.stamp_id));
      };
  }
  async function mkMe() {
    const box = $("#mk-me");
    if (!box) return;
    if (!user) {
      box.innerHTML = `<div class="mk-note"><span>بدك تبيع طوابع؟ سجّل دخول واطلب تصير تاجر بالموقع.</span><button class="vbtn" id="mk-login">تسجيل الدخول</button></div>`;
      $("#mk-login").onclick = () => showLogin();
      return;
    }
    if (dealerMe === null) {
      try {
        const { data } = await sb.from("dealers").select("*").eq("user_id", user.id).maybeSingle();
        dealerMe = data || false;
      } catch (e) {
        dealerMe = false;
      }
    }
    if (!box.isConnected) return;
    const adm = plan && plan.admin ? `<button class="vbtn" id="mk-adm">طلبات التجار</button>` : "";
    if (!dealerMe) {
      box.innerHTML = `<div class="mk-note"><span>بدك تبيع طوابع؟ قدّم طلب لتصير تاجر، وبعد موافقة المدير بتقدر تنزّل إعلاناتك.</span><button class="vbtn" id="mk-req">طلب حساب تاجر</button>${adm}</div>`;
      $("#mk-req").onclick = mkReqForm;
    } else if (dealerMe.status === "pending")
      box.innerHTML = `<div class="mk-note"><span>طلبك لتصير تاجر قيد المراجعة. رح تقدر تنزّل إعلانات بس يوافق المدير.</span>${adm}</div>`;
    else if (dealerMe.status === "blocked")
      box.innerHTML = `<div class="mk-note"><span>حسابك كتاجر موقوف. تواصل مع إدارة الموقع.</span>${adm}</div>`;
    else {
      box.innerHTML = `<div class="mk-note ok"><span>أهلاً ${esc(dealerMe.name)}، حسابك كتاجر مفعّل.</span><button class="vbtn on" id="mk-add">＋ أضف إعلان</button><button class="vbtn" id="mk-mine">إعلاناتي</button>${adm}</div>`;
      $("#mk-add").onclick = () => mkForm();
      $("#mk-mine").onclick = mkMine;
    }
    if ($("#mk-adm")) $("#mk-adm").onclick = mkAdmin;
  }
  function mkReqForm() {
    const { ov, close } =
      mkOverlay(`<div class="cmp-h"><h2>طلب حساب تاجر</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div>
  <form class="mk-form" id="mk-rf"><label>اسم المحل أو التاجر<input id="rf-n" required maxlength="80"></label><label>رقم التلفون<input id="rf-p" required inputmode="tel" placeholder="09xxxxxxxx" dir="ltr"></label>
  <label>رقم الواتساب (إذا غير رقم التلفون)<input id="rf-w" inputmode="tel" dir="ltr"></label><label>المدينة<input id="rf-c" maxlength="60"></label>
  <p class="mk-hint">رقمك بيظهر للناس على إعلاناتك ليتواصلوا معك.</p>${MK_TERMS}<label class="chk"><input id="rf-ok" type="checkbox" required> قرأت شروط السوق وموافق عليها</label><div class="mk-msg" id="rf-m"></div><button class="btn" type="submit">إرسال الطلب</button></form>`);
    ov.querySelector("#mk-rf").onsubmit = async (e) => {
      e.preventDefault();
      const v = (id) => ov.querySelector(id).value.trim();
      const ph = v("#rf-p"),
        wa = v("#rf-w");
      if (!/^[0-9+ ]{6,20}$/.test(ph) || (wa && !/^[0-9+ ]{6,20}$/.test(wa))) {
        ov.querySelector("#rf-m").textContent = "اكتب الرقم بالأرقام بس.";
        return;
      }
      const { error } = await sb
        .from("dealers")
        .insert({
          user_id: user.id,
          name: v("#rf-n"),
          phone: ph,
          whatsapp: wa || null,
          city: v("#rf-c") || null,
        });
      if (error) {
        ov.querySelector("#rf-m").textContent = "تعذّر إرسال الطلب، حاول مرة تانية.";
        return;
      }
      dealerMe = null;
      close();
      toast("انبعت طلبك، ناطر موافقة المدير");
      mkMe();
    };
  }
  function mkForm(pre) {
    pre = pre || {};
    const { ov, close } =
      mkOverlay(`<div class="cmp-h"><h2>إعلان جديد</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div>
  <form class="mk-form" id="mk-f"><label>الصور (إجباري، لحد 4)<input id="f-im" type="file" accept="image/*" multiple required></label><div class="mk-prev" id="f-prev"></div>
  <label>بلد الطوابع (إجباري)<input id="f-c" required list="mk-cl" value="${esc(pre.country || "")}"><datalist id="mk-cl">${MK_COUNTRIES.map((c) => `<option value="${c}">`).join("")}</datalist></label>
  <label>العنوان<input id="f-t" required maxlength="120" value="${esc(pre.title || "")}" placeholder="مثلاً: مجموعة طوابع لبنانية قديمة"></label>
  <div class="mk-row"><label>السعر بـ${MK_CUR} (إجباري)<input id="f-p" required type="number" min="0" step="1" inputmode="numeric" dir="ltr"></label>
  <label>الحالة (إجباري)<select id="f-cd" required><option value="">اختار…</option>${Object.entries(MK_CONDS)
    .map(([k, n]) => `<option value="${k}">${n}</option>`)
    .join("")}</select></label></div>
  <label>وصف (اختياري)<textarea id="f-d" maxlength="1000" rows="3"></textarea></label>
  <div class="mk-pick"><label for="f-sq">الطابع من الكتالوج (لطوابع سوريا ولبنان، اختياري)</label><div id="f-chosen"></div>
    <input id="f-sq" type="search" autocomplete="off" placeholder="ابحث باسم الطابع أو قيمته أو رقم سكوت…"><div class="mk-res" id="f-res" hidden></div>
    <p class="mk-hint">إذا حددت الطابع بتطلع عليه علامة «للبيع» بالكتالوج، واللي ضاغطين «نبّهني» عليه بيوصلهن تنبيه.</p></div>
  <div class="mk-msg" id="f-m"></div><button class="btn" type="submit" id="f-go">نشر الإعلان</button></form>`);
    let files = [];
    const fi = ov.querySelector("#f-im");
    const chosen = ov.querySelector("#f-chosen"),
      sq = ov.querySelector("#f-sq"),
      res = ov.querySelector("#f-res");
    const thumbHTML = (s) => {
      const u = thumbFor(s);
      return u ? `<img src="${u}" alt="">` : "";
    };
    const showChosen = () => {
      const s = pre.stamp_id && M.stamps.find((x) => x.id === pre.stamp_id);
      if (!s) {
        chosen.innerHTML = "";
        sq.hidden = false;
        return;
      }
      sq.hidden = true;
      res.hidden = true;
      chosen.innerHTML = `<div class="mk-sel"><span class="mk-st" data-k="${s.k}">${thumbHTML(s)}</span><div><b>${esc(s.v || "—")}</b><small>${esc(M.groups[s.g].t)}${s.ly ? " · " + esc(String(s.ly)) : ""}${s.cn && s.cn.Scott ? " · سكوت " + esc(s.cn.Scott) : ""}</small></div><button type="button" class="vbtn" id="f-unpick">تغيير</button></div>`;
      if (Number.isInteger(s.t))
        loadPack("t" + s.t).then(() => {
          const el = chosen.querySelector(".mk-st");
          if (el) el.innerHTML = thumbHTML(s);
        });
      chosen.querySelector("#f-unpick").onclick = () => {
        pre.stamp_id = null;
        showChosen();
        sq.value = "";
        sq.focus();
      };
    };
    let st = 0;
    sq.oninput = () => {
      clearTimeout(st);
      st = setTimeout(() => {
        const ws = norm(sq.value).split(/\s+/).filter(Boolean);
        if (!ws.length) {
          res.hidden = true;
          return;
        }
        const L = [];
        for (const s of M.stamps) {
          if (s.hidden || !M.catBy[s.cat]) continue;
          const h =
            (s.n || "") +
            " " +
            norm(s.v) +
            " " +
            norm(M.groups[s.g].t) +
            " " +
            Object.values(s.cn || {})
              .join(" ")
              .toLowerCase();
          if (ws.every((w) => h.includes(w))) {
            L.push(s);
            if (L.length >= 30) break;
          }
        }
        res.hidden = false;
        res.innerHTML = L.length
          ? L.map(
              (s) =>
                `<button type="button" data-k="${s.k}"><span class="mk-st">${thumbHTML(s)}</span><span><b>${esc(s.v || "—")}</b><small>${esc(M.groups[s.g].t)}${s.ly ? " · " + esc(String(s.ly)) : ""}${s.cn && s.cn.Scott ? " · سكوت " + esc(s.cn.Scott) : ""}</small></span></button>`,
            ).join("")
          : '<p class="mk-hint" style="padding:10px">ما لقيت طابع بهالاسم.</p>';
        const need = [...new Set(L.filter((s) => Number.isInteger(s.t) && !thumbFor(s)).map((s) => s.t))];
        need.forEach((t) =>
          loadPack("t" + t).then(() =>
            res.querySelectorAll("button[data-k]").forEach((b) => {
              const s = M.stamps[+b.dataset.k];
              if (s.t === t) {
                const el = b.querySelector(".mk-st");
                if (el && !el.innerHTML) el.innerHTML = thumbHTML(s);
              }
            }),
          ),
        );
        res.querySelectorAll("button[data-k]").forEach(
          (b) =>
            (b.onclick = () => {
              const s = M.stamps[+b.dataset.k];
              pre.stamp_id = s.id;
              const c = ov.querySelector("#f-c"),
                ti = ov.querySelector("#f-t");
              if (!c.value.trim()) c.value = mkCountryOf(s);
              if (!ti.value.trim()) ti.value = (M.groups[s.g].t + " – " + (s.v || "")).slice(0, 120);
              showChosen();
            }),
        );
      }, 160);
    };
    showChosen();
    fi.onchange = () => {
      files = [...fi.files].slice(0, 4);
      ov.querySelector("#f-prev").innerHTML = files
        .map((f) => `<img src="${URL.createObjectURL(f)}" alt="">`)
        .join("");
    };
    ov.querySelector("#mk-f").onsubmit = async (e) => {
      e.preventDefault();
      const m = ov.querySelector("#f-m"),
        btn = ov.querySelector("#f-go");
      const v = (id) => ov.querySelector(id).value.trim();
      if (!files.length) {
        m.textContent = "لازم تحط صورة وحدة على الأقل.";
        return;
      }
      btn.disabled = true;
      m.textContent = "جارٍ رفع الصور…";
      try {
        const urls = [];
        for (const [n, f] of files.entries()) {
          const du = await shrinkImage(f, 1400);
          const blob = await (await fetch(du)).blob();
          const path = `${user.id}/${Date.now().toString(36)}${n}${Math.random().toString(36).slice(2, 6)}.jpg`;
          const up = await sb.storage
            .from("market")
            .upload(path, blob, { contentType: "image/jpeg", upsert: false });
          if (up.error) throw up.error;
          urls.push(sb.storage.from("market").getPublicUrl(path).data.publicUrl);
        }
        const row = {
          user_id: user.id,
          title: v("#f-t"),
          country: v("#f-c"),
          price: +v("#f-p"),
          currency: "SYP",
          cond: v("#f-cd"),
          descr: v("#f-d") || null,
          images: urls,
          stamp_id: pre.stamp_id || null,
        };
        const { error } = await sb.from("listings").insert(row);
        if (error) throw error;
        close();
        toast("انتشر الإعلان");
        mkLoadForSale();
        if (location.hash === "#market") showMarket();
        else go("market");
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        m.textContent = "تعذّر النشر. تأكد من الاتصال وحاول مرة تانية.";
      }
    };
  }
  const mkCountryOf = (s) => {
    const c = M.catBy[s.cat],
      b = c && M.bookBy[c.b];
    return b && b.country === "lb" ? "لبنان" : "سوريا";
  };
  window.mkSellStamp = function (s) {
    mkForm({
      stamp_id: s.id,
      country: mkCountryOf(s),
      title: (M.groups[s.g].t + " – " + (s.v || "")).slice(0, 120),
    });
  };
  async function mkDelListing(r) {
    const paths = (r.images || [])
      .map((u) => {
        const i = String(u).indexOf("/market/");
        return i >= 0
          ? decodeURIComponent(
              String(u)
                .slice(i + 8)
                .split("?")[0],
            )
          : null;
      })
      .filter(Boolean);
    const { error } = await sb.from("listings").delete().eq("id", r.id);
    if (error) {
      toast("تعذّر الحذف");
      return false;
    }
    if (paths.length) {
      try {
        await sb.storage.from("market").remove(paths);
      } catch (e) {}
    }
    mkLoadForSale();
    return true;
  }
  async function mkMine() {
    const { data, error } = await sb
      .from("listings")
      .select("id,title,price,status,images,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    const { ov } = mkOverlay(
      `<div class="cmp-h"><h2>إعلاناتي</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div><div class="mk-list">${error ? '<p class="empty">تعذّر التحميل.</p>' : data.length ? data.map((r) => `<div class="mk-li" data-id="${esc(r.id)}"><img src="${esc(mkSafeUrl(r.images[0]))}" alt=""><div><b>${esc(r.title)}</b><small class="num">${esc(mkFmt(r.price))} · ${r.status === "sold" ? "مباع" : "معروض"}</small></div><button class="vbtn" data-a="${r.status === "sold" ? "active" : "sold"}">${r.status === "sold" ? "رجّعه معروض" : "انباع"}</button><button class="vbtn del" data-a="del">حذف</button></div>`).join("") : '<p class="empty">لسا ما نزّلت إعلانات.</p>'}</div>`,
    );
    ov.querySelectorAll(".mk-li [data-a]").forEach(
      (b) =>
        (b.onclick = async () => {
          const id = b.closest(".mk-li").dataset.id,
            a = b.dataset.a;
          b.disabled = true;
          if (a === "del") {
            if (!window.confirm("حذف الإعلان نهائياً؟")) {
              b.disabled = false;
              return;
            }
            await mkDelListing(data.find((x) => x.id === id));
          } else
            await sb
              .from("listings")
              .update({ status: a, updated_at: new Date().toISOString() })
              .eq("id", id);
          mkLoadForSale();
          mkMine();
          if (location.hash === "#market") showMarket();
        }),
    );
  }
  async function mkAdmin() {
    const { data, error } = await sb.from("dealers").select("*").order("created_at", { ascending: false });
    const ST = { pending: "ناطر موافقة", approved: "موافق عليه", blocked: "موقوف" };
    const { ov } = mkOverlay(
      `<div class="cmp-h"><h2>طلبات التجار</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div><div class="mk-list">${error ? '<p class="empty">تعذّر التحميل. شغّل ملف market-setup.sql بـ Supabase أول.</p>' : data.length ? data.map((d) => `<div class="mk-li" data-u="${esc(d.user_id)}"><div><b>${esc(d.name)}</b><small><bdi dir="ltr">${esc(d.phone)}</bdi>${d.city ? " · " + esc(d.city) : ""} · ${ST[d.status]}</small></div>${d.status !== "approved" ? '<button class="vbtn on" data-s="approved">موافقة</button>' : ""}${d.status !== "blocked" ? '<button class="vbtn del" data-s="blocked">إيقاف</button>' : ""}</div>`).join("") : '<p class="empty">ما في طلبات.</p>'}</div>`,
    );
    ov.querySelectorAll(".mk-li [data-s]").forEach(
      (b) =>
        (b.onclick = async () => {
          b.disabled = true;
          const { error } = await sb
            .from("dealers")
            .update({ status: b.dataset.s })
            .eq("user_id", b.closest(".mk-li").dataset.u);
          if (error) toast("تعذّر التعديل");
          mkAdmin();
        }),
    );
  }
  async function mkSide(s) {
    const side = $("#lb-side");
    if (!side || editing) return;
    side.querySelector(".mkside")?.remove();
    const d = document.createElement("div");
    d.className = "mkside";
    side.appendChild(d);
    let html = "";
    if (user && sb) {
      const on = WATCH.has(s.id);
      html += `<button class="vbtn${on ? " on" : ""}" id="mk-watch" aria-pressed="${on}">${on ? "🔔 رح نبّهك لما ينعرض للبيع" : "🔔 نبّهني لما ينعرض للبيع"}</button>`;
    }
    if (dealerMe && dealerMe.status === "approved")
      html += `<button class="vbtn" id="mk-sell">اعرض هالطابع للبيع</button>`;
    d.innerHTML = html;
    if ($("#mk-watch"))
      $("#mk-watch").onclick = async (e) => {
        const b = e.currentTarget,
          on = WATCH.has(s.id);
        b.disabled = true;
        const r = on
          ? await sb.from("watches").delete().eq("user_id", user.id).eq("stamp_id", s.id)
          : await sb.from("watches").insert({ user_id: user.id, stamp_id: s.id });
        b.disabled = false;
        if (r.error) {
          toast("تعذّر الحفظ");
          return;
        }
        if (on) WATCH.delete(s.id);
        else WATCH.add(s.id);
        mkSide(s);
      };
    if ($("#mk-sell")) $("#mk-sell").onclick = () => window.mkSellStamp(s);
    if (!FORSALE.has(s.id) || !sb) return;
    const { data } = await sb
      .from("listings")
      .select("id,title,price,cond,stamp_id,dealers(name,phone,whatsapp,city)")
      .eq("stamp_id", s.id)
      .eq("status", "active")
      .limit(10);
    if (!data || !data.length || !d.isConnected) return;
    d.insertAdjacentHTML(
      "afterbegin",
      `<h4>معروض للبيع</h4>${data.map((r) => `<div class="mk-offer"><div><b class="num">${esc(mkFmt(r.price))}</b><small>${MK_CONDS[r.cond] || ""} · ${esc((r.dealers || {}).name || "")}</small></div>${mkContact(r)}</div>`).join("")}`,
    );
  }
  {
    const _as = window.albSide;
    window.albSide = function (s) {
      try {
        _as && _as(s);
      } catch (e) {}
      mkSide(s);
    };
    const _ap = window.albPost;
    window.albPost = function (el) {
      try {
        _ap && _ap(el);
      } catch (e) {}
      mkDeco(el);
    };
  }

  /* ===== عداد الزوار ===== */
  let trkQ = [],
    trkLast = "";
  function trkPath() {
    const h = decodeURIComponent(location.hash.slice(1));
    let m;
    if (!h) return "home";
    if (["sections", "info", "market", "album", "search", "history", "about", "sources"].includes(h))
      return h;
    if ((m = h.match(/^b(\d+)$/))) return "book:" + m[1];
    if ((m = h.match(/^c(\d+)/))) return "cat:" + m[1];
    if (/^s-/.test(h)) return "stamp";
    if ((m = h.match(/^k-(\w+)$/))) return "kind:" + m[1].slice(0, 20);
    return "";
  }
  function trkSend(p) {
    if (!p) return;
    if (!sb) {
      trkQ.push(p);
      return;
    }
    sb.rpc("track", { p }).then(
      () => {},
      () => {},
    );
  }
  function trk() {
    if (plan && plan.admin) return;
    const p = trkPath();
    if (!p || p === trkLast) return;
    trkLast = p;
    let first = false;
    try {
      if (!sessionStorage.getItem("syr-v")) {
        sessionStorage.setItem("syr-v", "1");
        first = true;
      }
    } catch (e) {}
    if (first) trkSend("visit");
    trkSend(p);
  }
  function trkFlush() {
    if (sb && trkQ.length) {
      const q = trkQ;
      trkQ = [];
      q.forEach(trkSend);
    }
  }
  {
    const _aa = window.albAfter;
    window.albAfter = function () {
      try {
        _aa && _aa();
      } catch (e) {}
      try {
        trk();
      } catch (e) {}
    };
  }
  async function statsPanel() {
    const wrap = $("#app .admpg");
    if (!wrap || !sb) return;
    let box = $("#al-stats");
    if (!box) {
      box = document.createElement("section");
      box.className = "admin";
      box.id = "al-stats";
      wrap.insertBefore(box, wrap.querySelector("#al-admin"));
    }
    box.innerHTML = '<h2>الزوار</h2><p class="note">جارٍ التحميل…</p>';
    const since = new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
    const { data, error } = await sb.from("page_views").select("day,path,n").gte("day", since).limit(5000);
    if (error) {
      box.innerHTML =
        '<h2>الزوار</h2><p class="note">شغّل ملف market-setup.sql بـ Supabase ليشتغل عداد الزوار.</p>';
      return;
    }
    const days = [];
    for (let i = 29; i >= 0; i--) days.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
    const vis = new Map(days.map((d) => [d, 0])),
      pages = new Map();
    let tv = 0,
      tp = 0;
    data.forEach((r) => {
      if (r.path === "visit") {
        vis.set(r.day, (vis.get(r.day) || 0) + r.n);
        tv += r.n;
      } else {
        pages.set(r.path, (pages.get(r.path) || 0) + r.n);
        tp += r.n;
      }
    });
    const mx = Math.max(1, ...vis.values());
    const nm = (p) => {
      const [k, v] = p.split(":");
      if (k === "book") return (M.bookBy[+v] || {}).n || p;
      if (k === "cat") return (M.catBy[+v] || {}).n || p;
      return (
        {
          home: "الرئيسية",
          sections: "الكتالوجات",
          info: "عن الكتالوج",
          market: "السوق",
          album: "ألبومي",
          search: "البحث",
          stamp: "روابط الطوابع",
          history: "تاريخ الطوابع",
          about: "من نحن",
          sources: "المصادر",
        }[k] || p
      );
    };
    const top = [...pages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    box.innerHTML = `<h2>الزوار</h2><p class="note">آخر 30 يوم: <b class="num">${tv.toLocaleString("en")}</b> زيارة و<b class="num">${tp.toLocaleString("en")}</b> صفحة. العداد ما بيحفظ أي معلومة عن الزائر، وزياراتك انت كمدير ما بتنحسب.</p>
    <div class="stv" role="img" aria-label="الزيارات اليومية">${days.map((d) => `<span title="${d}: ${vis.get(d)}"><i style="height:${Math.round((vis.get(d) / mx) * 100)}%"></i></span>`).join("")}</div>
    <div class="stv-x"><span>${days[0].slice(5)}</span><span>اليوم</span></div>
    <h3>أكتر الصفحات زيارة</h3><ol class="stp">${top.map(([p, n]) => `<li><span>${esc(nm(p))}</span><b class="num">${n.toLocaleString("en")}</b></li>`).join("") || "<li>لسا ما في بيانات</li>"}</ol>`;
  }

  /* ---- admin: open a catalog in the album page designer (designer.html) to print pages and stick stamps on them ---- */
  function albPerf(t) {
    t = String(t || "");
    if (!t || /غير\s*مسنن|imperf/i.test(t)) return "";
    t = t
      .replace(/\([^)]*\)/g, " ")
      .replace(/[^0-9½¼¾.,×x\s]/g, " ")
      .replace(/×/g, "x")
      .replace(/\s+/g, " ")
      .trim();
    const m = t.match(/\d+(?:[.,]\d+)?[½¼¾]?(?:\s*x\s*\d+(?:[.,]\d+)?[½¼¾]?)?/);
    return m ? m[0].replace(/\s*x\s*/, " x ") : "";
  }
  function albPrintCats(kind, i) {
    if (kind === "book") {
      const b = M.bookBy[i];
      if (!b) return [];
      const out = [];
      const walk = (l) =>
        l.forEach((c) => {
          out.push(c);
          walk(b.cats.filter((k) => k.parent === c.i));
        });
      walk(b.cats.filter((c) => c.parent == null || !b.cats.some((k) => k.i === c.parent)));
      return out;
    }
    const c = M.catBy[i];
    if (!c) return [];
    const out = [];
    const walk = (x) => {
      out.push(x);
      (x.kids || []).forEach(walk);
    };
    walk(c);
    return out;
  }
  async function albPrintProject(kind, i, onProg) {
    const yr = (x) => {
      const m = String(x || "").match(/\d{4}/);
      return m ? m[0] : "";
    };
    const cats = albPrintCats(kind, i);
    const set = new Set(cats.map((c) => c.i));
    const name = kind === "book" ? M.bookBy[i].n : M.catBy[i].n;
    const bk = kind === "book" ? M.bookBy[i] : M.bookBy[M.catBy[i].b];
    const ss = M.stamps.filter((s) => set.has(s.cat) && !s.hidden);
    const packsF = [...new Set(ss.filter((s) => Number.isInteger(s.i)).map((s) => "f" + s.i))],
      packsT = [...new Set(ss.filter((s) => Number.isInteger(s.t)).map((s) => "t" + s.t))];
    const all = [...packsF, ...packsT];
    let k = 0;
    for (const p of all) {
      k++;
      onProg && onProg(k, all.length);
      try {
        await loadPack(p);
      } catch (e) {}
    }
    const years = new Map();
    let n = 0,
      noimg = 0,
      nsz = 0,
      npf = 0;
    for (const c of cats) {
      const list0 = ss.filter((s) => s.cat === c.i);
      if (!list0.length) continue;
      const byG = new Map();
      list0.forEach((s) => {
        if (!byG.has(s.g)) byG.set(s.g, []);
        byG.get(s.g).push(s);
      });
      for (const [gi, list] of byG) {
        const g = M.groups[gi] || {};
        const y = yr(g.year) || yr(list[0].ly) || yr(c.y0) || "";
        const G = {
          id: "site:" + (g.id || gi) + "@" + c.i,
          titleAr: String((g.t || "").trim() || c.n),
          titleEn: String(g.en || ""),
          date: String(g.year || ""),
          src: name,
          topic: c.n,
          stamps: list.map((s) => {
            const img =
              (typeof picFor === "function" ? picFor(s) : null) ||
              (typeof thumbFor === "function" ? thumbFor(s) : null) ||
              "";
            if (!img) noimg++;
            const o = {
              id: "site-" + s.id,
              value: s.v && s.v !== s.c ? String(s.v) : "",
              cat: String(s.c || ""),
              note: String(s.e || ""),
              img: String(img),
              owned: !!(typeof ALB !== "undefined" && ALB && ALB[s.id] && ALB[s.id].s === "have"),
            };
            const ci = s.ci || {};
            const sz = String(ci.sz || "")
              .replace(/٫/g, ".")
              .match(/(\d+(?:\.\d+)?)\s*[×x*]\s*(\d+(?:\.\d+)?)/);
            if (sz) {
              const w = +sz[1],
                h = +sz[2];
              if (w >= 8 && h >= 8 && w <= 260 && h <= 260) {
                o.w = w;
                o.h = h;
                o.sizeBy = "cat";
                nsz++;
              }
            }
            const pf = albPerf(ci.pf);
            if (pf) {
              o.perf = pf;
              npf++;
            }
            return o;
          }),
        };
        const pfs = [...new Set(G.stamps.map((x) => x.perf || ""))];
        if (pfs.length === 1 && pfs[0]) {
          G.perf = pfs[0];
          G.stamps.forEach((x) => delete x.perf);
        }
        if (!years.has(y)) years.set(y, []);
        years.get(y).push(G);
        n += list.length;
      }
    }
    const ys = [...years]
      .map(([year, groups]) => ({ year, groups }))
      .sort((a, b) => (parseInt(a.year) || 1e9) - (parseInt(b.year) || 1e9));
    return { project: { name, albums: [name], years: ys }, n, noimg, nsz, npf };
  }
  async function albOpenDesigner(kind, i) {
    if (!(plan && plan.admin)) return;
    const w = window.open("designer.html#site", "_blank");
    if (!w) {
      toast("المتصفح منع فتح نافذة جديدة. اسمح بالنوافذ المنبثقة لهالموقع وجرّب كمان مرة.");
      return;
    }
    toast("عم جهّز الكتالوج للمصمم…");
    let res;
    try {
      res = await albPrintProject(kind, i, (a, b) => {
        if (a === 1 || a % 5 === 0 || a === b) toast(`عم حمّل صور الطوابع… ${a}/${b}`);
      });
    } catch (e) {
      toast("ما زبط تجهيز الكتالوج");
      return;
    }
    const token = Date.now() + "-" + Math.random().toString(36).slice(2);
    let acked = false;
    const onMsg = (e) => {
      if (e.origin !== location.origin || !e.data || e.data.token !== token) return;
      if (e.data.type === "site-album-ok") {
        acked = true;
        window.removeEventListener("message", onMsg);
        toast(
          e.data.cancel
            ? "ما انفتح الكتالوج بالمصمم (لغيتو)."
            : `انفتح «${res.project.name}» بالمصمم: ${res.n} طابع` +
                (res.nsz ? `، ${res.nsz} منهن قياسهن من الكتالوج` : "") +
                (res.npf ? `، و${res.npf} إلهن تسنين وبينقاسو لحالهن` : "") +
                (res.noimg ? `، و${res.noimg} بلا صورة` : ""),
        );
      }
    };
    window.addEventListener("message", onMsg);
    let tries = 0;
    const send = () => {
      if (acked || w.closed || tries++ > 120) {
        window.removeEventListener("message", onMsg);
        return;
      }
      try {
        w.postMessage({ type: "site-album", token, project: res.project }, location.origin);
      } catch (e) {}
      setTimeout(send, 700);
    };
    send();
  }
  function albPrintBtn() {
    try {
      if (!(plan && plan.admin) || !view || (view.kind !== "book" && view.kind !== "cat")) return;
      const ph = document.querySelector("#app .phead");
      if (!ph || ph.querySelector(".albprint")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "albprint";
      b.textContent = "🖨 صفحات ألبوم للطباعة";
      b.title = "افتح هالكتالوج بمصمم الألبومات لتطبع صفحات وتلزق عليها الطوابع (بس للمدير)";
      b.onclick = () => albOpenDesigner(view.kind, view.kind === "book" ? view.bi : view.ci);
      ph.appendChild(b);
    } catch (e) {}
  }
  {
    const _aa = window.albAfter;
    window.albAfter = function () {
      try {
        _aa && _aa();
      } catch (e) {}
      try {
        albPrintBtn();
      } catch (e) {}
    };
  }
  function albPrintPanel() {
    const wrap = $("#app .admpg");
    if (!wrap || !(plan && plan.admin)) return;
    let box = $("#al-print");
    if (!box) {
      box = document.createElement("section");
      box.className = "admin";
      box.id = "al-print";
      wrap.appendChild(box);
    }
    const bks = M.books.filter((b) => b.cats && b.cats.length && b.cnt);
    const row = (b) =>
      `<li><span>${esc(b.n)} <small>${b.cnt.toLocaleString("en")} طابع</small></span><button type="button" data-ap="${b.i}">افتح بالمصمم</button></li>`;
    box.innerHTML = `<h2>صفحات ألبوم للطباعة</h2><p class="note">كل كتالوج بينفتح بمصمم الألبومات بصفحة جديدة، مع صور الطوابع. بتعدّل القياسات والترتيب والشكل متل ما بدك، وبعدين «طباعة / PDF». فيك كمان تفتح قسم لحالو من زر «صفحات ألبوم للطباعة» بصفحة القسم.</p>
    <h3>سوريا</h3><ul class="aplist">${bks
      .filter((b) => (b.country || "sy") === "sy")
      .map(row)
      .join("")}</ul><h3>لبنان</h3><ul class="aplist">${bks
      .filter((b) => b.country === "lb")
      .map(row)
      .join("")}</ul>`;
    box
      .querySelectorAll("[data-ap]")
      .forEach((x) => (x.onclick = () => albOpenDesigner("book", +x.dataset.ap)));
  }
  {
    const _aa = window.albAfter;
    window.albAfter = function () {
      try {
        _aa && _aa();
      } catch (e) {}
      try {
        if (location.hash === "#admin") albPrintPanel();
      } catch (e) {}
    };
  }
})();

/* ===== تحرير مبسّط: اضغط الطابع لتعديله، و«⋯ خيارات» للمجموعة، ونقل بالبحث ===== */
(function () {
  const RK = "syr-recent-dest";
  const recent = () => {
    try {
      return JSON.parse(localStorage.getItem(RK) || "[]");
    } catch (e) {
      return [];
    }
  };
  const pushRecent = (k) => {
    try {
      const r = recent().filter((x) => x !== k);
      r.unshift(k);
      localStorage.setItem(RK, JSON.stringify(r.slice(0, 6)));
    } catch (e) {}
  };
  const gPath = (gi) => {
    const g = M.groups[gi],
      c = M.catBy[g.cat],
      b = c && M.bookBy[c.b];
    const up = M.gpath(gi)
      .slice(0, -1)
      .map((x) => M.groups[x].t);
    return {
      name: (up.length ? up.join(" › ") + " › " : "") + g.t,
      where: (b ? b.n + " › " : "") + (c ? c.n : ""),
      y: g.year,
    };
  };
  const live = () => M.groups.map((g, i) => i).filter((i) => M.catBy[M.groups[i].cat]);

  /* لائحة اختيار المكان بالبحث */
  function pickPlace({
    title,
    who,
    groups = true,
    cats = false,
    books = false,
    catEx = () => false,
    exclude = () => false,
    extra = "",
    onPick,
  }) {
    const items = [];
    if (books)
      M.books.forEach((b) => {
        items.push({
          k: "b" + b.i,
          type: "كتالوج",
          name: b.n,
          where: "تصبح بطاقة رئيسية فيه",
          y: "",
          q: norm(b.n),
        });
        [...new Set(b.cats.filter((c) => c.parent == null).map((c) => c.p || "أقسام مضافة"))].forEach((pt) =>
          items.push({
            k: "p" + b.i + "|" + pt,
            type: "عنوان",
            name: T("p:" + pt, pt),
            where: b.n + " — بطاقة رئيسية تحت هذا العنوان",
            y: "",
            q: norm(b.n + " " + T("p:" + pt, pt)),
          }),
        );
      });
    if (cats)
      M.cats.forEach((c) => {
        if (catEx(c)) return;
        const b = M.bookBy[c.b];
        items.push({
          k: "c" + c.i,
          type: "قسم",
          name: c.n,
          where: b ? b.n : "",
          y: "",
          q: norm((b ? b.n : "") + " " + c.n),
        });
      });
    if (groups)
      live().forEach((i) => {
        if (exclude(i)) return;
        const P = gPath(i);
        items.push({
          k: "g" + M.groups[i].id,
          type: "مجموعة",
          name: P.name,
          where: P.where,
          y: P.y,
          q: norm(P.where + " " + P.name + " " + P.y),
        });
      });
    const byK = new Map(items.map((x) => [x.k, x])),
      rec = recent()
        .map((k) => byK.get(k))
        .filter(Boolean);
    const row = (x) =>
      `<button type="button" data-k="${esc(x.k)}" data-q="${esc(x.q)}"><span class="t">${esc(x.name)}</span><span class="s">${cats || books ? `<b class="ty">${x.type}</b> ` : ""}${esc(x.where)}${x.y ? " · " + esc(x.y) : ""}</span></button>`;
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box gpick pp" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${who || ""}
    <input id="pp-q" type="search" placeholder="اكتب جزءاً من الاسم أو السنة، مثل: معرض دمشق 1975" autocomplete="off">
    ${rec.length ? `<div class="pp-rec"><span class="lbl">آخر الأماكن:</span>${rec.map((x) => `<button type="button" class="chip" data-k="${esc(x.k)}">${esc(x.name.length > 34 ? x.name.slice(0, 33) + "…" : x.name)}</button>`).join("")}</div>` : ""}
    <div class="gpk-list" id="pp-l"><p class="pp-hint">ابدأ الكتابة لتظهر الأماكن…</p></div>
    ${extra}<div class="row"><button type="button" id="pp-x">إلغاء</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove(),
      L = d.querySelector("#pp-l"),
      q = d.querySelector("#pp-q");
    q.focus();
    const show = () => {
      const v = norm(q.value.trim());
      if (!v) {
        L.innerHTML = '<p class="pp-hint">ابدأ الكتابة لتظهر الأماكن…</p>';
        return;
      }
      const ws = v.split(/\s+/);
      const hits = items.filter((x) => ws.every((w) => x.q.includes(w))).slice(0, 80);
      L.innerHTML = hits.length ? hits.map(row).join("") : '<p class="pp-hint">لا يوجد مكان بهذا الاسم.</p>';
    };
    q.oninput = show;
    const pick = async (k) => {
      close();
      pushRecent(k);
      try {
        await onPick(
          k[0] === "c"
            ? { cat: M.catBy[+k.slice(1)] }
            : k[0] === "b"
              ? { book: M.bookBy[+k.slice(1)] }
              : k[0] === "p"
                ? { book: M.bookBy[+k.slice(1, k.indexOf("|"))], part: k.slice(k.indexOf("|") + 1) }
                : { gi: M.gIndex[k.slice(1)] },
        );
      } catch (e) {
        console.error(e);
      }
    };
    d.addEventListener("click", (e) => {
      if (e.target === d) return close();
      const b = e.target.closest("[data-k]");
      if (b) pick(b.dataset.k);
      const x = e.target.closest("[data-act]");
      if (x) {
        close();
        x._fn && x._fn();
      }
    });
    d.querySelector("#pp-x").onclick = close;
    return d;
  }
  window.pickPlace = pickPlace;

  /* نقل طوابع إلى مجموعة */
  function moveStampsPick(list) {
    const many = list.length > 1,
      s = list[0],
      src = picFor(s);
    const d = pickPlace({
      title: many ? `نقل ${list.length} طوابع إلى…` : "نقل الطابع إلى…",
      who: `<div class="who">${!many && src ? `<img src="${src}" alt="">` : ""}<div>${many ? "اختر المجموعة التي ستنتقل إليها الطوابع المحددة." : `<b>${esc(s.v) || "—"}</b><br>الآن في: ${esc(M.groups[s.g].t)}`}</div></div>`,
      extra: `<div class="row"><button type="button" data-act="adv">مكان غير موجود؟ أنشئ قسماً أو مجموعة جديدة</button>${list.some((x) => x.moved) ? '<button type="button" class="dan" data-act="back">إعادته إلى مكانه الأصلي</button>' : ""}</div>`,
      exclude: (i) => !many && i === s.g,
      onPick: async ({ gi }) => {
        await moveStamps(list, M.groups[gi].id);
        endSel();
      },
    });
    const a = d.querySelector('[data-act="adv"]');
    a._fn = () => openMove(many ? list : s);
    const bk = d.querySelector('[data-act="back"]');
    if (bk)
      bk._fn = () =>
        moveStamps(
          list.filter((x) => x.moved),
          null,
        );
  }
  window.moveStampsPick = moveStampsPick;

  /* نقل مجموعات إلى قسم أو داخل مجموعة */
  function moveGroupsPick(gis) {
    const gs = gis.map((i) => M.groups[i]);
    pickPlace({
      title: gis.length > 1 ? `نقل ${gis.length} مجموعات إلى…` : "نقل المجموعة إلى…",
      who: `<div class="who"><div>${
        gs.length > 1
          ? gs
              .slice(0, 4)
              .map((g) => "<b>" + esc(g.t) + "</b>")
              .join("، ") + (gs.length > 4 ? " …" : "")
          : `<b>${esc(gs[0].t)}</b><br>اختر قسماً لتصبح فيه مجموعة رئيسية، أو مجموعة لتصبح داخلها.`
      }</div></div>`,
      cats: true,
      exclude: (i) => gis.some((g) => i === g || M.gpath(i).includes(g)),
      extra: gs.some((g) => g.parent != null)
        ? '<div class="row"><button type="button" data-act="root">إخراجها من المجموعة الأم</button></div>'
        : "",
      onPick: async ({ cat, gi }) => {
        if (cat) {
          for (const g of gis) {
            if (M.groups[g].parent != null) await setGroupParent(g, null);
          }
          await moveGroups(gis, catRef(cat));
        } else {
          for (const g of gis) await setGroupParent(g, gi);
          selG.clear();
          updSelBar();
        }
        endSel();
      },
    });
    const r = document.querySelector('.pp [data-act="root"]');
    if (r)
      r._fn = async () => {
        for (const g of gis) await setGroupParent(g, null);
      };
  }
  window.moveGroupsPick = moveGroupsPick;

  /* لوحة الطابع: تعديل كل شيء من مكان واحد */
  async function saveTxt(k, v) {
    if (v == null) delete ED.texts[k];
    else ED.texts[k] = v;
    await saveDoc("texts", safeId(k), v == null ? null : { k, v });
  }
  window.openStampPanel = function (s, list) {
    const g = M.groups[s.g],
      P = gPath(s.g),
      x = s.custom ? ED.stamps[s.eid] : null;
    let newImg = null;
    let xs = ((ED.ximgs || {})[s.id] || []).slice(),
      xsCh = false;
    const cur = picFor(s),
      notes = (s.f || []).join("\n");
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box sp" role="dialog" aria-modal="true"><h3>تعديل الطابع</h3>
    <div class="sp-top"><label class="sp-img" title="تغيير الصورة"><span class="pv">${cur ? `<img src="${cur}" alt="">` : "<span>لا توجد صورة</span>"}</span><span class="sp-ch">تغيير الصورة</span><input id="sp-f" type="file" accept="image/*" hidden></label>
      <div class="sp-f"><label>القيمة<input id="sp-v" maxlength="80" value="${esc(s.v || "")}" placeholder="مثال: 25 قرش"></label>
        <label>الرقم في الكتالوج<input id="sp-c" maxlength="40" dir="ltr" value="${esc(s.c || "")}" placeholder="اختياري"></label></div></div>
    <div class="sp-xs"><span class="lbl">صور إضافية للطابع (الظهر، نسخة مستعملة، متغير…)</span><div class="sp-xl" id="sp-xl"></div>
      <label class="sp-xadd">＋ إضافة صور<input id="sp-xf" type="file" accept="image/*" multiple hidden></label></div>
    <div class="sp-cn"><span class="lbl">أرقام الكتالوجات (اكتب الرقم فقط، مثلاً 180c)</span><div class="sp-cng">${[
      ["Scott", "سكوت"],
      ["Michel", "ميشيل"],
      ["Yvert", "إيفير وتيلييه"],
      ["SG", "ستانلي غيبونز"],
      ["Maury", "موري"],
    ]
      .map(
        ([k, n]) =>
          `<label>${n}<input data-cn="${k}" maxlength="30" dir="ltr" value="${esc((s.cn || {})[k] || "")}"></label>`,
      )
      .join("")}</div></div>
    <label>ملاحظة أو فرق (كل سطر لوحده)<textarea id="sp-n" rows="2" maxlength="600">${esc(notes)}</textarea></label>
    <div class="sp-place"><div><span class="lbl">المكان</span><b>${esc(P.name)}</b><small>${esc(P.where)} · ${esc(P.y)}</small></div>
      <button type="button" class="pri2" id="sp-mv">نقل إلى مكان آخر…</button></div>
    <div class="sp-ord"><span class="lbl">الترتيب داخل المجموعة</span><button type="button" id="sp-pr">→ قبل</button><button type="button" id="sp-nx">بعد ←</button></div>
    <div class="msg" id="sp-msg"></div>
    <div class="row"><button class="pri" id="sp-ok">حفظ</button><button type="button" id="sp-sel">تحديد عدة طوابع</button><button class="dan" id="sp-del">حذف الطابع</button><button type="button" id="sp-x">إغلاق</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#sp-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    d.querySelector("#sp-f").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        newImg = await shrinkImage(f, 900);
        d.querySelector(".pv").innerHTML = `<img src="${newImg}" alt="">`;
      } catch (_) {
        d.querySelector("#sp-msg").textContent = "تعذّر قراءة الصورة. اختر ملف صورة (JPG أو PNG).";
      }
    };
    const drawX = () => {
      const el = d.querySelector("#sp-xl");
      el.innerHTML = xs.length
        ? xs
            .map(
              (u, n) =>
                `<span class="sp-xi"><img src="${u}" alt=""><button type="button" data-xd="${n}" aria-label="حذف الصورة">✕</button></span>`,
            )
            .join("")
        : "<small>لا توجد صور إضافية</small>";
      el.querySelectorAll("[data-xd]").forEach(
        (b) =>
          (b.onclick = () => {
            xs.splice(+b.dataset.xd, 1);
            xsCh = true;
            drawX();
          }),
      );
    };
    drawX();
    d.querySelector("#sp-xf").onchange = async (e) => {
      for (const f of [...e.target.files]) {
        try {
          xs.push(await shrinkImage(f, 900));
          xsCh = true;
        } catch (_) {
          d.querySelector("#sp-msg").textContent = "تعذّر قراءة إحدى الصور.";
        }
      }
      e.target.value = "";
      drawX();
    };
    d.querySelector("#sp-mv").onclick = () => {
      close();
      moveStampsPick([s]);
    };
    d.querySelector("#sp-pr").onclick = () => moveInGroup(s, -1, list);
    d.querySelector("#sp-nx").onclick = () => moveInGroup(s, 1, list);
    d.querySelector("#sp-sel").onclick = () => {
      close();
      setSelMode(true);
      selS.add(s.id);
      updSelBar();
      keepY(route);
    };
    const del = d.querySelector("#sp-del");
    if (del)
      del.onclick = async () => {
        close();
        if (s.custom) {
          if (!confirmBox("حذف هذا الطابع المضاف نهائياً؟")) return;
          delete ED.stamps[s.eid];
          await saveDoc("stamps", s.eid, null);
          applyEdits();
          keepY(route);
          toast("حُذف الطابع");
          return;
        }
        await hideStamp(s);
      };
    d.querySelector("#sp-ok").onclick = async () => {
      const v = d.querySelector("#sp-v").value.trim(),
        c = d.querySelector("#sp-c").value.trim(),
        n = d.querySelector("#sp-n").value.trim();
      try {
        if (s.custom) {
          ED.stamps[s.eid] = Object.assign({}, x, { v, c, f: n, img: newImg || (x && x.img) || "" });
          await saveDoc("stamps", s.eid, ED.stamps[s.eid]);
        } else {
          if (v !== (s.v || "")) await saveTxt("s:" + s.id + ":v", v === (s.v0 || "") ? null : v);
          if (c !== (s.c || "")) await saveTxt("s:" + s.id + ":c", c === (s.c0 || "") ? null : c);
          if (n !== notes) await saveTxt("s:" + s.id + ":f", n === (s.f0 || []).join("\n") ? null : n);
          if (newImg) {
            ED.imgs[s.id] = newImg;
            await saveDoc("imgs", safeId(s.id), { sid: s.id, img: newImg });
          }
        }
        {
          const now = {};
          d.querySelectorAll("[data-cn]").forEach((i) => {
            const v = i.value.trim();
            if (v) now[i.dataset.cn] = v;
          });
          const base = s.cn0 || {},
            diff = {};
          new Set([...Object.keys(base), ...Object.keys(now)]).forEach((k) => {
            if ((base[k] || "") !== (now[k] || "")) diff[k] = now[k] || "";
          });
          const old = JSON.stringify((ED.cnx || {})[s.id] || {});
          ED.cnx = ED.cnx || {};
          if (Object.keys(diff).length) ED.cnx[s.id] = diff;
          else delete ED.cnx[s.id];
          if (JSON.stringify(ED.cnx[s.id] || {}) !== old)
            await saveDoc("cnx", safeId(s.id), ED.cnx[s.id] ? { sid: s.id, cn: ED.cnx[s.id] } : null);
        }
        if (xsCh) {
          ED.ximgs = ED.ximgs || {};
          if (xs.length) ED.ximgs[s.id] = xs;
          else delete ED.ximgs[s.id];
          await saveDoc("ximgs", safeId(s.id), xs.length ? { sid: s.id, imgs: xs } : null);
        }
        applyEdits();
        close();
        keepY(route);
        toast("تم الحفظ");
      } catch (e) {
        console.error(e);
      }
    };
    setTimeout(() => d.querySelector("#sp-v").focus(), 30);
  };
  const keepY = (f) => {
    const y = scrollY;
    f();
    scrollTo(0, y);
  };
  const endSel = () => {
    if (document.body.classList.contains("sel-mode")) {
      document.body.classList.remove("sel-mode");
      const b = $("#esel");
      if (b) {
        b.setAttribute("aria-pressed", "false");
        b.textContent = "تحديد عدة عناصر";
      }
      selS.clear();
      selG.clear();
      if (window.selC) selC.clear();
      updSelBar();
      keepY(route);
    }
  };

  /* خيارات المجموعة في قائمة واحدة */
  window.openGroupMenu = function (gi) {
    const g = M.groups[gi],
      n = M.stamps.filter((s) => M.gpath(s.g).includes(gi)).length;
    const A = [
      ["add", "＋ إضافة طابع"],
      ["ren", "تعديل الاسم"],
      ["note", g.n ? "تعديل الملاحظة" : "إضافة ملاحظة"],
      ["mv", "نقل المجموعة إلى مكان آخر…"],
      ["up", "↑ رفعها للأعلى"],
      ["dn", "↓ تنزيلها للأسفل"],
      ["sub", "＋ مجموعة فرعية داخلها"],
      ["bring", "جلب مجموعة موجودة إلى داخلها…"],
      ["sel", "تحديد عدة مجموعات لنقلها معاً"],
    ];
    A.splice(4, 0, ["card", "تحويلها إلى بطاقة"]);
    A.push(["del", "حذف المجموعة"]);
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box gm" role="dialog" aria-modal="true"><h3>${esc(g.t)}</h3><p class="gm-s">${esc(gPath(gi).where)} · ${esc(g.year)} · ${n} طابع</p>
    <div class="gm-l">${A.map(([k, t]) => `<button type="button" data-a="${k}" class="${k === "del" ? "dan" : ""}">${t}</button>`).join("")}</div>
    <div class="row"><button type="button" id="gmn-x">إغلاق</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#gmn-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    const txEl = (k) => {
      const el = document.createElement("span");
      el.dataset.tx = k;
      el.textContent = k.endsWith(":t") ? g.t : g.n || "";
      return el;
    };
    d.querySelectorAll("[data-a]").forEach(
      (b) =>
        (b.onclick = () => {
          const a = b.dataset.a;
          close();
          if (a === "add") openStampEdit({ gi });
          else if (a === "ren") g.custom ? openGroupEdit(g) : openTextEdit(txEl("g:" + g.id + ":t"));
          else if (a === "note") openTextEdit(txEl("g:" + g.id + ":n"));
          else if (a === "mv") moveGroupsPick([gi]);
          else if (a === "up") moveGroupOrder(gi, -1);
          else if (a === "dn") moveGroupOrder(gi, 1);
          else if (a === "sub") openGroupEdit(null, M.catBy[g.cat], gi);
          else if (a === "bring") openGroupBring(gi);
          else if (a === "sel") {
            setSelMode(true);
            selG.add(g.id);
            updSelBar();
            keepY(route);
          } else if (a === "card") groupToCard(gi);
          else if (a === "del") {
            if (g.custom) openGroupEdit(g);
            else if (confirmBox("حذف «" + g.t + "» مع " + n + " طابع؟ يمكنك استرجاعها من «المحذوفات»."))
              hideGroup(gi);
          }
        }),
    );
  };

  /* نقل بطاقات (واحدة أو عدة) */
  const selC = new Set();
  window.selC = selC;
  function moveCardsPick(list) {
    const many = list.length > 1;
    pickPlace({
      title: many ? `نقل ${list.length} بطاقات إلى…` : "نقل البطاقة إلى…",
      who: `<div class="who"><div>${list
        .slice(0, 5)
        .map((c) => "<b>" + esc(c.n) + "</b>")
        .join(
          "، ",
        )}${list.length > 5 ? " …" : ""}<br>اختر بطاقة لتوضع داخلها، أو عنواناً في كتالوج لتصبح تحته بطاقة رئيسية.</div></div>`,
      groups: false,
      cats: true,
      books: true,
      catEx: (t) => list.some((c) => isInside(t, c)),
      onPick: async ({ cat, book, part }) => {
        for (const c of list) {
          if (cat) await setCatParentRaw(c, catRef(cat), cat.b);
          else {
            await setCatParentRaw(c, "", book.i);
            if (part != null) await setCatPart(c, part);
          }
        }
        selC.clear();
        applyEdits();
        updSelBar();
        keepY(route);
        endSel();
        toast(
          `نُقلت ${many ? list.length + " بطاقات" : "البطاقة"} إلى «${part != null ? T("p:" + part, part) : (cat || book).n}»`,
        );
      },
    });
  }
  window.moveCardsPick = moveCardsPick;
  /* زر «＋ بطاقة جديدة» حسب الصفحة */
  function addCardHere() {
    const v = (typeof view !== "undefined" && view) || {};
    if (v.kind === "cat") {
      const c = M.catBy[v.ci];
      if (c) return openCatEdit(null, c.b, c.i);
    }
    if (v.kind === "book") return openCatEdit(null, v.bi);
    if (v.kind === "kind") return openCardAdd("book", v.k);
    pickPlace({
      title: "أين تريد البطاقة الجديدة؟",
      who: '<div class="who"><div>اختر الكتالوج الذي ستُضاف فيه البطاقة، أو بطاقة لتُضاف داخلها.</div></div>',
      groups: false,
      cats: true,
      books: true,
      onPick: ({ cat, book }) => (cat ? openCatEdit(null, cat.b, cat.i) : openCatEdit(null, book.i)),
    });
  }
  window.addCardHere = addCardHere;

  /* ===== تنظيم البطاقات ===== */
  const sibsOf = (c) => M.cats.filter((x) => x.skey === c.skey);
  async function saveCorder(key, list) {
    ED.corder[key] = list.map(catRef);
    await saveDoc("corder", safeId(key), { k: key, ids: ED.corder[key] });
  }
  window.moveCardOrder = async (c, d) => {
    const L = sibsOf(c),
      i = L.indexOf(c),
      j = i + d;
    if (i < 0 || j < 0 || j >= L.length)
      return toast(d < 0 ? "البطاقة في أول القائمة" : "البطاقة في آخر القائمة");
    [L[i], L[j]] = [L[j], L[i]];
    try {
      await saveCorder(c.skey, L);
      applyEdits();
      keepY(route);
      const el = document.querySelector(`#app .card[data-c="${c.i}"]`);
      if (el) {
        el.classList.add("flash");
        setTimeout(() => el.classList.remove("flash"), 700);
      }
    } catch (e) {}
  };
  async function setCatPart(c, p) {
    const base = !c.custom && M.baseCats.find((x) => x.i === c.i);
    if (c.custom) {
      ED.cats[c.eid] = Object.assign({}, ED.cats[c.eid], { p: p === "أقسام مضافة" ? "" : p });
      await saveDoc("cats", c.eid, ED.cats[c.eid]);
    } else {
      const mm = Object.assign({}, ED.catmeta[c.i]);
      if (base && (base.p || "أقسام مضافة") === p) delete mm.p;
      else mm.p = p === "أقسام مضافة" ? "" : p;
      if (Object.keys(mm).length) {
        ED.catmeta[c.i] = mm;
        await saveDoc("catmeta", String(c.i), mm);
      } else {
        delete ED.catmeta[c.i];
        await saveDoc("catmeta", String(c.i), null);
      }
    }
  }
  window.setCatPart = setCatPart;
  /* جمع بطاقات في بطاقة جديدة */
  window.wrapCards = (list) => {
    const first = list[0],
      par = first.parent != null ? M.catBy[first.parent] : null;
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>جمع ${list.length > 1 ? list.length + " بطاقات" : "البطاقة"} في بطاقة جديدة</h3>
    <div class="who"><div>${list
      .slice(0, 6)
      .map((c) => "<b>" + esc(c.n) + "</b>")
      .join(
        "، ",
      )}${list.length > 6 ? " …" : ""}<br>ستُنشأ بطاقة جديدة ${par ? "داخل «" + esc(par.n) + "»" : "في «" + esc(M.bookBy[first.b].n) + "»"}، وتوضع هذه البطاقات داخلها.</div></div>
    <label>اسم البطاقة الجديدة<input id="wc-n" maxlength="80" placeholder="مثال: نقابة المحامين"></label>
    <label>وصف قصير (اختياري)<input id="wc-d" maxlength="160"></label>
    <div class="msg" id="wc-m"></div><div class="row"><button class="pri" id="wc-ok">إنشاء وجمع</button><button id="wc-x">إلغاء</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#wc-n").focus();
    d.querySelector("#wc-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    d.querySelector("#wc-ok").onclick = async () => {
      const n = d.querySelector("#wc-n").value.trim();
      if (!n) {
        d.querySelector("#wc-m").textContent = "اكتب اسم البطاقة.";
        return;
      }
      try {
        const ref = await addCat(
          n,
          d.querySelector("#wc-d").value.trim(),
          first.b,
          par ? catRef(par) : undefined,
        );
        const nid = ref.slice(2);
        if (!par && first.p) {
          ED.cats[nid].p = first.p;
          await saveDoc("cats", nid, ED.cats[nid]);
        }
        applyEdits();
        const nc = M.cats.find((c) => c.key === ref);
        /* ضع البطاقة الجديدة مكان أول بطاقة مختارة */
        const L = sibsOf(nc).filter((x) => x !== nc),
          at = Math.max(0, L.indexOf(first));
        L.splice(at, 0, nc);
        await saveCorder(nc.skey, L);
        for (const c of list) await setCatParentRaw(c, ref, first.b);
        selC.clear();
        applyEdits();
        close();
        updSelBar();
        keepY(route);
        endSel();
        toast("جُمعت البطاقات في «" + n + "»");
      } catch (e) {
        console.error(e);
      }
    };
  };
  /* فكّ البطاقة: إخراج محتواها إلى المكان الذي هي فيه ثم حذفها */
  async function unwrapCard(c) {
    const par = c.parent != null ? M.catBy[c.parent] : null,
      gis = M.groups.map((g, i) => i).filter((i) => M.groups[i].cat === c.i && M.groups[i].parent == null);
    if (gis.length && !par)
      return toast("لا يمكن فكّ بطاقة رئيسية فيها مجموعات. انقل المجموعات أولاً، أو ضعها داخل بطاقة أخرى.");
    const L = sibsOf(c),
      at = L.indexOf(c),
      kids = c.kids.slice();
    for (const k of kids) await setCatParentRaw(k, par ? catRef(par) : "", c.b);
    for (const gi of gis) await moveGroupRaw(gi, catRef(par));
    if (c.custom) {
      delete ED.cats[c.eid];
      await saveDoc("cats", c.eid, null);
    } else {
      ED.catmeta[c.i] = Object.assign({}, ED.catmeta[c.i], { del: true });
      await saveDoc("catmeta", String(c.i), ED.catmeta[c.i]);
    }
    applyEdits();
    if (kids.length) {
      const nk = kids.map((k) => M.catBy[k.i]).filter(Boolean);
      if (nk.length) {
        const S = sibsOf(nk[0]).filter((x) => !nk.includes(x));
        S.splice(Math.max(0, at), 0, ...nk);
        await saveCorder(nk[0].skey, S);
        applyEdits();
      }
    }
    if (view && view.kind === "cat" && view.ci === c.i) go(par ? "c" + par.i : "b" + c.b);
    else keepY(route);
    toast("فُكّت البطاقة وخرج محتواها");
  }
  /* تحويل مجموعة إلى بطاقة داخل بطاقتها */
  async function groupToCard(gi) {
    const g = M.groups[gi],
      c = M.catBy[g.cat];
    if (!c) return;
    const ref = await addCat(g.t, "", c.b, catRef(c));
    if (g.parent != null) await setGroupParent(gi, null);
    await moveGroupRaw(gi, ref);
    applyEdits();
    keepY(route);
    toast("صارت «" + g.t + "» بطاقة داخل «" + c.n + "»");
  }
  window.groupToCard = groupToCard;

  /* قائمة خيارات البطاقة */
  window.openCardMenu = (c) => {
    const L = sibsOf(c),
      i = L.indexOf(c),
      par = c.parent != null ? M.catBy[c.parent] : null;
    const A = [
      ["open", "فتح البطاقة"],
      ["edit", "تعديل الاسم والوصف"],
      ["add", "＋ بطاقة جديدة داخلها"],
      ["mv", "نقل إلى مكان آخر…"],
      ["first", "⇥ نقلها إلى أول القائمة"],
      ["last", "نقلها إلى آخر القائمة ⇤"],
      ["wrap", "جمعها مع بطاقات أخرى في بطاقة جديدة…"],
      ["unwrap", "فكّ البطاقة وإخراج محتواها"],
      ["del", "حذف البطاقة…"],
    ];
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box gm" role="dialog" aria-modal="true"><h3>${esc(c.n)}</h3><p class="gm-s">${esc(par ? par.n : M.bookBy[c.b].n)} · ${c.tot} طابع${c.kids.length ? " · " + c.kids.length + " بطاقة داخلية" : ""} · الترتيب ${i + 1} من ${L.length}</p>
    <div class="gm-l">${A.map(([k, t]) => `<button type="button" data-a="${k}" class="${k === "del" ? "dan" : ""}">${t}</button>`).join("")}</div>
    <div class="row"><button type="button" id="cmn-x">إغلاق</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#cmn-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    d.querySelectorAll("[data-a]").forEach(
      (b) =>
        (b.onclick = async () => {
          const a = b.dataset.a;
          close();
          if (a === "open") go("c" + c.i);
          else if (a === "edit") openCatEdit(c);
          else if (a === "add") openCatEdit(null, c.b, c.i);
          else if (a === "mv") moveCardsPick([c]);
          else if (a === "first" || a === "last") {
            const S = L.filter((x) => x !== c);
            a === "first" ? S.unshift(c) : S.push(c);
            await saveCorder(c.skey, S);
            applyEdits();
            keepY(route);
          } else if (a === "wrap") {
            setSelMode(true);
            selC.add(c.i);
            updSelBar();
            keepY(route);
            toast("اختر البطاقات الأخرى، ثم اضغط «جمعها في بطاقة جديدة»");
          } else if (a === "unwrap") {
            if (
              confirmBox(
                `فكّ «${c.n}»؟ ستخرج بطاقاتها${c.cnt ? " ومجموعاتها" : ""} إلى ${par ? "«" + par.n + "»" : "الكتالوج"}، وتُحذف البطاقة نفسها.`,
              )
            )
              await unwrapCard(c);
          } else if (a === "del") openCatEdit(c);
        }),
    );
  };
  function confirmBox(msg) {
    return window.confirm(msg);
  }

  /* ===== إعادة كتالوج إلى ترتيبه الأصلي ===== */
  function bookResetPlan(bi) {
    const base = M.baseCats.filter((c) => c.b === bi),
      baseIs = new Set(base.map((c) => c.i));
    const meta = base.filter((c) => {
      const m = ED.catmeta[c.i];
      return m && (m.parent != null || m.b != null || m.del || m.p != null);
    });
    const out = M.baseCats.filter(
      (c) =>
        !baseIs.has(c.i) &&
        ED.catmeta[c.i] &&
        Number.isInteger(ED.catmeta[c.i].b) &&
        ED.catmeta[c.i].b === bi,
    );
    const refs = new Set(base.map((c) => String(c.i)));
    const customs = M.cats.filter((c) => c.custom && c.b === bi);
    customs.forEach((c) => refs.add(c.key));
    const corder = Object.keys(ED.corder || {}).filter(
      (k) => k.startsWith("b" + bi + "|") || (k[0] === "c" && refs.has(k.slice(1))),
    );
    const gm = M.groups.filter((g) => !g.custom && ED.gmoves[g.id] != null && baseIs.has(g.cat0));
    const gp = M.groups.filter((g) => !g.custom && ED.gparent[g.id] != null && baseIs.has(g.cat0));
    const emptyCustom = customs.filter((c) => !M.groups.some((g) => g.cat === c.i && g.custom));
    return { meta, out, corder, gm, gp, emptyCustom };
  }
  window.openBookReset = (bi) => {
    const b = M.bookBy[bi],
      P = bookResetPlan(bi);
    const n =
      P.meta.length + P.out.length + P.corder.length + P.gm.length + P.gp.length + P.emptyCustom.length;
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>إعادة «${esc(b.n)}» إلى ترتيبه الأصلي</h3>
    ${
      n
        ? `<p style="margin:0;color:var(--muted);font-size:14px;line-height:1.8">سيُلغى في هذا الكتالوج:</p><ul class="rs">
      ${P.meta.length ? `<li>نقل <b>${P.meta.length}</b> بطاقة من مكانها الأصلي أو حذفها</li>` : ""}
      ${P.out.length ? `<li><b>${P.out.length}</b> بطاقة نُقلت إليه من كتالوج آخر، وستعود إلى كتالوجها</li>` : ""}
      ${P.corder.length ? `<li>تغيير ترتيب البطاقات (<b>${P.corder.length}</b>)</li>` : ""}
      ${P.gm.length + P.gp.length ? `<li>نقل <b>${P.gm.length + P.gp.length}</b> مجموعة من مكانها الأصلي</li>` : ""}
      ${
        P.emptyCustom.length
          ? `<li>حذف <b>${P.emptyCustom.length}</b> بطاقة مضافة: ${P.emptyCustom
              .slice(0, 4)
              .map((c) => "«" + esc(c.n) + "»")
              .join("، ")}${P.emptyCustom.length > 4 ? " …" : ""}</li>`
          : ""
      }
    </ul><p style="margin:0;color:var(--muted);font-size:13px">لا تتغير الأسماء والنصوص والصور والطوابع المضافة، ولا الكتالوجات الأخرى.</p>`
        : '<p style="margin:0">هذا الكتالوج على ترتيبه الأصلي، لا يوجد ما يُعاد.</p>'
    }
    <div class="row">${n ? '<button class="dan" id="rs-ok">إعادة إلى الأصل</button>' : ""}<button id="rs-x">${n ? "إلغاء" : "إغلاق"}</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#rs-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    const ok = d.querySelector("#rs-ok");
    if (ok)
      ok.onclick = async () => {
        ok.disabled = true;
        ok.textContent = "جارٍ الإعادة…";
        try {
          for (const c of P.meta.concat(P.out)) {
            const m = Object.assign({}, ED.catmeta[c.i]);
            delete m.parent;
            delete m.b;
            delete m.del;
            delete m.p;
            if (Object.keys(m).length) {
              ED.catmeta[c.i] = m;
              await saveDoc("catmeta", String(c.i), m);
            } else {
              delete ED.catmeta[c.i];
              await saveDoc("catmeta", String(c.i), null);
            }
          }
          for (const k of P.corder) {
            delete ED.corder[k];
            await saveDoc("corder", safeId(k), null);
          }
          for (const g of P.gm) {
            delete ED.gmoves[g.id];
            await saveDoc("gmoves", safeId(g.id), null);
          }
          for (const g of P.gp) {
            delete ED.gparent[g.id];
            await saveDoc("gparent", safeId(g.id), null);
          }
          for (const c of P.emptyCustom) {
            delete ED.cats[c.eid];
            await saveDoc("cats", c.eid, null);
          }
          applyEdits();
          close();
          route();
          toast("أُعيد الكتالوج إلى ترتيبه الأصلي");
        } catch (e) {
          console.error(e);
          ok.disabled = false;
          ok.textContent = "إعادة إلى الأصل";
        }
      };
  };

  /* ===== المحذوفات: إخفاء الطوابع والمجموعات الأصلية مع إمكانية الاسترجاع ===== */
  async function setHidden(id, on) {
    if (on) ED.hide[id] = Date.now();
    else delete ED.hide[id];
    await saveDoc("hide", safeId(id), on ? { id, at: ED.hide[id] } : null);
  }
  window.hideStamp = async (s) => {
    await setHidden(s.id, true);
    applyEdits();
    keepY(route);
    toastUndo("حُذف الطابع", async () => {
      await setHidden(s.id, false);
      applyEdits();
      keepY(route);
    });
  };
  window.hideGroup = async (gi) => {
    const g = M.groups[gi];
    await setHidden(g.id, true);
    applyEdits();
    keepY(route);
    toastUndo("حُذفت المجموعة «" + g.t + "»", async () => {
      await setHidden(g.id, false);
      applyEdits();
      keepY(route);
    });
  };
  function toastUndo(msg, undo) {
    document.querySelectorAll(".utoast").forEach((x) => x.remove());
    const t = document.createElement("div");
    t.className = "utoast";
    t.innerHTML = `<span>${esc(msg)}</span><button type="button">تراجع</button>`;
    document.body.appendChild(t);
    t.querySelector("button").onclick = async () => {
      t.remove();
      await undo();
      toast("تم التراجع");
    };
    setTimeout(() => t.remove(), 7000);
  }
  window.openTrash = () => {
    const ids = Object.keys(ED.hide || {}).sort((a, b) => ED.hide[b] - ED.hide[a]);
    const rows = ids
      .map((id) => {
        const gi = M.gIndex[id];
        if (gi != null) {
          const g = M.groups[gi];
          return { id, t: "مجموعة: " + g.t, s: g.year };
        }
        const st = M.stamps.find((x) => x.id === id);
        return st ? { id, t: "طابع: " + (st.v || "—"), s: M.groups[st.g].t, img: picFor(st) } : null;
      })
      .filter(Boolean);
    const d = document.createElement("div");
    d.className = "dlg";
    d.innerHTML = `<div class="box gpick" role="dialog" aria-modal="true"><h3>المحذوفات</h3>
    ${rows.length ? `<div class="gpk-list trash">${rows.map((r) => `<div class="tr"><span class="pv2">${r.img ? `<img src="${r.img}" alt="">` : ""}</span><span><span class="t">${esc(r.t)}</span><span class="s">${esc(r.s)}</span></span><button type="button" data-r="${esc(r.id)}">استرجاع</button></div>`).join("")}</div>` : '<p class="pp-hint">لا توجد عناصر محذوفة.</p>'}
    <div class="row"><button type="button" id="tr-x">إغلاق</button></div></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector("#tr-x").onclick = close;
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
    d.querySelectorAll("[data-r]").forEach(
      (b) =>
        (b.onclick = async () => {
          await setHidden(b.dataset.r, false);
          applyEdits();
          b.closest(".tr").remove();
          keepY(route);
          toast("استُرجع");
        }),
    );
  };

  /* وضع التحديد المتعدد */
  function setSelMode(on) {
    document.body.classList.toggle("sel-mode", on);
    const b = $("#esel");
    if (b) {
      b.setAttribute("aria-pressed", String(on));
      b.textContent = on ? "إنهاء التحديد" : "تحديد عدة عناصر";
    }
    if (!on) {
      selS.clear();
      selG.clear();
      selC.clear();
      updSelBar();
      if (typeof M !== "undefined" && M) keepY(route);
    } else toast("اضغط على البطاقات أو الطوابع أو مربعات المجموعات لتحديدها");
  }
  window.setSelMode = setSelMode;
  function addSelBtn() {
    const w = document.querySelector("#ebar .wrap");
    if (!w || $("#esel")) return;
    const b = document.createElement("button");
    b.id = "esel";
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.textContent = "تحديد عدة عناصر";
    b.onclick = (e) => {
      e.stopPropagation();
      setSelMode(!document.body.classList.contains("sel-mode"));
    };
    w.insertBefore(b, w.children[1] || null);
    const tr = document.createElement("button");
    tr.id = "etrash";
    tr.type = "button";
    tr.textContent = "المحذوفات";
    tr.onclick = (e) => {
      e.stopPropagation();
      openTrash();
    };
    w.insertBefore(tr, w.children[2] || null);
    const a = document.createElement("button");
    a.id = "eadd";
    a.type = "button";
    a.textContent = "＋ بطاقة جديدة";
    a.onclick = (e) => {
      e.stopPropagation();
      addCardHere();
    };
    w.insertBefore(a, b);
  }
  addSelBtn();
  window.albToggleCard = (x) => {
    const c = M.catBy[+x.dataset.c];
    if (!c) return;
    if (selC.has(c.i)) selC.delete(c.i);
    else selC.add(c.i);
    x.classList.toggle("csel-on", selC.has(c.i));
    updSelBar();
  };
  document.addEventListener(
    "click",
    (e) => {
      if (!document.body.classList.contains("sel-mode")) return;
      let x = e.target && e.target.closest ? e.target.closest("#app .card[data-c]") : null;
      if (
        !x &&
        document.elementsFromPoint &&
        e.target &&
        e.target.closest &&
        e.target.closest("#app") &&
        !e.target.closest("button:not(.card),a,input,.dlg")
      )
        x =
          document
            .elementsFromPoint(e.clientX, e.clientY)
            .map((el) => el.closest && el.closest("#app .card[data-c]"))
            .find(Boolean) || null;
      if (!x) return;
      e.preventDefault();
      e.stopPropagation();
      albToggleCard(x);
    },
    true,
  );
  window.albCardSelMark = (root) => {
    root
      .querySelectorAll(".card[data-c]")
      .forEach((x) => x.classList.toggle("csel-on", selC.has(+x.dataset.c)));
  };
  new MutationObserver(() => {
    if (!document.body.classList.contains("edit-on") && document.body.classList.contains("sel-mode"))
      setSelMode(false);
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();

/* دمج طابعين مكررين في طابع واحد */
window.mergeStampsPick = function (a, b) {
  const CN = [
    ["Scott", "سكوت"],
    ["Michel", "ميشيل"],
    ["Yvert", "إيفير"],
    ["SG", "غيبونز"],
    ["Maury", "موري"],
  ];
  const has = (s) => !!(s.img || Number.isInteger(s.i));
  let keep = has(a) || !has(b) ? a : b;
  const card = (s) => {
    const p = picFor(s);
    const n = CN.filter(([k]) => (s.cn || {})[k])
      .map(([k, l]) => `<span>${l} ${esc(s.cn[k])}</span>`)
      .join("");
    return `<label class="mg-c"><input type="radio" name="mg-k" value="${esc(s.id)}" ${s === keep ? "checked" : ""}>
      <span class="mg-pv">${p ? `<img src="${p}" alt="">` : "<span>لا توجد صورة</span>"}</span>
      <b>${esc(s.v || "بدون قيمة")}</b><span class="mg-n">${n || "<small>بلا أرقام كتالوج</small>"}</span></label>`;
  };
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box mg" role="dialog" aria-modal="true"><h3>دمج طابعين</h3>
    <p class="mg-h">اختر الطابع الذي يبقى. يأخذ أرقام الكتالوجات والمعلومات الناقصة من الطابع الآخر، ثم يُحذف الآخر.</p>
    <div class="mg-g">${card(a)}${card(b)}</div>
    <label class="mg-x"><input type="checkbox" id="mg-xi" checked> إذا كان للطابعين صورتان، أضف صورة المحذوف كصورة إضافية</label>
    <p class="msg" id="mg-msg"></p>
    <div class="row"><button class="btn" id="mg-no">إلغاء</button><button class="btn pri" id="mg-ok">دمج</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#mg-no").onclick = close;
  d.onclick = (e) => {
    if (e.target === d) close();
  };
  d.querySelector("#mg-ok").onclick = async () => {
    const kid = d.querySelector('input[name="mg-k"]:checked').value,
      K = kid === a.id ? a : b,
      D = K === a ? b : a;
    const btn = d.querySelector("#mg-ok");
    btn.disabled = true;
    d.querySelector("#mg-msg").textContent = "جارٍ الدمج…";
    try {
      // أرقام الكتالوجات: الباقي يربح، والناقص يُؤخذ من الآخر
      const base = K.cn0 || {},
        now = Object.assign({}, D.cn || {}, K.cn || {}),
        diff = {};
      new Set([...Object.keys(base), ...Object.keys(now)]).forEach((k) => {
        if ((base[k] || "") !== (now[k] || "")) diff[k] = now[k] || "";
      });
      ED.cnx = ED.cnx || {};
      if (Object.keys(diff).length) {
        ED.cnx[K.id] = diff;
        await saveDoc("cnx", safeId(K.id), { sid: K.id, cn: diff });
      }
      // معلومات الإصدار الناقصة
      const ci = {};
      Object.entries(D.ci || {}).forEach(([k, v]) => {
        if (!(K.ci || {})[k]) ci[k] = v;
      });
      if (Object.keys(ci).length) {
        ED.cix = ED.cix || {};
        ED.cix[K.id] = Object.assign({}, ED.cix[K.id] || {}, ci);
        await saveDoc("cix", safeId(K.id), { sid: K.id, ci: ED.cix[K.id] });
      }
      // الصور
      const dp = has(D) ? picFor(D) : null;
      if (dp && !has(K)) {
        ED.imgs[K.id] = dp;
        await saveDoc("imgs", safeId(K.id), { sid: K.id, img: dp });
      } else if (dp && d.querySelector("#mg-xi").checked) {
        ED.ximgs = ED.ximgs || {};
        const L = (ED.ximgs[K.id] || []).concat([dp], ED.ximgs[D.id] || []);
        ED.ximgs[K.id] = L;
        await saveDoc("ximgs", safeId(K.id), { sid: K.id, imgs: L });
      }
      // حذف المكرر
      if (D.custom) {
        delete ED.stamps[D.eid];
        await saveDoc("stamps", D.eid, null);
      } else {
        ED.hide[D.id] = Date.now();
        await saveDoc("hide", safeId(D.id), { id: D.id, at: ED.hide[D.id] });
      }
      selS.clear();
      applyEdits();
      close();
      updSelBar();
      keepY(route);
      toast("تم دمج الطابعين");
    } catch (e) {
      btn.disabled = false;
      d.querySelector("#mg-msg").textContent = "تعذّر الدمج، حاول مرة أخرى.";
    }
  };
};
