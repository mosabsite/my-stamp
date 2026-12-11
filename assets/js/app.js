/*
 * الكتالوج: تحميل البيانات، التنقل، عرض الأقسام والطوابع، العارض، وضع التحرير
 * كتالوج الطوابع السورية
 */

const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const yl = (s) => '<bdi class="num"' + (/[؀-ۿ]/.test(s) ? "" : ' dir="ltr"') + ">" + esc(s) + "</bdi>";
let M = null;
const packs = {},
  packWait = {},
  packRes = {};
const norm = (s) =>
  String(s || "")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .toLowerCase();
function yearKey(s) {
  const m = s.match(/\d{4}/);
  if (!m) return 99999;
  let k = +m[0] * 10;
  if (/وما بعد/.test(s)) k += 5;
  if (s.match(/\d{4}/g).length > 1) k += 1;
  return k;
}
function loadScript(src) {
  return new Promise((ok, bad) => {
    const t = document.createElement("script");
    t.src = src;
    t.async = true;
    t.onload = () => ok();
    t.onerror = () => {
      t.remove();
      bad(new Error(src));
    };
    document.head.appendChild(t);
  });
}
function DD() {
  return window.__DDIR || "data/";
}
async function getJSON(name) {
  let last;
  for (const u of [name, "./" + name]) {
    try {
      const r = await fetch(u, { cache: "no-store" });
      if (!r.ok) {
        last = new Error(u + " " + r.status);
        continue;
      }
      return await r.json();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
window.__PACK = (n, obj) => {
  packs[n] = obj;
  if (packRes[n]) {
    packRes[n](obj);
    delete packRes[n];
  }
};
function loadPack(n) {
  if (packs[n]) return Promise.resolve(packs[n]);
  if (packWait[n]) return packWait[n];
  return (packWait[n] = new Promise((res) => {
    packRes[n] = res;
    const pp = window.__PRIVP && window.__PRIVP[n];
    if (pp) {
      pp()
        .then((j) => window.__PACK(n, j))
        .catch(() => window.__PACK(n, {}));
      return;
    }
    loadScript(DD() + n + ".js")
      .catch(() => getJSON(DD() + n + ".json").then((j) => window.__PACK(n, j)))
      .catch(() => window.__PACK(n, {}));
  }));
}
const thumbFor = (st) =>
  st.img ||
  (Number.isInteger(st.t) && packs["t" + st.t] && packs["t" + st.t][st.id]) ||
  (packs.qt && packs.qt[st.id]) ||
  (packs.qtl && packs.qtl[st.id]) ||
  (packs.qb && packs.qb[st.id]) ||
  null;
const QT = () => {
  try {
    return localStorage.getItem("syr-ctry") === "lb" ? "qtl" : "qt";
  } catch (e) {
    return "qt";
  }
};
loadPack(QT());
const picFor = (st) =>
  st.img || (Number.isInteger(st.i) && packs["f" + st.i] && packs["f" + st.i][st.id]) || thumbFor(st);
let phObs = null;
function fillPh(ph) {
  const s = M.stamps[+ph.parentNode.dataset.k],
    src = thumbFor(s);
  ph.classList.remove("load");
  if (src) ph.innerHTML = `<img src="${src}" alt="${esc(s.v)}">`;
  else {
    ph.classList.add("none");
    ph.textContent = "لا تتوفر صورة";
  }
}
function watchThumbs(root) {
  if (phObs) phObs.disconnect();
  const go = (ph) => {
    const n = ph.dataset.p;
    loadPack("t" + n).then(() => root.querySelectorAll(`.ph.load[data-p="${n}"]`).forEach(fillPh));
  };
  const all = [...root.querySelectorAll(".ph.load[data-p]")];
  if (!("IntersectionObserver" in window)) {
    all.forEach(go);
    return;
  }
  phObs = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          phObs.unobserve(e.target);
          if (e.target.classList.contains("load")) go(e.target);
        }
      }),
    { rootMargin: "800px 0px" },
  );
  all.forEach((ph) => phObs.observe(ph));
}
try {
  new ResizeObserver(() => setTopH()).observe(document.getElementById("top"));
} catch (e) {}
function setTopH() {
  document.documentElement.style.setProperty("--toph", $("#top").offsetHeight + "px");
}
addEventListener("resize", setTopH);

function boot(j) {
  M = j;
  setTimeout(applyStaticTexts, 0);
  M.baseBooks = (M.books || [{ i: 0, key: "all", n: "الكتالوج", d: "" }]).slice();
  M.cats.forEach((c) => {
    if (c.b == null) c.b = 0;
  });
  DEFB = (M.baseBooks.find((b) => b.key === "fis") || M.baseBooks[0]).i;
  M.cats.forEach((c) => {
    if (c.cover && !/^(data:|https?:|blob:|\/)/.test(c.cover)) c.cover = DD() + c.cover;
  });
  M.baseCats = M.cats.slice();
  M.baseGroups = M.groups.slice();
  M.stamps.forEach((s, k) => {
    s.k = k;
    s.g0 = s.g;
  });
  applyEdits();
  setTopH();
  addEventListener("hashchange", route);
  try {
    route();
  } catch (e) {
    $("#app").innerHTML = '<p class="empty">حدث خطأ في عرض الصفحة: ' + esc(e && e.message) + "</p>";
  }
  initEditing();
}
/* ---------- edits: new sections, new groups, moved stamps ---------- */
let ED = {
  cats: {},
  groups: {},
  moves: {},
  gmoves: {},
  catmeta: {},
  stamps: {},
  imgs: {},
  order: {},
  texts: {},
  kinds: {},
  books: {},
  gparent: {},
  gorder: {},
};
function applyEdits() {
  ED = ED || {};
  ED.cats = ED.cats || {};
  ED.groups = ED.groups || {};
  ED.moves = ED.moves || {};
  ED.gmoves = ED.gmoves || {};
  ED.catmeta = ED.catmeta || {};
  ED.stamps = ED.stamps || {};
  ED.imgs = ED.imgs || {};
  ED.ximgs = ED.ximgs || {};
  ED.covers = ED.covers || {};
  ED.cnx = ED.cnx || {};
  ED.cix = ED.cix || {};
  ED.order = ED.order || {};
  ED.texts = ED.texts || {};
  ED.kinds = ED.kinds || {};
  ED.books = ED.books || {};
  ED.gparent = ED.gparent || {};
  ED.gorder = ED.gorder || {};
  ED.hide = ED.hide || {};
  ED.corder = ED.corder || {};
  M.stamps = M.stamps.filter((s) => !s.custom);
  M.cats = M.baseCats.map((c) => Object.assign({}, c));
  M.groups = M.baseGroups.map((g) => Object.assign({}, g));
  const gIndex = {};
  M.groups.forEach((g, i) => (gIndex[g.id] = i));
  const ckeys = Object.keys(ED.cats).sort((a, b) => (ED.cats[a].o || 0) - (ED.cats[b].o || 0));
  ckeys.forEach((id, n) => {
    const c = ED.cats[id];
    M.cats.push({
      i: 1000 + n,
      key: "x:" + id,
      eid: id,
      n: c.n || "قسم جديد",
      d: c.d || "",
      p: c.p || undefined,
      b: Number.isInteger(c.b) ? c.b : null,
      cnt: 0,
      cover: "",
      custom: true,
    });
  });
  const catOf = (ref) => {
    if (ref == null) return 0;
    if (String(ref).startsWith("x:")) {
      const c = M.cats.find((c) => c.key === ref);
      return c ? c.i : 0;
    }
    return +ref;
  };
  Object.entries(ED.groups).forEach(([id, g]) => {
    gIndex["x:" + id] = M.groups.length;
    M.groups.push({
      id: "x:" + id,
      eid: id,
      t: g.t || "مجموعة جديدة",
      code: "",
      cat: catOf(g.cat),
      year: g.year || "بدون تاريخ",
      custom: true,
    });
  });
  M.groups.forEach((g) => {
    if (g.t0 === undefined) {
      g.t0 = g.t;
      g.n0 = g.n || "";
    }
    g.t = T("g:" + g.id + ":t", g.t0);
    g.n = T("g:" + g.id + ":n", g.n0) || undefined;
  });
  M.groups.forEach((g) => {
    g.cat0 = g.cat;
    const r = ED.gmoves[g.id];
    if (r != null) {
      g.cat = catOf(r);
      g.movedCat = g.cat !== g.cat0;
    }
  });
  M.groups.forEach((g) => {
    const pid = ED.gparent[g.id];
    g.parent = pid != null && gIndex[pid] != null ? gIndex[pid] : null;
  });
  M.groups.forEach((g, gi) => {
    let p = g.parent;
    const seen = new Set([gi]);
    while (p != null) {
      if (seen.has(p)) {
        g.parent = null;
        break;
      }
      seen.add(p);
      p = M.groups[p].parent;
    }
  });
  M.groups.forEach((g, gi) => {
    let r = gi;
    while (M.groups[r].parent != null) r = M.groups[r].parent;
    g.root = r;
    if (r !== gi) g.cat = M.groups[r].cat;
  });
  M.gIndex = gIndex;
  Object.entries(ED.stamps)
    .sort((a, b) => (a[1].o || 0) - (b[1].o || 0))
    .forEach(([id, x]) => {
      const g0 = gIndex[x.g];
      if (g0 == null) return;
      const XI = (M.xinfo || {})[id] || {};
      M.stamps.push({
        id: "x:" + id,
        eid: id,
        custom: true,
        v: x.v || "",
        c: x.c || "",
        q: x.q || "",
        f: x.f ? [x.f] : undefined,
        img: x.img || null,
        g0,
        k: M.stamps.length,
        cn: XI.cn,
        ci: XI.ci,
      });
    });
  M.stamps.forEach((s) => {
    if (!s.custom) s.img = ED.imgs[s.id] || null;
    s.ximgs = (ED.ximgs && ED.ximgs[s.id]) || [];
    if (s.cn0 === undefined) s.cn0 = s.cn || null;
    {
      const cx = ED.cnx && ED.cnx[s.id];
      if (cx) {
        const o = Object.assign({}, s.cn0 || {}, cx);
        Object.keys(o).forEach((k) => {
          if (!o[k]) delete o[k];
        });
        s.cn = Object.keys(o).length ? o : undefined;
      } else s.cn = s.cn0 || undefined;
    }
    if (s.ci0 === undefined) s.ci0 = s.ci || null;
    {
      const cx = ED.cix && ED.cix[s.id];
      s.ci = cx ? Object.assign({}, s.ci0 || {}, cx) : s.ci0 || undefined;
    }
    if (s.v0 === undefined) {
      s.v0 = s.v;
      s.c0 = s.c;
      s.f0 = s.f;
      s.e0 = s.e;
    }
    s.v = T("s:" + s.id + ":v", s.v0);
    s.c = T("s:" + s.id + ":c", s.c0);
    s.e = T("s:" + s.id + ":e", s.e0 || "") || undefined;
    const fk = "s:" + s.id + ":f";
    if (ED.texts[fk] != null) {
      const L = ED.texts[fk]
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      s.f = L.length ? L : undefined;
    } else s.f = s.f0;
  });
  M.stamps.forEach((s) => {
    const to = ED.moves[s.id];
    const gg = to != null && gIndex[to] != null ? gIndex[to] : s.g0;
    const ord = ED.order[M.groups[gg].id];
    const i = ord ? ord.indexOf(s.id) : -1;
    s.ord = i < 0 ? 100000 + s.k : i;
  });
  const gmin = {};
  M.stamps.forEach((s) => {
    const to = ED.moves[s.id];
    const gg = to != null && gIndex[to] != null ? gIndex[to] : s.g0;
    if (gmin[gg] == null || s.k < gmin[gg]) gmin[gg] = s.k;
  });
  M.gmin = gmin;
  {
    const gk = {},
      kids = {};
    M.groups.forEach((g, gi) => {
      if (g.parent != null) (kids[g.parent] = kids[g.parent] || []).push(gi);
    });
    M.gkids = kids;
    const key = (gi) => {
      if (gk[gi] !== undefined) return gk[gi];
      let v = gmin[gi] ?? 1e9;
      (kids[gi] || []).forEach((c) => (v = Math.min(v, key(c))));
      return (gk[gi] = v);
    };
    M.gkey = key;
    M.gpath = (gi) => {
      const a = [];
      let x = gi;
      while (x != null) {
        a.unshift(x);
        x = M.groups[x].parent;
      }
      return a;
    };
  }
  const _cn = {};
  M.cats.forEach((c) => (_cn[c.i] = String(c.n || "").replace(/\d{4}\s*[–-]\s*\d{4}|\d{4}/g, "")));
  M.stamps.forEach((s) => {
    const to = ED.moves[s.id];
    s.g = to != null && gIndex[to] != null ? gIndex[to] : s.g0;
    s.moved = s.g !== s.g0;
    const g = M.groups[s.g];
    s.cat = g.cat;
    s.year = g.year;
    s.ly = M.groups[g.root].year;
    s.n = norm(
      s.v +
        " " +
        s.c +
        " " +
        g.t +
        " " +
        g.code +
        " " +
        g.year +
        " " +
        (_cn[g.cat] || "") +
        " " +
        Object.entries(s.cn || {})
          .map(([k, v]) => k + " " + v + " " + k + v)
          .join(" "),
    );
    s.hidden = !!(ED.hide[s.id] || M.gpath(s.g).some((x) => ED.hide[M.groups[x].id]));
    if (s.hidden) {
      s.cat = -1;
      s.n = "";
    }
  });
  {
    const RX = /بطاقة|ورقة تذكارية|بلوك/,
      by = {},
      ok = (a, b) => a.ord - b.ord || a.k - b.k,
      num = (v) => {
        const m = String(v || "")
          .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
          .match(/\d+(?:\.\d+)?/);
        return m ? +m[0] * (/لير/.test(v) ? 100 : 1) : null;
      };
    M.stamps.forEach((s) => {
      if (s.hidden) return;
      const o = (by[s.g] = by[s.g] || { u: [], x: [] });
      if (
        s.custom &&
        !((M.xinfo || {})[s.eid] || {}).cn &&
        (RX.test(s.v) || (s.f || []).some((t) => RX.test(t)))
      )
        o.u.push(s);
      else if (s.custom && !((M.xinfo || {})[s.eid] || {}).cn) (o.v = o.v || []).push(s);
      else if (/^cx-/.test(s.id) && s.ci && s.ci.sh) o.x.push(s);
    });
    const take = (u, x) => {
      x.hidden = true;
      x.cat = -1;
      x.n = "";
      x.mergedInto = u.id;
      if (!u.cn || !Object.keys(u.cn).length) {
        u.cn = x.cn;
        u.cn0 = x.cn;
        u.n +=
          " " +
          norm(
            Object.entries(x.cn || {})
              .map(([k, v]) => k + " " + v + " " + k + v)
              .join(" "),
          );
      }
      if (!u.ci) u.ci = x.ci;
    };
    Object.values(by).forEach((o) => {
      if (!o.x.length) return;
      o.x.sort(ok);
      (o.v || []).forEach((u) => {
        const n = num(u.v);
        const i = n == null ? -1 : o.x.findIndex((x) => num(x.v) === n);
        if (i >= 0) take(u, o.x.splice(i, 1)[0]);
      });
      o.u.sort(ok).forEach((u) => {
        if (!o.x.length) return;
        const n = num(u.v);
        let i = n == null ? -1 : o.x.findIndex((x) => num(x.v) === n);
        if (i < 0) i = 0;
        take(u, o.x.splice(i, 1)[0]);
      });
    });
  }
  M.catBy = {};
  M.cats.forEach((c) => {
    M.catBy[c.i] = c;
    const st = M.stamps.filter((s) => s.cat === c.i);
    c.cnt = st.length;
    const ys = st.map((s) => (s.year.match(/\d{4}/g) || []).map(Number)).flat();
    c.y0 = ys.length ? Math.min(...ys) : null;
    c.y1 = ys.length ? Math.max(...ys) : null;
  });
  const baseB = {};
  M.baseCats.forEach((c) => (baseB[c.i] = c.b));
  M.cats.forEach((c) => {
    if (c.b == null) {
      const t = {};
      M.groups.forEach((g) => {
        if (g.cat === c.i) {
          const b = baseB[g.cat0];
          if (b != null) t[b] = (t[b] || 0) + 1;
        }
      });
      const best = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
      c.b = best ? +best[0] : DEFB;
    }
  });
  {
    const bc = (s) => {
      const g = M.baseGroups[s.g0];
      return g ? g.cat : null;
    };
    M.cats.forEach((c) => (c.changed = false));
    M.stamps.forEach((s) => {
      const b0 = bc(s);
      if (s.custom || s.img || b0 !== s.cat) {
        if (M.catBy[s.cat]) M.catBy[s.cat].changed = true;
        if (b0 != null && M.catBy[b0]) M.catBy[b0].changed = true;
      }
    });
  }
  M.cats.forEach((c) => {
    const mm = !c.custom && ED.catmeta[c.i];
    if (mm) {
      if (mm.n) {
        c.n = mm.n;
        c.renamed = true;
      }
      if (mm.d != null && mm.d !== "") {
        c.d = mm.d;
        c.renamed = true;
      }
      if (mm.del) c.deleted = true;
      if (Number.isInteger(mm.b)) {
        c.b = mm.b;
        c.rebooked = true;
      }
      if (mm.p != null) c.p = mm.p || undefined;
    }
    if (c.cover && c.changed) c.cover = "";
    if (!c.cover) {
      const st =
        M.stamps.find((s) => s.cat === c.i && (s.img || Number.isInteger(s.t)) && !s.e) ||
        M.stamps.find((s) => s.cat === c.i && (s.img || Number.isInteger(s.t)));
      c.coverK = st ? st.k : null;
    }
  });
  M.cats.forEach((c) => {
    c.coverSet = false;
    const x = ED.covers[catRef(c)];
    if (x && x.sid) {
      const st = M.stamps.find((s) => s.id === x.sid && !s.hidden && (s.img || Number.isInteger(s.t)));
      if (st) {
        c.cover = "";
        c.coverK = st.k;
        c.coverSet = true;
      }
    }
  });
  M.cats.forEach((c) => {
    const pr = c.custom ? (ED.cats[c.eid] || {}).parent : (ED.catmeta[c.i] || {}).parent;
    c.parent = catIByRef(pr);
    if (c.parent === c.i) c.parent = null;
  });
  {
    const byI = {};
    M.cats.forEach((c) => (byI[c.i] = c));
    M.cats.forEach((c) => {
      let p = c.parent;
      const seen = new Set([c.i]);
      while (p != null) {
        if (seen.has(p) || !byI[p] || byI[p].deleted) {
          c.parent = null;
          break;
        }
        seen.add(p);
        p = byI[p].parent;
      }
    });
    const kids = {};
    M.cats.forEach((c) => {
      c.kids = [];
      c._t = null;
    });
    M.cats.forEach((c) => {
      if (c.parent != null) byI[c.parent].kids.push(c);
    });
    const tot = (c) => (c._t != null ? c._t : (c._t = c.cnt + c.kids.reduce((a, k) => a + tot(k), 0)));
    M.cats.forEach((c) => (c.tot = tot(c)));
    for (let i = 0; i < 6; i++)
      M.cats.forEach((c) => {
        if (c.coverK == null && !c.cover) {
          const k = c.kids.find((k) => k.coverK != null || k.cover);
          if (k) {
            if (k.cover) c.cover = k.cover;
            else c.coverK = k.coverK;
          }
        }
      });
    M.cats.forEach((c) => {
      const ys = [c.y0, c.y1, ...c.kids.flatMap((k) => [k.y0, k.y1])].filter(Boolean);
      c.y0 = ys.length ? Math.min(...ys) : null;
      c.y1 = ys.length ? Math.max(...ys) : null;
    });
  }
  M.cats = M.cats.filter((c) => !c.deleted && (c.tot > 0 || c.custom));
  M.cats.forEach((c) => (c.kids = c.kids.filter((k) => M.cats.includes(k))));
  KIND = Object.assign({}, KIND0);
  KORDER = KORDER0.slice();
  Object.entries(ED.kinds)
    .sort((a, b) => (a[1].o || 0) - (b[1].o || 0))
    .forEach(([id, x]) => {
      const k = "u" + id;
      KIND[k] = { n: x.n || "تصنيف جديد", d: x.d || "", custom: id };
      KORDER.push(k);
    });
  M.books = M.baseBooks.map((b) => Object.assign({}, b));
  Object.entries(ED.books)
    .sort((a, b) => (a[1].o || 0) - (b[1].o || 0))
    .forEach(([id, x]) => {
      if (!KIND[x.kind]) return;
      M.books.push({
        i: x.num,
        key: "x:" + id,
        eid: id,
        n: x.n || "كتالوج جديد",
        d: x.d || "",
        kind: x.kind,
        custom: true,
      });
    });
  M.bookBy = {};
  M.books.forEach((b) => (M.bookBy[b.i] = b));
  const bo = ED.catmeta.books && ED.catmeta.books.order;
  if (Array.isArray(bo)) {
    const pos = (i) => {
      const k = bo.indexOf(i);
      if (k >= 0) return k;
      const b = M.bookBy[i];
      const o = b && b.ord != null ? b.ord : i;
      const j = bo.findIndex((x) => {
        const bb = M.bookBy[x];
        return bb && (bb.ord != null ? bb.ord : bb.i) > o;
      });
      return j < 0 ? 999 + o : j - 0.5;
    };
    M.books.sort((a, b) => pos(a.i) - pos(b.i));
  } else M.books.sort((a, b) => (a.ord != null ? a.ord : a.i) - (b.ord != null ? b.ord : b.i));
  M.cats.forEach((c) => {
    if (!M.bookBy[c.b]) c.b = DEFB;
  });
  {
    const byI = {};
    M.cats.forEach((c) => (byI[c.i] = c));
    M.cats.forEach((c) => {
      let r = c;
      while (r.parent != null && byI[r.parent]) r = byI[r.parent];
      c.b = r.b;
    });
  }
  M.books.forEach((b) => {
    const cs = bookCats(b);
    b.cats = cs;
    b.cnt = cs.reduce((a, c) => a + c.cnt, 0);
    const ys = cs.flatMap((c) => [c.y0, c.y1]).filter(Boolean);
    b.y0 = ys.length ? Math.min(...ys) : null;
    b.y1 = ys.length ? Math.max(...ys) : null;
    b.covers = [];
    for (const c of cs) {
      const st = M.stamps.find((s) => s.cat === c.i && (s.img || Number.isInteger(s.t)) && !s.e);
      if (st) b.covers.push(st.k);
      if (b.covers.length === 3) break;
    }
  });
  M.books.forEach((b) => {
    if (b.n0 === undefined) {
      b.n0 = b.n;
      b.d0 = b.d;
    }
    b.n = T("b:" + b.key + ":n", b.n0);
    b.d = T("b:" + b.key + ":d", b.d0);
  });
  M.cats.forEach((c) => {
    c.tk = c.custom ? "cx:" + c.eid : "c:" + (M.baseCats.find((x) => x.i === c.i) || c).n;
    c.n = T(c.tk + ":n", c.n);
    c.d = T(c.tk + ":d", c.d);
  });
  M.stamps.forEach((s) => {
    if (!s.hidden) s.n += " " + norm(M.catBy[s.cat] ? M.bookBy[M.catBy[s.cat].b]?.n || "" : "");
  });
  {
    const pos = new Map(M.cats.map((c, i) => [c, i]));
    const sk = (c) =>
      c.parent != null ? "c" + catRef(M.catBy[c.parent]) : "b" + c.b + "|" + (c.p || "أقسام مضافة");
    M.cats.forEach((c) => {
      const L = ED.corder[sk(c)],
        k = L ? L.indexOf(catRef(c)) : -1;
      c.sord = k < 0 ? 1e6 + pos.get(c) : k;
      c.skey = sk(c);
    });
    M.cats.sort((a, b) => a.sord - b.sord);
    M.cats.forEach((c) => c.kids.sort((a, b) => a.sord - b.sord));
    M.books.forEach((b) => (b.cats = bookCats(b)));
  }
}
function T(k, d) {
  const v = ED.texts && ED.texts[k];
  return v != null && v !== "" ? v : d;
}
const tx = (k, v) => ` data-tx="${esc(k)}"${v != null ? ` data-txv="${esc(v)}"` : ""}`;
let DEFB = 0;
const EDKEY = "syr-fiscal-edits-v2";
let dbh = null,
  canEditDb = false,
  editing = false,
  editAllowed = false;
async function initEditing() {
  let local = null;
  try {
    local = JSON.parse(localStorage.getItem(EDKEY) || "null");
  } catch (e) {}
  const fileEd = window.__EDITS || null;
  if (window.claude && window.claude.use) {
    try {
      dbh = await window.claude.use("db");
    } catch (e) {
      dbh = null;
    }
    try {
      const u = await window.claude.use("user");
      canEditDb = !!(u && (await u.canEdit()));
    } catch (e) {}
  }
  if (dbh) {
    try {
      const [a, b, c, d4, d5, d6, d7] = await Promise.all(
        ["cats", "groups", "moves", "gmoves", "catmeta", "stamps", "imgs"].map((n) =>
          dbh
            .collection(n)
            .get()
            .catch(() => ({ docs: [] })),
        ),
      );
      const E = {
        cats: {},
        groups: {},
        moves: {},
        gmoves: {},
        catmeta: {},
        stamps: {},
        imgs: {},
        ximgs: {},
        cnx: {},
        cix: {},
        order: {},
        texts: {},
        kinds: {},
        books: {},
        gparent: {},
        gorder: {},
      };
      try {
        (await dbh.collection("gorder").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.key) E.gorder[x.key] = x.ids;
        });
      } catch (e) {}
      try {
        (await dbh.collection("gparent").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.gid) E.gparent[x.gid] = x.to;
        });
      } catch (e) {}
      try {
        (await dbh.collection("cix").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.sid) E.cix[x.sid] = x.ci;
        });
      } catch (e) {}
      try {
        (await dbh.collection("cnx").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.sid) E.cnx[x.sid] = x.cn;
        });
      } catch (e) {}
      try {
        (await dbh.collection("ximgs").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.sid && Array.isArray(x.imgs)) E.ximgs[x.sid] = x.imgs;
        });
      } catch (e) {}
      try {
        E.covers = E.covers || {};
        (await dbh.collection("covers").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.ref && x.sid) E.covers[x.ref] = { sid: x.sid };
        });
      } catch (e) {}
      for (const cn of ["kinds", "books"])
        try {
          (await dbh.collection(cn).get()).docs.forEach((d) => {
            const x = d.data();
            if (x) E[cn][d.id] = x;
          });
        } catch (e) {}
      try {
        (await dbh.collection("texts").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.k) E.texts[x.k] = x.v;
        });
      } catch (e) {}
      try {
        (await dbh.collection("order").get()).docs.forEach((d) => {
          const x = d.data();
          if (x && x.gid) E.order[x.gid] = x.ids;
        });
      } catch (e) {}
      d6.docs.forEach((d) => {
        const x = d.data();
        if (x) E.stamps[d.id] = x;
      });
      d7.docs.forEach((d) => {
        const x = d.data();
        if (x && x.sid) E.imgs[x.sid] = x.img;
      });
      d5.docs.forEach((d) => {
        const x = d.data();
        if (x) E.catmeta[d.id] = x;
      });
      d4.docs.forEach((d) => {
        const x = d.data();
        if (x && x.gid) E.gmoves[x.gid] = x.to;
      });
      a.docs.forEach((d) => (E.cats[d.id] = d.data()));
      b.docs.forEach((d) => (E.groups[d.id] = d.data()));
      c.docs.forEach((d) => {
        const x = d.data();
        if (x && x.sid) E.moves[x.sid] = x.to;
      });
      ED = E;
      applyEdits();
      route();
    } catch (e) {}
    editAllowed = canEditDb;
  } else {
    if (fileEd) ED = JSON.parse(JSON.stringify(fileEd));
    if (local) ED = local;
    if (fileEd || local) {
      applyEdits();
      applyStaticTexts();
      route();
    }
    let flag = false;
    try {
      flag = localStorage.getItem(EDKEY + "-on") === "1";
    } catch (e) {}
    editAllowed = location.protocol === "file:" || flag || location.hash === "#edit";
  }
  if (editAllowed) {
    $("#editbtn").hidden = false;
    setTopH();
  }
  if (window.albGateEdit) albGateEdit();
}
function scrollAnchor() {
  const th = $("#top").offsetHeight;
  for (const e of document.querySelectorAll("#app .st[data-k]")) {
    const r = e.getBoundingClientRect();
    if (r.height && r.top >= th - 4) return { sel: '.st[data-k="' + e.dataset.k + '"]', y: r.top };
  }
  for (const e of document.querySelectorAll("#app .grp[data-gi]")) {
    const r = e.getBoundingClientRect();
    if (r.height && r.bottom > th + 8) return { sel: '.grp[data-gi="' + e.dataset.gi + '"]', y: r.top };
  }
  return null;
}
function scrollRestore(a, y0) {
  const go = () => {
    const e = a && document.querySelector("#app " + a.sel);
    if (e) scrollTo(0, e.getBoundingClientRect().top + scrollY - a.y);
    else scrollTo(0, y0);
  };
  let stop = false;
  const st = () => {
    stop = true;
  };
  ["wheel", "touchstart", "keydown", "mousedown"].forEach((t) =>
    addEventListener(t, st, { once: true, passive: true }),
  );
  go();
  requestAnimationFrame(() => !stop && go());
  [80, 200, 400, 700, 1100, 1600].forEach((ms) => setTimeout(() => !stop && go(), ms));
}
function setEditing(on) {
  const _a = scrollAnchor(),
    _y = scrollY;
  editing = on;
  document.body.classList.toggle("tx-on", on);
  $("#etx").setAttribute("aria-pressed", String(on));
  document.body.classList.toggle("edit-on", on);
  $("#editbtn").setAttribute("aria-pressed", String(on));
  setTopH();
  route();
  updSelBar();
  scrollRestore(_a, _y);
}
$("#themebtn").onclick = () => {
  const dark = document.documentElement.getAttribute("data-theme") !== "dark";
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
  try {
    localStorage.setItem("syr-theme", dark ? "dark" : "light");
  } catch (e) {}
  const t = dark ? "الوضع الفاتح" : "الوضع الداكن";
  $("#themebtn").title = t;
  $("#themebtn").setAttribute("aria-label", t);
};
if (document.documentElement.getAttribute("data-theme") === "dark") {
  $("#themebtn").title = "الوضع الفاتح";
  $("#themebtn").setAttribute("aria-label", "الوضع الفاتح");
}
$("#editbtn").onclick = () => {
  if (!editing && window.albEditOK && !albEditOK()) return;
  setEditing(!editing);
};
$("#eoff").onclick = () => setEditing(false);
function toast(t) {
  const d = document.createElement("div");
  d.className = "toast";
  d.textContent = t;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2600);
}
function persistLocal() {
  try {
    localStorage.setItem(EDKEY, JSON.stringify(ED));
  } catch (e) {
    toast("امتلأت مساحة الحفظ في المتصفح. صدّر التعديلات الآن (زر التصدير) حتى لا تضيع الصور.");
  }
}
async function saveDoc(coll, id, data) {
  if (dbh) {
    try {
      if (data == null) await dbh.collection(coll).doc(id).delete();
      else await dbh.collection(coll).doc(id).set(data);
    } catch (e) {
      toast("تعذّر حفظ التعديل: " + ((e && e.code) || ""));
      throw e;
    }
  } else {
    persistLocal();
    if (window.albSaveEdits) albSaveEdits();
  }
}
const safeId = (s) => s.replace(/[^A-Za-z0-9._~-]/g, "_");
async function moveStampRaw(s, to) {
  if (s.custom) {
    ED.stamps[s.eid].g = to || ED.stamps[s.eid].g;
    await saveDoc("stamps", s.eid, ED.stamps[s.eid]);
    return;
  }
  if (to == null || to === M.baseGroups[s.g0].id) {
    if (ED.moves[s.id] != null) {
      delete ED.moves[s.id];
      await saveDoc("moves", safeId(s.id), null);
    }
  } else {
    ED.moves[s.id] = to;
    await saveDoc("moves", safeId(s.id), { sid: s.id, to });
  }
}
async function moveStamps(list, to) {
  for (const s of list) await moveStampRaw(s, to);
  list.forEach((s) => selS.delete(s.id));
  applyEdits();
  route();
  updSelBar();
  toast(list.length > 1 ? "نُقلت الطوابع" : "تم الحفظ");
}
async function moveStamp(s, to) {
  await moveStamps([s], to);
}
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
async function addCat(n, d, b, parent) {
  const id = newId();
  ED.cats[id] = { n, d, o: Date.now() };
  if (parent) ED.cats[id].parent = parent;
  if (Number.isInteger(b)) ED.cats[id].b = b;
  await saveDoc("cats", id, ED.cats[id]);
  applyEdits();
  return "x:" + id;
}
async function addGroup(t, cat, year) {
  const id = newId();
  ED.groups[id] = { t, cat, year };
  await saveDoc("groups", id, ED.groups[id]);
  applyEdits();
  return "x:" + id;
}
function catRef(c) {
  return c.custom ? c.key : String(c.i);
}
async function setCatParent(c, pc) {
  await setCatParentRaw(c, pc ? catRef(pc) : "", pc ? pc.b : c.b);
  applyEdits();
  const y = scrollY;
  route();
  scrollTo(0, y);
  toast(pc ? "نُقلت البطاقة إلى داخل «" + pc.n + "»" : "صارت بطاقة رئيسية");
}
async function setCatParentRaw(c, pv, nb) {
  if (c.custom) {
    ED.cats[c.eid] = Object.assign({}, ED.cats[c.eid], { b: nb, parent: pv });
    await saveDoc("cats", c.eid, ED.cats[c.eid]);
  } else {
    const base = M.baseCats.find((x) => x.i === c.i);
    const mm = Object.assign({}, ED.catmeta[c.i]);
    if (pv) mm.parent = pv;
    else delete mm.parent;
    if (base && nb !== base.b) mm.b = nb;
    else delete mm.b;
    ED.catmeta[c.i] = mm;
    await saveDoc("catmeta", String(c.i), mm);
  }
}
function openPartMove(bi, pname) {
  const cats = M.cats.filter((c) => c.b === bi && c.parent == null && (c.p || "أقسام مضافة") === pname);
  if (!cats.length) return;
  const d = document.createElement("div");
  d.className = "dlg";
  const opts = M.books
    .map((bk) => {
      const cs = M.cats.filter((x) => x.b === bk.i && !cats.some((c) => isInside(x, c)));
      return cs.length
        ? `<optgroup label="${esc(bk.n)}">${cs.map((x) => `<option value="c:${x.i}">${esc(x.n)}</option>`).join("")}</optgroup>`
        : "";
    })
    .join("");
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>نقل ${cats.length} بطاقة دفعة واحدة</h3>
    <div class="who"><div><b>${esc(T("p:" + pname, pname))}</b><br>${cats
      .slice(0, 6)
      .map((c) => esc(c.n))
      .join("، ")}${cats.length > 6 ? " …" : ""}</div></div>
    <label>إلى أين؟<select id="pm-to">
      <option value="new">بطاقة جديدة واحدة تضمّها كلها</option>
      <optgroup label="كتالوج آخر (تبقى بطاقات رئيسية)">${M.books
        .filter((b) => b.i !== bi)
        .map((b) => `<option value="b:${b.i}">${esc(b.n)}</option>`)
        .join("")}</optgroup>
      ${opts.replace(/<optgroup label="/g, '<optgroup label="داخل بطاقة في: ')}</select></label>
    <label id="pm-nl">اسم البطاقة الجديدة<input id="pm-n" maxlength="80"></label>
    <div class="row"><button class="pri" id="pm-ok">نقل الكل</button><button id="pm-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#pm-n").value = T("p:" + pname, pname);
  const sync = () => {
    d.querySelector("#pm-nl").hidden = d.querySelector("#pm-to").value !== "new";
  };
  d.querySelector("#pm-to").onchange = sync;
  sync();
  d.querySelector("#pm-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelector("#pm-ok").onclick = async () => {
    const v = d.querySelector("#pm-to").value;
    let pv = "",
      nb = bi,
      dest = "";
    try {
      if (v === "new") {
        const n = d.querySelector("#pm-n").value.trim() || pname;
        pv = await addCat(n, "", bi);
        dest = n;
        const nid = pv.slice(2);
        if (pname !== "أقسام مضافة") {
          ED.cats[nid].p = pname;
          await saveDoc("cats", nid, ED.cats[nid]);
        }
      } else if (v.startsWith("b:")) {
        nb = +v.slice(2);
        dest = M.bookBy[nb].n;
      } else {
        const pc = M.catBy[+v.slice(2)];
        pv = catRef(pc);
        nb = pc.b;
        dest = pc.n;
      }
      for (const c of cats) await setCatParentRaw(c, pv, nb);
      applyEdits();
      close();
      const y = scrollY;
      route();
      scrollTo(0, y);
      toast("نُقلت " + cats.length + " بطاقة إلى «" + dest + "»");
    } catch (e) {}
  };
}
function isInside(c, anc) {
  let x = c;
  while (x) {
    if (x.i === anc.i) return true;
    x = x.parent != null ? M.catBy[x.parent] : null;
  }
  return false;
}
function openCatMove(c) {
  const d = document.createElement("div");
  d.className = "dlg";
  const opts = M.books
    .map((bk) => {
      const cs = M.cats.filter((x) => x.b === bk.i && !isInside(x, c));
      return cs.length
        ? `<optgroup label="${esc(bk.n)}">${cs.map((x) => `<option value="${x.i}" ${x.i === c.parent ? "selected" : ""}>${esc(x.n)}</option>`).join("")}</optgroup>`
        : "";
    })
    .join("");
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>نقل البطاقة</h3><div class="who"><div><b>${esc(c.n)}</b></div></div>
    <label>انقلها إلى داخل<select id="cm-p"><option value="">— بطاقة رئيسية في الكتالوج —</option>${opts}</select></label>
    <label id="cm-bl">الكتالوج (للبطاقة الرئيسية)<select id="cm-b">${bookOptions(c.b)}</select></label>
    <div class="row"><button class="pri" id="cm-ok">نقل</button><button id="cm-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  const sync = () => {
    d.querySelector("#cm-bl").hidden = !!d.querySelector("#cm-p").value;
  };
  d.querySelector("#cm-p").onchange = sync;
  sync();
  d.querySelector("#cm-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelector("#cm-ok").onclick = async () => {
    const v = d.querySelector("#cm-p").value;
    close();
    if (v) return setCatParent(c, M.catBy[+v]);
    c.b = +d.querySelector("#cm-b").value;
    return setCatParent(c, null);
  };
}
let dragCat = null;
function wireCatCards(root) {
  root.querySelectorAll(".card[data-c]").forEach((x) => {
    x.onclick = (e) => {
      if (document.body.classList.contains("sel-mode") && window.albToggleCard) {
        e.preventDefault();
        albToggleCard(x);
        return;
      }
      const hit = (sel) =>
        e.target.closest(sel) ||
        (document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : []).find(
          (el) => x.contains(el) && el.matches(sel),
        );
      const mv = hit("[data-cmove]");
      if (mv) {
        e.stopPropagation();
        window.moveCardsPick ? moveCardsPick([M.catBy[+x.dataset.c]]) : openCatMove(M.catBy[+x.dataset.c]);
        return;
      }
      const ce = hit("[data-cedit]");
      if (ce) {
        e.stopPropagation();
        openCatEdit(M.catBy[+x.dataset.c]);
        return;
      }
      const cm = hit("[data-cmenu]");
      if (cm && window.openCardMenu) {
        e.stopPropagation();
        openCardMenu(M.catBy[+x.dataset.c]);
        return;
      }
      const co = hit("[data-cord]");
      if (co && window.moveCardOrder) {
        e.stopPropagation();
        moveCardOrder(M.catBy[+x.dataset.c], +co.dataset.cord);
        return;
      }
      go("c" + x.dataset.c);
    };
    if (!editing) return;
    x.addEventListener("dragstart", (e) => {
      dragCat = M.catBy[+x.dataset.c];
      e.dataTransfer.effectAllowed = "move";
      try {
        e.dataTransfer.setData("text/plain", x.dataset.c);
      } catch (_) {}
      x.classList.add("dragging");
    });
    x.addEventListener("dragend", () => {
      dragCat = null;
      x.classList.remove("dragging");
      document.querySelectorAll(".dropok").forEach((z) => z.classList.remove("dropok"));
    });
    x.addEventListener("dragover", (e) => {
      const t = M.catBy[+x.dataset.c];
      if (!dragCat || t === dragCat || isInside(t, dragCat)) return;
      e.preventDefault();
      x.classList.add("dropok");
    });
    x.addEventListener("dragleave", () => x.classList.remove("dropok"));
    x.addEventListener("drop", (e) => {
      e.preventDefault();
      x.classList.remove("dropok");
      const t = M.catBy[+x.dataset.c];
      if (dragCat && t !== dragCat && !isInside(t, dragCat)) setCatParent(dragCat, t);
    });
  });
  root.querySelectorAll(".droproot").forEach((z) => {
    z.addEventListener("dragover", (e) => {
      if (dragCat && dragCat.parent != null) {
        e.preventDefault();
        z.classList.add("dropok");
      }
    });
    z.addEventListener("dragleave", () => z.classList.remove("dropok"));
    z.addEventListener("drop", (e) => {
      e.preventDefault();
      z.classList.remove("dropok");
      if (dragCat && dragCat.parent != null) setCatParent(dragCat, null);
    });
  });
}
function catIByRef(ref) {
  if (ref == null || ref === "") return null;
  if (String(ref).startsWith("x:")) {
    const x = M.cats.find((c) => c.key === ref);
    return x ? x.i : null;
  }
  const x = M.cats.find((c) => c.i === +ref);
  return x ? x.i : null;
}
function catOptions(sel, list) {
  list = list || M.cats;
  return M.books
    .map((b) => {
      const cs = list.filter((c) => c.b === b.i);
      return cs.length
        ? `<optgroup label="${esc(b.n)}">${cs.map((c) => `<option value="${esc(catRef(c))}" ${c.i === sel ? "selected" : ""}>${esc(c.n)}</option>`).join("")}</optgroup>`
        : "";
    })
    .join("");
}
function bookOptions(sel) {
  return M.books
    .map((b) => `<option value="${b.i}" ${b.i === sel ? "selected" : ""}>${esc(b.n)}</option>`)
    .join("");
}

function shrinkImage(file, max) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error("read"));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error("img"));
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(im.width * k);
        cv.height = Math.round(im.height * k);
        const cx = cv.getContext("2d");
        cx.fillStyle = "#fff";
        cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(im, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/jpeg", 0.84));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function groupOptions(selGi, ci) {
  const gs = M.groups.map((g, gi) => ({ g, gi })).filter(({ g }) => g.cat === ci);
  return gs
    .map(
      ({ g, gi }) =>
        `<option value="${gi}" ${gi === selGi ? "selected" : ""}>${esc(g.t)} (${esc(yl(g.year))})</option>`,
    )
    .join("");
}
function openStampEdit({ s, gi }) {
  const isNew = !s,
    custom = s ? s.custom : true,
    g = M.groups[s ? s.g : gi],
    ci = g.cat;
  const x = s && s.custom ? ED.stamps[s.eid] : null;
  let newImg = null,
    dropImg = false;
  const cur = s ? picFor(s) : null;
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${isNew ? "إضافة طابع" : custom ? "تعديل الطابع" : "صورة الطابع"}</h3>
    <div class="who"><span class="pv">${cur ? `<img src="${cur}" alt="">` : "<span>لا توجد صورة</span>"}</span><div>${isNew ? "سيُضاف إلى: " + esc(g.t) : `<b>${esc(s.v) || "—"}</b> <bdi dir="ltr">${esc(s.c)}</bdi><br>${esc(g.t)}`}</div></div>
    <label>${cur ? "تغيير الصورة" : "الصورة"}<input id="se-img" type="file" accept="image/*"></label>
    ${!isNew && !custom && s.img ? '<div class="row"><button id="se-noimg">إزالة الصورة المضافة والعودة إلى صورة الكتالوج</button></div>' : ""}
    ${
      custom
        ? `<label>الفئة أو الاسم<input id="se-v" maxlength="80" value="${esc(x ? x.v : "")}" placeholder="مثال: 5 قروش"></label>
    <label>الرقم في الكتالوج (اختياري)<input id="se-c" maxlength="40" dir="ltr" value="${esc(x ? x.c : "")}" placeholder="SG 123"></label>
    <label>الكمية (اختياري)<input id="se-q" maxlength="20" inputmode="numeric" value="${esc(x ? x.q : "")}"></label>
    <label>ملاحظة أو فرق (اختياري)<textarea id="se-f" rows="2" maxlength="400">${esc(x ? x.f || "" : "")}</textarea></label>
    <label>المجموعة<select id="se-g">${groupOptions(s ? s.g : gi, ci)}</select></label>`
        : ""
    }
    <div class="msg" id="se-msg"></div>
    <div class="row"><button class="pri" id="se-ok">${isNew ? "إضافة الطابع" : "حفظ"}</button>${!isNew && custom ? '<button class="dan" id="se-del">حذف الطابع</button>' : ""}<button id="se-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#se-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelector("#se-img").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    d.querySelector("#se-msg").textContent = "";
    try {
      newImg = await shrinkImage(f, 900);
      dropImg = false;
      d.querySelector(".pv").innerHTML = `<img src="${newImg}" alt="">`;
    } catch (err) {
      d.querySelector("#se-msg").textContent = "تعذّر قراءة الصورة. اختر ملف صورة (JPG أو PNG).";
    }
  };
  const nb = d.querySelector("#se-noimg");
  if (nb)
    nb.onclick = () => {
      dropImg = true;
      newImg = null;
      d.querySelector(".pv").innerHTML = "<span>ستعود صورة الكتالوج</span>";
    };
  const del = d.querySelector("#se-del");
  if (del)
    del.onclick = async () => {
      if (del.dataset.sure !== "1") {
        del.dataset.sure = "1";
        del.textContent = "اضغط مرة أخرى لتأكيد الحذف";
        return;
      }
      delete ED.stamps[s.eid];
      if (ED.moves[s.id] != null) {
        delete ED.moves[s.id];
        await saveDoc("moves", safeId(s.id), null);
      }
      await saveDoc("stamps", s.eid, null);
      applyEdits();
      close();
      route();
      toast("حُذف الطابع");
    };
  d.querySelector("#se-ok").onclick = async () => {
    try {
      if (custom) {
        const v = d.querySelector("#se-v").value.trim();
        if (!v && !newImg && !(x && x.img)) {
          d.querySelector("#se-msg").textContent = "أضف صورة أو اكتب فئة الطابع.";
          return;
        }
        const gref = M.groups[+d.querySelector("#se-g").value].id;
        const id = isNew ? newId() : s.eid;
        const prev = ED.stamps[id] || { o: Date.now() };
        ED.stamps[id] = Object.assign({}, prev, {
          v,
          c: d.querySelector("#se-c").value.trim(),
          q: d.querySelector("#se-q").value.trim(),
          f: d.querySelector("#se-f").value.trim(),
          g: gref,
          img: newImg || prev.img || "",
        });
        await saveDoc("stamps", id, ED.stamps[id]);
      } else {
        if (dropImg) {
          delete ED.imgs[s.id];
          await saveDoc("imgs", safeId(s.id), null);
        } else if (newImg) {
          ED.imgs[s.id] = newImg;
          await saveDoc("imgs", safeId(s.id), { sid: s.id, img: newImg });
        } else {
          close();
          return;
        }
      }
      applyEdits();
      close();
      route();
      toast(isNew ? "أُضيف الطابع" : "تم الحفظ");
    } catch (e) {}
  };
}
async function setGroupParent(gi, pgi) {
  const g = M.groups[gi];
  if (pgi == null) {
    delete ED.gparent[g.id];
    await saveDoc("gparent", safeId(g.id), null);
  } else {
    const to = M.groups[pgi].id;
    ED.gparent[g.id] = to;
    await saveDoc("gparent", safeId(g.id), { gid: g.id, to });
  }
  applyEdits();
  const y = scrollY;
  route();
  scrollTo(0, y);
  toast(pgi == null ? "صارت مجموعة رئيسية" : "نُقلت إلى داخل «" + M.groups[pgi].t + "»");
}
function groupPicker(title, who, exclude, onPick, extra) {
  const d = document.createElement("div");
  d.className = "dlg";
  const live = M.groups
    .map((g, i) => i)
    .filter((i) => !exclude(i) && M.stamps.some((s) => M.gpath(s.g).includes(i)) && M.catBy[M.groups[i].cat]);
  const label = (i) => {
    const g = M.groups[i],
      c = M.catBy[g.cat],
      b = M.bookBy[c.b];
    const path = M.gpath(i)
      .slice(0, -1)
      .map((x) => M.groups[x].t);
    return { top: b.n + " › " + c.n, name: (path.length ? path.join(" › ") + " › " : "") + g.t, y: g.year };
  };
  d.innerHTML = `<div class="box gpick" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${who}
    ${extra || ""}
    <input id="gpk-q" type="search" placeholder="ابحث باسم المجموعة أو القسم أو السنة…" autocomplete="off">
    <div class="gpk-list">${live
      .map((i) => {
        const L = label(i);
        return `<button data-pick="${i}" data-q="${esc(norm(L.top + " " + L.name + " " + L.y))}"><span class="t">${esc(L.name)}</span><span class="s">${esc(L.top)} · ${esc(L.y)}</span></button>`;
      })
      .join("")}</div>
    <div class="row"><button id="gpk-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  const q = d.querySelector("#gpk-q");
  q.focus();
  q.oninput = () => {
    const v = norm(q.value.trim());
    d.querySelectorAll("[data-pick]").forEach((b) => (b.hidden = !!v && !b.dataset.q.includes(v)));
  };
  d.querySelector("#gpk-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelectorAll("[data-pick]").forEach(
    (b) =>
      (b.onclick = async () => {
        close();
        try {
          await onPick(+b.dataset.pick);
        } catch (e) {}
      }),
  );
  d.querySelectorAll("[data-pick-root]").forEach(
    (b) =>
      (b.onclick = async () => {
        close();
        try {
          await onPick(null);
        } catch (e) {}
      }),
  );
}
function openGroupParent(gi) {
  const g = M.groups[gi];
  groupPicker(
    "ضع المجموعة داخل مجموعة أخرى",
    `<div class="who"><div><b>${esc(g.t)}</b><br>اختر أي مجموعة في الموقع، وستنتقل إليها مع طوابعها.</div></div>`,
    (i) => i === gi || M.gpath(i).includes(gi),
    (pgi) => setGroupParent(gi, pgi),
    g.parent != null
      ? '<div class="row"><button data-pick-root="1">إخراجها وجعلها مجموعة رئيسية</button></div>'
      : "",
  );
}
function openGroupBring(gi) {
  const g = M.groups[gi];
  groupPicker(
    "جلب مجموعة إلى هنا",
    `<div class="who"><div>ستوضع المجموعة التي تختارها داخل: <b>${esc(g.t)}</b></div></div>`,
    (i) => M.gpath(gi).includes(i) || M.groups[i].parent === gi,
    (cgi) => setGroupParent(cgi, gi),
  );
}
function openGroupEdit(g, c, pgi) {
  const isNew = !g,
    ci = g ? g.cat : c.i,
    x = g ? ED.groups[g.eid] : null;
  const gi = g ? M.groups.indexOf(g) : -1,
    n = g ? M.stamps.filter((s) => s.g === gi).length : 0;
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${isNew ? "إضافة مجموعة جديدة" : "تعديل المجموعة"}</h3>
    <div class="who"><div>القسم: ${esc(M.catBy[ci].n)}</div></div>
    <label>اسم المجموعة<input id="ge-t" maxlength="120" value="${esc(x ? x.t : "")}" placeholder="مثال: الإصدار الأول"></label>
    <label>السنة<input id="ge-y" maxlength="30" value="${esc(x ? x.year : "")}" placeholder="مثال: 1925 أو 1925–1926"></label>
    <div class="msg" id="ge-msg"></div>
    <div class="row"><button class="pri" id="ge-ok">${isNew ? "إضافة المجموعة" : "حفظ"}</button>${!isNew ? '<button class="dan" id="ge-del">حذف المجموعة</button>' : ""}<button id="ge-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#ge-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelector("#ge-ok").onclick = async () => {
    const t = d.querySelector("#ge-t").value.trim(),
      y = d.querySelector("#ge-y").value.trim() || "بدون تاريخ";
    if (!t) {
      d.querySelector("#ge-msg").textContent = "اكتب اسم المجموعة.";
      return;
    }
    try {
      if (isNew) {
        const ref = await addGroup(t, catRef(M.catBy[ci]), y);
        if (pgi != null) {
          ED.gparent[ref] = M.groups[pgi].id;
          await saveDoc("gparent", safeId(ref), { gid: ref, to: M.groups[pgi].id });
          applyEdits();
        }
        close();
        route();
        toast("أُضيفت المجموعة، اضغط «＋ طابع» عليها لإضافة الطوابع");
      } else {
        ED.groups[g.eid] = Object.assign({}, x, { t, year: y });
        await saveDoc("groups", g.eid, ED.groups[g.eid]);
        applyEdits();
        close();
        route();
        toast("تم الحفظ");
      }
    } catch (e) {}
  };
  const del = d.querySelector("#ge-del");
  if (del)
    del.onclick = async () => {
      if (n && del.dataset.sure !== "1") {
        del.dataset.sure = "1";
        d.querySelector("#ge-msg").textContent =
          "في هذه المجموعة " +
          n +
          " طابع. الطوابع المضافة ستُحذف معها، والطوابع الأصلية ستعود إلى مجموعاتها الأصلية. اضغط الحذف مرة أخرى للتأكيد.";
        return;
      }
      for (const s of M.stamps.filter((s) => s.g === gi)) {
        if (s.custom) {
          delete ED.stamps[s.eid];
          await saveDoc("stamps", s.eid, null);
        } else if (ED.moves[s.id] != null) {
          delete ED.moves[s.id];
          await saveDoc("moves", safeId(s.id), null);
        }
      }
      delete ED.groups[g.eid];
      await saveDoc("groups", g.eid, null);
      applyEdits();
      close();
      route();
      toast("حُذفت المجموعة");
    };
}
async function moveInGroup(st, d, list) {
  const g = M.groups[st.g];
  const mates = list.filter((x) => x.g === st.g);
  const ids = mates.map((x) => x.id);
  const all = M.stamps
    .filter((x) => x.g === st.g)
    .sort((a, b) => a.ord - b.ord || a.k - b.k)
    .map((x) => x.id);
  const i = all.indexOf(st.id),
    j = i + d;
  if (j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  ED.order[g.id] = all;
  try {
    await saveDoc("order", safeId(g.id), { gid: g.id, ids: all });
    applyEdits();
    const y = scrollY;
    route();
    scrollTo(0, y);
  } catch (e) {}
}
function applyStaticTexts() {
  const a = $(".nm"),
    b = $(".sb");
  if (a) a.textContent = T("site:n", "الطوابع السورية");
  if (b) b.textContent = T("site:s", "كتالوج مصوّر لطوابع سوريا ولبنان");
}
function openTextEdit(el) {
  const k = el.dataset.tx;
  let cur = el.dataset.txv != null ? el.dataset.txv : ED.texts[k] != null ? ED.texts[k] : el.innerText.trim();
  if (/^＋/.test(cur)) cur = "";
  if (k.endsWith(":e")) cur = cur.replace(/^الخطأ:\s*/, "");
  const multi = cur.length > 60 || /:(d|f|n|p)$/.test(k) || k === "hero:p";
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>تعديل النص</h3>
    <label>النص${k.endsWith(":f") ? " (كل سطر فرق مستقل)" : ""}${multi ? `<textarea id="tx-v" rows="${k.endsWith(":f") ? 6 : 4}"></textarea>` : '<input id="tx-v">'}</label>
    <div class="row"><button class="pri" id="tx-ok">حفظ</button>${ED.texts[k] != null ? '<button id="tx-reset">استعادة النص الأصلي</button>' : ""}<button id="tx-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const inp = d.querySelector("#tx-v");
  inp.value = cur;
  inp.focus();
  const close = () => d.remove();
  d.querySelector("#tx-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  const done = async (v) => {
    if (v == null) delete ED.texts[k];
    else ED.texts[k] = v;
    try {
      await saveDoc("texts", safeId(k), v == null ? null : { k, v });
    } catch (e) {
      return;
    }
    applyEdits();
    applyStaticTexts();
    close();
    if (!$("#lb").hidden) showLB();
    else {
      const y = scrollY;
      route();
      scrollTo(0, y);
    }
    toast(v == null ? "استُعيد النص الأصلي" : "تم الحفظ");
  };
  d.querySelector("#tx-ok").onclick = () => done(inp.value.trim());
  const rs = d.querySelector("#tx-reset");
  if (rs) rs.onclick = () => done(null);
  if (!multi)
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") done(inp.value.trim());
    });
}
document.addEventListener(
  "click",
  (e) => {
    if (document.body.classList.contains("sel-mode")) return;
    if (!document.body.classList.contains("tx-on") && !(editing && e.target.closest("#lb-side"))) return;
    if (e.target.closest(".dlg")) return;
    const el =
      e.target.closest("[data-tx]") ||
      (document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : []).find(
        (x) => x.matches && x.matches("[data-tx]"),
      );
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    openTextEdit(el);
  },
  true,
);
$("#etx").onclick = (e) => {
  e.stopPropagation();
  const on = !document.body.classList.contains("tx-on");
  document.body.classList.toggle("tx-on", on);
  $("#etx").setAttribute("aria-pressed", String(on));
  toast(on ? "اضغط على أي نص لتعديله" : "انتهى تعديل النصوص");
};
function openMove(arg) {
  const list = Array.isArray(arg) ? arg : [arg],
    s = list[0],
    many = list.length > 1;
  const g = M.groups[s.g],
    src = picFor(s);
  const cats = M.cats,
    anyMoved = list.some((x) => x.moved);
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="mvh"><h3 id="mvh">${many ? "نقل " + list.length + " طوابع" : "نقل الطابع"}</h3>
    <div class="who">${
      many
        ? `<div>${list
            .slice(0, 8)
            .map((x) => `<span>${esc(x.v) || "—"} <bdi dir="ltr">(${esc(x.c)})</bdi></span>`)
            .join("، ")}${list.length > 8 ? ` و${list.length - 8} طوابع أخرى` : ""}</div>`
        : `${src ? `<img src="${src}" alt="">` : ""}<div><b>${esc(s.v) || "—"}</b> · <bdi dir="ltr">${esc(s.c)}</bdi><br>الموضع الحالي: ${esc(g.t)}</div>`
    }</div>
    <label>القسم<select id="mv-cat">${catOptions(s.cat)}<option value="__new">＋ قسم جديد…</option></select></label>
    <div id="mv-newcat" hidden><label>الكتالوج<select id="mv-cb">${bookOptions(M.catBy[s.cat] ? M.catBy[s.cat].b : DEFB)}</select></label><label>اسم القسم الجديد<input id="mv-cn" maxlength="80"></label><label>وصف قصير (اختياري)<input id="mv-cd" maxlength="160"></label></div>
    <label>المجموعة<select id="mv-grp"></select></label>
    <div id="mv-newgrp" hidden><label>عنوان المجموعة الجديدة<input id="mv-gt" maxlength="120"></label><label>السنة<input id="mv-gy" maxlength="30" placeholder="مثل: 1955 أو 1920–1925 أو بدون تاريخ"></label></div>
    <div class="msg" id="mv-msg"></div>
    <div class="row"><button class="pri" id="mv-ok">${many ? "نقل" : "حفظ"}</button>${anyMoved ? `<button class="dan" id="mv-back">${many ? "إعادة المنقول منها إلى مكانه الأصلي" : "إعادته إلى مكانه الأصلي"}</button>` : ""}<button id="mv-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const fillGroups = () => {
    const v = $("#mv-cat").value;
    $("#mv-newcat").hidden = v !== "__new";
    const c = cats.find((c) => catRef(c) === v);
    const gs = c ? M.groups.map((g, i) => ({ g, i })).filter((x) => x.g.cat === c.i) : [];
    gs.sort((a, b) => yearKey(a.g.year) - yearKey(b.g.year));
    $("#mv-grp").innerHTML =
      gs
        .map(
          (x) =>
            `<option value="${esc(x.g.id)}" ${x.i === s.g ? "selected" : ""}>${esc(x.g.year)} · ${esc(x.g.t)}</option>`,
        )
        .join("") + '<option value="__new">＋ مجموعة جديدة…</option>';
    if (!gs.length) $("#mv-grp").value = "__new";
    $("#mv-newgrp").hidden = $("#mv-grp").value !== "__new";
  };
  $("#mv-cat").onchange = fillGroups;
  $("#mv-grp").onchange = () => {
    $("#mv-newgrp").hidden = $("#mv-grp").value !== "__new";
  };
  fillGroups();
  const close = () => d.remove();
  $("#mv-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  if ($("#mv-back"))
    $("#mv-back").onclick = async () => {
      try {
        await moveStamps(
          list.filter((x) => x.moved),
          null,
        );
        close();
      } catch (e) {}
    };
  $("#mv-ok").onclick = async () => {
    try {
      let cv = $("#mv-cat").value,
        gv = $("#mv-grp").value;
      if (cv === "__new") {
        const n = $("#mv-cn").value.trim();
        if (!n) {
          $("#mv-msg").textContent = "اكتب اسم القسم الجديد.";
          return;
        }
        cv = await addCat(n, $("#mv-cd").value.trim(), +$("#mv-cb").value);
      }
      if (gv === "__new" || $("#mv-cat").value === "__new") {
        const t = $("#mv-gt").value.trim();
        if (!t) {
          $("#mv-newgrp").hidden = false;
          $("#mv-msg").textContent = "اكتب عنوان المجموعة الجديدة.";
          return;
        }
        gv = await addGroup(t, cv, $("#mv-gy").value.trim() || "بدون تاريخ");
      }
      await moveStamps(list, gv);
      close();
    } catch (e) {}
  };
}
const selG = new Set(),
  selS = new Set();
function updSelBar() {
  let bar = $("#selbar");
  const n = [...selG].filter((id) => M.gIndex[id] != null).length;
  const sts = M.stamps.filter((s) => selS.has(s.id)),
    m = sts.length;
  const cs = window.selC ? [...selC].map((i) => M.catBy[i]).filter(Boolean) : [],
    cn = cs.length;
  if (!editing || (!n && !m && !cn)) {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "selbar";
    bar.className = "selbar";
    document.body.appendChild(bar);
  }
  const parts = [];
  if (cn)
    parts.push(cn === 1 ? "بطاقة واحدة" : `<span class="num">${cn}</span> ${cn <= 10 ? "بطاقات" : "بطاقة"}`);
  if (m) parts.push(m === 1 ? "طابع واحد" : `<span class="num">${m}</span> ${m <= 10 ? "طوابع" : "طابعاً"}`);
  if (n)
    parts.push(n === 1 ? "مجموعة واحدة" : `<span class="num">${n}</span> ${n <= 10 ? "مجموعات" : "مجموعة"}`);
  bar.innerHTML = `<span>تم تحديد ${parts.join(" و")}</span>${cn ? '<button class="go" id="sb-cd">نقل البطاقات…</button><button class="go" id="sb-cw">جمعها في بطاقة جديدة…</button>' : ""}${m ? '<button class="go" id="sb-st">نقل الطوابع…</button><button class="del" id="sb-del">حذف الطوابع</button>' : ""}${m === 2 && window.mergeStampsPick ? '<button class="go" id="sb-mg">دمج الطابعين</button>' : ""}${n ? '<button class="go" id="sb-go">نقل المجموعات…</button>' : ""}<button class="clr" id="sb-clr">إلغاء التحديد</button>`;
  if (n)
    $("#sb-go").onclick = () =>
      (window.moveGroupsPick || openGroupMove)([...selG].map((id) => M.gIndex[id]).filter((x) => x != null));
  if (cn) {
    $("#sb-cd").onclick = () => moveCardsPick(cs);
    $("#sb-cw").onclick = () => wrapCards(cs);
  }
  if (m)
    $("#sb-st").onclick = () => (window.moveStampsPick || openMove)(M.stamps.filter((s) => selS.has(s.id)));
  const _hid = async (id, on) => {
    if (on) ED.hide[id] = Date.now();
    else delete ED.hide[id];
    await saveDoc("hide", safeId(id), on ? { id, at: ED.hide[id] } : null);
  };
  if (m === 2 && $("#sb-mg"))
    $("#sb-mg").onclick = () => {
      const L = M.stamps.filter((s) => selS.has(s.id));
      if (L.length === 2) window.mergeStampsPick(L[0], L[1]);
    };
  if (m)
    $("#sb-del").onclick = async () => {
      const L = M.stamps.filter((s) => selS.has(s.id)),
        cu = L.filter((s) => s.custom).length;
      if (
        !window.confirm(
          `حذف ${L.length === 1 ? "الطابع المحدد" : L.length + " طوابع محددة"}؟` +
            (cu ? `\nمنها ${cu} مضاف من المحرر وهذا يُحذف نهائياً.` : ""),
        )
      )
        return;
      const hid = [];
      try {
        for (const s of L) {
          if (s.custom) {
            delete ED.stamps[s.eid];
            await saveDoc("stamps", s.eid, null);
          } else {
            await _hid(s.id, true);
            hid.push(s.id);
          }
        }
      } catch (e) {
        toast("تعذّر حذف بعض الطوابع، حاول مرة أخرى");
      }
      selS.clear();
      applyEdits();
      updSelBar();
      (() => {
        const y = scrollY;
        route();
        scrollTo(0, y);
      })();
      const msg = L.length === 1 ? "حُذف الطابع" : "حُذفت " + L.length + " طوابع";
      if (hid.length && window.toastUndo)
        window.toastUndo(msg, async () => {
          for (const id of hid) await _hid(id, false);
          applyEdits();
          (() => {
            const y = scrollY;
            route();
            scrollTo(0, y);
          })();
        });
      else toast(msg);
    };
  $("#sb-clr").onclick = () => {
    if (window.setSelMode) return setSelMode(false);
    selG.clear();
    selS.clear();
    updSelBar();
    route();
  };
}
async function moveGroupRaw(gi, ref) {
  const g = M.groups[gi];
  if (g.custom) {
    ED.groups[g.eid].cat = ref == null ? ED.groups[g.eid].cat : ref;
    await saveDoc("groups", g.eid, ED.groups[g.eid]);
  } else if (ref == null || ref === String(g.cat0)) {
    if (ED.gmoves[g.id] != null) {
      delete ED.gmoves[g.id];
      await saveDoc("gmoves", safeId(g.id), null);
    }
  } else {
    ED.gmoves[g.id] = ref;
    await saveDoc("gmoves", safeId(g.id), { gid: g.id, to: ref });
  }
}
async function moveGroups(gis, ref) {
  for (const gi of gis) await moveGroupRaw(gi, ref);
  selG.clear();
  applyEdits();
  route();
  updSelBar();
  toast(gis.length > 1 ? "نُقلت المجموعات" : "نُقلت المجموعة");
}
function openGroupMove(gis) {
  if (!gis.length) return;
  const gs = gis.map((i) => M.groups[i]),
    n = M.stamps.filter((s) => gis.includes(s.g)).length;
  const curCat = gs[0].cat,
    anyMoved = gs.some((g) => g.movedCat);
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${gs.length > 1 ? "نقل " + gs.length + " مجموعات إلى قسم آخر" : "نقل المجموعة إلى قسم آخر"}</h3>
    <div class="who"><div>${gs
      .slice(0, 6)
      .map((g) => `<div><b>${esc(g.t)}</b> · ${esc(g.year)}</div>`)
      .join(
        "",
      )}${gs.length > 6 ? `<div>و${gs.length - 6} مجموعات أخرى</div>` : ""}<div class="num">${n} طابع</div></div></div>
    <label>القسم الجديد<select id="gm-cat">${catOptions(curCat)}<option value="__new">＋ قسم جديد…</option></select></label>
    <div id="gm-new" hidden><label>الكتالوج<select id="gm-cb">${bookOptions(M.catBy[curCat] ? M.catBy[curCat].b : DEFB)}</select></label><label>اسم القسم الجديد<input id="gm-cn" maxlength="80"></label><label>وصف قصير (اختياري)<input id="gm-cd" maxlength="160"></label></div>
    <div class="msg" id="gm-msg"></div>
    <div class="row"><button class="pri" id="gm-ok">نقل</button>${anyMoved ? `<button class="dan" id="gm-back">إعادة ${gs.length > 1 ? "المنقول منها" : "المجموعة"} إلى قسمها الأصلي</button>` : ""}<button id="gm-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  $("#gm-cat").onchange = () => {
    $("#gm-new").hidden = $("#gm-cat").value !== "__new";
  };
  $("#gm-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  if ($("#gm-back"))
    $("#gm-back").onclick = async () => {
      try {
        await moveGroups(
          gis.filter((i) => M.groups[i].movedCat),
          null,
        );
        close();
      } catch (e) {}
    };
  $("#gm-ok").onclick = async () => {
    try {
      let v = $("#gm-cat").value;
      if (v === "__new") {
        const nm = $("#gm-cn").value.trim();
        if (!nm) {
          $("#gm-msg").textContent = "اكتب اسم القسم الجديد.";
          return;
        }
        v = await addCat(nm, $("#gm-cd").value.trim(), +$("#gm-cb").value);
      }
      await moveGroups(gis, v);
      close();
    } catch (e) {}
  };
}
function openCatEdit(c, bi, pi) {
  const d = document.createElement("div");
  d.className = "dlg";
  const curB = c ? c.b : Number.isInteger(bi) ? bi : DEFB;
  const desc = new Set();
  if (c) {
    const walk = (x) => {
      desc.add(x.i);
      (x.kids || []).forEach(walk);
    };
    walk(c);
  }
  const pCur = c ? c.parent : (pi ?? null);
  const popts = M.books
    .map((bk) => {
      const cs = M.cats.filter((x) => x.b === bk.i && !desc.has(x.i));
      return cs.length
        ? `<optgroup label="${esc(bk.n)}">${cs.map((x) => `<option value="${esc(catRef(x))}" ${x.i === pCur ? "selected" : ""}>${esc(x.n)}</option>`).join("")}</optgroup>`
        : "";
    })
    .join("");
  const isNew = !c,
    others = c ? M.cats.filter((x) => x.i !== c.i) : [];
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${isNew ? "إضافة قسم جديد" : "تعديل القسم"}</h3>
    <label>اسم القسم<input id="ce-n" maxlength="80" value="${esc(c ? c.n : "")}"></label>
    <label>وصف قصير (اختياري)<input id="ce-d" maxlength="160" value="${esc(c ? c.d : "")}"></label>
    <label>الكتالوج<select id="ce-b">${bookOptions(curB)}</select></label>
    <label>داخل بطاقة<select id="ce-p"><option value="">— بطاقة رئيسية في الكتالوج —</option>${popts}</select></label>
    <div id="ce-delbox" hidden>${c && c.cnt > 0 ? `<label>في هذا القسم <span class="num">${c.cnt}</span> طابع، انقلها إلى قسم:<select id="ce-to">${catOptions(-1, others)}</select></label>` : '<p style="margin:0">سيُحذف هذا القسم.</p>'}
      <div class="row" style="margin-top:8px"><button class="dan" id="ce-delok">تأكيد الحذف</button><button id="ce-delno">تراجع</button></div></div>
    <div class="msg" id="ce-msg"></div>
    <div class="row" id="ce-main"><button class="pri" id="ce-ok">حفظ</button>${!isNew ? '<button class="dan" id="ce-del">حذف القسم</button>' : ""}${c && c.renamed ? '<button id="ce-reset">استعادة الاسم الأصلي</button>' : ""}<button id="ce-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  $("#ce-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  $("#ce-ok").onclick = async () => {
    const n = $("#ce-n").value.trim(),
      dd = $("#ce-d").value.trim(),
      pv = $("#ce-p").value;
    let nb = +$("#ce-b").value;
    if (!n) {
      $("#ce-msg").textContent = "اكتب اسم القسم.";
      return;
    }
    if (pv) {
      const pc = M.catBy[catIByRef(pv)];
      if (pc) nb = pc.b;
    }
    try {
      if (isNew) {
        await addCat(n, dd, nb, pv || undefined);
        close();
        route();
        toast("أُضيف القسم، انقل إليه الطوابع بزر ⇄");
      } else if (c.custom) {
        ED.cats[c.eid] = Object.assign({}, ED.cats[c.eid], { n, d: dd, b: nb, parent: pv || "" });
        await saveDoc("cats", c.eid, ED.cats[c.eid]);
        applyEdits();
        close();
        route();
        toast("تم الحفظ");
      } else {
        const base = M.baseCats.find((x) => x.i === c.i);
        const mm = Object.assign({}, ED.catmeta[c.i], { n, d: dd });
        if (base && nb !== base.b) mm.b = nb;
        else delete mm.b;
        if (pv) mm.parent = pv;
        else delete mm.parent;
        ED.catmeta[c.i] = mm;
        await saveDoc("catmeta", String(c.i), mm);
        applyEdits();
        close();
        route();
        toast("تم الحفظ");
      }
    } catch (e) {}
  };
  if ($("#ce-reset"))
    $("#ce-reset").onclick = async () => {
      try {
        const mm = Object.assign({}, ED.catmeta[c.i]);
        delete mm.n;
        delete mm.d;
        if (Object.keys(mm).length) {
          ED.catmeta[c.i] = mm;
          await saveDoc("catmeta", String(c.i), mm);
        } else {
          delete ED.catmeta[c.i];
          await saveDoc("catmeta", String(c.i), null);
        }
        applyEdits();
        close();
        route();
        toast("استُعيد الاسم الأصلي");
      } catch (e) {}
    };
  if ($("#ce-del"))
    $("#ce-del").onclick = () => {
      $("#ce-delbox").hidden = false;
      $("#ce-main").hidden = true;
      if (c.cnt > 0 && !others.length) {
        $("#ce-msg").textContent = "لا يوجد قسم آخر لنقل الطوابع إليه.";
      }
    };
  if ($("#ce-delno"))
    $("#ce-delno").onclick = () => {
      $("#ce-delbox").hidden = true;
      $("#ce-main").hidden = false;
    };
  if ($("#ce-delok"))
    $("#ce-delok").onclick = async () => {
      try {
        if (c.cnt > 0) {
          const to = $("#ce-to").value;
          const gis = M.groups.map((g, i) => i).filter((i) => M.groups[i].cat === c.i);
          for (const gi of gis) await moveGroupRaw(gi, to);
        }
        for (const [gid, r] of Object.entries(ED.gmoves))
          if (r === (c.custom ? c.key : String(c.i))) {
            delete ED.gmoves[gid];
            await saveDoc("gmoves", safeId(gid), null);
          }
        if (c.custom) {
          for (const [gid, g] of Object.entries(ED.groups))
            if (g.cat === c.key && !M.stamps.some((s) => M.groups[s.g].id === "x:" + gid)) {
              delete ED.groups[gid];
              await saveDoc("groups", gid, null);
            }
          delete ED.cats[c.eid];
          await saveDoc("cats", c.eid, null);
        } else {
          ED.catmeta[c.i] = Object.assign({}, ED.catmeta[c.i], { del: true });
          await saveDoc("catmeta", String(c.i), ED.catmeta[c.i]);
        }
        applyEdits();
        close();
        go("b" + c.b);
        toast("حُذف القسم");
      } catch (e) {}
    };
}
$("#eexport").onclick = async () => {
  const text = "window.__EDITS=" + JSON.stringify(ED).replace(/</g, "\\u003c") + ";\n";
  let dl = null;
  if (window.claude && window.claude.use) {
    try {
      dl = await window.claude.use("downloads");
    } catch (e) {}
  }
  if (dl) {
    try {
      await dl.save({ filename: "edits.js", data: text });
      toast("حُفظ الملف edits.js");
    } catch (e) {
      toast("لم يُحفظ الملف");
    }
    return;
  }
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    a.download = "edits.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("حُفظ الملف edits.js، ضعه داخل مجلد data");
  } catch (e) {
    toast("تعذّر حفظ الملف");
  }
};
const loadMeta = () =>
  loadScript(DD() + "edits.js")
    .catch(() => {})
    .then(() => loadScript(DD() + "meta.js?v=31"))
    .then(() => {
      if (!window.__META) throw 0;
      return window.__META;
    });
loadMeta()
  .catch(() => {
    window.__DDIR = DD() === "data/" ? "Data/" : "data/";
    return loadMeta();
  })
  .catch(() => getJSON(DD() + "meta.json"))
  .then(boot)
  .catch((e) => {
    $("#app").innerHTML =
      '<p class="empty">تعذّر تحميل الكتالوج، يُرجى تحديث الصفحة.<br><small>' +
      esc((e && e.message) || e) +
      "</small></p>";
  });

$("#home-link").addEventListener("click", (e) => {
  e.preventDefault();
  $("#q").value = "";
  go("");
});
document.querySelectorAll(".nav [data-go]").forEach(
  (b) =>
    (b.onclick = () => {
      $("#q").value = "";
      go(b.dataset.go);
    }),
);
function go(h) {
  if (location.hash.slice(1) === h) route();
  else location.hash = h;
}

let view = null;
function mbarSync() {
  const h = location.hash.slice(1);
  document
    .querySelectorAll(".mbar [data-mb]")
    .forEach((b) =>
      b.setAttribute(
        "aria-current",
        String(
          b.dataset.mb === "home"
            ? !h
            : b.dataset.mb === "cats"
              ? h === "sections" || /^[bkc]/.test(h)
              : b.dataset.mb === "album"
                ? h === "album"
                : b.dataset.mb === "market"
                  ? h === "market"
                  : ["history", "about", "sources"].includes(h),
        ),
      ),
    );
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".mbar [data-mb]");
  if (!b) return;
  const k = b.dataset.mb;
  if (k === "home") go("");
  else if (k === "cats") {
    go("sections");
  } else if (k === "album") {
    const a = $("#albbtn");
    a && a.click();
  } else if (k === "market") {
    go("market");
  } else if (k === "more") {
    openMoreSheet();
    return;
  } else {
    scrollTo({ top: 0 });
    const q = $("#q");
    if (q && getComputedStyle(q.closest(".tsearch")).display !== "none" && q.offsetParent) {
      q.focus();
    } else {
      const h = $("#hq");
      if (h) h.focus();
      else if (q) q.focus();
    }
  }
});
function route() {
  const r = route0();
  try {
    mbarSync();
  } catch (e) {}
  try {
    window.albAfter && albAfter();
  } catch (e) {
    console.error(e);
  }
  try {
    const qi = $("#q"),
      bi = view && view.kind === "search" ? searchScope : curBook(),
      b = bi != null && M ? M.bookBy[bi] : null;
    qi.placeholder = b
      ? "ابحث في «" + b.n + "»: الاسم أو القيمة أو السنة"
      : "ابحث بالفئة أو الرقم أو المجموعة";
  } catch (e) {}
  return r;
}
function route0() {
  if (!$("#lb").hidden) closeLB();
  let h = decodeURIComponent(location.hash.slice(1));
  const q = $("#q").value.trim();
  let m;
  if (h === "edit") {
    try {
      localStorage.setItem(EDKEY + "-on", "1");
    } catch (e) {}
    if (!editAllowed) {
      editAllowed = true;
      $("#editbtn").hidden = false;
      setTopH();
    }
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {}
    h = "";
    if (window.albGateEdit) albGateEdit();
  }
  document.body.classList.toggle("home", !h || h === "sections" || h === "info");
  document
    .querySelectorAll(".nav [data-go]")
    .forEach((b) =>
      b.setAttribute(
        "aria-current",
        String(
          b.dataset.go ===
            (["sections", "info", "market", "history", "about", "sources"].includes(h) ? h : h ? "x" : ""),
        ),
      ),
    );
  if ((m = h.match(/^b(\d+)$/))) return showBook(+m[1]);
  if ((m = h.match(/^k-(\w+)$/))) return showKind(m[1]);
  if (h === "search" && q) return showSearch(q);
  if (h === "album" && window.showAlbum) return showAlbum();
  if (h === "market" && window.showMarket) return showMarket();
  if (h === "history") return showHistory();
  if (h === "about") return showAbout();
  if (h === "sources") return showSources();
  if (h === "admin" && window.showAdminPg) return showAdminPg();
  if ((m = h.match(/^c(\d+)(?:-y(\d+|all))?$/))) return showCat(+m[1], m[2]);
  if ((m = h.match(/^s-(.+)$/))) return openStampById(m[1]);
  showHome(h);
}

function bookCard(b, k, nk) {
  if (!b.cnt && !editing)
    return `<div class="card book soon"><span class="im"><span class="nocov">لم تُضف طوابع هذه الفترة بعد</span></span><span class="bd"><span class="t"${tx("b:" + b.key + ":n")}>${esc(b.n)}</span><span class="d"${tx("b:" + b.key + ":d")}>${esc(b.d)}</span><span class="mt"><span class="c">قريباً</span><span></span></span></span></div>`;
  return `<button class="card book" data-b="${b.i}">${editing && b.custom ? '<span class="cdel" data-delb="1" role="button" title="حذف الكتالوج">حذف</span>' : ""}${editing ? `<span class="bmove"><span role="button" data-bmv="-1" title="تقديم" aria-label="تقديم الكتالوج" ${k === 0 ? 'aria-disabled="true"' : ""}>→</span><span class="bpos num">${k + 1}</span><span role="button" data-bmv="1" title="تأخير" aria-label="تأخير الكتالوج" ${k === nk - 1 ? 'aria-disabled="true"' : ""}>←</span></span>` : ""}<span class="im"><span class="fan">${b.covers.map((k) => `<span data-ck="${k}"></span>`).join("")}</span></span>
    <span class="bd"><span class="t"${tx("b:" + b.key + ":n")}>${esc(b.n)}</span><span class="d"${tx("b:" + b.key + ":d")}>${esc(b.d)}</span>
    <span class="mt"><span class="c num">${b.cnt.toLocaleString("en")} طابع · ${b.cats.length} ${b.cats.length > 2 && b.cats.length < 11 ? "أقسام" : b.cats.length > 10 ? "قسماً" : "قسم"}</span><span class="num">${b.y0 ? `<bdi dir="ltr">${b.y0 === b.y1 ? b.y0 : b.y0 + "–" + b.y1}</bdi>` : ""}</span></span></span></button>`;
}
function catCard(c) {
  return `<button class="card" data-c="${c.i}"${editing ? ' draggable="true"' : ""}>${editing ? `<span class="cbar"><span class="cmenu" data-cmenu="${c.i}" role="button" title="خيارات البطاقة">⋯ خيارات</span><span class="cord" data-cord="-1" role="button" title="تقديم البطاقة" aria-label="تقديم البطاقة">→</span><span class="cord" data-cord="1" role="button" title="تأخير البطاقة" aria-label="تأخير البطاقة">←</span></span>` : ""}${c.no ? `<span class="secno num">${c.no}</span>` : ""}<span class="im" ${!c.cover && c.coverK != null ? `data-ck="${c.coverK}"` : ""}>${c.cover ? `<img src="${c.cover}" alt="" loading="lazy">` : c.coverK == null ? '<span class="nocov">لا توجد صور بعد</span>' : ""}</span>
    <span class="bd">${c.shared ? '<span class="shb">مشترك مع لبنان</span>' : ""}<span class="t"${tx(c.tk + ":n")}>${!editing && /^إصدارات عام \d{4}$/.test(c.n) ? `<span class="yl">إصدارات عام</span><span class="yr num">${c.n.slice(-4)}</span>` : esc(c.n)}</span><span class="d"${tx(c.tk + ":d")}>${esc(c.d)}</span>
    ${cardProg(c)}<span class="mt"><span class="c num">${(c.tot ?? c.cnt).toLocaleString("en")} طابع${c.kids && c.kids.length ? ` · ${c.kids.length} ${c.kids.length > 2 && c.kids.length < 11 ? "بطاقات" : "بطاقة"}` : ""}</span><span class="num">${c.y0 ? `<bdi dir="ltr">${c.y0 === c.y1 ? c.y0 : c.y0 + "–" + c.y1}</bdi>` : "بدون تاريخ"}</span></span></span></button>`;
}
function fillCovers(root) {
  root.querySelectorAll("[data-ck]").forEach((el) => {
    const st = M.stamps[+el.dataset.ck];
    if (!st) return;
    if (st.img) {
      el.innerHTML = `<img src="${st.img}" alt="">`;
      return;
    }
    const put = (u) => {
        if (u) el.innerHTML = `<img src="${u}" alt="">`;
      },
      q = (n) => packs[n] && packs[n][st.id];
    loadPack(CTRY === "lb" ? "qtl" : "qt").then(() => {
      const h = q(CTRY === "lb" ? "qtl" : "qt") || q("qt") || q("qtl");
      if (h) return put(h);
      return loadPack("qb").then(() => {
        if (q("qb")) return put(q("qb"));
        return loadPack("t" + st.t).then(() => put(thumbFor(st)));
      });
    });
  });
}
async function moveBook(bi, d) {
  const order = M.books.map((b) => b.i),
    kd = (b) => b.kind || "fiscal",
    me = M.bookBy[bi];
  const same = M.books.filter((b) => kd(b) === kd(me)).map((b) => b.i),
    a = same.indexOf(bi),
    t = same[a + d];
  if (a < 0 || t == null) return;
  const k = order.indexOf(bi),
    j = order.indexOf(t);
  [order[k], order[j]] = [order[j], order[k]];
  try {
    ED.catmeta.books = { order };
    await saveDoc("catmeta", "books", ED.catmeta.books);
    applyEdits();
    const y = scrollY;
    route();
    scrollTo(0, y);
    const el = document.querySelector(`[data-b="${bi}"]`);
    if (el) el.focus({ preventScroll: true });
  } catch (e) {}
}
function showBook(bi) {
  const b = M.bookBy[bi];
  if (!b) return showHome();
  if (!bookIn(b)) setCtry(b.country || "sy");
  view = { kind: "book", bi };
  $("#app").innerHTML = `<div class="wrap">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span>${kindBooks(kindOf(b)).length > 1 ? `<button data-h="k-${kindOf(b)}">${esc(KIND[kindOf(b)].n)}</button><span>/</span>` : ""}<span>${esc(b.n)}</span></div>
    <div class="phead"><div><h1${tx("b:" + b.key + ":n")}>${esc(b.n)}</h1><p${tx("b:" + b.key + ":d")}>${esc(b.d) || (editing ? "＋ وصف" : "")}</p></div>
      <div class="facts"><div><b class="num">${b.cnt.toLocaleString("en")}</b>طابع</div><div><b class="num">${b.cats.length}</b>قسم</div>${b.y0 ? `<div><b class="num"><bdi dir="ltr">${b.y0 === b.y1 ? b.y0 : b.y0 + "–" + b.y1}</bdi></b>الفترة</div>` : ""}</div></div>
    ${!b.cats.length && !editing ? '<p class="empty">لم تُضف طوابع إلى هذا القسم بعد. فعّل وضع التحرير لإضافة الأقسام والطوابع.</p>' : ""}
    ${b.ref ? `<p class="shnote">هذه الطوابع استُعملت في سوريا ولبنان معاً، وتظهر في الكتالوجين.</p>` : ""}${editing && !b.ref ? `<div class="bookreset"><button type="button" id="bk-reset">↺ إعادة ترتيب هذا الكتالوج إلى أصله</button></div>` : ""}
    <div class="bookbar" ${kindBooks(kindOf(b)).length < 2 ? "hidden" : ""}>${kindBooks(kindOf(b))
      .filter((x) => x.cnt)
      .map((x) => `<button data-h="b${x.i}" aria-current="${x.i === bi}">${esc(x.n)}</button>`)
      .join("")}</div>
    ${(() => {
      let parts = [];
      b.cats.forEach((c) => {
        const pn = c.p || "أقسام مضافة";
        if (!parts.find((x) => x.n === pn)) parts.push({ n: pn, cs: [] });
      });
      b.cats
        .filter((c) => c.parent == null)
        .forEach((c) => parts.find((x) => x.n === (c.p || "أقسام مضافة")).cs.push(c));
      parts = parts.filter((x) => x.cs.length || (editing && x.n === "أقسام مضافة"));
      if (editing && !parts.some((x) => x.n === "أقسام مضافة")) parts.push({ n: "أقسام مضافة", cs: [] });
      return parts
        .map(
          (
            pt,
          ) => `<section class="sec" style="padding-top:0">${parts.length > 1 || pt.n !== "فهرس الطوابع" ? `<div class="sec-h"><div><h2${tx("p:" + pt.n)}>${esc(T("p:" + pt.n, pt.n))}</h2>${editing && pt.cs.length ? `<button class="gmv pmove" data-pmove="${esc(pt.n)}">نقل كل البطاقات</button>` : ""}<p><span class="num">${pt.cs.reduce((a, c) => a + c.tot, 0)}</span> طابع في <span class="num">${pt.cs.length}</span> ${pt.cs.length > 2 && pt.cs.length < 11 ? "أقسام" : pt.cs.length > 10 ? "قسماً" : "قسم"}</p></div></div>` : ""}
        <div class="cards">${pt.cs.map(catCard).join("")}${editing && pt.n === "أقسام مضافة" ? '<button class="card addcat" id="addcat"><span class="plus">＋</span>إضافة قسم جديد</button>' : ""}</div></section>`,
        )
        .join("");
    })()}</div>`;
  $("#app")
    .querySelectorAll("[data-h]")
    .forEach((x) => (x.onclick = () => go(x.dataset.h)));
  wireCatCards($("#app"));
  if (window.albCardSelMark) albCardSelMark($("#app"));
  $("#app")
    .querySelectorAll("[data-pmove]")
    .forEach(
      (x) =>
        (x.onclick = (e) => {
          e.stopPropagation();
          openPartMove(bi, x.dataset.pmove);
        }),
    );
  fillCovers($("#app"));
  if ($("#addcat")) $("#addcat").onclick = () => openCatEdit(null, bi);
  if ($("#bk-reset") && window.openBookReset) $("#bk-reset").onclick = () => openBookReset(bi);
  scrollTo(0, 0);
}
let KIND0 = {
  postal: {
    n: "الطوابع البريدية",
    d: "مقسّمة حسب الفترة: الاحتلال الفرنسي، والانتداب الفرنسي، والجمهورية السورية، والجمهورية العربية المتحدة، والجمهورية العربية السورية",
  },
  fiscal: { n: "الطوابع المالية", d: "ستة كتالوجات، ولكل كتالوج أقسامه حسب فهرسه" },
  fair: { n: "ليبل معرض دمشق الدولي", d: "ليبلات معرض دمشق الدولي ودوراته" },
  cinderella: { n: "طوابع سندريلا", d: "ليبلات وطوابع غير بريدية وغير مالية" },
};
let KORDER0 = ["postal", "fiscal", "fair", "cinderella"];
let KIND = Object.assign({}, KIND0),
  KORDER = KORDER0.slice();
const kindOf = (b) => b.kind || "fiscal";
const CTRYS = {
  sy: {
    n: "سوريا",
    adj: "السورية",
    modern: "sar",
    tl: ["arab", "fr", "man", "sy", "uar", "sar"],
    cols: { arab: "#2f6b45", fr: "#5b5a8f", man: "#8a5a2b", sy: "#0e5249", uar: "#a8352b", sar: "#c29235" },
  },
  lb: {
    n: "لبنان",
    adj: "اللبنانية",
    modern: "lb-ind",
    tl: ["lb-shared", "lb-man", "lb-ind"],
    cols: { "lb-shared": "#5b5a8f", "lb-man": "#8a5a2b", "lb-ind": "#b3262b" },
  },
};
let CTRY = (() => {
  try {
    const c = localStorage.getItem("syr-ctry");
    return CTRYS[c] ? c : "sy";
  } catch (e) {
    return "sy";
  }
})();
document.documentElement.dataset.ctry = CTRY;
const bookIn = (b, c) => {
  c = c || CTRY;
  return !!b && ((b.country || "sy") === c || (b.share || []).includes(c));
};
const stampIn = (s) => {
  const c = M.catBy[s.cat];
  return !!c && bookIn(M.bookBy[c.b]);
};
function bookCats(b) {
  if (b.ref) {
    const set = new Set(b.ref);
    return M.cats.filter((c) => set.has(c.i));
  }
  return M.cats.filter((c) => c.b === b.i);
}
function ctrySync() {
  document.documentElement.dataset.ctry = CTRY;
  document
    .querySelectorAll("button[data-cs]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cs === CTRY)));
}
function setCtry(c, rer) {
  if (!CTRYS[c] || c === CTRY) return;
  CTRY = c;
  try {
    localStorage.setItem("syr-ctry", c);
  } catch (e) {}
  ctrySync();
  if (rer) route();
}
const kindBooks = (k) => {
  const L = M.books.filter((b) => kindOf(b) === k && bookIn(b));
  return CTRY === "sy"
    ? L
    : L.map((b, i) => [b, i])
        .sort((a, b) => (a[0].ord ?? a[1]) - (b[0].ord ?? b[1]))
        .map((x) => x[0]);
};
const KD_LB = {
  postal: "مقسّمة حسب الفترة: الفترة المشتركة مع سوريا، ولبنان الكبير وعهد الانتداب، والجمهورية اللبنانية",
  fiscal: "الطوابع المالية اللبنانية مرتّبة حسب نوعها",
  cinderella: "ليبلات وطوابع لبنانية غير بريدية وغير مالية",
};
const kdKey = (k) => "k:" + k + ":d" + (CTRY === "sy" ? "" : ":" + CTRY),
  kdDef = (k) => (CTRY === "lb" && KD_LB[k] ? KD_LB[k] : KIND[k].d);
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cs]");
  if (!b) return;
  e.preventDefault();
  const c = b.dataset.cs;
  if (c === CTRY) return;
  setCtry(c);
  const h = location.hash.slice(1);
  if (["", "sections", "info", "history"].includes(h) || /^k-/.test(h)) route();
  else go("");
});
ctrySync();
function kindCard(k) {
  const bs = kindBooks(k),
    n = bs.reduce((a, b) => a + b.cnt, 0),
    cv = bs.flatMap((b) => b.covers).slice(0, 3);
  const ys = bs.flatMap((b) => [b.y0, b.y1]).filter(Boolean);
  return `<button class="card book" data-kind="${k}">${editing && KIND[k].custom ? '<span class="cdel" data-delk="1" role="button" title="حذف التصنيف">حذف</span>' : ""}<span class="im">${cv.length ? `<span class="fan">${cv.map((x) => `<span data-ck="${x}"></span>`).join("")}</span>` : '<span class="nocov">قريباً</span>'}</span>
    <span class="bd"><span class="t"${tx("k:" + k + ":n")}>${esc(T("k:" + k + ":n", KIND[k].n))}</span><span class="d"${tx(kdKey(k))}>${esc(T(kdKey(k), kdDef(k)))}</span>
    <span class="mt"><span class="c num">${n ? n.toLocaleString("en") + " طابع" + (bs.length > 1 ? " · " + bs.filter((b) => b.cnt).length + " " + (k === "postal" ? "فترات" : "كتالوجات") : "") : "لم تُضف طوابع بعد"}</span><span class="num">${ys.length ? `<bdi dir="ltr">${Math.min(...ys)}–${Math.max(...ys)}</bdi>` : ""}</span></span></span></button>`;
}
function openCardAdd(type, k) {
  const d = document.createElement("div");
  d.className = "dlg";
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${type === "kind" ? "إضافة تصنيف جديد" : "إضافة كتالوج جديد"}</h3>
    ${type === "book" ? `<div class="who"><div>في: ${esc(KIND[k].n)}</div></div>` : ""}
    <label>الاسم<input id="ca-n" maxlength="80" placeholder="${type === "kind" ? "مثال: البطاقات البريدية" : "مثال: فترة الوحدة"}"></label>
    <label>وصف قصير (اختياري)<input id="ca-d" maxlength="200"></label>
    <div class="msg" id="ca-msg"></div>
    <div class="row"><button class="pri" id="ca-ok">إضافة</button><button id="ca-x">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#ca-n").focus();
  d.querySelector("#ca-x").onclick = close;
  d.addEventListener("click", (e) => {
    if (e.target === d) close();
  });
  d.querySelector("#ca-ok").onclick = async () => {
    const n = d.querySelector("#ca-n").value.trim(),
      dd = d.querySelector("#ca-d").value.trim();
    if (!n) {
      d.querySelector("#ca-msg").textContent = "اكتب الاسم.";
      return;
    }
    const id = newId();
    try {
      if (type === "kind") {
        ED.kinds[id] = { n, d: dd, o: Date.now() };
        await saveDoc("kinds", id, ED.kinds[id]);
        applyEdits();
        close();
        go("k-u" + id);
        toast("أُضيف التصنيف، أضف إليه كتالوجاً");
      } else {
        const num = Math.max(100000, ...M.books.map((b) => b.i)) + 1;
        ED.books[id] = { n, d: dd, kind: k, o: Date.now(), num };
        await saveDoc("books", id, ED.books[id]);
        applyEdits();
        close();
        go("b" + num);
        toast("أُضيف الكتالوج، أضف إليه قسماً");
      }
    } catch (e) {}
  };
}
async function delBook(bi) {
  const b = M.bookBy[bi];
  if (!b || !b.custom) return;
  if (M.cats.some((c) => c.b === bi)) {
    toast("احذف أقسام هذا الكتالوج أو انقلها أولاً");
    return;
  }
  delete ED.books[b.eid];
  await saveDoc("books", b.eid, null);
  applyEdits();
  route();
  toast("حُذف الكتالوج");
}
async function delKind(k) {
  if (!KIND[k] || !KIND[k].custom) return;
  if (kindBooks(k).length) {
    toast("احذف كتالوجات هذا التصنيف أولاً");
    return;
  }
  const id = KIND[k].custom;
  delete ED.kinds[id];
  await saveDoc("kinds", id, null);
  applyEdits();
  route();
  toast("حُذف التصنيف");
}
function showKind(k) {
  if (!KIND[k]) return showHome();
  const bs = kindBooks(k);
  if (bs.length === 1 && !editing) return showBook(bs[0].i);
  view = { kind: "kind", k };
  $("#app").innerHTML = `<div class="wrap">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span><span>${esc(KIND[k].n)}</span></div>
    <div class="phead"><div><h1${tx("k:" + k + ":n")}>${esc(T("k:" + k + ":n", KIND[k].n))}</h1><p${tx(kdKey(k))}>${esc(T(kdKey(k), kdDef(k)))}</p></div>
      <div class="facts"><div><b class="num">${bs.reduce((a, b) => a + b.cnt, 0).toLocaleString("en")}</b>طابع</div><div><b class="num">${bs.length}</b>${k === "postal" ? "فترات" : "كتالوجات"}</div></div></div>
    <section class="sec" style="padding-top:0">
      ${editing ? `<div class="bookhint">استخدم السهمين لتغيير ترتيب ${k === "postal" ? "الفترات" : "الكتالوجات"}.${ED.catmeta.books ? ' <button id="bkreset">استعادة الترتيب الأصلي</button>' : ""}</div>` : ""}
      ${!bs.length && !editing ? '<p class="empty">لم تُضف كتالوجات إلى هذا التصنيف بعد. فعّل وضع التحرير لإضافتها.</p>' : ""}
      <div class="cards books">${bs.map((b, i) => bookCard(b, i, bs.length)).join("")}${editing ? '<button class="card addcat" id="addbook"><span class="plus">＋</span>إضافة كتالوج جديد</button>' : ""}</div></section></div>`;
  if ($("#addbook")) $("#addbook").onclick = () => openCardAdd("book", k);
  $("#app")
    .querySelectorAll("[data-h]")
    .forEach((x) => (x.onclick = () => go(x.dataset.h)));
  $("#app")
    .querySelectorAll("[data-b]")
    .forEach(
      (x) =>
        (x.onclick = (e) => {
          if (e.target.closest("[data-delb]")) {
            e.stopPropagation();
            delBook(+x.dataset.b);
            return;
          }
          const mv = e.target.closest("[data-bmv]");
          if (mv) {
            e.stopPropagation();
            if (mv.getAttribute("aria-disabled") !== "true") moveBook(+x.dataset.b, +mv.dataset.bmv);
            return;
          }
          go("b" + x.dataset.b);
        }),
    );
  if ($("#bkreset"))
    $("#bkreset").onclick = async () => {
      try {
        delete ED.catmeta.books;
        await saveDoc("catmeta", "books", null);
        applyEdits();
        route();
        toast("استُعيد الترتيب الأصلي");
      } catch (e) {}
    };
  fillCovers($("#app"));
  scrollTo(0, 0);
}

const MOSAIC = `<svg class="mosaic" aria-hidden="true" width="100%" height="100%"><defs><pattern id="mz" width="84" height="84" patternUnits="userSpaceOnUse"><g fill="none" stroke-width="1.3"><rect x="21" y="21" width="42" height="42" stroke="var(--gold)"/><rect x="21" y="21" width="42" height="42" transform="rotate(45 42 42)" stroke="var(--gold)"/><circle cx="42" cy="42" r="9" stroke="var(--brand)"/><path d="M0 0L21 21M84 0L63 21M0 84L21 63M84 84L63 63" stroke="var(--brand)"/></g></pattern><radialGradient id="mzf" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></radialGradient><mask id="mzm"><rect width="100%" height="100%" fill="url(#mzf)"/></mask></defs><rect width="100%" height="100%" fill="url(#mz)" mask="url(#mzm)"/></svg>`;

/* ===== batch 2/3: views, table, year rail, slideshow, print, links ===== */
const VM = (() => {
  try {
    return Object.assign({ mode: "cards", size: "m" }, JSON.parse(localStorage.getItem("syr-view") || "{}"));
  } catch (e) {
    return { mode: "cards", size: "m" };
  }
})();
function vmSave() {
  try {
    localStorage.setItem("syr-view", JSON.stringify(VM));
  } catch (e) {}
}
function visList() {
  const b = $("#body");
  return (b && b.__list) || [];
}
const CNL = [
  ["Scott", "سكوت"],
  ["Michel", "ميشيل"],
  ["Yvert", "إيفير"],
  ["SG", "غيبونز"],
];
function renderTable(el, list, yearSep) {
  const st = (s) => (window.albStOf ? albStOf(s) : "");
  let last = null;
  const rows = [];
  list.forEach((s) => {
    if (yearSep && s.ly !== last) {
      last = s.ly;
      rows.push(
        `<tr class="ysep" data-yk="${esc(String(s.ly))}"><th colspan="${4 + CNL.length}">${yl(s.ly)}</th></tr>`,
      );
    }
    const hp = Number.isInteger(s.i) || !!s.img,
      d = (s.ci && s.ci.d) || "",
      h = st(s) === "have";
    rows.push(
      `<tr data-k="${s.k}" tabindex="0"><td class="tph" data-k="${s.k}">${s.img ? `<span class="ph"><img src="${s.img}" alt=""></span>` : `<span class="ph ${hp ? "load" : "none"}" data-p="${hp ? s.t : ""}"></span>`}</td><td class="tv"><b>${esc(s.v) || "—"}</b>${h ? '<span class="thave">عندي</span>' : ""}</td><td class="tg">${esc(M.groups[s.g].t)}</td><td class="num"><bdi dir="ltr">${esc(d || String(s.ly || ""))}</bdi></td>${CNL.map(([k]) => `<td class="num"><bdi dir="ltr">${esc((s.cn || {})[k] || "")}</bdi></td>`).join("")}</tr>`,
    );
  });
  el.innerHTML = `<div class="tblwrap"><table class="stbl"><thead><tr><th>الصورة</th><th>الفئة</th><th>المجموعة</th><th>التاريخ</th>${CNL.map(([, n]) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  el.querySelectorAll("tbody tr[data-k]").forEach((r) => {
    const o = () => openLB(+r.dataset.k, list);
    r.onclick = o;
    r.onkeydown = (e) => {
      if (e.key === "Enter") o();
    };
  });
  watchThumbs(el);
  window.mkDeco && mkDeco(el);
}
function yRail(el, list, yearSep) {
  document.getElementById("yrail")?.remove();
  const ys = [...new Set(list.map((s) => s.ly))];
  if (!yearSep || ys.length < 3) return;
  const n = document.createElement("nav");
  n.id = "yrail";
  n.className = "yrail";
  n.setAttribute("aria-label", "القفز إلى سنة");
  n.innerHTML = `<div class="yr-in">${ys.map((y) => `<button data-yj="${esc(String(y))}">${yl(y)}</button>`).join("")}</div>`;
  el.parentNode.insertBefore(n, el);
  n.onclick = (e) => {
    const b = e.target.closest("[data-yj]");
    if (!b) return;
    const t = [...el.querySelectorAll("[data-yk]")].find((x) => x.dataset.yk === b.dataset.yj);
    if (t) {
      const off = $("#top").offsetHeight + n.offsetHeight + 8;
      scrollTo({ top: t.getBoundingClientRect().top + scrollY - off, behavior: "smooth" });
    }
  };
  if (window._yrObs) _yrObs.disconnect();
  window._yrObs = new IntersectionObserver(
    (es) => {
      es.forEach((e) => {
        if (e.isIntersecting) {
          const k = e.target.dataset.yk;
          n.querySelectorAll("[data-yj]").forEach((b) => {
            const on = b.dataset.yj === k;
            b.classList.toggle("on", on);
            if (on) b.scrollIntoView({ inline: "center", block: "nearest" });
          });
        }
      });
    },
    { rootMargin: "-20% 0px -70% 0px" },
  );
  setTimeout(() => el.querySelectorAll("[data-yk]").forEach((x) => _yrObs.observe(x)), 0);
}
let lbT = null;
function lbPlay(on) {
  clearInterval(lbT);
  lbT = null;
  const b = $("#lb-play");
  if (on) {
    lbT = setInterval(() => {
      if ($("#lb").hidden) {
        lbPlay(false);
        return;
      }
      if (lbI >= lbList.length - 1) {
        lbPlay(false);
        return;
      }
      step(1);
    }, 3500);
  }
  if (b) {
    b.textContent = on ? "❚❚" : "▶";
    b.setAttribute("aria-label", on ? "إيقاف العرض" : "عرض شرائح");
    b.title = b.getAttribute("aria-label");
  }
}
function printMissing(c, list) {
  const st = (s) => (window.albStOf ? albStOf(s) : "");
  const L = list.filter((s) => st(s) !== "have");
  let last = null;
  const rows = L.map((s) => {
    let h = "";
    if (s.ly !== last) {
      last = s.ly;
      h = `<tr class="py"><th colspan="7">${yl(s.ly)}</th></tr>`;
    }
    return (
      h +
      `<tr><td class="cb"></td><td>${esc(s.v) || "—"}</td><td>${esc(M.groups[s.g].t)}</td>${CNL.map(([k]) => `<td dir="ltr">${esc((s.cn || {})[k] || "")}</td>`).join("")}</tr>`
    );
  }).join("");
  let pa = document.getElementById("printarea");
  if (!pa) {
    pa = document.createElement("div");
    pa.id = "printarea";
    document.body.appendChild(pa);
  }
  pa.innerHTML = `<h1>الطوابع الناقصة: ${esc(c.n)}</h1><p>${L.length} طابع من أصل ${list.length} · طُبعت من موقع الطوابع السورية في ${new Date().toLocaleDateString("ar-SY")}</p><table><thead><tr><th>✓</th><th>الفئة</th><th>المجموعة</th>${CNL.map(([, n]) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${rows || '<tr><td colspan="7">لا توجد طوابع ناقصة هنا.</td></tr>'}</tbody></table>`;
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    removeEventListener("afterprint", done);
  };
  addEventListener("afterprint", done);
  setTimeout(() => {
    window.print();
    setTimeout(done, 1500);
  }, 60);
}
function stampLink(s) {
  return location.href.split("#")[0] + "#s-" + encodeURIComponent(s.id);
}
function openStampById(id) {
  const s = M.stamps.find((x) => x.id === id && !x.hidden);
  if (!s || !M.catBy[s.cat]) return showHome();
  showCat(s.cat);
  const L = [...document.querySelectorAll("#body .st[data-k],#body tr[data-k]")]
    .map((b) => M.stamps[+b.dataset.k])
    .filter(Boolean);
  const list = L.some((x) => x.k === s.k) ? L : [s];
  setTimeout(() => openLB(s.k, list), 50);
}

/* ===== batch 5: filters, album pages, progress, lens, compare ===== */
const VF = { q: "", img: false };
function vfApply(list) {
  const ws = norm(VF.q).split(/\s+/).filter(Boolean);
  if (!ws.length && !VF.img) return list;
  return list.filter((s) => {
    if (VF.img && !(s.img || Number.isInteger(s.i))) return false;
    if (!ws.length) return true;
    const h =
      (s.n || "") +
      " " +
      norm(s.v) +
      " " +
      norm(M.groups[s.g].t) +
      " " +
      Object.values(s.cn || {})
        .join(" ")
        .toLowerCase() +
      " " +
      norm(s.c || "");
    return ws.every((w) => h.includes(w));
  });
}
function haveCount(L) {
  if (!window.albStOf) return 0;
  let n = 0;
  for (const s of L) if (albStOf(s) === "have") n++;
  return n;
}
function progHTML(L) {
  const h = haveCount(L);
  if (!h) return "";
  const pc = Math.round((h / L.length) * 100);
  return `<div class="prog" title="${h} من ${L.length}"><b class="num">${pc}%</b>مكمّل<i><u style="width:${Math.max(2, pc)}%"></u></i></div>`;
}
function cardProg(c) {
  if (!window.albStOf) return "";
  const ids = new Set([c.i]);
  const add = (x) =>
    (x.kids || []).forEach((k) => {
      ids.add(k.i);
      add(k);
    });
  add(c);
  let t = 0,
    h = 0;
  for (const s of M.stamps) {
    if (s.hidden || !ids.has(s.cat)) continue;
    t++;
    if (albStOf(s) === "have") h++;
  }
  if (!h || !t) return "";
  const pc = Math.round((h / t) * 100);
  return `<span class="cprog" title="عندك ${h} من ${t}"><i><u style="width:${Math.max(2, pc)}%"></u></i><b class="num">${pc}%</b></span>`;
}
function renderAlbumPages(el, list, yearSep) {
  const st = (s) => (window.albStOf ? albStOf(s) : "");
  const logged = !!window.albStOf && list.some((s) => st(s));
  const by = new Map();
  list.forEach((s) => {
    if (!by.has(s.g)) by.set(s.g, []);
    by.get(s.g).push(s);
  });
  let last = null;
  const out = [];
  for (const [g, L] of by) {
    const y = L[0].ly;
    if (yearSep && y !== last) {
      last = y;
      out.push(`<h2 class="yearsep" data-yk="${esc(String(y))}">${yl(y)}</h2>`);
    }
    const h = L.filter((s) => st(s) === "have").length;
    out.push(
      `<section class="apage"><header><h3>${esc(M.groups[g].t)}</h3><span class="num">${yl(M.groups[g].year || y)}${logged ? ` · ${h} من ${L.length}` : ""}</span></header><div class="mounts">${L.map(
        (s) => {
          const hv = st(s) === "have",
            hp = Number.isInteger(s.i) || !!s.img,
            cn = s.cn || {},
            ref = cn.Scott
              ? "سكوت " + cn.Scott
              : cn.Michel
                ? "ميشيل " + cn.Michel
                : cn.Yvert
                  ? "إيفير " + cn.Yvert
                  : "";
          return `<button class="mount${hv ? " have" : ""}${logged && !hv ? " gap" : ""}" data-k="${s.k}"><span class="mw" data-k="${s.k}">${s.img ? `<span class="ph"><img src="${s.img}" alt=""></span>` : `<span class="ph ${hp ? "load" : "none"}" data-p="${hp ? s.t : ""}"></span>`}</span><span class="ml"><b>${esc(s.v) || "—"}</b>${ref ? `<small dir="rtl">${esc(ref)}</small>` : ""}</span></button>`;
        },
      ).join("")}</div></section>`,
    );
  }
  el.innerHTML = `<div class="apages">${out.join("")}</div>`;
  el.querySelectorAll(".mount").forEach((b) => (b.onclick = () => openLB(+b.dataset.k, list)));
  watchThumbs(el);
  window.mkDeco && mkDeco(el);
}
function picAsync(s) {
  if (s.img) return Promise.resolve(s.img);
  if (!Number.isInteger(s.i)) return Promise.resolve("");
  return loadPack("t" + s.t)
    .then(() => loadPack("f" + s.i).catch(() => {}))
    .then(() => picFor(s) || thumbFor(s) || "");
}
function openCompare() {
  const L = lbList,
    a0 = lbI,
    b0 = lbI < L.length - 1 ? lbI + 1 : Math.max(0, lbI - 1);
  let ov = document.getElementById("cmpov");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "cmpov";
    ov.className = "cmpov";
    document.body.appendChild(ov);
  }
  const opts = (sel) =>
    L.map(
      (s, n) =>
        `<option value="${n}" ${n === sel ? "selected" : ""}>${esc(s.v || "—")} · ${esc(M.groups[s.g].t).slice(0, 40)}</option>`,
    ).join("");
  ov.innerHTML = `<div class="cmp-box" role="dialog" aria-label="مقارنة طابعين"><div class="cmp-h"><h2>مقارنة طابعين</h2><button class="ic" id="cmp-x" aria-label="إغلاق">✕</button></div><div class="cmp-cols"><div class="cmp-c" data-side="a"><select aria-label="الطابع الأول">${opts(a0)}</select><div class="cmp-im"></div></div><div class="cmp-c" data-side="b"><select aria-label="الطابع الثاني">${opts(b0)}</select><div class="cmp-im"></div></div></div><div class="cmp-t"></div></div>`;
  ov.hidden = false;
  const rowsOf = (s) => {
    const X = s.ci || {},
      K = s.cn || {};
    return [
      ["الفئة", s.v],
      ["المجموعة", M.groups[s.g].t],
      ["تاريخ الإصدار", X.d || s.ly],
      ["سكوت", K.Scott],
      ["ميشيل", K.Michel],
      ["إيفير", K.Yvert],
      ["غيبونز", K.SG],
      ["الأسنان", X.pf],
      ["الطباعة", X.pt],
      ["اللون", X.cl],
      ["القياس", X.sz],
      ["العلامة المائية", X.wm],
      ["ملاحظات", (s.f || []).join("، ")],
    ];
  };
  const draw = () => {
    const sa = L[+ov.querySelector("[data-side=a] select").value],
      sb2 = L[+ov.querySelector("[data-side=b] select").value];
    [
      ["a", sa],
      ["b", sb2],
    ].forEach(([k, s]) => {
      const box = ov.querySelector(`[data-side=${k}] .cmp-im`);
      box.innerHTML = '<span class="ld">…</span>';
      picAsync(s).then((u) => {
        box.innerHTML = u ? `<img src="${u}" alt="">` : '<span class="ld">لا تتوفر صورة</span>';
      });
    });
    const ra = rowsOf(sa),
      rb = rowsOf(sb2);
    ov.querySelector(".cmp-t").innerHTML = `<table><tbody>${ra
      .map(([n, v], i) => {
        const w = rb[i][1];
        if (!v && !w) return "";
        const d = String(v || "") !== String(w || "");
        return `<tr class="${d ? "diff" : ""}"><td>${esc(v || "—")}</td><th>${n}</th><td>${esc(w || "—")}</td></tr>`;
      })
      .join("")}</tbody></table><p class="cmp-n">الأسطر الملوّنة هي الفروقات بين الطابعين.</p>`;
  };
  ov.querySelectorAll("select").forEach((x) => (x.onchange = draw));
  draw();
  const close = () => {
    ov.hidden = true;
    document.removeEventListener("keydown", esc_, true);
  };
  const esc_ = (e) => {
    if (e.key === "Escape") {
      e.stopImmediatePropagation();
      close();
    }
  };
  document.addEventListener("keydown", esc_, true);
  $("#cmp-x").onclick = close;
  ov.onclick = (e) => {
    if (e.target === ov) close();
  };
}

/* ===== image search ===== */
let IMGF = null,
  imgfWait = null;
window.__IMGFEAT = (d) => {
  const raw = atob(d.f),
    n = d.ids.length,
    B = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) B[i] = raw.charCodeAt(i);
  IMGF = { ids: d.ids, B, n };
};
function loadImgFeat() {
  if (IMGF) return Promise.resolve(IMGF);
  if (!imgfWait) imgfWait = loadScript(DD() + "imgfeat.js").then(() => IMGF);
  return imgfWait;
}
function trimCanvas(cv) {
  const W = cv.width,
    H = cv.height,
    d = cv.getContext("2d").getImageData(0, 0, W, H).data;
  const rs = new Float32Array(H),
    cs = new Float32Array(W);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 235) {
        rs[y]++;
        cs[x]++;
      }
    }
  let y0 = 0,
    y1 = H - 1,
    x0 = 0,
    x1 = W - 1;
  while (y0 < H && rs[y0] / W <= 0.04) y0++;
  while (y1 > y0 && rs[y1] / W <= 0.04) y1--;
  while (x0 < W && cs[x0] / H <= 0.04) x0++;
  while (x1 > x0 && cs[x1] / H <= 0.04) x1--;
  if (y1 - y0 < 4 || x1 - x0 < 4) return [0, 0, W, H];
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
function featOf(src, box, rot) {
  const [sx, sy, sw, sh] = box;
  const mk = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    return [c, x];
  };
  const rw = rot % 2 ? sh : sw,
    rh = rot % 2 ? sw : sh;
  const [c1, x1] = mk(
    Math.max(9, Math.round((64 * rw) / Math.max(rw, rh))),
    Math.max(8, Math.round((64 * rh) / Math.max(rw, rh))),
  );
  x1.translate(c1.width / 2, c1.height / 2);
  x1.rotate((rot * Math.PI) / 2);
  const dw = rot % 2 ? c1.height : c1.width,
    dh = rot % 2 ? c1.width : c1.height;
  x1.drawImage(src, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  const [c2, x2] = mk(9, 8);
  x2.drawImage(c1, 0, 0, 9, 8);
  const g = x2.getImageData(0, 0, 9, 8).data;
  const bits = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const L = (i) => 0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2];
      bits.push(L((y * 9 + x + 1) * 4) > L((y * 9 + x) * 4) ? 1 : 0);
    }
  const [c3, x3] = mk(3, 3);
  x3.drawImage(c1, 0, 0, 3, 3);
  const c = x3.getImageData(0, 0, 3, 3).data;
  const col = [];
  for (let i = 0; i < 9; i++) {
    const r = c[i * 4],
      gg = c[i * 4 + 1],
      b = c[i * 4 + 2];
    col.push(
      0.299 * r + 0.587 * gg + 0.114 * b,
      128 - 0.168736 * r - 0.331264 * gg + 0.5 * b,
      128 + 0.5 * r - 0.418688 * gg - 0.081312 * b,
    );
  }
  return { ar: Math.min(255, Math.round((rw / rh) * 100)), bits, col };
}
const POP = new Uint8Array(256).map((_, i) => {
  let n = 0,
    x = i;
  while (x) {
    n += x & 1;
    x >>= 1;
  }
  return n;
});
function packFeat(f) {
  const u = new Uint8Array(36);
  u[0] = f.ar;
  f.bits.forEach((v, i) => {
    if (v) u[1 + (i >> 3)] |= 128 >> (i & 7);
  });
  f.col.forEach((v, i) => (u[9 + i] = Math.max(0, Math.min(255, Math.round(v)))));
  return u;
}
const CLF = new Map();
const CLK = "syr-imgf-cloud";
try {
  const o = JSON.parse(localStorage.getItem(CLK) || "{}");
  for (const [u, b] of Object.entries(o)) {
    const r = atob(b),
      a = new Uint8Array(36);
    for (let i = 0; i < 36; i++) a[i] = r.charCodeAt(i);
    CLF.set(u, a);
  }
} catch (e) {}
function clSave() {
  try {
    const o = {};
    CLF.forEach((a, u) => {
      o[u] = btoa(String.fromCharCode(...a));
    });
    localStorage.setItem(CLK, JSON.stringify(o));
  } catch (e) {}
}
function cloudList() {
  return M.stamps.filter((s) => !s.hidden && s.img && /^https?:/.test(s.img));
}
async function indexCloud(onp) {
  const L = cloudList().filter((s) => !CLF.has(s.img));
  let done = 0;
  const one = (s) =>
    new Promise((ok) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        try {
          const cv = document.createElement("canvas");
          const k = Math.min(1, 400 / Math.max(im.naturalWidth, im.naturalHeight));
          cv.width = Math.max(1, Math.round(im.naturalWidth * k));
          cv.height = Math.max(1, Math.round(im.naturalHeight * k));
          cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
          CLF.set(s.img, packFeat(featOf(cv, trimCanvas(cv), 0)));
        } catch (e) {}
        ok();
      };
      im.onerror = () => ok();
      im.src = s.img;
    });
  const q = L.slice();
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (q.length) {
        await one(q.shift());
        done++;
        onp && onp(done, L.length);
      }
    }),
  );
  if (L.length) clSave();
}
function imgMatch(src) {
  const W = src.naturalWidth || src.width,
    H = src.naturalHeight || src.height;
  const cv = document.createElement("canvas");
  const k = Math.min(1, 500 / Math.max(W, H));
  cv.width = Math.round(W * k);
  cv.height = Math.round(H * k);
  cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height);
  const t = trimCanvas(cv),
    boxes = [
      t,
      [cv.width * 0.1, cv.height * 0.1, cv.width * 0.8, cv.height * 0.8],
      [0, 0, cv.width, cv.height],
    ];
  const Q = [];
  boxes.forEach((b) => {
    for (let r = 0; r < 4; r++) Q.push(packFeat(featOf(cv, b, r)));
  });
  const score = (B, o) => {
    let m = 9;
    for (const q of Q) {
      let h = 0;
      for (let j = 0; j < 8; j++) h += POP[B[o + 1 + j] ^ q[1 + j]];
      let cd = 0;
      for (let j = 0; j < 27; j++) cd += Math.abs(B[o + 9 + j] - q[9 + j]);
      const ad = Math.abs(Math.log((B[o] || 1) / (q[0] || 1)));
      const sc =
        (h / 64) * (window.__IW || 0.25) +
        (cd / 27 / 255) * 1.6 * (window.__CW || 0.7) +
        Math.min(1, ad) * 0.1;
      if (sc < m) m = sc;
    }
    return m;
  };
  const byId = new Map();
  M.stamps.forEach((s) => {
    if (!s.hidden && !byId.has(s.id)) byId.set(s.id, s);
  });
  const best = new Map();
  if (IMGF) {
    const { B, n, ids } = IMGF;
    for (let i = 0; i < n; i++) {
      const s = byId.get(ids[i]);
      if (!s || (s.img && /^https?:/.test(s.img) && CLF.has(s.img))) continue;
      best.set(s.id, score(B, i * 36));
    }
  }
  cloudList().forEach((s) => {
    const a = CLF.get(s.img);
    if (!a) return;
    const v = score(a, 0);
    if (!best.has(s.id) || v < best.get(s.id)) best.set(s.id, v);
  });
  return [...best.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 24)
    .map(([id, sc]) => ({ s: byId.get(id), sc }));
}
function openImgSearch() {
  let ov = document.getElementById("imgsov");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "imgsov";
    ov.className = "cmpov";
    document.body.appendChild(ov);
  }
  ov.innerHTML = `<div class="cmp-box imgs-box" role="dialog" aria-label="البحث بالصورة"><div class="cmp-h"><h2>ابحث بصورة الطابع</h2><button class="ic" data-x aria-label="إغلاق">✕</button></div>
    <div class="imgs-in"><label class="imgs-drop" id="imgs-drop"><input type="file" accept="image/*" id="imgs-f" hidden><span class="imgs-pv" id="imgs-pv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><b>صوّر الطابع أو اختار صورة</b><small>صوّرو من فوق عخلفية فاتحة، وخلّي الطابع يعبّي الصورة</small></span></label>
    <div class="imgs-r"><p class="imgs-st" id="imgs-st">بعد ما تختار الصورة بتطلع هون أقرب الطوابع إلها من الكتالوج.</p><div class="imgs-g" id="imgs-g"></div></div></div>
    <p class="cmp-n">البحث بالصورة تجريبي: بيقارن الشكل والألوان، فشوف أول كم نتيجة. بيشمل صور الكتالوج والصور المضافة من المحرّر.</p></div>`;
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
  ov.querySelector("[data-x]").onclick = close;
  loadImgFeat().catch(() => {});
  const drop = ov.querySelector("#imgs-drop");
  ["dragover", "dragenter"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add("on");
    }),
  );
  drop.addEventListener("dragleave", () => drop.classList.remove("on"));
  const run = async (file) => {
    if (!file || !/^image\//.test(file.type)) return;
    const st = $("#imgs-st"),
      g = $("#imgs-g");
    const url = URL.createObjectURL(file);
    $("#imgs-pv").innerHTML = `<img src="${url}" alt="">`;
    st.textContent = "عم دوّر…";
    g.innerHTML = "";
    try {
      await loadImgFeat();
      if (!IMGF) throw new Error("feat");
      const nc = cloudList().filter((s) => !CLF.has(s.img)).length;
      if (nc) {
        await indexCloud((d, t) => {
          st.textContent = `عم جهّز صور المحرّر للبحث… ${d} من ${t}`;
        });
      }
      const im = new Image();
      await new Promise((ok, bad) => {
        im.onload = ok;
        im.onerror = bad;
        im.src = url;
      });
      await new Promise((r) => setTimeout(r, 20));
      const R = imgMatch(im);
      st.textContent = "أقرب الطوابع لصورتك (الأقرب أول):";
      g.innerHTML = R.map(
        ({ s }) =>
          `<button class="imgs-it" data-k="${s.k}">${s.img ? `<span class="ph"><img src="${s.img}" alt=""></span>` : `<span class="ph load" data-p="${s.t}"></span>`}<b>${esc(s.v) || "—"}</b><small>${esc(M.groups[s.g].t)}${s.ly ? " · " + yl(s.ly) : ""}</small></button>`,
      ).join("");
      g.querySelectorAll(".imgs-it").forEach((b) => {
        const ph = b.querySelector(".ph");
        if (ph.classList.contains("load"))
          loadPack("t" + ph.dataset.p).then(() => {
            const s = M.stamps[+b.dataset.k],
              src = thumbFor(s);
            ph.classList.remove("load");
            if (src) ph.innerHTML = `<img src="${src}" alt="">`;
          });
        b.onclick = () => {
          close();
          openLB(
            +b.dataset.k,
            R.map((x) => x.s),
          );
        };
      });
    } catch (e) {
      st.textContent = "تعذّر البحث. تأكد من الاتصال وجرّب صورة تانية.";
    }
  };
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("on");
    run(e.dataTransfer.files[0]);
  });
  ov.querySelector("#imgs-f").onchange = (e) => run(e.target.files[0]);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-imgs]");
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  openImgSearch();
});

/* ===== choose card cover ===== */
function coverChain(s) {
  const out = [];
  let c = M.catBy[s.cat];
  while (c) {
    out.push(c);
    c = c.parent != null ? M.catBy[c.parent] : null;
  }
  return out;
}
function coverBtns(s) {
  if (!(s.img || Number.isInteger(s.t))) return "";
  const ch = coverChain(s);
  if (!ch.length) return "";
  return `<div class="cvbox"><h4>صورة البطاقة</h4>${ch
    .map((c) => {
      const x = ED.covers[catRef(c)],
        mine = x && x.sid === s.id;
      return `<div class="cvrow"><span>«${esc(c.n)}»</span>${mine ? '<b class="cvon">هي صورتها هلق</b>' : `<button type="button" class="vbtn" data-cvset="${c.i}">اجعلها صورة البطاقة</button>`}${x ? `<button type="button" class="vbtn" data-cvreset="${c.i}">رجّع التلقائية</button>` : ""}</div>`;
    })
    .join("")}</div>`;
}
function wireCoverBtns(s) {
  const side = $("#lb-side");
  if (!side) return;
  side.querySelectorAll("[data-cvset],[data-cvreset]").forEach(
    (b) =>
      (b.onclick = async () => {
        const c = M.catBy[+(b.dataset.cvset || b.dataset.cvreset)];
        if (!c) return;
        const ref = catRef(c);
        b.disabled = true;
        try {
          if (b.dataset.cvset) {
            ED.covers[ref] = { sid: s.id };
            await saveDoc("covers", safeId(ref), { ref, sid: s.id });
            toast("صارت صورة بطاقة «" + c.n + "»");
          } else {
            delete ED.covers[ref];
            await saveDoc("covers", safeId(ref), null);
            toast("رجعت الصورة التلقائية لبطاقة «" + c.n + "»");
          }
          applyEdits();
          showLB();
        } catch (e) {
          b.disabled = false;
        }
      }),
  );
}
/* ===== static pages: about, sources, history ===== */
function perfSvg(x, y, w, h, fill, inner, rot) {
  const r = 3.2,
    g = 9;
  let holes = "";
  for (let i = g / 2; i < w; i += g) {
    holes += `<circle cx="${(x + i).toFixed(1)}" cy="${y}" r="${r}"/><circle cx="${(x + i).toFixed(1)}" cy="${y + h}" r="${r}"/>`;
  }
  for (let j = g / 2; j < h; j += g) {
    holes += `<circle cx="${x}" cy="${(y + j).toFixed(1)}" r="${r}"/><circle cx="${x + w}" cy="${(y + j).toFixed(1)}" r="${r}"/>`;
  }
  return `<g transform="rotate(${rot || 0} ${x + w / 2} ${y + h / 2})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fffdf7" filter="url(#pgsh)"/><rect x="${x + 8}" y="${y + 8}" width="${w - 16}" height="${h - 16}" fill="${fill}"/>${inner || ""}<g fill="var(--bg)">${holes}</g></g>`;
}
const PGDEF =
  '<defs><filter id="pgsh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#3a2a08" flood-opacity=".16"/></filter></defs>';
const PT = (k, d) => T("pg:" + k, d),
  PX = (k) => tx("pg:" + k);
const PP = (k, d, tag, cls) =>
  `<${tag || "p"}${cls ? ` class="${cls}"` : ""}${PX(k)}>${esc(PT(k, d))}</${tag || "p"}>`;
const PL = (k, arr) => {
  const kk = k + ":f",
    v = PT(kk, arr.join("\n"));
  return `<ul${tx("pg:" + kk, v)}>${v
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => `<li>${esc(x)}</li>`)
    .join("")}</ul>`;
};
function pageHead(title, lede, art) {
  return `<section class="pg-hero">${MOSAIC}<div class="wrap pg-hero-in"><div class="pg-hero-t"><div class="crumbs"><button data-h="">الرئيسية</button><span>/</span><span>${esc(title)}</span></div><h1>${esc(title)}</h1>${lede}</div><div class="pg-art" aria-hidden="true">${art}</div></div></section>`;
}
function pageNav(cur) {
  const P = [
    ["history", "تاريخ الطوابع السورية"],
    ["about", "من نحن"],
    ["sources", "المصادر"],
  ];
  return `<nav class="pg-nav" aria-label="صفحات الموقع">${P.map(([k, n]) => `<button data-h="${k}" ${k === cur ? 'aria-current="true"' : ""}>${n}</button>`).join("")}</nav>`;
}
function pageWire() {
  $("#app")
    .querySelectorAll("[data-h]")
    .forEach((b) => (b.onclick = () => go(b.dataset.h)));
  fillCovers($("#app"));
  scrollTo(0, 0);
}

function showHistory() {
  if (CTRY === "lb") return showHistoryLb();
  view = { kind: "page" };
  document.body.classList.remove("home");
  const B = (k) => M.books.find((b) => b.key === k);
  const E = [
    {
      k: "adpo",
      y: "قبل 1918",
      t: "العهد العثماني",
      c: "#6b5b3e",
      p: "كانت سوريا جزءاً من الدولة العثمانية، فاستُعملت الطوابع العثمانية في مكاتب بريدها. ومن تلك الفترة بقيت أيضاً طوابع إدارة الديون العمومية العثمانية، وهي طوابع مالية كانت تُلصق على المعاملات.",
      l: [
        "كانت لفرنسا مكاتب بريد في اللاذقية والإسكندرونة، وأُغلقت مع كل مكاتبها في الدولة العثمانية في 13 تشرين الأول 1914.",
        "وكان لمصر مكتب بريد في اللاذقية بين 1870 و1872.",
      ],
    },
    {
      k: "arab",
      y: "1918 – 1920",
      t: "الحكومة العربية",
      c: "#2f6b45",
      p: "بعد دخول القوات العربية دمشق في تشرين الأول 1918 قامت الحكومة العربية بقيادة الأمير فيصل. وُشّحت الطوابع العثمانية بعبارات عربية، ثم صدرت سنة 1920 طوابع بتصميم سوري، قبل أن تنتهي التجربة بعد معركة ميسلون في تموز 1920.",
      l: [
        "وُشّحت الطوابع العثمانية في دمشق بختم «الحكومة العربية»، وبعضها بقيمة جديدة بالعملة المصرية.",
        "في 8 آذار 1920 وُشّح طابع 5 مليم الوردي بالأخضر احتفالاً باستقلال سوريا وتتويج فيصل.",
        "استُعملت طوابع الحملة البريطانية E.E.F في سوريا من 23 أيلول 1918 حتى 23 شباط 1922.",
        "بعد سقوط دمشق في 25 تموز 1920 وُشّح ما بقي من طوابع الحكومة العربية بعبارة «O.M.F. Syrie» وصدر سنة 1921، واستُعمل في دمشق في أيلول وتشرين الأول 1921.",
      ],
    },
    {
      k: "fr",
      y: "1919 – 1922",
      t: "الاحتلال الفرنسي",
      c: "#5b5a8f",
      p: "في المناطق التي سيطر عليها الفرنسيون وُشّحت الطوابع الفرنسية بأحرف T.E.O أي «أراضي العدو المحتلة» منذ تشرين الثاني 1919، ثم بعبارة O.M.F. Syrie أي «الاحتلال العسكري الفرنسي – سوريا». وقبلها بسنوات صدرت طوابع خاصة بجزيرة أرواد.",
      l: [
        "كان للجيش الفرنسي مكاتب بريد عسكرية ختمها «TRÉSOR ET POSTES» مع رقم المكتب: 600 في بيروت، و601 في حلب ثم بيروت، و615 في حلب منذ شباط 1920.",
        "في 1919 ظهرت أختام الرقابة البيضوية «Passed by the Censor / O.E.T.A. West».",
        "من المدن التي عُرفت منها رسائل بطوابع O.M.F: دمشق وحلب والإسكندرونة وتدمر.",
        "وفي الشمال: ختم مؤقت في كلّس «Kilis Posta Pulu» في شباط 1921، وطوابع عثمانية موشّحة O.M.F في عينتاب صيف 1921.",
      ],
      pm: [
        ["TRESOR ET POSTES", "حلب، مكتب 615", "* 615 *", "12 III 20"],
        ["TRESOR ET POSTES", "بيروت، مكتب 600", "* 600 *", "3 XI 19"],
      ],
    },
    {
      k: "man",
      y: "1921 – 1945",
      t: "الانتداب الفرنسي",
      c: "#8a5a2b",
      p: "صدرت طوابع بأسماء «سوريا ولبنان الكبير» ثم «سوريا» تصوّر المدن والآثار مثل تدمر وحلب ودمشق، إلى جانب طوابع الدويلات كدولة العلويين واللاذقية. وفي 1934 صدرت مجموعة احتفالاً بقيام الجمهورية السورية.",
      l: [
        "مكاتب البريد العسكري الفرنسي: 610 في دمشق منذ 1924، و611 في اللاذقية منذ 1925، و613 في دير الزور منذ 1 نيسان 1924، و614 في الإسكندرونة منذ 1 نيسان 1924.",
        "في 1940 كان المكتب 608 في السويداء، وختمه «SECTEUR POSTAL 608».",
        "تغيّر اسم «العلويين» على الطوابع إلى «اللاذقية» في 15 نيسان 1930، وبطل استعمال طوابع اللاذقية في 1 آذار 1937.",
        "بعد دخول قوات فرنسا الحرة سنة 1941 ظهرت أختام «Poste aux Armées / F.F.L.» في دمشق وبيروت، وأختام رقابة عليها صليب اللورين.",
      ],
      pm: [
        ["TRESOR ET POSTES", "دمشق، مكتب 610", "* 610 *", "27 II 25"],
        ["SECTEUR POSTAL", "السويداء 1940", "* 608 *", "8 IX 40"],
        ["POSTE AUX ARMEES", "فرنسا الحرة 1942", "F.F.L.", "14 V 42"],
      ],
    },
    {
      k: "sy",
      y: "1946 – 1958",
      t: "الجمهورية السورية",
      c: "#0e5249",
      p: "مع جلاء آخر جندي فرنسي في 17 نيسان 1946 صار «عيد الجلاء» موضوعاً ثابتاً على الطوابع. وفي هذه الفترة بدأ معرض دمشق الدولي سنة 1954، فصارت له طوابع وليبلات خاصة.",
    },
    {
      k: "uar",
      y: "1958 – 1961",
      t: "الجمهورية العربية المتحدة",
      c: "#a8352b",
      p: "خلال الوحدة مع مصر صدرت طوابع تحمل اسم الجمهورية العربية المتحدة، وكثير منها خاص بالإقليم السوري وبعملة سورية.",
    },
    {
      k: "sar",
      y: "1961 – اليوم",
      t: "الجمهورية العربية السورية",
      c: "#c29235",
      p: "منذ الانفصال صدرت آلاف الطوابع عن المناسبات والتراث والفنون والرياضة. ومع المرحلة الجديدة بدأت منذ 2025 إصدارات تحمل علم الاستقلال، وصارت القيم بالليرة السورية الجديدة.",
    },
  ];
  const total = M.stamps.filter(
    (s) => !s.hidden && M.catBy[s.cat] && (M.bookBy[M.catBy[s.cat].b] || {}).kind === "postal",
  ).length;
  const art = `<svg viewBox="0 0 420 260" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${PGDEF}
    <path d="M20 200 C 110 120, 170 230, 250 150 S 380 90, 405 60" fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-dasharray="6 7"/>
    ${perfSvg(18, 118, 92, 112, "#2f6b45", `<text x="64" y="182" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="El Messiri,serif">1918</text>`, -8)}
    ${perfSvg(160, 96, 96, 118, "#8a5a2b", `<text x="208" y="162" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="El Messiri,serif">1934</text>`, 4)}
    ${perfSvg(300, 30, 100, 124, "#c29235", `<text x="350" y="100" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="El Messiri,serif">2026</text>`, 9)}
    <g fill="none" stroke="var(--brand)" stroke-width="2" opacity=".7"><circle cx="128" cy="96" r="30"/><circle cx="128" cy="96" r="23"/><path d="M162 80q12-7 24 0t24 0M162 92q12-7 24 0t24 0M162 104q12-7 24 0t24 0"/></g>
    <text x="128" y="101" text-anchor="middle" font-size="13" fill="var(--brand)" font-family="El Messiri,serif">دمشق</text></svg>`;
  $("#app").innerHTML =
    pageHead(
      "تاريخ الطوابع السورية",
      PP("h:lede:p", "قصة الطوابع السورية باختصار، من آخر أيام العثمانيين حتى اليوم.") +
        `<p class="pg-count">بالكتالوج <b class="num">${total.toLocaleString("en")}</b> طابعاً بريدياً موزعة على هذه الفترات.</p>`,
      art,
    ) +
    `
    <div class="wrap pg">${pageNav("history")}${histSwitch()}
    <ol class="hx">${E.map((e, n) => {
      const b = B(e.k),
        cv = b && b.covers && b.covers[0];
      return `<li class="hx-i" style="--c:${e.c}"><div class="hx-y"><span class="num"${PX("h:" + e.k + ":y")}>${esc(PT("h:" + e.k + ":y", e.y))}</span></div><div class="hx-dot" aria-hidden="true"></div>
        <article class="hx-card">${cv != null ? `<span class="hx-st"><span data-ck="${cv}"></span></span>` : ""}<div>${PP("h:" + e.k + ":t", e.t, "h2")}${PP("h:" + e.k + ":p", e.p)}${e.l ? PL("h:" + e.k + ":l", e.l) : ""}${e.pm ? `<div class="hx-pm">${e.pm.map(([a, c, r, dt], n) => `<figure>${pmSvg(a, n, r, dt)}<figcaption>${esc(c)}</figcaption></figure>`).join("")}<small class="hx-pmn">رسم توضيحي لشكل الختم، والتاريخ فيه للمثال.</small></div>` : ""}${b && b.cnt ? `<button class="hx-go" data-h="b${b.i}">${b.cnt.toLocaleString("en")} طابع بالكتالوج، افتح الفترة ←</button>` : ""}</div></article></li>`;
    }).join("")}</ol>
    ${PP("h:note:p", "هذه لمحة مختصرة. التفاصيل الدقيقة لكل إصدار (التاريخ والأسنان والطباعة وأرقام الكتالوجات) موجودة في صفحة كل طابع.", "p", "pg-note")}</div>`;
  pageWire();
}

function histSwitch() {
  return `<div class="ctry pg-ctry" role="group" aria-label="البلد"><button data-cs="sy" aria-pressed="${CTRY === "sy"}">تاريخ الطوابع السورية</button><button data-cs="lb" aria-pressed="${CTRY === "lb"}">تاريخ الطوابع اللبنانية</button></div>`;
}
function pmSvg(txt, n, ar, dt) {
  const id = "pm" + Math.random().toString(36).slice(2, 7),
    rot = [-14, 9, -5, 16][n % 4],
    d =
      dt ||
      ["12", "3", "27", "8"][n % 4] +
        " " +
        ["VI", "XI", "II", "IX"][n % 4] +
        " " +
        ["08", "11", "96", "13"][n % 4],
    L = txt.length;
  return `<svg viewBox="0 0 120 120" width="104" height="104" direction="ltr" aria-label="${esc(txt)}" role="img"><defs><path id="${id}" d="M19 60 a41 41 0 1 1 82 0"/><path id="${id}b" d="M15 60 a45 45 0 0 0 90 0"/></defs>
  <g transform="rotate(${rot} 60 60)" fill="none" stroke="var(--pm)" stroke-width="2.4"><circle cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="31" stroke-width="1.4"/>
  <text font-family="Arial,sans-serif" font-weight="700" font-size="${L > 14 ? 9.5 : L > 9 ? 11 : 12.5}" letter-spacing="${L > 14 ? 0.4 : 1.5}" fill="var(--pm)" stroke="none" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${esc(txt)}</textPath></text>
  ${ar ? `<text font-family="${/[\u0600-\u06FF]/.test(ar) ? "Amiri,'Noto Naskh Arabic',serif" : "Arial,sans-serif"}" font-weight="700" font-size="${/[\u0600-\u06FF]/.test(ar) ? 13 : 11.5}" letter-spacing="${/[\u0600-\u06FF]/.test(ar) ? 0 : 1.5}" fill="var(--pm)" stroke="none" text-anchor="middle" direction="${/[\u0600-\u06FF]/.test(ar) ? "rtl" : "ltr"}"><textPath href="#${id}b" startOffset="50%">${esc(ar)}</textPath></text>` : ""}
  <text x="60" y="64" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="11" fill="var(--pm)" stroke="none">${d}</text>
  <path d="M38 50h44M38 70h44" stroke-width="1.2"/></g></svg>`;
}
function showHistoryLb() {
  view = { kind: "page" };
  document.body.classList.remove("home");
  const B = (k) => M.books.find((b) => b.key === k);
  const E = [
    {
      k: "lb-ott",
      b: null,
      y: "1841 – 1914",
      t: "البريد العثماني",
      c: "#6b5b3e",
      p: "افتُتح أول مكتب بريد عثماني للعموم في بيروت سنة 1841، بعد أن نظّمت الدولة العثمانية بريدها البري واحتكرت النقل إلى الداخل. ومنذ صدور أول طابع عثماني سنة 1863 صارت الطوابع العثمانية هي المستعملة في مدن لبنان وقراه، ولا يُعرف الطابع المستعمل هنا إلا من ختم مكتبه، لذلك يهتم الجامعون بالأختام أكثر من الطوابع نفسها.",
      l: [
        "1841: أول مكتب بريد عثماني مفتوح للعموم في بيروت.",
        "1863: أول طابع عثماني، واستُعمل في كل مكاتب البلاد.",
        "كثير من الأختام العثمانية في لبنان بلغتين، العثمانية والفرنسية، مثل «BEYROUTH».",
        "في بيروت أختام لفروع خاصة: محطة القطار «Gare» والمرفأ «Quais» وحديقة الحرية، وأختام بيضوية للفروع.",
        "لجبل لبنان نوع ختم خاص به استعمله نحو اثني عشر مكتباً مثل بحمدون، وأختام القرى الصغيرة مثل بيت شباب وصوفر وبعبدا نادرة جداً.",
        "من البلدات التي عُرفت لها أختام: طرابلس وصيدا وصور وزحلة وجونية وجزين وعاليه وبرمانا وبيت الدين ومرجعيون وراشيا وبعلبك.",
      ],
      pm: [
        ["BEYROUTH", "بيروت", "بيروت"],
        ["ZAHLE", "زحلة", "زحله"],
        ["TRIPOLI SYRIE", "طرابلس", "طرابلس"],
        ["SAIDA", "صيدا", "صيدا"],
      ],
    },
    {
      k: "lb-fpo",
      b: null,
      y: "1845 – 1914",
      t: "مكاتب البريد الأجنبية في بيروت",
      c: "#7a6a8a",
      p: "لأن بيروت ميناء كبير، فتحت فيها الدول الأوروبية مكاتب بريد تنقل البريد بحراً على سفنها، وكانت تبيع طوابعها الخاصة وتختمها بأختامها. ومنذ 1885 صارت هذه المكاتب توشّح طوابعها بقيمة بالقرش العثماني، وأغلقها العثمانيون كلها مع دخولهم الحرب العالمية الأولى سنة 1914.",
      l: [
        "النمسا: أقدمها، منذ 1845 مع شركة «لويد»، وطوابعها منذ 1864. أختامها «BERUTTI» بالإيطالية أولاً، ثم «BEIRUTH» ثم «BEIRUT ÖSTERR. POST».",
        "فرنسا: طوابعها مستعملة منذ 1857 وختمها «BEYROUTH». استعملت طوابع فرنسا العادية حتى 1884، ثم طوابع موشّحة بالقرش، ثم طوابع «LEVANT» الخاصة منذ 1902.",
        "روسيا: مكتب شركة الملاحة الروسية ROPiT منذ 1865، وكان وكلاؤها يختمون بريد السفن بالرقم 783. وفي 1909 وُشّحت طوابعها باسم «Beyrouth».",
        "مصر: مكتب قصير العمر بين 1870 و1872.",
        "بريطانيا: من 1873، طوابع بريطانية موشّحة بالقرش وختمها «BEYROUT».",
        "ألمانيا: من 1 آذار 1900، وختمها «BEIRUT DEUTSCHE POST»، وكان لإيطاليا مكتب أيضاً.",
      ],
      pm: [
        ["BEYROUTH", "فرنسا"],
        ["BEIRUT ÖSTERR. POST", "النمسا"],
        ["BEYROUT", "بريطانيا"],
        ["BEIRUT DEUTSCHE POST", "ألمانيا"],
      ],
    },
    {
      k: "lb-ww1",
      b: null,
      y: "1914 – 1918",
      t: "سنوات الحرب العالمية الأولى",
      c: "#5e4b3c",
      p: "بعد إغلاق المكاتب الأجنبية بقي البريد العثماني وحده. ولصعوبة طباعة طوابع جديدة وُشّحت طوابع قديمة بسنة إعادة الإصدار داخل هلال تحت نجمة، ثم صدرت سنة 1916 سلسلة عثمانية جديدة طُبعت في فيينا. وبقيت هذه الطوابع مستعملة حتى انسحاب العثمانيين في أواخر أيلول 1918.",
      l: [
        "من تلك السنوات بطاقات بريد عسكري أُرسلت من بعلبك وغيرها، ومنها بطاقة مؤرخة في 8 كانون الثاني 1918.",
        "وظهرت أختام لمكاتب لم تكن مسجّلة من قبل، مثل ختم دوما سنة 1917.",
      ],
    },
    {
      k: "lb-shared",
      b: "lb-shared",
      y: "1918 – 1923",
      t: "الفترة المشتركة مع سوريا",
      c: "#5b5a8f",
      p: "بعد خروج العثمانيين استُعملت الطوابع البريطانية ثم طوابع الحملة البريطانية E.E.F نحو سنة، ثم الطوابع الفرنسية الموشّحة بأحرف T.E.O أي «أراضي العدو المحتلة» منذ أواخر 1919. وبين 1920 و1922 وُشّحت بأحرف O.M.F أي «الاحتلال العسكري الفرنسي»، وفي 1923 بعبارة «Syrie – Grand Liban». وكانت كل هذه الطوابع مشتركة بين سوريا ولبنان.",
    },
    {
      k: "lb-gl",
      b: "lb-man",
      y: "1924 – 1926",
      t: "دولة لبنان الكبير",
      c: "#8a5a2b",
      p: "سنة 1924 انفصلت إدارة البريد اللبنانية عن السورية، فصدرت طوابع فرنسية موشّحة بعبارة «GRAND LIBAN» وبقيمة بالقرش، ثم بالفرنسية والعربية. وفي 1925 صدرت أول سلسلة لبنانية مصوّرة، وعليها الأرزة ومناظر بيروت وطرابلس وبعلبك وصور وصيدا وزحلة.",
      l: [
        "1924: أول طوابع بريد جوي، بتوشيح «Poste par Avion».",
        "1924: توشيح طوابع الألعاب الأولمبية في باريس.",
        "21 شباط 1925: قرار بطوابع أساسية خاصة لكل من سوريا ولبنان الكبير.",
        "1926: طوابع خيرية موشّحة لإعانة اللاجئين «Secours aux Réfugiés».",
      ],
    },
    {
      k: "lb-man",
      pk: ["1937", "الرئيس إده"],
      b: "lb-man",
      y: "1926 – 1943",
      t: "الجمهورية اللبنانية تحت الانتداب",
      c: "#a0662c",
      p: "قامت الجمهورية اللبنانية بدستور أيار 1926، فوُشّحت طوابع 1925 سنة 1927 بعبارة «République Libanaise»، وأُضيفت إليها «الجمهورية اللبنانية» بالعربية سنة 1928. ثم صدرت سنة 1930 أول طوابع أساسية باسم الجمهورية، وتتالت بعدها الإصدارات التذكارية والجوية.",
      l: [
        "1930: مؤتمر الحرير، من أوائل الطوابع التذكارية اللبنانية.",
        "1937: سلسلة الأرزة والرئيس إميل إده ومناظر محلية.",
        "1938: الذكرى العاشرة لأول خط جوي بين فرنسا ولبنان.",
        "1939: طوابع طُبعت في المطبعة الكاثوليكية في بيروت بدل باريس.",
      ],
    },
    {
      k: "lb-indep",
      b: "lb-ind",
      y: "1941 – 1946",
      t: "الاستقلال",
      c: "#b3262b",
      p: "أُعلن استقلال لبنان في تشرين الثاني 1941، وصدرت سنة 1942 طوابع الذكرى الأولى للإعلان. وفي 22 تشرين الثاني 1943 تحقق الاستقلال بعد أزمة اعتقال الرئيس بشارة الخوري ورفاقه، فصدرت سنة 1944 طوابع الذكرى الأولى لعودة الرئيس.",
      l: [
        "1945: أول طابع ضريبة بريدية لصالح الجيش، وهو طابع مالي موشّح.",
        "1946: العلم اللبناني على الطوابع أول مرة، في إصدار «النصر».",
        "1946: انضمام لبنان إلى الاتحاد البريدي العالمي.",
        "1947: طوابع جلاء القوات الأجنبية عن لبنان، وصار اسم «Liban» هو المكتوب على الطوابع.",
      ],
    },
    {
      k: "lb-gold",
      pk: ["1948", "لليونسكو"],
      b: null,
      y: "1947 – 1974",
      t: "العصر الذهبي",
      c: "#2e6b3f",
      p: "عرف لبنان في هذه الفترة أغزر إصداراته وأجملها: الأرزة والآثار والمصايف والمؤتمرات الدولية التي استضافتها بيروت. وكان البريد الجوي هو الغالب، ففي الستينات صدرت أغلب المجموعات بطوابع بريد جوي.",
      l: [
        "1948: الاجتماع الثالث لليونسكو في بيروت، وطوابع ضريبة بريدية لإعانة فلسطين.",
        "1950: مؤتمر المغتربين اللبنانيين.",
        "1956 – 1962: طوابع ضريبة بريدية لمنكوبي الزلزال ثم لإعادة الإعمار.",
        "1974: صدرت متأخرةً طوابع لمناسبات 1971 و1972، كأولمبياد ميونيخ.",
      ],
    },
    {
      k: "lb-war",
      pk: ["1983", "جبران"],
      b: null,
      y: "1975 – 1990",
      t: "الحرب الأهلية",
      c: "#5a5f66",
      p: "مع اندلاع الحرب سنة 1975 كادت الإصدارات تتوقف، فمرّت سنوات كاملة بلا طوابع جديدة، وكان أغلب ما صدر قليلاً أو توشيحاً لطوابع سابقة. وانتهى عهد طوابع البريد الجوي المنفصلة في أوائل الثمانينات.",
      l: [
        "1975: آخر إصدار قبل التوقف، «بيروت المدينة الجامعية».",
        "1976 – 1977: لا إصدارات، ثم عادت سنة 1978 بطوابع سابقة موشّحة بألوان مختلفة.",
        "1983: الذكرى المئوية لميلاد جبران خليل جبران.",
        "1988: صارت القيمة تُكتب بالليرة اللبنانية «L.L.» و«ل.ل».",
      ],
    },
    {
      k: "lb-post",
      pk: ["1993", "للاستقلال"],
      b: null,
      y: "1993 – 2018",
      t: "ما بعد الحرب وليبان بوست",
      c: "#1f5f8b",
      p: "بعد الحرب عادت الإصدارات تدريجياً، وفي 1998 تسلّمت شركة «ليبان بوست» الخاصة إدارة البريد بعقد تشغيل، وصارت هي التي تصمّم الطوابع وتصدرها. ومنذ ذلك الحين صار للبنان برنامج إصدارات سنوي فيه الشخصيات والتراث والطبيعة والمناسبات.",
      l: [
        "1993: الذكرى الخمسون للاستقلال.",
        "1999: توشيح طوابع 1993 – 1998 بزخرفة رباعية.",
        "منذ 2014: مشاركة في إصدارات «يوروميد» المتوسطية المشتركة.",
        "2016: الذكرى السبعون لانضمام لبنان إلى الاتحاد البريدي العالمي، وسلسلة شهداء الاستقلال.",
      ],
    },
    {
      k: "lb-crisis",
      pk: ["2020", "انفجار"],
      b: null,
      y: "2019 – اليوم",
      t: "زمن الأزمة",
      c: "#c29235",
      p: "مع الانهيار الاقتصادي منذ 2019 فقدت الليرة معظم قيمتها، فصارت قيم الطوابع بآلاف الليرات، ولجأ البريد إلى توشيح طوابع قديمة بقيم جديدة. ورغم ذلك استمرت الإصدارات التي توثّق أحداث البلد وشخصياته.",
      l: [
        "2020: طابع لإعادة إعمار بيروت بعد انفجار 4 آب، وآخر لأبطال جائحة كورونا، ومئوية لبنان الكبير.",
        "2021: النشيد الوطني اللبناني والأخوان رحباني.",
        "2025: توشيح عشرات الطوابع من إصدارات 2008 – 2012 بقيم جديدة، وسلسلة أساسية جديدة «قرى من لبنان»، ومعرض بيروت الأول للطوابع.",
        "2026: الرئيس جوزاف عون، وزيارة البابا لاون الرابع عشر.",
      ],
    },
  ];
  const firstB = new Set();
  const total = M.stamps.filter(
    (s) => !s.hidden && stampIn(s) && (M.bookBy[M.catBy[s.cat].b] || {}).kind === "postal",
  ).length;
  const art = `<svg viewBox="0 0 420 260" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${PGDEF}
    <path d="M20 200 C 110 120, 170 230, 250 150 S 380 90, 405 60" fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-dasharray="6 7"/>
    ${perfSvg(18, 118, 92, 112, "#8a5a2b", `<text x="64" y="182" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="El Messiri,serif">1924</text>`, -8)}
    ${perfSvg(160, 96, 96, 118, "#b3262b", `<text x="208" y="162" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="El Messiri,serif">1943</text>`, 4)}
    ${perfSvg(300, 30, 100, 124, "#2e6b3f", `<g fill="#fff"><path d="M350 58 l-16 26 h8 l-14 20 h44 l-14 -20 h8 z"/><rect x="347" y="104" width="6" height="12"/></g>`, 9)}
    <g fill="none" stroke="var(--brand)" stroke-width="2" opacity=".7"><circle cx="128" cy="96" r="30"/><circle cx="128" cy="96" r="23"/><path d="M162 80q12-7 24 0t24 0M162 92q12-7 24 0t24 0M162 104q12-7 24 0t24 0"/></g>
    <text x="128" y="101" text-anchor="middle" font-size="13" fill="var(--brand)" font-family="El Messiri,serif">بيروت</text></svg>`;
  $("#app").innerHTML =
    pageHead(
      "تاريخ الطوابع اللبنانية",
      PP(
        "hl:lede2:p",
        "قصة البريد والطوابع في لبنان على مدى قرنين تقريباً: من أول مكتب بريد عثماني في بيروت ومكاتب الدول الأجنبية، مروراً بالانتداب والاستقلال والعصر الذهبي والحرب، حتى أزمة اليوم.",
      ) +
        `<p class="pg-count">بالكتالوج <b class="num">${total.toLocaleString("en")}</b> طابعاً بريدياً لبنانياً.</p>`,
      art,
    ) +
    `
    <div class="wrap pg">${pageNav("history")}${histSwitch()}
    <ol class="hx">${E.map((e) => {
      const first = !!e.b && !firstB.has(e.b);
      if (first) firstB.add(e.b);
      const b = e.b && B(e.b);
      let cv = first && b && b.covers && b.covers[0];
      if (e.pk) {
        const s = M.stamps.find(
          (s) =>
            !s.hidden &&
            (s.img || Number.isInteger(s.i)) &&
            stampIn(s) &&
            String(M.groups[s.g].year || "") === e.pk[0] &&
            (M.groups[s.g].t || "").includes(e.pk[1]),
        );
        if (s) cv = s.k;
      }
      return `<li class="hx-i" style="--c:${e.c}"><div class="hx-y"><span class="num"${PX("hl:" + e.k + ":y")}>${esc(PT("hl:" + e.k + ":y", e.y))}</span></div><div class="hx-dot" aria-hidden="true"></div>
        <article class="hx-card">${cv || cv === 0 ? `<span class="hx-st"><span data-ck="${cv}"></span></span>` : ""}<div>${PP("hl:" + e.k + ":t", e.t, "h2")}${PP("hl:" + e.k + ":p", e.p)}${e.l ? PL("hl:" + e.k + ":l", e.l) : ""}${e.pm ? `<div class="hx-pm">${e.pm.map(([a, c, r, dt], n) => `<figure>${pmSvg(a, n, r, dt)}<figcaption>${esc(c)}</figcaption></figure>`).join("")}<small class="hx-pmn">رسم توضيحي لشكل الختم، والتاريخ فيه للمثال.</small></div>` : ""}${first && b && b.cnt ? `<button class="hx-go" data-h="b${b.i}">${b.cnt.toLocaleString("en")} طابع بالكتالوج، افتح الفترة ←</button>` : ""}</div></article></li>`;
    }).join("")}</ol>
    ${PP("hl:note:p", "التواريخ والأرقام مأخوذة من الكتالوجات ومن مراجع تاريخ البريد اللبناني. التفاصيل الدقيقة لكل إصدار موجودة في صفحة كل طابع.", "p", "pg-note")}</div>`;
  pageWire();
}

function showAbout() {
  view = { kind: "page" };
  document.body.classList.remove("home");
  const L = M.stamps.filter((s) => !s.hidden && M.catBy[s.cat]);
  const withImg = L.filter((s) => s.img || Number.isInteger(s.i)).length,
    withCn = L.filter((s) => s.cn && Object.keys(s.cn).length).length;
  const ys = L.map((s) => +String(s.ly || "").slice(0, 4)).filter((y) => y > 1800);
  const art = `<svg viewBox="0 0 420 260" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${PGDEF}
    ${perfSvg(70, 40, 150, 178, "#0e5249", `<g fill="none" stroke="#fff" stroke-width="2.4" opacity=".9"><path d="M98 180h94M110 180v-40h70v40M120 140l25-30 25 30"/><circle cx="145" cy="92" r="16"/></g><text x="145" y="206" text-anchor="middle" font-size="15" fill="#fff" font-family="El Messiri,serif">سورية</text>`, -6)}
    <g transform="translate(250 70) rotate(18)"><circle cx="50" cy="50" r="46" fill="rgb(255 255 255/.35)" stroke="var(--gold)" stroke-width="9"/><rect x="88" y="86" width="22" height="78" rx="9" transform="rotate(-45 99 125)" fill="var(--brand)"/></g>
    <g transform="translate(260 196) rotate(-12)"><path d="M0 0 L120 -8 L120 -2 L6 8 Z" fill="#9aa5a0"/><path d="M0 0 L120 8 L120 2 L6 -8 Z" fill="#b7c0bb"/></g></svg>`;
  $("#app").innerHTML =
    pageHead(
      "من نحن",
      PP(
        "a:lede:p",
        "كتالوج مصوّر ومجاني باللغة العربية لطوابع سوريا ولبنان، هدفه أن يجمع كل طابع في مكان واحد بصورته وأرقامه وقصته.",
      ),
      art,
    ) +
    `
    <div class="wrap pg">${pageNav("about")}
    <div class="ab-stats">${[
      [L.length, "طابع وليبل"],
      [withImg, "منها بالصورة"],
      [withCn, "بأرقام الكتالوجات"],
      [ys.length ? Math.max(...ys) - Math.min(...ys) + 1 : 0, "سنة من التاريخ"],
    ]
      .map(([n, t]) => `<div><b class="num">${Number(n).toLocaleString("en")}</b><span>${t}</span></div>`)
      .join("")}</div>
    <div class="pg-cols">
      <section class="pg-card">${PP("a:s1:t", "الفكرة", "h2")}${PP("a:s1:p", "بدأ الموقع كمشروع شخصي لجامع طوابع سوري أراد مرجعاً عربياً واضحاً لطوابع بلده، ثم اتسع ليشمل طوابع لبنان لما بين البلدين من تاريخ بريدي مشترك. معظم الكتالوجات العالمية بلغات أجنبية وأسعارها مرتفعة، والصور مبعثرة بين المواقع والمزادات، فجمعناها هنا مرتبة حسب الفترات والسنوات.")}</section>
      <section class="pg-card">${PP("a:s2:t", "ماذا تجد هنا", "h2")}${PL("a:s2", ["طوابع سوريا البريدية من 1916 حتى اليوم، والمالية، وليبلات معرض دمشق الدولي، وطوابع سندريلا.", "طوابع لبنان البريدية من 1924 حتى اليوم، والمالية وطوابع سندريلا، مع الطوابع المشتركة بين البلدين.", "أرقام كل طابع في كتالوجات سكوت وميشيل وإيفير وغيبونز، مع تاريخ الإصدار والأسنان والطباعة.", "«ألبومي» لتسجيل ما عندك وما ينقصك، وسوق للتجار، وبحث بالصورة."])}</section>
      <section class="pg-card">${PP("a:s3:t", "كيف نعمل", "h2")}${PP("a:s3:p", "كل طابع يُراجع على أكثر من كتالوج قبل نشره، والصور من مجموعتنا أو من مصادر موثوقة. إذا وجدت خطأ في رقم أو تاريخ أو صورة، أو عندك صورة لطابع ناقص، راسلنا ونصحّحه.")}</section>
      <section class="pg-card">${PP("a:s4:t", "الخصوصية", "h2")}${PL("a:s4", ["لا نطلب إلا البريد الإلكتروني لإنشاء الحساب، ولا نشاركه مع أحد.", "محتوى «ألبومي» خاص بك، ولا يراه غيرك.", "رقم التاجر يظهر على إعلاناته فقط ليتواصل معه الشاري.", "عداد الزوار يحسب عدد الزيارات فقط، دون أي معلومة عن الزائر."])}</section>
    </div>
    <section class="pg-contact"><div>${PP("a:c:t", "تواصل معنا", "h2")}${PP("a:c:p", "لملاحظة أو تصحيح أو صورة طابع ناقص.")}</div>${window.siteWaLink ? `<a class="wa" href="${siteWaLink("مرحباً، عندي ملاحظة على موقع الطوابع السورية: ")}" target="_blank" rel="noopener">راسلنا على واتساب</a>` : ""}</section>
    </div>`;
  pageWire();
}

function showSources() {
  view = { kind: "page" };
  document.body.classList.remove("home");
  const books = [
    ["Scott", "#9b2f2f", 70],
    ["Michel", "#1f4f8a", 62],
    ["Yvert & Tellier", "#c8a03a", 76],
    ["Stanley Gibbons", "#2d5b3b", 68],
    ["Maury", "#5b3f73", 56],
  ];
  let x = 40;
  const shelf = books
    .map(([n, c, h], i) => {
      const w = 48 + (i % 2) * 8,
        y = 214 - h * 2.2,
        s = `<g><rect x="${x}" y="${y}" width="${w}" height="${h * 2.2}" rx="4" fill="${c}"/><rect x="${x}" y="${y + 14}" width="${w}" height="5" fill="rgb(255 255 255/.35)"/><rect x="${x}" y="${y + h * 2.2 - 22}" width="${w}" height="5" fill="rgb(255 255 255/.35)"/><text transform="translate(${x + w / 2 + 5} ${y + h * 1.1}) rotate(-90)" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="Almarai,sans-serif">${n}</text></g>`;
      x += w + 8;
      return s;
    })
    .join("");
  const art = `<svg viewBox="0 0 420 260" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${PGDEF}
    <rect x="20" y="214" width="380" height="12" rx="3" fill="#8a5a2b"/><rect x="28" y="226" width="12" height="22" fill="#6e4720"/><rect x="380" y="226" width="12" height="22" fill="#6e4720"/>
    <g filter="url(#pgsh)">${shelf}</g>
    <g transform="translate(${x + 14} 120) rotate(14)"><rect width="74" height="94" rx="3" fill="#fffdf7" filter="url(#pgsh)"/><rect x="8" y="8" width="58" height="78" fill="var(--brand)"/><text x="37" y="54" text-anchor="middle" font-size="16" fill="#fff" font-family="El Messiri,serif">سورية</text></g></svg>`;
  const S = [
    [
      "Scott Standard Postage Stamp Catalogue",
      "الكتالوج الأمريكي الأوسع انتشاراً. نعتمد ترقيمه كترقيم أساسي لأغلب الطوابع البريدية.",
    ],
    ["Michel", "الكتالوج الألماني، ومعروف بدقته في تفاصيل الأسنان والطباعة والأنواع."],
    ["Yvert et Tellier", "الكتالوج الفرنسي، وهو المرجع الأهم لطوابع فترة الاحتلال والانتداب الفرنسي."],
    ["Stanley Gibbons", "الكتالوج البريطاني، ويُستعمل كثيراً عند الجامعين في الشرق الأوسط."],
    ["Maury", "كتالوج فرنسي متخصص، نذكر أرقامه لبعض الإصدارات القديمة."],
    [
      "Colnect",
      "كتالوج إلكتروني يشارك فيه الهواة. نستفيد منه في تفاصيل الإصدار مثل التاريخ والقياس والمصمّم، ونراجعها مع الكتالوجات المطبوعة.",
    ],
    [
      "مجموعتنا والهواة",
      "صور كثير من الطوابع من مجموعتنا الخاصة، ومن جامعين ساعدونا بصور طوابعهم. وحيث لا تتوفر صورة نذكر ذلك بوضوح.",
    ],
  ];
  $("#app").innerHTML =
    pageHead("المصادر", PP("s:lede:p", "المراجع التي نعتمد عليها في ترقيم الطوابع ومعلوماتها وصورها."), art) +
    `
    <div class="wrap pg">${pageNav("sources")}
    <div class="src-grid">${S.map(([t, d], i) => `<section class="pg-card src">${PP("s:" + i + ":t", t, "h2")}${PP("s:" + i + ":p", d)}</section>`).join("")}</div>
    ${PP("s:note:p", "أرقام الكتالوجات مذكورة للتعريف بالطابع فقط، وحقوقها محفوظة لأصحابها. لا ننقل الأسعار ولا صفحات الكتالوجات.", "p", "pg-note")}</div>`;
  pageWire();
}

function openMoreSheet() {
  let ov = document.getElementById("moresh");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "moresh";
    ov.className = "moresh";
    document.body.appendChild(ov);
  }
  const L = [
    ["history", "تاريخ الطوابع السورية", "من العهد العثماني لليوم"],
    ["about", "من نحن", "فكرة الموقع والخصوصية والتواصل"],
    ["sources", "المصادر", "الكتالوجات والمراجع"],
    ["imgs", "ابحث بصورة الطابع", "صوّر طابع لتعرف شو هو"],
  ];
  ov.innerHTML = `<div class="moresh-b" role="dialog" aria-label="المزيد"><span class="moresh-h" aria-hidden="true"></span>${L.map(([k, n, d]) => `<button data-mo="${k}"><b>${n}</b><small>${d}</small></button>`).join("")}</div>`;
  ov.hidden = false;
  requestAnimationFrame(() => ov.classList.add("on"));
  const close = () => {
    ov.classList.remove("on");
    setTimeout(() => (ov.hidden = true), 200);
  };
  ov.onclick = (e) => {
    const b = e.target.closest("[data-mo]");
    if (b) {
      close();
      if (b.dataset.mo === "imgs") openImgSearch();
      else go(b.dataset.mo);
      return;
    }
    if (e.target === ov) close();
  };
}

const STAMPMARK = (cls) =>
  `<svg class="${cls}" viewBox="0 0 64 76" aria-hidden="true"><path d="${(() => {
    let d = "M4 4";
    const W = 56,
      H = 68,
      r = 2.6,
      g = 8;
    for (let x = 4 + g; x <= 4 + W; x += g) d += ` L${x - g / 2 - r} 4 A${r} ${r} 0 0 0 ${x - g / 2 + r} 4`;
    d += ` L60 4`;
    for (let y = 4 + g; y <= 4 + H; y += g) d += ` L60 ${y - g / 2 - r} A${r} ${r} 0 0 0 60 ${y - g / 2 + r}`;
    d += " L60 72";
    for (let x = 60 - g; x >= 4; x -= g) d += ` L${x + g / 2 + r} 72 A${r} ${r} 0 0 0 ${x + g / 2 - r} 72`;
    d += " L4 72";
    for (let y = 72 - g; y >= 4; y -= g) d += ` L4 ${y + g / 2 + r} A${r} ${r} 0 0 0 4 ${y + g / 2 - r}`;
    return d + " Z";
  })()}" fill="#fffdf7" stroke="var(--gold)" stroke-width="1.2"/><rect x="11" y="11" width="42" height="54" rx="1" fill="var(--brand)"/><g fill="none" stroke="#fffdf7" stroke-width="1.6" opacity=".95"><path d="M18 52 L32 22 L46 52 Z"/><path d="M24 44 h16 M27 37 h10"/></g><circle cx="44" cy="20" r="5" fill="var(--gold)"/></svg>`;
document.querySelectorAll(".bmark").forEach((e) => (e.innerHTML = STAMPMARK("bm")));
function heroArt() {
  const sar = M.books.find((b) => b.key === "sar");
  if (!sar) return "";
  const L = M.stamps
    .filter((s) => !s.hidden && (s.img || Number.isInteger(s.i)) && M.catBy[s.cat]?.b === sar.i)
    .sort((a, b) =>
      ((b.ci && b.ci.d) || M.groups[b.g].year || "").localeCompare(
        (a.ci && a.ci.d) || M.groups[a.g].year || "",
      ),
    );
  const pick = [];
  const gs = new Set();
  for (const s of L) {
    if (gs.has(s.g)) continue;
    gs.add(s.g);
    pick.push(s);
    if (pick.length === 3) break;
  }
  if (pick.length < 3) return "";
  return `<div class="hero-art" aria-hidden="true">${pick.map((s, n) => `<span class="perf a${n + 1}"><span data-ck="${s.k}"></span></span>`).join("")}</div>`;
}
function layoutGroups() {
  const b = document.getElementById("body");
  if (!b || b.querySelector(":scope>.tblwrap,:scope>.apages")) return;
  b.querySelectorAll(":scope>.grp").forEach((g) => {
    const grid = g.querySelector(":scope>.grid");
    const n = grid ? grid.querySelectorAll(":scope>.st").length : 0;
    const wide =
      !!g.querySelector(":scope .grp.sub") || !!g.querySelector(":scope>.gnote") || n === 0 || n > 4;
    const tsp = g.querySelector(":scope>h3>span[data-tx]"),
      tl = tsp ? tsp.textContent.trim().length : 0;
    if (tsp && !tsp.title) tsp.title = tsp.textContent.trim();
    g.classList.toggle("gwide", wide);
    g.style.setProperty("--n", Math.max(1, n, wide ? 1 : Math.min(2, Math.ceil(tl / 34))));
  });
  const kids = [...b.children];
  const need = [];
  kids.forEach((el, i) => {
    if (
      (el.classList.contains("yearsep") || el.classList.contains("gwide")) &&
      i > 0 &&
      !kids[i - 1].classList.contains("gfill") &&
      !kids[i - 1].classList.contains("gwide") &&
      !kids[i - 1].classList.contains("yearsep")
    )
      need.push(el);
  });
  need.forEach((el) => el.insertAdjacentHTML("beforebegin", '<i class="gfill" aria-hidden="true"></i>'));
  const last = b.lastElementChild;
  if (last && !last.classList.contains("gfill") && b.querySelector(":scope>.grp"))
    b.insertAdjacentHTML("beforeend", '<i class="gfill" aria-hidden="true"></i>');
}
let _lgT = 0;
new MutationObserver(() => {
  clearTimeout(_lgT);
  _lgT = setTimeout(layoutGroups, 30);
}).observe(document.getElementById("app") || document.body, { childList: true, subtree: true });
addEventListener("resize", () => {
  clearTimeout(_lgT);
  _lgT = setTimeout(layoutGroups, 80);
});
function homeLatest() {
  const sar = M.books.find((b) => b.key === CTRYS[CTRY].modern);
  if (!sar) return "";
  const gd = new Map();
  M.stamps.forEach((s) => {
    if (s.hidden || M.catBy[s.cat]?.b !== sar.i) return;
    const d = (s.ci && s.ci.d) || M.groups[s.g].year || "";
    const o = gd.get(s.g) || { d: "", L: [] };
    if (d > o.d) o.d = d;
    o.L.push(s);
    gd.set(s.g, o);
  });
  const gs = [...gd.entries()]
    .filter(([g, o]) => o.L.some((s) => s.img || Number.isInteger(s.i)))
    .sort((a, b) => b[1].d.localeCompare(a[1].d))
    .slice(0, 10);
  if (!gs.length) return "";
  const tiles = gs
    .map(([g, o]) => {
      const s = o.L.find((x) => x.img || Number.isInteger(x.i));
      return `<button class="lt" data-lt="${s.k}" data-ltg="${g}"><span class="perf"><span data-ck="${s.k}"></span></span><b>${esc(M.groups[g].t)}</b><small><bdi dir="ltr">${esc((o.d || "").slice(0, 10))}</bdi> · ${o.L.length} ${o.L.length > 2 && o.L.length < 11 ? "طوابع" : "طابع"}</small></button>`;
    })
    .join("");
  return `<section class="latest" aria-labelledby="lt-h"><div class="latest-h"><h2 id="lt-h">أحدث الإصدارات</h2><button class="more" data-ltb="${sar.i}">عرض الكل ←</button></div><div class="latest-b"><div class="rail">${tiles}</div></div></section>`;
}
function homeTimeline() {
  const keys = CTRYS[CTRY].tl,
    cols = CTRYS[CTRY].cols;
  const bs = keys.map((k) => M.books.find((b) => b.key === k)).filter((b) => b && b.y0);
  if (!bs.length) return "";
  const lo = Math.min(...bs.map((b) => b.y0)),
    hi = Math.max(...bs.map((b) => b.y1));
  return `<section class="sec"><div class="sec-h"><h2>تاريخ الطوابع ${CTRYS[CTRY].adj}</h2><p>اضغط على أي فترة للدخول إليها، أو <button class="sall" data-go2="history">اقرأ القصة كاملة</button></p></div>
    <div class="tl">${bs.map((b) => `<button data-tlb="${b.i}" style="--c:${cols[b.key]};--w:${Math.round(Math.sqrt(Math.max(2, b.y1 - b.y0 + 1)) * 10)}"><b>${esc(b.n)}</b><span class="num"><bdi dir="ltr">${b.y0}–${b.y1}</bdi> · ${b.cnt.toLocaleString("en")} طابع</span></button>`).join("")}</div>
    <div class="tl-l num"><span>${lo}</span><span>${hi}</span></div></section>`;
}
function homeRecent() {
  const seen = new Set(),
    L = [];
  const cu = M.stamps
    .filter((s) => s.custom && !s.hidden && s.img)
    .sort((a, b) => ((ED.stamps[b.eid] || {}).o || 0) - ((ED.stamps[a.eid] || {}).o || 0));
  cu.forEach((s) => {
    if (!seen.has(s.id)) {
      seen.add(s.id);
      L.push(s);
    }
  });
  Object.keys(ED.imgs || {})
    .reverse()
    .forEach((id) => {
      const s = M.stamps.find((x) => x.id === id);
      if (s && !s.hidden && !seen.has(id)) {
        seen.add(id);
        L.push(s);
      }
    });
  if (!L.length) return "";
  return `<section class="sec"><div class="sec-h"><h2>آخر الإضافات</h2><p>طوابع وصور أضيفت حديثاً</p></div>
    <div class="recent">${L.slice(0, 12)
      .map(
        (s) =>
          `<button class="rc" data-rc="${s.k}"><span class="im"><img src="${s.img}" alt="" loading="lazy"></span><b>${esc(s.v || "")}</b><small>${esc(M.groups[s.g].t)}</small></button>`,
      )
      .join("")}</div></section>`;
}
function showHome(anchor) {
  view = { kind: "home" };
  const years = M.cats
    .filter((c) => bookIn(M.bookBy[c.b]) || (c.shared && CTRY === "lb"))
    .flatMap((c) => [c.y0, c.y1])
    .filter(Boolean);
  const card = (
    c,
  ) => `<button class="card" data-c="${c.i}">${editing ? `<span class="cedit" data-cedit="${c.i}" role="button" title="تعديل القسم أو حذفه" aria-label="تعديل القسم أو حذفه">✎</span>` : ""}<span class="im" ${!c.cover && c.coverK != null ? `data-ck="${c.coverK}"` : ""}>${c.cover ? `<img src="${c.cover}" alt="" loading="lazy">` : c.coverK == null ? '<span class="nocov">لا توجد صور بعد</span>' : ""}</span>
    <span class="bd"><span class="t"${tx(c.tk + ":n")}>${esc(c.n)}</span><span class="d"${tx(c.tk + ":d")}>${esc(c.d)}</span>
    <span class="mt"><span class="c num">${c.cnt.toLocaleString("en")} طابع</span><span class="num">${c.y0 ? `<bdi dir="ltr">${c.y0 === c.y1 ? c.y0 : c.y0 + "–" + c.y1}</bdi>` : "بدون تاريخ"}</span></span></span></button>`;
  $("#app").innerHTML = `<section class="hero hero-m">${MOSAIC}<div class="wrap"><div class="hero-t">
      ${STAMPMARK("hero-mark")}
      <h1 class="wm"${tx("site:n")}>${esc(T("site:n", "الطوابع السورية"))}</h1>
      <div class="ctry hero-ctry" role="group" aria-label="اختر البلد"><button data-cs="sy" aria-pressed="${CTRY === "sy"}">طوابع سوريا</button><button data-cs="lb" aria-pressed="${CTRY === "lb"}">طوابع لبنان</button></div>
      <p${tx("hero:p")}>${esc(T("hero:p", "كتالوج مصوّر لطوابع سوريا ولبنان: البريدية والمالية وطوابع سندريلا، مع صورة كل طابع وأرقامه في الكتالوجات وسنة إصداره."))}</p>
      <label class="hsearch"><span hidden>بحث</span><input id="hq" type="search" placeholder="ابحث بالفئة أو الرقم أو اسم المجموعة، مثل: مكافحة السل 1955" autocomplete="off">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></label>
      <button type="button" class="imgs-cta" data-imgs><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><span>عندك طابع وما بتعرفو؟ ابحث بصورتو</span></button>
    </div></div></section>
    <div class="wrap">
      ${homeLatest()}
      ${homeTimeline()}
      <section class="sec disc"><div class="sec-h"><h2>اعرف أكتر</h2></div><div class="disc-g">
        <button class="disc-c" data-go2="history" style="--c:#8a5a2b"><svg viewBox="0 0 120 80" aria-hidden="true"><path d="M8 60 C 35 30, 55 75, 80 40 S 110 20, 114 12" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 5"/><rect x="6" y="38" width="26" height="32" rx="2" fill="#2f6b45" transform="rotate(-8 19 54)"/><rect x="46" y="30" width="26" height="32" rx="2" fill="#8a5a2b" transform="rotate(5 59 46)"/><rect x="86" y="8" width="26" height="32" rx="2" fill="#c29235" transform="rotate(9 99 24)"/></svg><b>تاريخ الطوابع السورية</b><span>من العهد العثماني لليوم، بسبع محطات.</span></button>
        <button class="disc-c" data-go2="about" style="--c:#0e5249"><svg viewBox="0 0 120 80" aria-hidden="true"><rect x="20" y="10" width="46" height="58" rx="2" fill="#0e5249" transform="rotate(-6 43 39)"/><circle cx="80" cy="34" r="18" fill="rgb(255 255 255/.4)" stroke="#c29235" stroke-width="5"/><rect x="92" y="46" width="8" height="28" rx="3" fill="#0e5249" transform="rotate(-45 96 60)"/></svg><b>من نحن</b><span>فكرة الموقع، وكيف نعمل، والخصوصية.</span></button>
        <button class="disc-c" data-go2="sources" style="--c:#1f4f8a"><svg viewBox="0 0 120 80" aria-hidden="true"><rect x="10" y="70" width="100" height="5" fill="#8a5a2b"/><rect x="18" y="18" width="16" height="52" fill="#9b2f2f"/><rect x="37" y="24" width="16" height="46" fill="#1f4f8a"/><rect x="56" y="14" width="16" height="56" fill="#c8a03a"/><rect x="75" y="22" width="16" height="48" fill="#2d5b3b"/><rect x="94" y="30" width="14" height="40" fill="#5b3f73"/></svg><b>المصادر</b><span>الكتالوجات والمراجع اللي منعتمد عليها.</span></button>
      </div></section>
      <section class="sec"><div class="kpis">
        <div><b class="num">${M.stamps.filter((s) => !s.hidden && stampIn(s)).length.toLocaleString("en")}</b><span>طابع ${CTRYS[CTRY].adj.replace(/ة$/, "")} في الكتالوج</span></div>
        <div><b class="num">${M.stamps.filter((s) => !s.hidden && stampIn(s) && (s.img || Number.isInteger(s.i))).length.toLocaleString("en")}</b><span>طابع مصوّر</span></div>
        <div><b class="num">${M.books.filter((b) => b.cnt && bookIn(b)).length}</b><span>كتالوج</span></div>
        <div><b class="num"><bdi dir="ltr">${Math.min(...years)}–${Math.max(...years)}</bdi></b><span>الفترة</span></div></div></section>
      <section class="sec" id="sections">
        <div class="sec-h"><h2>الكتالوجات</h2></div>
        <div class="cards books kinds">${KORDER.filter((k) => editing || kindBooks(k).some((b) => b.cnt))
          .map(kindCard)
          .join(
            "",
          )}${editing ? '<button class="card addcat" id="addkind"><span class="plus">＋</span>إضافة تصنيف جديد</button>' : ""}</div></section>
      <section class="about" id="info"><h3>عن الكتالوج</h3>
        <p>يضمّ الموقع الطوابع البريدية السورية مقسّمةً حسب الفترة، والطوابع المالية موزّعةً على ستة كتالوجات، وليبلات معرض دمشق الدولي، وطوابع سندريلا، ومرتّبةً داخل كل كتالوج في أقسامه ومجموعاته الأصلية، ولكل طابع صورته وفئته ورقمه وسنة إصداره.</p>
        <p><span class="badge f">فرق</span> طابع له أكثر من نوع أو يختلف عن طوابع مشابهة في اللون أو التوشيح أو الورق، ويظهر شرح الفرق في «دليل الفروقات» عند فتح الطابع.</p>
        <p><span class="badge e">خطأ</span> طابع فيه خطأ في الطباعة أو التخريم أو التوشيح، وتشير الأسهم في الصورة إلى موضع الخطأ، ويظهر شرحه عند فتح الطابع.</p>
      </section>
    </div>`;
  const hq = $("#hq");
  hq.addEventListener("input", () => {
    $("#q").value = hq.value;
    schedule();
  });
  $("#app")
    .querySelectorAll("[data-kind]")
    .forEach(
      (x) =>
        (x.onclick = (e) => {
          if (e.target.closest("[data-delk]")) {
            e.stopPropagation();
            delKind(x.dataset.kind);
            return;
          }
          go("k-" + x.dataset.kind);
        }),
    );
  if ($("#addkind")) $("#addkind").onclick = () => openCardAdd("kind");
  $("#app")
    .querySelectorAll("[data-lt]")
    .forEach(
      (x) =>
        (x.onclick = () => {
          const g = +x.dataset.ltg,
            L = M.stamps.filter((t) => t.g === g && !t.hidden);
          openLB(+x.dataset.lt, L);
        }),
    );
  $("#app")
    .querySelectorAll("[data-ltb],[data-tlb]")
    .forEach((x) => (x.onclick = () => go("b" + (x.dataset.ltb || x.dataset.tlb))));
  $("#app")
    .querySelectorAll("[data-go2]")
    .forEach((x) => (x.onclick = () => go(x.dataset.go2)));
  $("#app")
    .querySelectorAll("[data-rc]")
    .forEach(
      (x) =>
        (x.onclick = () => {
          const s = M.stamps[+x.dataset.rc];
          openLB(s.k, [s]);
        }),
    );
  if ($("#bkreset"))
    $("#bkreset").onclick = async () => {
      try {
        delete ED.catmeta.books;
        await saveDoc("catmeta", "books", null);
        applyEdits();
        const y = scrollY;
        showHome();
        scrollTo(0, y);
        toast("استُعيد الترتيب الأصلي");
      } catch (e) {}
    };
  fillCovers($("#app"));
  if (anchor === "sections" || anchor === "info") {
    const el = document.getElementById(anchor);
    scrollTo(0, el.getBoundingClientRect().top + scrollY - $("#top").offsetHeight - 16);
  } else scrollTo(0, 0);
}

function cmpArr(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
const gSibKey = (gi) => {
  const g = M.groups[gi];
  return g.parent != null
    ? M.groups[g.parent].id
    : "cat:" + (M.catBy[g.cat] ? catRef(M.catBy[g.cat]) : g.cat);
};
const gsort = (gi) => {
  const o = ED.gorder[gSibKey(gi)];
  const i = o ? o.indexOf(M.groups[gi].id) : -1;
  return i >= 0 ? i : 1e6 + M.gkey(gi);
};
const stampKey = (s) => M.gpath(s.g).flatMap((gi) => [gsort(gi), gi]);
async function placeGroup(gi, t, mode) {
  try {
    if (mode === "in") {
      await setGroupParent(gi, t);
      return;
    }
    const tg = M.groups[t],
      np = tg.parent;
    const g = M.groups[gi];
    if (np == null) {
      if (ED.gparent[g.id] != null) {
        delete ED.gparent[g.id];
        await saveDoc("gparent", safeId(g.id), null);
      }
    } else {
      const to = M.groups[np].id;
      ED.gparent[g.id] = to;
      await saveDoc("gparent", safeId(g.id), { gid: g.id, to });
    }
    applyEdits();
    if (np == null && M.groups[gi].cat !== tg.cat) {
      await moveGroupRaw(gi, catRef(M.catBy[tg.cat]));
      applyEdits();
    }
    const key = gSibKey(t);
    const sib = M.groups
      .map((x, i) => i)
      .filter((i) => i !== gi && gSibKey(i) === key && M.stamps.some((s) => M.gpath(s.g).includes(i)));
    sib.sort((a, b) => gsort(a) - gsort(b) || a - b);
    const at = sib.indexOf(t) + (mode === "after" ? 1 : 0);
    sib.splice(at, 0, gi);
    ED.gorder[key] = sib.map((i) => M.groups[i].id);
    await saveDoc("gorder", safeId(key), { key, ids: ED.gorder[key] });
    applyEdits();
    const y = scrollY;
    route();
    scrollTo(0, y);
    toast("نُقلت المجموعة");
  } catch (e) {}
}
async function moveGroupOrder(gi, d) {
  const key = gSibKey(gi),
    g = M.groups[gi];
  const sib = M.groups
    .map((x, i) => i)
    .filter(
      (i) =>
        gSibKey(i) === key &&
        M.groups[i].cat === g.cat &&
        (g.parent != null || M.groups[i].year === g.year) &&
        M.stamps.some((s) => M.gpath(s.g).includes(i)),
    );
  sib.sort((a, b) => gsort(a) - gsort(b) || a - b);
  const k = sib.indexOf(gi),
    j = k + d;
  if (k < 0 || j < 0 || j >= sib.length) {
    toast(d < 0 ? "هذه أول مجموعة" : "هذه آخر مجموعة");
    return;
  }
  [sib[k], sib[j]] = [sib[j], sib[k]];
  const prev = (ED.gorder[key] || []).filter((id) => !sib.some((i) => M.groups[i].id === id));
  ED.gorder[key] = [...sib.map((i) => M.groups[i].id), ...prev];
  try {
    await saveDoc("gorder", safeId(key), { key, ids: ED.gorder[key] });
  } catch (e) {
    return;
  }
  applyEdits();
  route();
  setTimeout(() => {
    const h = document.querySelector(`[data-gh="${gi}"]`);
    if (h) h.scrollIntoView({ block: "center" });
  }, 30);
}
function catYears(ci) {
  const ys = [...new Set(M.stamps.filter((s) => s.cat === ci).map((s) => s.ly))];
  ys.sort((a, b) => yearKey(a) - yearKey(b));
  return ys;
}
function showCat(ci, yi) {
  const c = M.catBy[ci];
  if (!c) return showHome();
  if (!(c.shared && CTRY === "lb") && !bookIn(M.bookBy[c.b])) setCtry(M.bookBy[c.b].country || "sy");
  const ys = catYears(ci),
    all = yi == null || yi === "all",
    y = all ? -1 : Math.min(+yi, ys.length - 1);
  const inCat = M.stamps.filter((s) => s.cat === ci);
  const sk = (a, b) =>
    yearKey(a.ly) - yearKey(b.ly) || cmpArr(stampKey(a), stampKey(b)) || a.ord - b.ord || a.k - b.k;
  const list = all ? inCat.slice().sort(sk) : inCat.filter((s) => s.ly === ys[y]).sort(sk);
  const same = view && view.kind === "cat" && view.ci === ci;
  view = { kind: "cat", ci };
  const href = (k) => "c" + ci + "-y" + k,
    cnt = (yy) => inCat.filter((s) => s.ly === yy).length;
  const ngroups = new Set(inCat.map((s) => s.g)).size;
  const prevBtn = `<button class="pbtn" data-h="${y > 0 ? href(y - 1) : ""}" ${all || y <= 0 ? "disabled" : ""}>→ ${y > 0 && !all ? yl(ys[y - 1]) : "السابقة"}</button>`;
  const nextBtn = `<button class="pbtn" data-h="${y < ys.length - 1 ? href(y + 1) : ""}" ${all || y >= ys.length - 1 ? "disabled" : ""}>${y < ys.length - 1 && !all ? yl(ys[y + 1]) : "التالية"} ←</button>`;
  const sib = (() => {
    if (c.parent != null && M.catBy[c.parent]) return M.catBy[c.parent].kids;
    const bc = M.bookBy[c.b].cats.filter((x) => x.parent == null),
      ps = [...new Set(bc.map((x) => x.p || ""))];
    return ps.flatMap((p) => bc.filter((x) => (x.p || "") === p));
  })();
  const si = sib.indexOf(c),
    pc = si > 0 ? sib[si - 1] : null,
    nc = si >= 0 && si < sib.length - 1 ? sib[si + 1] : null;
  const cnav =
    sib.length > 1
      ? `<nav class="cnav" aria-label="التنقل بين البطاقات"><button class="cnb" ${pc ? `data-h="c${pc.i}" title="${esc(pc.n)}"` : "disabled"}><span aria-hidden="true">→</span><span class="t">${pc ? esc(pc.n) : "السابقة"}</span></button><button class="cnb" ${nc ? `data-h="c${nc.i}" title="${esc(nc.n)}"` : "disabled"}><span class="t">${nc ? esc(nc.n) : "التالية"}</span><span aria-hidden="true">←</span></button></nav>`
      : "";
  $("#app").innerHTML = `<div class="wrap">
    <div class="crumbs"><button data-h="">الرئيسية</button><span>/</span>${kindBooks(kindOf(M.bookBy[c.b])).length > 1 ? `<button data-h="k-${kindOf(M.bookBy[c.b])}">${esc(KIND[kindOf(M.bookBy[c.b])].n)}</button><span>/</span>` : ""}<button data-h="b${c.b}">${esc(M.bookBy[c.b].n)}</button><span>/</span>${(() => {
      const a = [];
      let x = c;
      while (x.parent != null && M.catBy[x.parent]) {
        x = M.catBy[x.parent];
        a.unshift(x);
      }
      return a.map((x) => `<button data-h="c${x.i}">${esc(x.n)}</button><span>/</span>`).join("");
    })()}<span>${esc(c.n)}</span></div>
    <div class="phead"><div><h1${tx(c.tk + ":n")}>${esc(c.n)}</h1><p${tx(c.tk + ":d")}>${esc(c.d) || (editing ? "＋ وصف" : "")}</p>${editing ? '<div class="catmenu"><button id="cedit">تعديل اسم القسم أو حذفه</button><button id="gnew">＋ مجموعة جديدة</button></div>' : ""}</div>
      <div class="facts">${progHTML(inCat)}<div><b class="num">${c.cnt}</b>طابع</div><div><b class="num">${ngroups}</b>مجموعة</div><div><b class="num">${ys.length}</b>سنة</div></div></div>
    ${c.kids.length || editing ? `<section class="sec kidsec" style="padding-top:6px">${c.kids.length ? '<div class="sec-h"><div><h2>البطاقات الداخلية</h2></div></div>' : ""}${editing && c.kids.length ? '<p class="droproot">اسحب بطاقة إلى هنا لإخراجها وجعلها بطاقة رئيسية في الكتالوج</p>' : ""}<div class="cards">${c.kids.map(catCard).join("")}${editing ? '<button class="card addcat" id="addkid"><span class="plus">＋</span>إضافة بطاقة داخلية</button>' : ""}</div></section>` : ""}
    <div class="layout">
      <section>
        <div class="yhead"><div><h2>${all ? "كل السنوات" : yl(ys[y])}</h2><div class="cnt num">${list.length} طابع</div></div>
          <div class="ypick"><button class="ybtn" id="ybtn" aria-haspopup="listbox" aria-expanded="false"><span>السنة: ${all ? "كل السنوات" : yl(ys[y])}</span><span aria-hidden="true">▾</span></button>
            <div class="ypop" id="ypop" hidden><input id="yin" type="search" placeholder="اكتب السنة…" inputmode="numeric" autocomplete="off">
              <div class="yopts" role="listbox"><button data-h="${href("all")}" data-yt="كل السنوات" aria-current="${all}"><span>كل السنوات</span><span class="num">${inCat.length}</span></button>${ys.map((yy, k) => `<button data-h="${href(k)}" data-yt="${esc(yy)}" aria-current="${!all && k === y}"><span>${yl(yy)}</span><span class="num">${cnt(yy)}</span></button>`).join("")}</div>
              <p class="ynone" hidden>لا توجد طوابع في هذه السنة</p></div></div>
          <div class="pager">${prevBtn}${nextBtn}</div></div>
        ${editing ? "" : `<div class="vtools"><div class="seg" role="group" aria-label="طريقة العرض"><button data-vm="cards" aria-pressed="${VM.mode !== "table"}">بطاقات</button><button data-vm="table" aria-pressed="${VM.mode === "table"}">جدول</button><button data-vm="album" aria-pressed="${VM.mode === "album"}">ألبوم</button></div><button type="button" class="vbtn vmore" aria-expanded="false">⋯ أدوات</button><div class="seg vx" role="group" aria-label="حجم الصور"${VM.mode !== "cards" ? " hidden" : ""}><button data-vz="s" aria-pressed="${VM.size === "s"}">صغير</button><button data-vz="m" aria-pressed="${VM.size === "m"}">وسط</button><button data-vz="l" aria-pressed="${VM.size === "l"}">كبير</button></div><label class="vf vx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 5h16l-6 7v6l-4 2v-8z"/></svg><input id="vf" type="search" placeholder="فلترة: قيمة، اسم، رقم سكوت…" value="${esc(VF.q)}" autocomplete="off" aria-label="فلترة الطوابع في هذه الصفحة"></label><button class="vbtn vx" id="vimg" aria-pressed="${VF.img}">بصور بس</button><span class="sp"></span><button class="vbtn vx" id="vplay">▶ عرض شرائح</button><button class="vbtn vx" id="vprint">طباعة الناقص</button></div>`}
        <div id="body" data-sz="${VM.size}"></div>
        ${all ? "" : `<div class="pager bottom">${prevBtn}${nextBtn}</div>`}
      </section></div>${cnav}</div>`;
  $("#app")
    .querySelectorAll("[data-h]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (!b.disabled) go(b.dataset.h);
        }),
    );
  if ($("#cedit")) $("#cedit").onclick = () => openCatEdit(c);
  wireCatCards($(".kidsec") || document.createElement("div"));
  if (window.albCardSelMark) albCardSelMark($("#app"));
  fillCovers($(".kidsec") || document.createElement("div"));
  if ($("#addkid")) $("#addkid").onclick = () => openCatEdit(null, c.b, c.i);
  if (!inCat.length && c.kids.length && !editing) {
    $(".layout")?.remove();
  }
  const yb = $("#ybtn"),
    yp = $("#ypop"),
    yin = $("#yin");
  if (!yb || !yp || !yin) {
    if (!same) scrollTo(0, 0);
    return;
  }
  const yClose = () => {
    yp.hidden = true;
    yb.setAttribute("aria-expanded", "false");
  };
  const filt = () => {
    const q = yin.value.trim().replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    let n = 0;
    yp.querySelectorAll(".yopts button").forEach((b) => {
      const ys_ = (b.dataset.yt.match(/\d{4}/g) || []).map(Number);
      const ok =
        !q ||
        b.dataset.yt.includes(q) ||
        (/^\d{4}$/.test(q) && ys_.length > 1 && +q >= ys_[0] && +q <= ys_[ys_.length - 1]);
      b.hidden = !ok;
      if (ok) n++;
    });
    yp.querySelector(".ynone").hidden = n > 0;
  };
  yb.onclick = (e) => {
    e.stopPropagation();
    const o = yp.hidden;
    yp.hidden = !o;
    yb.setAttribute("aria-expanded", String(o));
    if (o) {
      yin.value = "";
      filt();
      yin.focus();
      yp.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
      document.addEventListener("click", yClose, { once: true });
    }
  };
  yin.oninput = filt;
  yin.onkeydown = (e) => {
    if (e.key === "Enter") {
      const f = [...yp.querySelectorAll(".yopts button")].find((b) => !b.hidden);
      if (f) go(f.dataset.h);
    }
    if (e.key === "Escape") yClose();
  };
  yp.onclick = (e) => e.stopPropagation();
  if ($("#gnew")) $("#gnew").onclick = () => openGroupEdit(null, c);
  $("#app")
    .querySelectorAll("[data-vm]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          VM.mode = b.dataset.vm;
          vmSave();
          const y0 = scrollY;
          showCat(ci, yi);
          scrollTo(0, y0);
        }),
    );
  $("#app")
    .querySelectorAll("[data-vz]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          VM.size = b.dataset.vz;
          vmSave();
          $("#body").dataset.sz = VM.size;
          $("#app")
            .querySelectorAll("[data-vz]")
            .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          layoutGroups();
        }),
    );
  {
    const vm = $(".vtools .vmore");
    if (vm) {
      if (VF.q || VF.img) {
        vm.closest(".vtools").classList.add("open");
        vm.setAttribute("aria-expanded", "true");
      }
      vm.onclick = () => {
        const t = vm.closest(".vtools"),
          o = !t.classList.contains("open");
        t.classList.toggle("open", o);
        vm.setAttribute("aria-expanded", String(o));
      };
    }
  }
  if ($("#vplay"))
    $("#vplay").onclick = () => {
      const L = visList();
      if (L.length) {
        openLB(L[0].k, L);
        lbPlay(true);
      }
    };
  if ($("#vprint")) $("#vprint").onclick = () => printMissing(c, list);
  const on = $('#rail [aria-current="true"]');
  if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  const sOn = $('.ylist [aria-current="true"]');
  if (sOn) sOn.scrollIntoView({ block: "nearest" });
  if (!same) scrollTo(0, 0);
  else {
    const t = $(".layout").getBoundingClientRect().top + scrollY - $("#top").offsetHeight - 10;
    if (scrollY > t) scrollTo(0, t);
  }
  const drawBody = () => renderStamps($("#body"), vfApply(list), { yearSep: all });
  drawBody();
  if ($("#vf")) {
    let vt = 0;
    $("#vf").oninput = (e) => {
      VF.q = e.target.value;
      clearTimeout(vt);
      vt = setTimeout(drawBody, 180);
    };
    $("#vimg").onclick = (e) => {
      VF.img = !VF.img;
      e.currentTarget.setAttribute("aria-pressed", String(VF.img));
      drawBody();
    };
  }
  if (editing) {
    const empties = M.groups
      .map((g, gi) => ({ g, gi }))
      .filter(({ g, gi }) => g.custom && g.cat === ci && !M.stamps.some((s) => s.g === gi));
    if (empties.length) {
      if (!list.length) $("#body").innerHTML = "";
      $("#body").insertAdjacentHTML(
        "beforeend",
        empties
          .map(
            ({ g, gi }) =>
              `<div class="grp"><h3>${esc(g.t)}<button class="gmv gadd" data-gadd="${gi}">＋ طابع</button><button class="gmv" data-gedit="${gi}">تعديل المجموعة</button></h3><div class="gm">${yl(g.year)}</div><p class="empty" style="padding:14px 0">مجموعة فارغة. اضغط «＋ طابع» لإضافة أول طابع إليها.</p></div>`,
          )
          .join(""),
      );
      $("#body")
        .querySelectorAll(".grp [data-gadd]")
        .forEach((b) => (b.onclick = () => openStampEdit({ gi: +b.dataset.gadd })));
      $("#body")
        .querySelectorAll(".grp [data-gedit]")
        .forEach((b) => (b.onclick = () => openGroupEdit(M.groups[+b.dataset.gedit])));
    }
  }
}

function gotoGroup(gi, ci) {
  if (gi != null) ci = M.groups[gi].cat;
  if (ci == null || !M.catBy[ci]) return;
  $("#q").value = "";
  go("c" + ci);
  if (gi == null) return;
  let n = 0;
  const t = setInterval(() => {
    const el = $("#app").querySelector('.grp[data-gi="' + gi + '"]');
    if (el) {
      clearInterval(t);
      el.scrollIntoView({ block: "start", behavior: "smooth" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 2600);
    } else if (++n > 40) clearInterval(t);
  }, 60);
}
function grpInfo(gi) {
  const L = M.stamps.filter((s) => s.g === gi && s.cn && Object.keys(s.cn).length);
  if (!L.length) return "";
  const CN = [
    ["Scott", "سكوت"],
    ["Michel", "ميشيل"],
    ["Yvert", "إيفير"],
    ["SG", "غيبونز"],
  ];
  const rng = (k) => {
    const v = L.map((s) => s.cn[k]).filter(Boolean);
    if (!v.length) return "";
    const a = v[0],
      b = v[v.length - 1];
    return a === b ? a : a + "–" + b;
  };
  const parts = CN.map(([k, n]) => {
    const r = rng(k);
    return r ? `<span><small>${n}</small> <bdi dir="ltr">${esc(r)}</bdi></span>` : "";
  }).filter(Boolean);
  const same = (k) => {
    const v = L.map((s) => (s.ci || {})[k]);
    return v.every((x) => x && x === v[0]) ? v[0] : "";
  };
  const F = [
    ["d", "تاريخ الإصدار"],
    ["pf", "الأسنان"],
    ["pt", "الطباعة"],
    ["dg", "المصمم"],
    ["wm", "العلامة المائية"],
  ]
    .map(([k, n]) => {
      const x = same(k);
      return x
        ? `<span><small>${n}</small> ${k === "d" || k === "pf" ? `<bdi dir="ltr">${esc(x)}</bdi>` : esc(x)}</span>`
        : "";
    })
    .filter(Boolean);
  const ds = same("ds");
  return `<div class="ginfo">${parts.length ? `<div class="gi-c">${parts.join("")}</div>` : ""}${F.length ? `<div class="gi-f">${F.join("")}</div>` : ""}${ds ? `<p>${esc(ds)}</p>` : ""}</div>`;
}
function showSearch(q) {
  if (!document.getElementById("sall-css"))
    document.head.insertAdjacentHTML(
      "beforeend",
      '<style id="sall-css">.sall{background:none;border:0;padding:0;font:inherit;color:var(--brand);text-decoration:underline;cursor:pointer}</style>',
    );
  const words = norm(q).split(/\s+/).filter(Boolean);
  const sb = searchScope != null ? M.bookBy[searchScope] : null;
  if (!sb) searchScope = null;
  const inScope = (s) => {
    if (!sb) return true;
    const c = M.catBy[s.cat];
    return !!c && c.b === sb.i;
  };
  const list = M.stamps.filter((s) => s.n && inScope(s) && words.every((w) => s.n.includes(w)));
  view = { kind: "search" };
  $("#app").innerHTML =
    `<div class="wrap"><div class="crumbs"><button data-h="">الرئيسية</button><span>/</span>${sb ? `<button data-h="b${sb.i}">${esc(sb.n)}</button><span>/</span>` : ""}<span>البحث</span></div>
    <div class="phead"><div><h1>نتائج البحث</h1><p>«${esc(q)}» · <span class="num">${list.length}</span> طابع${sb ? ` في «${esc(sb.n)}» · <button type="button" class="sall" id="sall">ابحث في كل الموقع</button>` : ""}</p></div></div>
    <div id="body" style="padding-block:10px 40px"></div></div>`;
  $("#app")
    .querySelectorAll("[data-h]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          $("#q").value = "";
          go(b.dataset.h);
        }),
    );
  if ($("#sall"))
    $("#sall").onclick = () => {
      searchScope = null;
      showSearch(q);
    };
  renderStamps($("#body"), list.slice(0, 500), { catSep: true });
  // من نتيجة البحث إلى المجموعة في قسمها
  $("#body")
    .querySelectorAll("[data-gocat]")
    .forEach((h) => (h.onclick = () => gotoGroup(null, +h.dataset.gocat)));
  $("#body")
    .querySelectorAll(".grp > h3")
    .forEach((h) => {
      const gi = +h.closest(".grp").dataset.gi;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gogrp";
      b.textContent = "افتح المجموعة في قسمها ←";
      b.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        gotoGroup(gi);
      };
      h.appendChild(b);
      if (!editing) {
        h.classList.add("golink");
        h.onclick = (e) => {
          if (e.target.closest("input,label")) return;
          gotoGroup(gi);
        };
      }
    });
  if (list.length > 500)
    $("#body").insertAdjacentHTML("beforeend", '<p class="empty">توجد نتائج أخرى، يُرجى تضييق البحث.</p>');
  const qi = $("#q");
  if (!document.activeElement || document.activeElement === document.body) {
    qi.focus();
    qi.setSelectionRange(qi.value.length, qi.value.length);
  }
}

function renderStamps(el, list, { yearSep, catSep } = {}) {
  if (window.albPre) list = albPre(el, list);
  el.__list = list;
  if (el.id === "body" && view && view.kind === "cat") yRail(el, list, yearSep);
  if (el.id === "body" && !editing && view && view.kind === "cat" && VM.mode === "table" && list.length) {
    renderTable(el, list, yearSep);
    return;
  }
  if (el.id === "body" && !editing && view && view.kind === "cat" && VM.mode === "album" && list.length) {
    renderAlbumPages(el, list, yearSep);
    return;
  }
  if (!list.length) {
    el.innerHTML =
      '<p class="empty">' +
      (editing
        ? "هذا القسم فارغ. افتح أي قسم آخر، واضغط على الطابع ثم «نقل إلى مكان آخر» واختر هذا القسم."
        : "لا توجد طوابع هنا.") +
      "</p>";
    return;
  }
  let html = "",
    lastH = null,
    lastG = -1;
  const stack = [];
  const closeGrid = (e) => {
    if (e.gridOpen) {
      html += "</div>";
      e.gridOpen = false;
    }
  };
  const closeTo = (n) => {
    while (stack.length > n) {
      const e = stack.pop();
      closeGrid(e);
      html += "</div>";
    }
  };
  const close = () => closeTo(0);
  const hdr = (gi, depth) => {
    const g = M.groups[gi];
    return `<div class="grp${depth ? " sub" : ""}${g.movedCat ? " gmoved" : ""}${selG.has(g.id) ? " sel" : ""}" data-gi="${gi}"><h3${editing ? ' draggable="true"' : ""} data-gh="${gi}"><label class="gsel" title="تحديد المجموعة"><input type="checkbox" data-gsel="${gi}" ${selG.has(g.id) ? "checked" : ""} aria-label="تحديد المجموعة"></label><span${tx("g:" + g.id + ":t")}>${esc(g.t)}</span><span class="gord"><button class="gmv" data-gup="${gi}" title="رفع المجموعة" aria-label="رفع المجموعة">↑</button><button class="gmv" data-gdn="${gi}" title="تنزيل المجموعة" aria-label="تنزيل المجموعة">↓</button></span><button class="gmv" data-gmv="${gi}">نقل المجموعة</button><button class="gmv" data-gpar="${gi}">داخل مجموعة…</button><button class="gmv gadd" data-gadd="${gi}">＋ طابع</button><button class="gmv gopt" data-gopt="${gi}">⋯ خيارات</button><button class="gmv" data-gsub="${gi}">＋ مجموعة فرعية</button><button class="gmv" data-gbring="${gi}">جلب مجموعة إلى هنا…</button>${g.custom ? `<button class="gmv" data-gedit="${gi}">تعديل المجموعة</button>` : ""}</h3><div class="gm">${catSep ? yl(g.year) + " · " : ""}<bdi dir="ltr">${esc(g.code)}</bdi>${depth && g.year !== M.groups[g.root].year ? ` · ${yl(g.year)}` : ""}</div>${g.n ? `<p class="gnote"${tx("g:" + g.id + ":n")}>${esc(g.n)}</p>` : editing ? `<p class="gnote addnote"${tx("g:" + g.id + ":n")}>＋ ملاحظة للمجموعة</p>` : ""}${grpInfo(gi)}`;
  };
  list.forEach((s) => {
    const g = M.groups[s.g];
    if (yearSep || catSep) {
      const hd = catSep ? M.bookBy[M.catBy[s.cat].b].n + " › " + M.catBy[s.cat].n : s.ly;
      if (hd !== lastH) {
        close();
        lastG = -1;
        html += `<h2 class="yearsep${catSep ? " gocat" : ""}" data-yk="${esc(String(hd))}"${catSep ? ` data-gocat="${s.cat}" title="فتح القسم"` : ""}>${catSep ? esc(hd) : yl(hd)}</h2>`;
        lastH = hd;
      }
    }
    if (s.g !== lastG) {
      const path = M.gpath(s.g);
      let k = 0;
      while (k < stack.length && k < path.length && stack[k].gi === path[k]) k++;
      closeTo(k);
      if (stack.length) closeGrid(stack[stack.length - 1]);
      for (let j = k; j < path.length; j++) {
        html += hdr(path[j], j);
        stack.push({ gi: path[j], gridOpen: false });
      }
      const top = stack[stack.length - 1];
      if (!top.gridOpen) {
        html += '<div class="grid">';
        top.gridOpen = true;
      }
      lastG = s.g;
    }
    const hp = Number.isInteger(s.i) || !!s.img;
    const fd = (s.f || []).find((x) => !/^النوع \(/.test(x));
    html += `<button class="st${s.moved ? " moved" : ""}${selS.has(s.id) ? " ssel-on" : ""}" data-k="${s.k}"><span class="mv" data-mv="${s.k}" role="button" aria-label="نقل الطابع" title="نقل الطابع">⇄</span><span class="mv se" data-se="${s.k}" role="button" aria-label="تعديل الطابع أو صورته" title="تعديل الطابع أو صورته">✎</span>${s.custom ? '<span class="badge add">مضاف</span>' : ""}${s.add && !s.custom ? '<span class="badge rv" title="أُضيف من لائحة المراجعة (من كولنكت، بلا صورة)">للمراجعة</span>' : ""}${s.ximgs && s.ximgs.length ? `<span class="badge pics" title="صور إضافية">${s.ximgs.length + 1} صور</span>` : ""}<span class="ordb"><span role="button" data-ord="-1" data-ok="${s.k}" title="تقديم الطابع" aria-label="تقديم الطابع">→</span><span role="button" data-ord="1" data-ok="${s.k}" title="تأخير الطابع" aria-label="تأخير الطابع">←</span></span><span class="ssel" title="تحديد الطابع"><input type="checkbox" data-ssel="${s.k}" ${selS.has(s.id) ? "checked" : ""} aria-label="تحديد الطابع"></span>${s.e ? '<span class="badge e">خطأ</span>' : s.f ? '<span class="badge f">فرق</span>' : ""}
      ${s.img ? `<span class="ph"><img src="${s.img}" alt="${esc(s.v)}"></span>` : `<span class="ph ${hp ? "load" : "none"}" data-p="${hp ? s.t : ""}">${hp ? "" : "لا تتوفر صورة"}</span>`}
      <span class="in"><span class="v"${tx("s:" + s.id + ":v")}>${esc(s.v) || (s.e ? "خطأ" : "—")}</span>${fd ? `<span class="df">${esc(fd)}</span>` : ""}${s.q ? `<span class="cd qn">${esc(s.q)} نسخة</span>` : s.c && s.c !== s.v ? `<span class="cd">${esc(s.c)}</span>` : ""}</span></button>`;
  });
  close();
  el.innerHTML = html;
  el.querySelectorAll("[data-gmv]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openGroupMove([+b.dataset.gmv]);
      }),
  );
  el.querySelectorAll("[data-gadd]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openStampEdit({ gi: +b.dataset.gadd });
      }),
  );
  el.querySelectorAll("[data-gpar]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openGroupParent(+b.dataset.gpar);
      }),
  );
  el.querySelectorAll("[data-gup]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        moveGroupOrder(+b.dataset.gup, -1);
      }),
  );
  el.querySelectorAll("[data-gdn]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        moveGroupOrder(+b.dataset.gdn, 1);
      }),
  );
  el.querySelectorAll("[data-gopt]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openGroupMenu(+b.dataset.gopt);
      }),
  );
  el.querySelectorAll("[data-gbring]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openGroupBring(+b.dataset.gbring);
      }),
  );
  el.querySelectorAll("[data-gsub]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        const g = M.groups[+b.dataset.gsub];
        openGroupEdit(null, M.catBy[g.cat], +b.dataset.gsub);
      }),
  );
  if (editing) {
    let dg = null,
      zone = null;
    const clear = () =>
      el
        .querySelectorAll(".drop-before,.drop-after,.drop-in")
        .forEach((z) => z.classList.remove("drop-before", "drop-after", "drop-in"));
    el.querySelectorAll("[data-gh]").forEach((h) => {
      h.addEventListener("dragstart", (e) => {
        dg = +h.dataset.gh;
        e.dataTransfer.effectAllowed = "move";
        try {
          e.dataTransfer.setData("text/plain", "g" + dg);
        } catch (_) {}
        setTimeout(() => h.closest(".grp").classList.add("dragging"), 0);
      });
      h.addEventListener("dragend", () => {
        dg = null;
        zone = null;
        clear();
        el.querySelectorAll(".dragging").forEach((z) => z.classList.remove("dragging"));
      });
    });
    el.addEventListener("dragover", (e) => {
      if (dg == null) return;
      const grp = e.target.closest && e.target.closest(".grp");
      if (!grp || !el.contains(grp)) return;
      const t = +grp.dataset.gi;
      if (t === dg || M.gpath(t).includes(dg)) {
        clear();
        zone = null;
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const h = grp.querySelector(":scope>h3"),
        hr = h.getBoundingClientRect(),
        gr = grp.getBoundingClientRect();
      let mode;
      if (e.clientY <= hr.bottom) mode = e.clientY < hr.top + hr.height / 2 ? "before" : "in";
      else mode = e.clientY > gr.bottom - Math.max(40, gr.height * 0.25) ? "after" : "in";
      if (zone && zone.t === t && zone.mode === mode) return;
      clear();
      zone = { t, mode }; /* preventDefault already called above */
      if (mode === "in") h.classList.add("drop-in");
      else grp.classList.add(mode === "before" ? "drop-before" : "drop-after");
    });
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget)) {
        clear();
        zone = null;
      }
    });
    el.addEventListener("drop", (e) => {
      if (dg == null || !zone) return;
      e.preventDefault();
      const z = zone,
        g = dg;
      clear();
      zone = null;
      dg = null;
      placeGroup(g, z.t, z.mode);
    });
  }
  el.querySelectorAll("[data-gedit]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        openGroupEdit(M.groups[+b.dataset.gedit]);
      }),
  );
  el.querySelectorAll("[data-gsel]").forEach(
    (cb) =>
      (cb.onchange = () => {
        const g = M.groups[+cb.dataset.gsel];
        if (cb.checked) selG.add(g.id);
        else selG.delete(g.id);
        cb.closest(".grp").classList.toggle("sel", cb.checked);
        updSelBar();
      }),
  );
  el.querySelectorAll(".st").forEach(
    (b) =>
      (b.onclick = (e) => {
        if (e.target.closest(".ssel")) {
          e.stopPropagation();
          const cb = b.querySelector("[data-ssel]");
          if (e.target !== cb) cb.checked = !cb.checked;
          const st = M.stamps[+b.dataset.k];
          if (cb.checked) selS.add(st.id);
          else selS.delete(st.id);
          b.classList.toggle("ssel-on", cb.checked);
          updSelBar();
          return;
        }
        if (
          editing &&
          (selS.size || document.body.classList.contains("sel-mode")) &&
          !e.target.closest(".mv")
        ) {
          const cb = b.querySelector("[data-ssel]");
          cb.checked = !cb.checked;
          const st = M.stamps[+b.dataset.k];
          if (cb.checked) selS.add(st.id);
          else selS.delete(st.id);
          b.classList.toggle("ssel-on", cb.checked);
          updSelBar();
          return;
        }
        if (e.target.closest("[data-ord]")) {
          e.stopPropagation();
          const o = e.target.closest("[data-ord]");
          moveInGroup(M.stamps[+o.dataset.ok], +o.dataset.ord, list);
          return;
        }
        if (e.target.closest(".se")) {
          e.stopPropagation();
          openStampEdit({ s: M.stamps[+b.dataset.k] });
          return;
        }
        if (e.target.closest(".mv")) {
          e.stopPropagation();
          openMove(M.stamps[+b.dataset.k]);
          return;
        }
        if (editing && window.openStampPanel) {
          openStampPanel(M.stamps[+b.dataset.k], list);
          return;
        }
        openLB(+b.dataset.k, list);
      }),
  );
  watchThumbs(el);
  if (window.albPost) albPost(el);
}

/* viewer */
let lbList = [],
  lbI = 0,
  Z = { s: 1, x: 0, y: 0 };
const stage = $("#lb-stage"),
  img = $("#lb-img");
function applyZ() {
  img.style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`;
  stage.classList.toggle("z", Z.s > 1);
}
function setZ(s, cx, cy) {
  s = Math.max(1, Math.min(6, s));
  if (s === 1) {
    Z = { s: 1, x: 0, y: 0 };
    return applyZ();
  }
  const r = stage.getBoundingClientRect();
  cx = cx ?? r.left + r.width / 2;
  cy = cy ?? r.top + r.height / 2;
  const ox = cx - (r.left + r.width / 2),
    oy = cy - (r.top + r.height / 2),
    k = s / Z.s;
  Z.x = ox - (ox - Z.x) * k;
  Z.y = oy - (oy - Z.y) * k;
  Z.s = s;
  applyZ();
}
function openLB(k, list) {
  lbList = list;
  lbI = lbList.findIndex((s) => s.k === k);
  $("#lb").hidden = false;
  document.body.style.overflow = "hidden";
  showLB();
}
function closeLB() {
  $("#lb").hidden = true;
  document.body.style.overflow = "";
}
function catInfo(s) {
  const K = s.cn || {},
    X = s.ci || {},
    CN = [
      ["Scott", "سكوت"],
      ["Michel", "ميشيل"],
      ["Yvert", "إيفير"],
      ["SG", "غيبونز"],
      ["Maury", "موري"],
    ];
  const ks = CN.filter(([k]) => K[k]);
  const F = [
    ["d", "تاريخ الإصدار"],
    ["pf", "الأسنان"],
    ["pt", "الطباعة"],
    ["pr", "المطبعة"],
    ["dg", "المصمم"],
    ["sz", "القياس"],
    ["wm", "العلامة المائية"],
    ["cl", "اللون"],
    ["q", "عدد النسخ"],
  ].filter(([k]) => X[k]);
  if (!ks.length && !F.length && !X.ds) return "";
  return `${ks.length ? `<div><h5>أرقام الكتالوجات</h5><div class="cats">${ks.map(([k, n]) => `<div><small>${n}</small><b><bdi dir="ltr">${esc(K[k])}</bdi></b></div>`).join("")}</div></div>` : ""}
    ${F.length || X.ds ? `<div><h5>معلومات الإصدار</h5>${F.length ? `<dl>${F.map(([k, n]) => `<dt>${n}</dt><dd>${k === "q" ? `<span class="num">${esc(X[k])}</span> نسخة` : k === "pf" || k === "sz" || k === "d" ? `<bdi dir="ltr">${esc(X[k])}</bdi>` : esc(X[k])}</dd>`).join("")}</dl>` : ""}${X.ds ? `<p class="desc">${esc(X.ds)}</p>` : ""}</div>` : ""}`;
}
function showLB() {
  const s = lbList[lbI],
    g = M.groups[s.g];
  Z = { s: 1, x: 0, y: 0 };
  applyZ();
  $("#lb-cnt").innerHTML = '<bdi dir="ltr" class="num">' + (lbI + 1) + " / " + lbList.length + "</bdi>";
  img.hidden = true;
  stage.querySelector(".no")?.remove();
  if (s.img) {
    img.src = s.img;
    img.alt = s.v;
    img.hidden = false;
  } else if (Number.isInteger(s.i)) {
    const show = () => {
      if (lbList[lbI] !== s) return;
      const src = picFor(s);
      if (src) {
        if (img.src !== src) img.src = src;
        img.alt = s.v;
        img.hidden = false;
      }
    };
    loadPack("t" + s.t).then(show);
    loadPack("f" + s.i).then(show);
    [lbList[lbI + 1], lbList[lbI - 1]].forEach((x) => {
      if (x && Number.isInteger(x.i)) setTimeout(() => loadPack("f" + x.i), 400);
    });
  } else stage.insertAdjacentHTML("afterbegin", '<div class="no">لا تتوفر صورة لهذا الطابع</div>');
  $("#lb-side").innerHTML =
    `<div class="v"${tx("s:" + s.id + ":v")}>${esc(s.v) || (s.e ? "خطأ" : "فئة غير مذكورة")}</div>
    <dl><dt>المجموعة</dt><dd>${esc(g.t)}</dd><dt>السنة</dt><dd>${yl(s.year)}</dd>${editing || (s.c && !(s.cn && Object.keys(s.cn).length)) ? `<dt>الرقم</dt><dd${tx("s:" + s.id + ":c")}><bdi dir="ltr">${esc(s.c) || (editing ? "＋" : "")}</bdi></dd>` : ""}
      ${s.q && !(s.ci && s.ci.q) ? `<dt>الكمية</dt><dd><span class="num">${esc(s.q)}</span> نسخة</dd>` : ""}<dt>${(M.bookBy[M.catBy[s.cat].b].kind || "fiscal") === "postal" ? "الفترة" : "الكتالوج"}</dt><dd>${esc(M.bookBy[M.catBy[s.cat].b].n)}</dd>
      ${M.catBy[s.cat].n !== g.t || editing ? `<dt>القسم</dt><dd>${esc(M.catBy[s.cat].n)}</dd>` : ""}</dl>
    ${catInfo(s)}
    ${editing ? coverBtns(s) : ""}
    ${s.e ? `<div class="note e"${tx("s:" + s.id + ":e")}><b>الخطأ:</b> ${esc(s.e)}</div>` : ""}
    ${s.f || s.nt || editing ? `<div class="guide"${tx("s:" + s.id + ":f", (s.f || []).join("\n"))}><h4>دليل الفروقات</h4>${!s.f && !s.nt ? "<p>＋ أضف فرقاً أو ملاحظة</p>" : ""}${s.f ? `<ul>${s.f.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${s.nt ? `<p>${esc(s.nt)}</p>` : ""}</div>` : ""}
    <div class="hint">للتكبير استخدم عجلة الفأرة أو انقر نقرتين، واسحب الصورة للتنقّل فيها، واستخدم الأسهم للانتقال بين الطوابع.</div>`;
  {
    const al = $("#lb-alts"),
      X = s.ximgs || [];
    if (!X.length) {
      al.hidden = true;
      al.innerHTML = "";
    } else {
      const main = s.img || picFor(s) || "";
      al.innerHTML = [main, ...X]
        .map(
          (u, n) =>
            `<button type="button" data-alt="${n}" class="${n ? "" : "on"}" aria-label="الصورة ${n + 1}">${u ? `<img src="${u}" alt="">` : "<span>1</span>"}</button>`,
        )
        .join("");
      al.hidden = false;
      al.querySelectorAll("[data-alt]").forEach(
        (b) =>
          (b.onclick = (e) => {
            e.stopPropagation();
            const n = +b.dataset.alt;
            const u = n ? X[n - 1] : s.img || picFor(s);
            if (u) {
              img.src = u;
              img.hidden = false;
              stage.querySelector(".no")?.remove();
            }
            Z = { s: 1, x: 0, y: 0 };
            applyZ();
            al.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
          }),
      );
    }
  }
  $("#lb-prev").disabled = lbI <= 0;
  $("#lb-next").disabled = lbI >= lbList.length - 1;
  if (window.albSide) albSide(s);
  wireCoverBtns(s);
}
const step = (d) => {
  const n = lbI + d;
  if (n >= 0 && n < lbList.length) {
    lbI = n;
    showLB();
  }
};
$("#lb-play").onclick = () => lbPlay(!lbT);
$("#lb-cmp").onclick = () => {
  lbPlay(false);
  openCompare();
};
{
  const lens = document.createElement("div");
  lens.className = "lens";
  lens.hidden = true;
  stage.appendChild(lens);
  let on = false;
  $("#lb-lens").onclick = () => {
    on = !on;
    $("#lb-lens").setAttribute("aria-pressed", String(on));
    stage.classList.toggle("lens-on", on);
    if (!on) lens.hidden = true;
  };
  stage.addEventListener("mousemove", (e) => {
    if (!on || img.hidden || Z.s > 1) return;
    const r = img.getBoundingClientRect(),
      sr = stage.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) {
      lens.hidden = true;
      return;
    }
    const k = 3,
      d = 180;
    lens.hidden = false;
    lens.style.left = e.clientX - sr.left - d / 2 + "px";
    lens.style.top = e.clientY - sr.top - d / 2 + "px";
    lens.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
    lens.style.backgroundSize = `${r.width * k}px ${r.height * k}px`;
    lens.style.backgroundPosition = `${-(x * k - d / 2)}px ${-(y * k - d / 2)}px`;
  });
  stage.addEventListener("mouseleave", () => {
    lens.hidden = true;
  });
}
$("#lb-link").onclick = async () => {
  const s = lbList[lbI];
  if (!s) return;
  const u = stampLink(s);
  try {
    await navigator.clipboard.writeText(u);
    toast("تم نسخ رابط الطابع");
  } catch (e) {
    prompt("انسخ الرابط:", u);
  }
};
$("#lb-close").onclick = () => {
  lbPlay(false);
  closeLB();
};
$("#lb-prev").onclick = (e) => {
  e.stopPropagation();
  step(-1);
};
$("#lb-next").onclick = (e) => {
  e.stopPropagation();
  step(1);
};
$("#lb-in").onclick = () => setZ(Z.s * 1.6);
$("#lb-out").onclick = () => setZ(Z.s / 1.6);
$("#lb-fit").onclick = () => setZ(1);
addEventListener("keydown", (e) => {
  if ($("#lb").hidden) return;
  if (e.key === "Escape") closeLB();
  else if (e.key === "ArrowRight") step(-1);
  else if (e.key === "ArrowLeft") step(1);
  else if (e.key === "+" || e.key === "=") setZ(Z.s * 1.6);
  else if (e.key === "-") setZ(Z.s / 1.6);
});
stage.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    setZ(Z.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY);
  },
  { passive: false },
);
stage.addEventListener("dblclick", (e) => {
  if (e.target.closest("button")) return;
  setZ(Z.s > 1 ? 1 : 2.5, e.clientX, e.clientY);
});
const pts = new Map();
let start = null,
  pinch = null,
  moved = false;
stage.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return;
  stage.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = false;
  if (pts.size === 1)
    start = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y, t: Date.now(), onImg: e.target === img };
  if (pts.size === 2) {
    const [a, b] = [...pts.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: Z.s };
  }
  stage.classList.add("drag");
});
stage.addEventListener("pointermove", (e) => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2 && pinch) {
    const [a, b] = [...pts.values()];
    setZ((pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
    moved = true;
  } else if (pts.size === 1 && start) {
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
    if (Z.s > 1) {
      Z.x = start.zx + dx;
      Z.y = start.zy + dy;
      applyZ();
    }
  }
});
const up = (e) => {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  stage.classList.remove("drag");
  if (pts.size < 2) pinch = null;
  if (pts.size === 0 && start) {
    const dx = e.clientX - start.x;
    if (Z.s === 1 && Math.abs(dx) > 60 && Date.now() - start.t < 700) step(dx > 0 ? 1 : -1);
    else if (!moved && Z.s === 1 && e.pointerType === "mouse" && start.onImg) setZ(2.5, e.clientX, e.clientY);
    else if (!moved && Z.s === 1 && !start.onImg) closeLB();
    start = null;
  }
};
stage.addEventListener("pointerup", up);
stage.addEventListener("pointercancel", up);

/* search */
let qt;
var searchScope = null;
function curBook() {
  if (!view) return null;
  if (view.kind === "book") return view.bi;
  if (view.kind === "cat") {
    const c = M.catBy[view.ci];
    return c ? c.b : null;
  }
  return null;
}
function schedule() {
  clearTimeout(qt);
  qt = setTimeout(() => {
    if (!M) return;
    const q = $("#q").value.trim();
    if (q) {
      if (location.hash !== "#search") searchScope = curBook();
      go("search");
    } else if (location.hash === "#search") go(searchScope != null ? "b" + searchScope : "");
  }, 300);
}
$("#q").addEventListener("input", schedule);
