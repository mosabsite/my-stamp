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
  const ON = () => !!(user && plan && plan.member);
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
    return byId.get(id);
  }
  const kindOfS = (s) => kindOf(M.bookBy[M.catBy[s.cat].b]);
  const stOf = (s) => (ALB[s.id] ? ALB[s.id].s : "");

  /* ---------- تخزين وسحابة ---------- */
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
    if (!u) {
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
    if (!user) {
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
    b.title = "مسجّل الدخول: " + (user.email || "");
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
    if (!user) return showLogin();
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
    const inBook = (s) => albBook == null || M.catBy[s.cat].b === albBook;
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
      <p><span dir="ltr">${esc(user.email || "")}</span></p>
      <div class="btns"><button class="pbtn" id="al-x">تنزيل نسخة احتياطية</button><label class="pbtn" style="cursor:pointer">استرجاع نسخة<input id="al-i" type="file" accept=".json,application/json" hidden></label><button class="pbtn" id="al-cp" aria-expanded="false">تغيير كلمة المرور</button><button class="pbtn" id="al-out">تسجيل الخروج</button></div>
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
  window.albSaveEdits = function () {
    if (!CLOUD || !sb || !plan || !plan.admin) return;
    edStatus("wait");
    clearTimeout(edT);
    edT = setTimeout(pushEdits, 1200);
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
  };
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
})();
