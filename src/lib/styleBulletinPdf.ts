import jsPDF from 'jspdf';
import type { InfosEcole } from '@/lib/documentsEcole';
import { GREY_HEADER, MARGIN, PAGE_H, PAGE_W, baseLigne, bracketCorners, drawFlag, drawSchoolEmblem, labelValue } from '@/lib/bulletinPdf';

// ═══════════════════════════════════════════════════════════════════════════
// PRÉSENTATION « BULLETIN » pour les documents scolaires officiels (dossier
// scolaire, pièces manquantes, fiches aux parents) : drapeau, en-tête
// ministériel, encadrés à coins, bandeaux gris, tableau quadrillé, noir et
// blanc. Un seul endroit, pour que tous ces documents restent identiques au
// bulletin.
// ═══════════════════════════════════════════════════════════════════════════

export const W = PAGE_W - 2 * MARGIN;
export const LINE_GREY = '#999999';
/** Haut du pied de page (bandeau gris d'édition). */
export const PIED = PAGE_H - MARGIN - 5;
/** Le bas du contenu : la signature doit rester au-dessus. */
export const BAS = PIED - 8;

export const ou = (s: string | null | undefined, defaut = '—'): string => (s && s.trim() ? s : defaut);

// ─── Briques communes ────────────────────────────────────────────────────────

/** En-tête du bulletin : drapeau, République, ministère, école, année ; logo à droite. `haut` : pour une demi-page. */
export const enTete = (doc: jsPDF, ecole: InfosEcole, ligneAnnee: string, haut = MARGIN): number => {
  doc.setTextColor('#000000');
  drawFlag(doc, MARGIN, haut, 26, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('République du Sénégal', PAGE_W / 2, haut + 4, { align: 'center' });
  doc.text("Ministère de l'Education nationale", PAGE_W / 2, haut + 8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(ecole.nom.toUpperCase(), PAGE_W / 2, haut + 12.5, { align: 'center' });
  doc.setFontSize(9);
  doc.text(ligneAnnee, PAGE_W / 2, haut + 16.5, { align: 'center' });
  drawSchoolEmblem(doc, { name: ecole.nom, logoUrl: ecole.logo ?? null }, PAGE_W - MARGIN - 20, haut, 20, 17);
  return haut + 17 + 6;
};

/** Les deux encadrés à coins, comme sur le bulletin. Rend le y sous les encadrés. */
export const encadres = (doc: jsPDF, y: number, gauche: [string, string][], droite: [string, string][]): number => {
  const nb = Math.max(gauche.length, droite.length);
  const h = 5 + nb * 5.5 - 0.5;
  const colW = (W - 6) / 2;
  const xs = [MARGIN, MARGIN + colW + 6];
  [gauche, droite].forEach((champs, i) => {
    bracketCorners(doc, xs[i], y, colW, h);
    champs.forEach(([l, v], k) => labelValue(doc, xs[i] + 2, y + 5 + k * 5.5, l, ajuste(doc, v, colW - 6 - doc.getTextWidth(`${l} : `), 9)));
  });
  return y + h + 6;
};

/** Bandeau gris de titre, centré. */
export const bandeau = (doc: jsPDF, y: number, titre: string): number => {
  doc.setFillColor(GREY_HEADER);
  doc.rect(MARGIN, y, W, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor('#000000');
  doc.text(titre, PAGE_W / 2, y + 5, { align: 'center' });
  return y + 10;
};

/** Raccourcit un texte (taille déjà réglée par l'appelant ou `taille`) pour tenir dans `largeur`. */
export const ajuste = (doc: jsPDF, texte: string, largeur: number, taille?: number): string => {
  if (taille) doc.setFontSize(taille);
  if (doc.getTextWidth(texte) <= largeur) return texte;
  let t = texte;
  while (t.length > 1 && doc.getTextWidth(`${t}…`) > largeur) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
};

export interface Colonne { titre: string; largeur: number; gauche?: boolean }

/**
 * Tableau quadrillé du bulletin : en-tête gris, lignes fines grises, cadre noir.
 * `grises` : indices des lignes sur fond gris (totaux). Rend le y sous le tableau.
 */
export const tableau = (
  doc: jsPDF, y: number, cols: Colonne[], lignes: string[][], rowH: number, grises: number[] = [],
): number => {
  const fontSize = rowH >= 5.5 ? 8 : rowH >= 4.5 ? 7.5 : 7;
  const haut = y;
  const toutes = [cols.map(c => c.titre), ...lignes];
  toutes.forEach((valeurs, i) => {
    const entete = i === 0;
    const grise = entete || grises.includes(i - 1);
    if (grise) {
      doc.setFillColor(GREY_HEADER);
      doc.rect(MARGIN, y, W, rowH, 'F');
    }
    doc.setFont('helvetica', grise ? 'bold' : 'normal');
    doc.setTextColor('#000000');
    let x = MARGIN;
    cols.forEach((c, k) => {
      // Rétrécir d'abord (jusqu'à 5,8 pt), tronquer seulement en dernier recours.
      const brut = valeurs[k] ?? '';
      let taille = fontSize;
      doc.setFontSize(taille);
      while (doc.getTextWidth(brut) > c.largeur - 3 && taille > 5.8) doc.setFontSize(taille -= 0.2);
      const v = ajuste(doc, brut, c.largeur - 3);
      if (c.gauche) doc.text(v, x + 2, baseLigne(y, rowH, fontSize));
      else doc.text(v, x + c.largeur / 2, baseLigne(y, rowH, fontSize), { align: 'center' });
      x += c.largeur;
    });
    y += rowH;
  });
  doc.setDrawColor(LINE_GREY);
  doc.setLineWidth(0.2);
  for (let i = 1; i < toutes.length; i++) doc.line(MARGIN, haut + i * rowH, MARGIN + W, haut + i * rowH);
  let x = MARGIN;
  cols.slice(0, -1).forEach(c => { x += c.largeur; doc.line(x, haut, x, y); });
  doc.setDrawColor('#000000');
  doc.setLineWidth(0.4);
  doc.rect(MARGIN, haut, W, y - haut, 'S');
  return y;
};

/** Hauteur de ligne qui fait tenir `n` lignes dans `dispo` mm (entre 4 et 6). */
export const hauteurLigne = (n: number, dispo: number): number => Math.max(4, Math.min(6, dispo / Math.max(1, n)));

/** Signature(s) : trait au-dessus, libellé en gras, comme le bulletin. */
export const signatures = (doc: jsPDF, y: number, libelles: string[], exact = false) => {
  // Par défaut, poussée vers le bas de la page ; `exact` : là où on la demande (demi-page).
  const yy = exact ? y : Math.min(Math.max(y, BAS - 14), BAS);
  doc.setDrawColor('#000000');
  doc.setLineWidth(0.3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor('#000000');
  libelles.forEach((l, i) => {
    const droite = i === libelles.length - 1;
    if (droite) {
      doc.line(PAGE_W - MARGIN - 45, yy - 4, PAGE_W - MARGIN, yy - 4);
      doc.text(l, PAGE_W - MARGIN, yy, { align: 'right' });
    } else {
      doc.line(MARGIN, yy - 4, MARGIN + 45, yy - 4);
      doc.text(l, MARGIN, yy);
    }
  });
};

/** Pied de page du bulletin : bandeau gris « édité le », avec le numéro de page. */
export const piedDePage = (doc: jsPDF, libelle: string, page: number, total: number) => {
  const bandH = 5;
  doc.setFillColor(GREY_HEADER);
  doc.rect(MARGIN, PIED, W, bandH, 'F');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor('#000000');
  const le = new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  doc.text(`${libelle} — édité le ${le}`, PAGE_W / 2, PIED + bandH - 1.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(`${page}/${total}`, PAGE_W - MARGIN - 2, PIED + bandH - 1.5, { align: 'right' });
};
