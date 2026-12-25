const { app, core, action, constants } = require("photoshop");
const uxp = require("uxp");
const fs = uxp.storage.localFileSystem;

const $ = (id) => document.getElementById(id);
const fotos = [];
let hgBild = null;
let seed = 1;
let aktivesLayout = "autoHoehe";
let aktiv = false;
let nochmal = false;
let ansicht = null; // Layout der letzten Vorschau
let zug = null;     // laufendes Ziehen mit der Maus
let photoshopVorschauId = null;
let photoshopEbenen = new Map();
let photoshopGeometrie = new Map();
let photoshopLayout = null;
let sammleEbenen = false;
let photoshopSynchronisation = false;

function zahl(id, standard, min, max) {
  const n = parseFloat(String($(id).value).replace(",", "."));
  return Math.max(min, Math.min(max, isNaN(n) ? standard : n));
}
function wahl(id) { return Math.max(0, $(id).selectedIndex); }
function layoutArt() { return aktivesLayout; }
function layoutWert(button) { return button.getAttribute("value"); }
function auswahlWert(id) { return id === "layout" ? layoutArt() : wahl(id); }
function setzeLayout(wert) {
  aktivesLayout = wert;
  document.querySelectorAll("#layoutButtons button").forEach((button) => {
    const aktiv = layoutWert(button) === wert;
    if (aktiv) button.classList.add("active");
    else button.classList.remove("active");
    button.setAttribute("aria-pressed", aktiv ? "true" : "false");
  });
}
function rgb(id) {
  const t = String($(id).value).replace("#", "").trim();
  const n = /^[0-9a-f]{6}$/i.test(t) ? parseInt(t, 16) : 0xffffff;
  return { red: (n >> 16) & 255, green: (n >> 8) & 255, blue: n & 255 };
}
function zufall(i, k) {
  const x = Math.sin(seed * 97.13 + i * 13.7 + k * 5.3) * 43758.5453;
  return x - Math.floor(x);
}
async function play(befehle) {
  const antwort = await action.batchPlay(befehle, {});
  const fehler = antwort.find((eintrag) => eintrag && (
    eintrag._obj === "error" || (typeof eintrag.result === "number" && eintrag.result !== 0)
  ));
  if (fehler) {
    throw new Error(fehler.message || `Photoshop-Befehl fehlgeschlagen (Code ${fehler.result}).`);
  }
  return antwort;
}

// Zeichenreihenfolge (von hinten nach vorne), unabhängig vom Platz im Layout
function stapel(liste) {
  return liste.map((_, i) => i).sort((a, b) => (liste[a].z - liste[b].z) || (a - b));
}

// ---------- Layout ----------
function raster(n, x0, y0, b, h, spalten, a) {
  const zeilen = Math.ceil(n / spalten);
  const zb = (b - a * (spalten - 1)) / spalten;
  const zh = (h - a * (zeilen - 1)) / zeilen;
  return Array.from({ length: n }, (_, i) => {
    const z = Math.floor(i / spalten);
    const versatz = (spalten - Math.min(spalten, n - z * spalten)) * (zb + a) / 2;
    return { x: x0 + versatz + (i % spalten) * (zb + a), y: y0 + z * (zh + a), b: zb, h: zh, w: 0 };
  });
}
function durchschnittlichesBildverhaeltnis(fallback) {
  const bekannte = fotos.filter((f) => f.bildBreite > 0 && f.bildHoehe > 0);
  if (!bekannte.length) return fallback;
  return bekannte.reduce((summe, f) => summe + f.bildBreite / f.bildHoehe, 0) / bekannte.length;
}
function autoSpalten(n, W, H, a) {
  const bildVerhaeltnis = durchschnittlichesBildverhaeltnis(W / H);
  let beste = 1;
  let besterWert = Infinity;
  for (let spalten = 1; spalten <= Math.min(n, 20); spalten++) {
    const zeilen = Math.ceil(n / spalten);
    const b = (W - 2 * a - (spalten - 1) * a) / spalten;
    const h = (H - 2 * a - (zeilen - 1) * a) / zeilen;
    if (b <= 0 || h <= 0) continue;
    const wert = Math.abs(Math.log((b / h) / bildVerhaeltnis));
    if (wert < besterWert) {
      besterWert = wert;
      beste = spalten;
    }
  }
  return beste;
}
function mosaik(n, x0, y0, b, h, a) {
  if (n <= 0) return [];
  const rechtecke = [{ x: x0, y: y0, b, h, w: 0 }];
  const quer = fotos.filter((f) => f.querformat).length;
  const hoch = fotos.filter((f) => f.querformat === false).length;
  let vertikal = quer < hoch;
  while (rechtecke.length < n) {
    let index = -1;
    let besteFlaeche = -1;
    for (let i = 0; i < rechtecke.length; i++) {
      const r = rechtecke[i];
      if (r.b - a <= 1 && r.h - a <= 1) continue;
      const flaeche = r.b * r.h;
      if (flaeche > besteFlaeche) {
        besteFlaeche = flaeche;
        index = i;
      }
    }
    if (index < 0) break;
    const r = rechtecke[index];
    const kannVertikal = r.b - a > 1;
    const kannHorizontal = r.h - a > 1;
    if (!kannVertikal) vertikal = false;
    else if (!kannHorizontal) vertikal = true;
    const ratio = 0.35 + zufall(rechtecke.length, 7) * 0.3;
    if (vertikal) {
      const b1 = (r.b - a) * ratio;
      const b2 = r.b - a - b1;
      rechtecke.splice(index, 1,
        { x: r.x, y: r.y, b: b1, h: r.h, w: 0 },
        { x: r.x + b1 + a, y: r.y, b: b2, h: r.h, w: 0 });
    } else {
      const h1 = (r.h - a) * ratio;
      const h2 = r.h - a - h1;
      rechtecke.splice(index, 1,
        { x: r.x, y: r.y, b: r.b, h: h1, w: 0 },
        { x: r.x, y: r.y + h1 + a, b: r.b, h: h2, w: 0 });
    }
    vertikal = !vertikal;
  }
  if (rechtecke.length < n) {
    return raster(n, x0, y0, b, h, autoSpalten(n, b + 2 * a, h + 2 * a, a), a);
  }
  rechtecke.sort((p, q) => (p.y - q.y) || (p.x - q.x));
  return rechtecke;
}
function bildVerhaeltnis(foto, fallback) {
  return foto.bildBreite > 0 && foto.bildHoehe > 0 ? foto.bildBreite / foto.bildHoehe : fallback;
}
function reihenGroessen(n, groesse) {
  const groessen = [];
  const schritt = Math.max(1, Math.round(groesse));
  for (let i = 0; i < n; i += schritt) groessen.push(Math.min(schritt, n - i));
  return groessen;
}
function justierteReihen(n, x0, y0, b, h, a, groessen) {
  const fallback = b / h;
  const daten = [];
  let start = 0;
  let summeHoehen = 0;
  for (const groesse of groessen) {
    const indizes = Array.from({ length: groesse }, (_, i) => start + i);
    const verhaeltnisse = indizes.map((i) => bildVerhaeltnis(fotos[i], fallback));
    const summe = verhaeltnisse.reduce((summeWert, wert) => summeWert + wert, 0);
    const hoehe = (b - (groesse - 1) * a) / summe;
    daten.push({ indizes, verhaeltnisse, hoehe });
    summeHoehen += hoehe;
    start += groesse;
  }
  const zeilen = groessen.length;
  const verfuegbar = h - (zeilen - 1) * a;
  const skalierung = summeHoehen > 0 && verfuegbar > 0 ? Math.min(1, verfuegbar / summeHoehen) : 1;
  const skalierteHoehen = daten.map((datenZeile) => datenZeile.hoehe * skalierung);
  const gesamtHoehe = skalierteHoehen.reduce((summeWert, wert) => summeWert + wert, 0) + (zeilen - 1) * a;
  let y = y0 + Math.max(0, (h - gesamtHoehe) / 2);
  const resultat = new Array(n);
  for (let z = 0; z < zeilen; z++) {
    const datenZeile = daten[z];
    const hoehe = skalierteHoehen[z];
    const breiteSumme = datenZeile.verhaeltnisse.reduce((summeWert, wert) => summeWert + wert * hoehe, 0);
    let x = x0 + Math.max(0, (b - breiteSumme) / 2);
    for (let i = 0; i < datenZeile.indizes.length; i++) {
      const index = datenZeile.indizes[i];
      const breite = datenZeile.verhaeltnisse[i] * hoehe;
      resultat[index] = { x, y, b: breite, h: hoehe, w: 0 };
      x += breite + a;
    }
    y += hoehe + a;
  }
  return resultat;
}
function justierteSpalten(n, x0, y0, b, h, a, spaltenAnzahl) {
  const anzahl = Math.max(1, Math.min(n, Math.round(spaltenAnzahl)));
  const proSpalte = Math.ceil(n / anzahl);
  const groessen = reihenGroessen(n, proSpalte);
  const fallback = b / h;
  const daten = [];
  let start = 0;
  let summeBreiten = 0;
  for (const groesse of groessen) {
    const indizes = Array.from({ length: groesse }, (_, i) => start + i);
    const verhaeltnisse = indizes.map((i) => bildVerhaeltnis(fotos[i], fallback));
    const summeKehr = verhaeltnisse.reduce((summeWert, wert) => summeWert + 1 / wert, 0);
    const breite = (h - (groesse - 1) * a) / summeKehr;
    daten.push({ indizes, verhaeltnisse, breite });
    summeBreiten += breite;
    start += groesse;
  }
  const spalten = groessen.length;
  const verfuegbar = b - (spalten - 1) * a;
  const skalierung = summeBreiten > 0 && verfuegbar > 0 ? Math.min(1, verfuegbar / summeBreiten) : 1;
  const skalierteBreiten = daten.map((datenSpalte) => datenSpalte.breite * skalierung);
  const gesamtBreite = skalierteBreiten.reduce((summeWert, wert) => summeWert + wert, 0) + (spalten - 1) * a;
  let x = x0 + Math.max(0, (b - gesamtBreite) / 2);
  const resultat = new Array(n);
  for (let z = 0; z < spalten; z++) {
    const datenSpalte = daten[z];
    const breite = skalierteBreiten[z];
    const spaltenHoehe = datenSpalte.verhaeltnisse.reduce((summeWert, wert) => summeWert + breite / wert, 0) + (datenSpalte.indizes.length - 1) * a;
    let y = y0 + Math.max(0, (h - spaltenHoehe) / 2);
    for (let i = 0; i < datenSpalte.indizes.length; i++) {
      const index = datenSpalte.indizes[i];
      const hoehe = breite / datenSpalte.verhaeltnisse[i];
      resultat[index] = { x, y, b: breite, h: hoehe, w: 0 };
      y += hoehe + a;
    }
    x += breite + a;
  }
  return resultat;
}
function horizontaleZellen(n, x0, y0, b, h, a) {
  const zb = (b - (n - 1) * a) / n;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (zb + a), y: y0, b: zb, h, w: 0 }));
}
function vertikaleZellen(n, x0, y0, b, h, a) {
  const zh = (h - (n - 1) * a) / n;
  return Array.from({ length: n }, (_, i) => ({ x: x0, y: y0 + i * (zh + a), b, h: zh, w: 0 }));
}
function kontaktbogen(n, x0, y0, b, h, a, spalten) {
  const spaltenZahl = Math.max(1, Math.min(n, Math.round(spalten)));
  const zeilen = Math.ceil(n / spaltenZahl);
  let zb = (b - (spaltenZahl - 1) * a) / spaltenZahl;
  let zh = zb * 0.75;
  const maxZh = (h - (zeilen - 1) * a) / zeilen;
  if (zh > maxZh) {
    zh = maxZh;
    zb = zh / 0.75;
  }
  const gesamtB = spaltenZahl * zb + (spaltenZahl - 1) * a;
  const gesamtH = zeilen * zh + (zeilen - 1) * a;
  const startX = x0 + Math.max(0, (b - gesamtB) / 2);
  const startY = y0 + Math.max(0, (h - gesamtH) / 2);
  const resultat = new Array(n);
  for (let i = 0; i < n; i++) {
    const z = Math.floor(i / spaltenZahl);
    const inReihe = i % spaltenZahl;
    const anzahlInReihe = Math.min(spaltenZahl, n - z * spaltenZahl);
    const reihenBreite = anzahlInReihe * zb + (anzahlInReihe - 1) * a;
    const reihenStart = startX + (gesamtB - reihenBreite) / 2;
    resultat[i] = { x: reihenStart + inReihe * (zb + a), y: startY + z * (zh + a), b: zb, h: zh, w: 0 };
  }
  return resultat;
}
function plaetze(n, W, H) {
  if (n <= 0) return [];
  const a = zahl("abstand", 40, 0, 2000);
  const art = layoutArt();
  const b = W - 2 * a, h = H - 2 * a;
  const gewunscht = Math.round(zahl("spalten", 0, 0, 20));
  const spalten = gewunscht === 0 ? autoSpalten(n, W, H, a) : gewunscht;
  if (art === "mosaik") return mosaik(n, a, a, b, h, a);
  if (art === "autoHoehe") return justierteReihen(n, a, a, b, h, a, reihenGroessen(n, spalten));
  if (art === "autoBreite") return justierteSpalten(n, a, a, b, h, a, spalten);
  if (art === "horizontal") return horizontaleZellen(n, a, a, b, h, a);
  if (art === "vertical") return vertikaleZellen(n, a, a, b, h, a);
  if (art === "ausgewogen") {
    const zeilen = Math.max(1, Math.min(n, gewunscht === 0 ? Math.round(Math.sqrt(n * h / b)) : Math.ceil(n / gewunscht)));
    const basis = Math.floor(n / zeilen);
    const rest = n % zeilen;
    const groessen = Array.from({ length: zeilen }, (_, i) => basis + (i < rest ? 1 : 0));
    return justierteReihen(n, a, a, b, h, a, groessen);
  }
  if (art === "hero") {
    if (n === 1) return [{ x: a, y: a, b, h, w: 0 }];
    const haupt = (b - a) * 0.65;
    const restBreite = b - haupt - a;
    const restSpalten = gewunscht === 0 ? autoSpalten(n - 1, restBreite + 2 * a, h + 2 * a, a) : gewunscht;
    return [{ x: a, y: a, b: haupt, h, w: 0 }]
      .concat(raster(n - 1, 2 * a + haupt, a, restBreite, h, restSpalten, a));
  }
  if (art === "magazin") {
    if (n === 1) return [{ x: a, y: a, b, h, w: 0 }];
    const hauptH = (h - a) * 0.65;
    const restHoehe = h - hauptH - a;
    const restSpalten = gewunscht === 0 ? autoSpalten(n - 1, b + 2 * a, restHoehe + 2 * a, a) : gewunscht;
    return [{ x: a, y: a, b, h: hauptH, w: 0 }]
      .concat(raster(n - 1, a, 2 * a + hauptH, b, restHoehe, restSpalten, a));
  }
  if (art === "kontakt") return kontaktbogen(n, a, a, b, h, a, spalten);
  const res = raster(n, a, a, b, h, spalten || 1, a);
  if (art === "verstreut") {
    res.forEach((p, i) => {
      p.x += (zufall(i, 2) - 0.5) * p.b * 0.25;
      p.y += (zufall(i, 3) - 0.5) * p.h * 0.25;
      p.w = (zufall(i, 4) - 0.5) * 24;
    });
  }
  return res;
}

// ---------- Zeichnen ----------
async function metadatenLaden(foto) {
  if (foto.bildBreite > 0 && foto.bildHoehe > 0) return;
  const vorher = app.documents.length;
  const original = await app.open(foto.datei);
  const warOffen = app.documents.length === vorher;
  foto.bildBreite = original.width;
  foto.bildHoehe = original.height;
  foto.querformat = original.width >= original.height;
  if (!warOffen) await original.close(constants.SaveOptions.DONOTSAVECHANGES);
}
async function metadatenAlleLaden() {
  for (const foto of fotos) await metadatenLaden(foto);
}
async function oeffneKopie(datei) {
  const vorher = app.documents.length;
  const original = await app.open(datei);
  const warOffen = app.documents.length === vorher;
  const k = await original.duplicate();
  if (!warOffen) await original.close(constants.SaveOptions.DONOTSAVECHANGES);
  app.activeDocument = k;
  await k.flatten();
  if (k.mode !== constants.DocumentMode.RGB) await k.changeMode(constants.ChangeMode.RGB);
  k.bitsPerChannel = constants.BitsPerChannelType.EIGHT;
  return k;
}
async function fuellen(k, b, h) {
  const f = Math.max(b / k.width, h / k.height);
  await k.resizeImage(Math.ceil(k.width * f), Math.ceil(k.height * f));
  await k.resizeCanvas(b, h);
}
async function rechteck(x, y, b, h, c) {
  const px = (v) => ({ _unit: "pixelsUnit", _value: v });
  const auswahl = [{ _ref: "channel", _property: "selection" }];
  await play([
    { _obj: "set", _target: auswahl, to: { _obj: "rectangle",
      top: px(y), left: px(x), bottom: px(y + h), right: px(x + b) } },
    { _obj: "fill", using: { _enum: "fillContents", _value: "color" },
      color: { _obj: "RGBColor", red: c.red, green: c.green, blue: c.blue } },
    { _obj: "set", _target: auswahl, to: { _enum: "ordinal", _value: "none" } }
  ]);
}
async function rahmenFuellen(k, b, h, rand, unten, c) {
  const innenH = h - 2 * rand - unten;
  const teile = [
    [0, 0, b, rand],
    [0, rand, rand, innenH],
    [b - rand, rand, rand, innenH],
    [0, rand + innenH, b, h - rand - innenH]
  ];
  app.activeDocument = k;
  for (const [x, y, breite, hoehe] of teile) {
    if (breite > 0 && hoehe > 0) await rechteck(x, y, breite, hoehe, c);
  }
}
async function hintergrund(doc, W, H) {
  const art = wahl("design");
  const c2 = rgb("farbe2");
  await rechteck(0, 0, W, H, rgb("farbe1"));
  if (art === 1) {
    const s = W / 24;
    for (let i = 0; i < 24; i += 2) await rechteck(i * s, 0, s, H, c2);
  } else if (art === 2) {
    const s = W / 12;
    for (let j = 0; j * s < H; j++)
      for (let i = j % 2; i < 12; i += 2) await rechteck(i * s, j * s, s, s, c2);
  } else if (art === 3 && hgBild) {
    const q = await oeffneKopie(hgBild);
    await fuellen(q, W, H);
    const hg = await q.layers[0].duplicate(doc);
    await q.close(constants.SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = doc;
    hg.opacity = zahl("hgDeck", 100, 0, 100);
  }
}
async function hintergrundRahmen(W, H, s) {
  const r = Math.min(Math.round(zahl("hgRand", 0, 0, 2000) * s), Math.floor(Math.min(W, H) / 3));
  if (r <= 0) return;
  const c = rgb("hgRandfarbe");
  await rechteck(0, 0, W, r, c);
  await rechteck(0, H - r, W, r, c);
  await rechteck(0, r, r, H - 2 * r, c);
  await rechteck(W - r, r, r, H - 2 * r, c);
}
async function schatten(s) {
  const px = (v) => ({ _unit: "pixelsUnit", _value: v });
  await play([{ _obj: "set",
    _target: [{ _ref: "property", _property: "layerEffects" }, { _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
    to: { _obj: "layerEffects", dropShadow: { _obj: "dropShadow", enabled: true,
      mode: { _enum: "blendMode", _value: "multiply" },
      color: { _obj: "RGBColor", red: 0, green: 0, blue: 0 },
      opacity: { _unit: "percentUnit", _value: 45 },
      useGlobalAngle: false,
      localLightingAngle: { _unit: "angleUnit", _value: 120 },
      distance: px(Math.max(1, 20 * s)),
      chokeMatte: px(0),
      blur: px(Math.max(1, 40 * s)) } } }]);
}
async function zeichneFoto(doc, foto, p, s) {
  const stil = wahl("stil");
  const pb = Math.max(4, Math.round((foto.fb || p.b) * s));
  const ph = Math.max(4, Math.round((foto.fh || p.h) * s));
  let rand = stil === 0 ? 0 : Math.round(zahl("rand", 25, 0, 1000) * s);
  rand = Math.min(rand, Math.floor(Math.min(pb, ph) / 5));
  const unten = stil === 2 ? Math.round(Math.min(pb, ph) * 0.14) : 0;

  const k = await oeffneKopie(foto.datei);
  await fuellen(k, pb - 2 * rand, ph - 2 * rand - unten);
  if (rand > 0 || unten > 0) {
    if (rand > 0) await k.resizeCanvas(pb, ph - unten);
    if (unten > 0) await k.resizeCanvas(pb, ph, constants.AnchorPosition.TOPCENTER);
    await rahmenFuellen(k, pb, ph, rand, unten, rgb("rahmenfarbe"));
  }
  const ebene = await k.layers[0].duplicate(doc);
  await k.close(constants.SaveOptions.DONOTSAVECHANGES);
  app.activeDocument = doc;

  await play([{ _obj: "select", _target: [{ _ref: "layer", _id: ebene.id }] }]);
  ebene.name = foto.datei.name;
  const winkel = p.w + foto.dreh;
  if (winkel !== 0) await ebene.rotate(winkel);
  const r = ebene.bounds;
  const mx = (p.x + p.b / 2 + p.b * foto.dx / 100) * s;
  const my = (p.y + p.h / 2 + p.h * foto.dy / 100) * s;
  await ebene.translate(mx - (r.left + r.right) / 2, my - (r.top + r.bottom) / 2);
  if (sammleEbenen) {
    photoshopEbenen.set(foto.id, ebene.id);
    photoshopGeometrie.set(foto.id, { x: mx, y: my });
  }
  if ($("schatten").checked) await schatten(s);
}
async function zeichneText(doc, s) {
  const inhalt = String($("text").value).trim();
  if (!inhalt) return;
  const dpi = zahl("dpi", 300, 1, 2400);
  const ebene = await doc.createTextLayer({
    name: "Text", contents: inhalt,
    fontSize: Math.max(1, zahl("textGroesse", 120, 4, 2000) * s * 72 / dpi),
    position: { x: doc.width / 2, y: doc.height / 2 }
  });
  const farbe = new app.SolidColor();
  Object.assign(farbe.rgb, rgb("textfarbe"));
  ebene.textItem.characterStyle.color = farbe;
  const r = ebene.bounds;
  await ebene.translate(doc.width * zahl("textX", 50, 0, 100) / 100 - (r.left + r.right) / 2,
    doc.height * zahl("textY", 92, 0, 100) / 100 - (r.top + r.bottom) / 2);
}
async function erstelle(vorschau) {
  await metadatenAlleLaden();
  const W = Math.round(zahl("breite", 3000, 100, 30000));
  const H = Math.round(zahl("hoehe", 2000, 100, 30000));
  const s = vorschau ? Math.min(1, 900 / Math.max(W, H)) : 1;
  const docWidth = Math.round(W * s);
  const docHeight = Math.round(H * s);
  if (docWidth * docHeight > 40000000) {
    throw new Error("Die Collage ist zu groß. Bitte Breite oder Höhe reduzieren (maximal 40 Megapixel).");
  }
  const doc = await app.createDocument({
    width: docWidth, height: docHeight,
    resolution: zahl("dpi", 300, 1, 2400), mode: "RGBColorMode", fill: "white"
  });
  await hintergrund(doc, docWidth, docHeight);
  await hintergrundRahmen(docWidth, docHeight, s);
  const p = plaetze(fotos.length, W, H);
  for (const i of stapel(fotos)) await zeichneFoto(doc, fotos[i], p[i], s);
  await zeichneText(doc, s);
  return doc;
}

// ---------- Aktionen ----------
async function modal(aufgabe) {
  if (aktiv) return;
  aktiv = true;
  $("status").textContent = "Bitte warten ...";
  try {
    await core.executeAsModal(async () => {
      const farbe = app.backgroundColor;
      try { await aufgabe(); } finally { app.backgroundColor = farbe; }
    }, { commandName: "Collage Studio" });
    $("status").textContent = "Fertig.";
  } catch (e) {
    $("status").textContent = "Fehler: " + e.message;
  }
  aktiv = false;
}
function photoshopDokument() {
  if (!photoshopVorschauId) return null;
  for (let i = 0; i < app.documents.length; i++) {
    if (app.documents[i].id === photoshopVorschauId) return app.documents[i];
  }
  return null;
}
function photoshopEbene(doc, layerId) {
  for (let i = 0; i < doc.layers.length; i++) {
    if (doc.layers[i].id === layerId) return doc.layers[i];
  }
  return null;
}
function photoshopVerschieben(p, alt, bounds) {
  const x = (bounds.left + bounds.right) / 2;
  const y = (bounds.top + bounds.bottom) / 2;
  const dx = x - alt.x;
  const dy = y - alt.y;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  return { dx: dx / p.b * 100, dy: dy / p.h * 100, x, y };
}
async function photoshopEbeneAuswaehlen() {
  if (!photoshopVorschauId || aktiv || photoshopSynchronisation) return;
  const foto = aktuell();
  if (!foto) return;
  const layerId = photoshopEbenen.get(foto.id);
  const doc = photoshopDokument();
  if (!doc) {
    photoshopVorschauId = null;
    photoshopEbenen.clear();
    photoshopGeometrie.clear();
    photoshopLayout = null;
    return;
  }
  if (layerId === undefined) return;
  photoshopSynchronisation = true;
  try {
    await core.executeAsModal(async () => {
      app.activeDocument = doc;
      const ebene = photoshopEbene(doc, layerId);
      if (ebene) ebene.select();
    }, { commandName: "Collage Studio: Ebene auswählen" });
  } catch (e) {
    melde(`Photoshop-Ebene konnte nicht ausgewählt werden: ${e.message}`);
  } finally {
    photoshopSynchronisation = false;
  }
}
async function photoshopEvent(eventName) {
  if (aktiv || photoshopSynchronisation || !photoshopVorschauId) return;
  try {
    const doc = photoshopDokument();
    if (!doc) {
      photoshopVorschauId = null;
      photoshopEbenen.clear();
      photoshopGeometrie.clear();
      photoshopLayout = null;
      return;
    }
    if (!app.activeDocument || app.activeDocument.id !== doc.id) return;
    const ebene = doc.activeLayers && doc.activeLayers[0];
    if (!ebene) return;
    let fotoId = null;
    for (const [id, layerId] of photoshopEbenen) {
      if (layerId === ebene.id) {
        fotoId = id;
        break;
      }
    }
    if (fotoId === null) return;
    const index = fotos.findIndex((f) => f.id === fotoId);
    if (index < 0) return;
    if (eventName === "select") {
      if (wahl("foto") !== index) {
        $("foto").selectedIndex = index;
        zeigeFoto();
      }
      return;
    }
    if (!photoshopLayout || photoshopLayout.schluessel !== zustand().schluessel) return;
    const alt = photoshopGeometrie.get(fotoId);
    if (!alt) return;
    const bounds = ebene.boundsNoEffects || ebene.bounds;
    const verschiebung = photoshopVerschieben(photoshopLayout.p[index], alt, bounds);
    if (!verschiebung) return;
    const foto = fotos[index];
    foto.dx = (foto.dx || 0) + verschiebung.dx;
    foto.dy = (foto.dy || 0) + verschiebung.dy;
    photoshopGeometrie.set(fotoId, { x: verschiebung.x, y: verschiebung.y });
    photoshopLayout.schluessel = zustand().schluessel;
    await vorschau();
    photoshopSynchronisation = true;
    try {
      await core.executeAsModal(async () => {
        app.activeDocument = doc;
        const ziel = photoshopEbene(doc, ebene.id);
        if (ziel) ziel.select();
      }, { commandName: "Collage Studio: Photoshop-Vorschau" });
      melde("Photoshop-Änderung übernommen.");
    } finally {
      photoshopSynchronisation = false;
    }
  } catch (e) {
    melde(`Photoshop-Synchronisation fehlgeschlagen: ${e.message}`);
  }
}
async function vorschau() {
  merke();
  if (aktiv) { nochmal = true; return; }
  const ordner = await fs.getTemporaryFolder();
  const datei = await ordner.createFile("vorschau.jpg", { overwrite: true });
  await modal(async () => {
    const doc = await erstelle(true);
    try {
      await doc.saveAs.jpg(datei, { quality: 9 }, true);
    } finally {
      await doc.close(constants.SaveOptions.DONOTSAVECHANGES);
    }
    const bytes = new Uint8Array(await datei.read({ format: uxp.storage.formats.binary }));
    let text = "";
    const blockGroesse = 0x8000;
    for (let i = 0; i < bytes.length; i += blockGroesse) {
      text += String.fromCharCode(...bytes.subarray(i, i + blockGroesse));
    }
    $("vorschau").src = "data:image/jpeg;base64," + btoa(text);
    const W = Math.round(zahl("breite", 3000, 100, 30000));
    const H = Math.round(zahl("hoehe", 2000, 100, 30000));
    ansicht = { W, H, fotos: fotos.slice(), p: plaetze(fotos.length, W, H) };
    zeigeFoto();
  });
  if (nochmal) { nochmal = false; await vorschau(); }
}
async function exportiere() {
  if (!fotos.length) { melde("Bitte zuerst Bilder auswählen."); return; }
  const art = wahl("format");
  const endung = ["jpg", "png", "tif", "webp", "psd"][art];
  const datei = await fs.getFileForSaving("collage." + endung, { types: [endung] });
  if (!datei) return;
  const q = Math.round(zahl("qualitaet", 90, 1, 100));
  await modal(async () => {
    const doc = await erstelle(false);
    try {
      if (art === 0) await doc.saveAs.jpg(datei, { quality: Math.round(q * 12 / 100) }, true);
      else if (art === 1) await doc.saveAs.png(datei, {}, true);
      else if (art === 4) await doc.saveAs.psd(datei, {}, true);
      else {
        const format = art === 2
          ? { _obj: "TIFF", byteOrder: { _enum: "platform", _value: "IBMPC" }, LZWCompression: true }
          : { _obj: "WebPFormat", compression: { _enum: "WebPCompression", _value: "compressionLossy" }, quality: q };
        await play([{ _obj: "save", as: format,
          in: { _path: fs.createSessionToken(datei), _kind: "local" }, copy: true }]);
      }
    } finally {
      await doc.close(constants.SaveOptions.DONOTSAVECHANGES);
    }
  });
}

// ---------- Bedienung ----------
const TYPEN = ["jpg", "jpeg", "png", "tif", "tiff", "psd", "webp"];
const MERKFELDER = ["layout", "breite", "hoehe", "dpi", "spalten", "abstand", "design", "farbe1", "farbe2",
  "hgDeck", "hgRand", "hgRandfarbe", "stil", "rand", "rahmenfarbe", "schatten",
  "text", "textGroesse", "textfarbe", "textX", "textY"];
const AUSWAHL = ["layout", "design", "stil"];
let naechsteId = 1;
const verlauf = [];
let stelle = -1;

function melde(text) { $("status").textContent = text; }
function aktuell() { return fotos[wahl("foto")]; }
function neuesFoto(datei) {
  return { id: naechsteId++, datei, dreh: 0, fb: 0, fh: 0, dx: 0, dy: 0, z: 0, bildBreite: 0, bildHoehe: 0, querformat: null };
}

// ---------- Rückgängig / Wiederholen ----------
function zustand() {
  const felder = {};
  for (const id of MERKFELDER) {
    felder[id] = id === "schatten" ? $(id).checked : AUSWAHL.includes(id) ? auswahlWert(id) : $(id).value;
  }
  const bilder = fotos.map((f) => Object.assign({}, f));
  const schluessel = JSON.stringify([felder, seed, hgBild && hgBild.nativePath,
    bilder.map((f) => Object.assign({}, f, { datei: f.datei.nativePath }))]);
  return { felder, bilder, hgBild, seed, schluessel };
}
function merke() {
  const z = zustand();
  if (stelle >= 0 && verlauf[stelle].schluessel === z.schluessel) return;
  verlauf.splice(stelle + 1);
  verlauf.push(z);
  if (verlauf.length > 50) verlauf.shift();
  stelle = verlauf.length - 1;
}
function springe(richtung) {
  const z = verlauf[stelle + richtung];
  if (aktiv || !z) return;
  stelle += richtung;
  for (const id of MERKFELDER) {
    if (id === "schatten") $(id).checked = z.felder[id];
    else if (AUSWAHL.includes(id)) {
      if (id === "layout") setzeLayout(z.felder[id]);
      else $(id).selectedIndex = z.felder[id];
    }
    else $(id).value = z.felder[id];
  }
  fotos.splice(0, fotos.length, ...z.bilder.map((f) => Object.assign({}, f)));
  hgBild = z.hgBild;
  seed = z.seed;
  $("hgName").textContent = hgBild ? hgBild.name : "kein Bild";
  zeigeListe(wahl("foto"));
  vorschau();
}

// ---------- Bilderliste ----------
function rahmenGroesse() {
  const i = wahl("foto"), f = fotos[i];
  if (!f) return { b: 0, h: 0 };
  const p = plaetze(fotos.length, Math.round(zahl("breite", 3000, 100, 30000)),
    Math.round(zahl("hoehe", 2000, 100, 30000)))[i];
  return { b: Math.round(f.fb || p.b), h: Math.round(f.fh || p.h) };
}
function auswahlGeometrie(f, p) {
  const fb = f.fb || p.b;
  const fh = f.fh || p.h;
  const mx = p.x + p.b / 2 + p.b * f.dx / 100;
  const my = p.y + p.h / 2 + p.h * f.dy / 100;
  return { left: mx - fb / 2, top: my - fh / 2, width: fb, height: fh, winkel: (p.w || 0) + f.dreh };
}
function markiereAuswahl() {
  const rahm = $("auswahlRahm");
  const f = aktuell();
  if (!f || !ansicht) {
    rahm.style.display = "none";
    return;
  }
  const index = ansicht.fotos.indexOf(f);
  const bild = $("vorschau");
  if (index < 0 || !bild.clientWidth || !bild.clientHeight) {
    rahm.style.display = "none";
    return;
  }
  const g = auswahlGeometrie(f, ansicht.p[index]);
  const scaleX = bild.clientWidth / ansicht.W;
  const scaleY = bild.clientHeight / ansicht.H;
  rahm.style.left = `${g.left * scaleX}px`;
  rahm.style.top = `${g.top * scaleY}px`;
  rahm.style.width = `${g.width * scaleX}px`;
  rahm.style.height = `${g.height * scaleY}px`;
  rahm.style.transform = `rotate(${g.winkel}deg)`;
  rahm.dataset.num = String(index + 1);
  rahm.style.display = "block";
}
function zeigeFoto() {
  const f = aktuell();
  $("nummer").value = f ? String(wahl("foto") + 1) : "";
  if (!f) {
    $("auswahlRahm").style.display = "none";
    return;
  }
  for (const feld of ["dreh", "dx", "dy"]) $(feld).value = String(f[feld]);
  $("regler").value = f.dreh;
  $("grad").textContent = String(f.dreh);
  const g = rahmenGroesse();
  $("bildB").value = String(g.b);
  $("bildH").value = String(g.h);
  markiereAuswahl();
}
function zeigeListe(index) {
  const liste = $("foto");
  liste.innerHTML = "";
  fotos.forEach((f, i) => {
    const o = document.createElement("option");
    o.textContent = (i + 1) + ". " + f.datei.name;
    liste.appendChild(o);
  });
  if (fotos.length) liste.selectedIndex = Math.max(0, Math.min(index, fotos.length - 1));
  zeigeFoto();
}
function waehle(i) {
  if (!fotos.length) return;
  $("foto").selectedIndex = Math.max(0, Math.min(i, fotos.length - 1));
  zeigeFoto();
  photoshopEbeneAuswaehlen();
}
function tausche(richtung) {
  const i = wahl("foto"), j = i + richtung;
  if (!fotos[i] || !fotos[j]) return;
  [fotos[i], fotos[j]] = [fotos[j], fotos[i]];
  zeigeListe(j);
  vorschau();
}
function aendere(aenderung) {
  const f = aktuell();
  if (!f) return;
  aenderung(f);
  zeigeFoto();
  vorschau();
}
function setzeGroesse(feld) {
  aendere((f) => {
    const alt = rahmenGroesse();
    let b = zahl("bildB", alt.b, 20, 30000), h = zahl("bildH", alt.h, 20, 30000);
    if ($("sperre").checked && alt.b && alt.h) {
      if (feld === "bildB") h = b * alt.h / alt.b;
      else b = h * alt.b / alt.h;
    }
    f.fb = Math.round(b);
    f.fh = Math.round(h);
  });
}
async function waehleBilder(anhaengen) {
  const neu = await fs.getFileForOpening({ allowMultiple: true, types: TYPEN });
  if (!neu || !neu.length) return;
  if (!anhaengen) fotos.splice(0);
  const erstes = fotos.length;
  for (const datei of neu) fotos.push(neuesFoto(datei));
  zeigeListe(erstes);
  vorschau();
}
function klick(id, funktion) { $(id).addEventListener("click", funktion); }

klick("bNeu", () => waehleBilder(false));
klick("bPlus", () => waehleBilder(true));
klick("bMinusNr", () => waehle(wahl("foto") - 1));
klick("bPlusNr", () => waehle(wahl("foto") + 1));
klick("bHoch", () => tausche(-1));
klick("bRunter", () => tausche(1));
klick("bWeg", () => {
  if (!fotos.length) return;
  const i = wahl("foto");
  fotos.splice(i, 1);
  zeigeListe(i);
  vorschau();
});
klick("bTausch", async () => {
  const f = aktuell();
  if (!f) return;
  const datei = await fs.getFileForOpening({ types: TYPEN });
  if (!datei) return;
  f.datei = datei;
  f.bildBreite = 0;
  f.bildHoehe = 0;
  f.querformat = null;
  zeigeListe(wahl("foto"));
  vorschau();
});
$("foto").addEventListener("change", () => {
  zeigeFoto();
  photoshopEbeneAuswaehlen();
});
$("nummer").addEventListener("change", () => waehle(zahl("nummer", 1, 1, 9999) - 1));

for (const feld of ["bildB", "bildH"]) $(feld).addEventListener("change", () => setzeGroesse(feld));
// +/- Knöpfe an den Zahlenfeldern
for (const knopf of document.querySelectorAll(".schritt")) {
  knopf.addEventListener("click", () => {
    const feld = knopf.getAttribute("data-feld");
    $(feld).value = String(zahl(feld, 0, 0, 30000) + Number(knopf.getAttribute("data-schritt")));
    setzeGroesse(feld);
  });
}
klick("bGroesseWeg", () => aendere((f) => { f.fb = 0; f.fh = 0; }));

for (const feld of ["dreh", "dx", "dy"]) {
  $(feld).addEventListener("change", () => aendere((f) => { f[feld] = zahl(feld, 0, -1000, 1000); }));
}
for (const [knopf, grad] of [["bL90", -90], ["bL5", -5], ["bR5", 5], ["bR90", 90]]) {
  klick(knopf, () => aendere((f) => { f.dreh = (f.dreh + grad) % 360; }));
}
klick("bReset", () => aendere((f) => Object.assign(f, { dreh: 0, fb: 0, fh: 0, dx: 0, dy: 0 })));
$("regler").addEventListener("input", () => { $("dreh").value = String($("regler").value); $("grad").textContent = String($("regler").value); });
$("regler").addEventListener("change", () => aendere((f) => { f.dreh = Number($("regler").value); }));
klick("bVorne", () => aendere((f) => { f.z = Math.max(...fotos.map((x) => x.z)) + 1; }));
klick("bHinten", () => aendere((f) => { f.z = Math.min(...fotos.map((x) => x.z)) - 1; }));

// Verschieben und Drehen mit der Maus in der Vorschau
function punkt(e) {
  const r = $("vorschau").getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * ansicht.W, y: (e.clientY - r.top) / r.height * ansicht.H };
}
$("vorschau").addEventListener("mousedown", (e) => {
  if (aktiv || !ansicht) return;
  const m = punkt(e);
  for (const i of stapel(ansicht.fotos).reverse()) {
    const f = ansicht.fotos[i], p = ansicht.p[i];
    const x = p.x + p.b / 2 + p.b * f.dx / 100;
    const y = p.y + p.h / 2 + p.h * f.dy / 100;
    if (Math.abs(m.x - x) <= (f.fb || p.b) / 2 && Math.abs(m.y - y) <= (f.fh || p.h) / 2) {
      zug = { foto: f, platz: p, start: m, drehen: e.shiftKey };
      waehle(fotos.indexOf(f));
      return;
    }
  }
});
document.addEventListener("mouseup", (e) => {
  if (!zug) return;
  const { foto, platz, start, drehen } = zug;
  zug = null;
  const m = punkt(e);
  if (Math.abs(m.x - start.x) + Math.abs(m.y - start.y) < ansicht.W / 200) return;
  if (drehen) {
    const mx = platz.x + platz.b / 2 + platz.b * foto.dx / 100;
    const my = platz.y + platz.h / 2 + platz.h * foto.dy / 100;
    const winkel = (Math.atan2(m.y - my, m.x - mx) - Math.atan2(start.y - my, start.x - mx)) * 180 / Math.PI;
    foto.dreh = Math.round((foto.dreh + winkel + 540) % 360 - 180);
  } else {
    foto.dx = Math.round(foto.dx + (m.x - start.x) / platz.b * 100);
    foto.dy = Math.round(foto.dy + (m.y - start.y) / platz.h * 100);
  }
  zeigeFoto();
  vorschau();
});

// Hintergrund
klick("bHg", async () => {
  const datei = await fs.getFileForOpening({ types: TYPEN });
  if (!datei) return;
  hgBild = datei;
  $("hgName").textContent = datei.name;
  $("design").selectedIndex = 3;
  vorschau();
});
klick("bHgWeg", () => {
  hgBild = null;
  $("hgName").textContent = "kein Bild";
  $("design").selectedIndex = 0;
  vorschau();
});

// Einstellungen übernehmen, sobald sie geändert werden
for (const id of MERKFELDER) {
  const element = $(id);
  if (element) element.addEventListener("change", vorschau);
}
klick("bMischen", () => { seed++; vorschau(); });
klick("bVorschau", vorschau);
klick("bZurueck", () => springe(-1));
klick("bWieder", () => springe(1));
klick("bErstellen", async () => {
  if (!fotos.length) { melde("Bitte zuerst Bilder auswählen."); return; }
  photoshopVorschauId = null;
  photoshopEbenen = new Map();
  photoshopGeometrie = new Map();
  photoshopLayout = null;
  sammleEbenen = true;
  let erstellt = false;
  try {
    await modal(async () => {
      const doc = await erstelle(false);
      photoshopVorschauId = doc.id;
      photoshopLayout = { W: doc.width, H: doc.height, p: plaetze(fotos.length, doc.width, doc.height), schluessel: zustand().schluessel };
      app.activeDocument = doc;
      erstellt = true;
    });
    if (erstellt) await photoshopEbeneAuswaehlen();
  } finally {
    sammleEbenen = false;
  }
});
klick("bExport", exportiere);

// Reiter und Hilfetexte
const REITER = ["bilder", "layout", "design", "text", "export"];
function zeigeReiter(name) {
  for (const r of REITER) {
    $("seite-" + r).style.display = r === name ? "block" : "none";
    $("reiter-" + r).className = r === name ? "reiter aktiv" : "reiter";
  }
  $("starthg").style.display = name === "bilder" ? "block" : "none";
  $("hilfe").style.display = "none";
  $("info").style.display = "none";
}
for (const r of REITER) klick("reiter-" + r, () => zeigeReiter(r));
for (const id of ["hilfe", "info"]) {
  klick("b-" + id, () => {
    const offen = $(id).style.display === "block";
    $("hilfe").style.display = "none";
    $("info").style.display = "none";
    $(id).style.display = offen ? "none" : "block";
    if (!offen) $("inhalt").scrollTop = 0;
  });
}
// ---------- Farbvorgaben und Menügröße ----------
const FARBEN = [["Eigene Farbe", ""], ["Weiß", "#FFFFFF"], ["Schwarz", "#000000"], ["Blau", "#1F4E9A"],
  ["Rot", "#B22222"], ["Gold", "#D4AF37"], ["Sand", "#D9C6A0"], ["Grün", "#2E6B45"]];
for (const liste of document.querySelectorAll(".vorgabe")) {
  const feld = liste.getAttribute("data-feld");
  for (const [name] of FARBEN) {
    const o = document.createElement("option");
    o.textContent = name;
    liste.appendChild(o);
  }
  liste.selectedIndex = Math.max(0, FARBEN.findIndex(([, hex]) => hex === $(feld).value));
  liste.addEventListener("change", () => {
    const hex = FARBEN[Math.max(0, liste.selectedIndex)][1];
    if (!hex) return;
    $(feld).value = hex;
    vorschau();
  });
  $(feld).addEventListener("input", () => { liste.selectedIndex = 0; });
}
document.querySelectorAll("#layoutButtons button").forEach((button) => {
  button.addEventListener("click", () => {
    setzeLayout(layoutWert(button));
    vorschau();
  });
});
setzeLayout(aktivesLayout);
$("menue").addEventListener("change", () => {
  document.body.className = ["klein", "", "gross"][wahl("menue")];
  markiereAuswahl();
});
$("vorschau").addEventListener("load", markiereAuswahl);
window.addEventListener("resize", markiereAuswahl);
action.addNotificationListener(["select", "move", "transform", "rotateEventEnum"], photoshopEvent).catch((e) => {
  melde(`Photoshop-Ereignisse konnten nicht registriert werden: ${e.message}`);
});
zeigeReiter("bilder");
merke();
