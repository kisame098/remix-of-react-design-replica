import jsPDF from 'jspdf';
import type { InfosEcole } from '@/lib/documentsEcole';
import { MARGIN, PAGE_W, labelValue } from '@/lib/bulletinPdf';
import { dateFr, type EtatPiece, type PieceExigee } from '@/lib/examensPieces';
import {
  BAS, LINE_GREY, PIED, W, ajuste, bandeau, enTete, ou, piedDePage, signatures, tableau,
} from '@/lib/styleBulletinPdf';

// ═══════════════════════════════════════════════════════════════════════════
// RELANCES DES PIÈCES À FOURNIR — présentation du bulletin.
//
//   • « liste » : par classe, chaque candidat et ce qui lui manque encore
//     (à afficher, ou à garder au secrétariat) ;
//   • « fiches » : une fiche par candidat à remettre aux parents, DEUX par
//     feuille A4 avec un trait de coupe (moitié moins de papier).
//
// Une pièce remise mais pas encore vérifiée est signalée « à vérifier » :
// l'élève n'a rien à rapporter, sauf si l'école la déclare non conforme.
// ═══════════════════════════════════════════════════════════════════════════

export interface CandidatRelance {
  nom: string;
  prenoms: string;
  matricule: string;
  classe?: string;
  manques: { piece: PieceExigee; etat: EtatPiece }[];
}

export interface DonneesRelances {
  ecole: InfosEcole;
  session: { nom: string };
  mode: 'liste' | 'fiches';
  candidats: CandidatRelance[];
}

const libelleManque = (m: { piece: PieceExigee; etat: EtatPiece }): string =>
  `${m.piece.nom}${m.etat === 'fournie' ? ' (à vérifier)' : ''}${m.piece.obligatoire ? '' : ' (facultative)'}`;

// ─── Liste par classe ────────────────────────────────────────────────────────

const COLS_LISTE = [9, 52, 30, W - 91];

/** En-tête de page de la liste ; rend le y du tableau. */
const debutPageListe = (doc: jsPDF, d: DonneesRelances, classe: string, suite: boolean): number => {
  let y = enTete(doc, d.ecole, `SESSION : ${d.session.nom.toUpperCase()}`);
  y = bandeau(doc, y, `PIÈCES MANQUANTES — ${classe.toUpperCase()}${suite ? ' (suite)' : ''}`);
  return tableau(doc, y, ['N°', 'Nom et prénoms', 'Matricule', 'Pièces à remettre']
    .map((titre, i) => ({ titre, largeur: COLS_LISTE[i], gauche: i % 2 === 1 })), [], 6);
};

/**
 * Une ligne de la liste : la case des pièces passe à la ligne au lieu de
 * couper (un élève peut avoir six pièces en retard). Rend le y suivant.
 */
const ligneListe = (doc: jsPDF, y: number, valeurs: string[]): number => {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor('#000000');
  const pieces = doc.splitTextToSize(valeurs[3], COLS_LISTE[3] - 4) as string[];
  const h = Math.max(6, pieces.length * 3.4 + 2.6);
  let x = MARGIN;
  valeurs.slice(0, 3).forEach((v, i) => {
    const t = ajuste(doc, v, COLS_LISTE[i] - 3);
    if (i === 1) doc.text(t, x + 2, y + 4.1);
    else doc.text(t, x + COLS_LISTE[i] / 2, y + 4.1, { align: 'center' });
    x += COLS_LISTE[i];
  });
  doc.text(pieces, x + 2, y + 4.1, { lineHeightFactor: 1.15 });
  doc.setDrawColor(LINE_GREY);
  doc.setLineWidth(0.2);
  x = MARGIN;
  for (const w of COLS_LISTE.slice(0, -1)) { x += w; doc.line(x, y, x, y + h); }
  doc.line(MARGIN, y + h, MARGIN + W, y + h);
  doc.setDrawColor('#000000');
  doc.setLineWidth(0.4);
  doc.line(MARGIN, y, MARGIN, y + h);
  doc.line(MARGIN + W, y, MARGIN + W, y + h);
  return y + h;
};

const pagesListe = (doc: jsPDF, d: DonneesRelances) => {
  const classes = new Map<string, CandidatRelance[]>();
  for (const c of d.candidats) {
    const k = c.classe ?? 'Sans classe';
    classes.set(k, [...(classes.get(k) ?? []), c]);
  }
  let premiere = true;
  for (const [classe, liste] of [...classes].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!premiere) doc.addPage('a4', 'portrait');
    premiere = false;
    let y = debutPageListe(doc, d, classe, false);
    const tries = [...liste].sort((a, b) => `${a.nom} ${a.prenoms}`.localeCompare(`${b.nom} ${b.prenoms}`));
    tries.forEach((c, i) => {
      // Une classe qui déborde continue sur la page suivante, en-tête répété.
      if (y > BAS - 18) {
        doc.setDrawColor('#000000');
        doc.setLineWidth(0.4);
        doc.line(MARGIN, y, MARGIN + W, y);
        doc.addPage('a4', 'portrait');
        y = debutPageListe(doc, d, classe, true);
      }
      y = ligneListe(doc, y, [String(i + 1), `${c.nom} ${c.prenoms}`.trim(), ou(c.matricule), c.manques.map(libelleManque).join(' · ')]);
    });
    doc.setDrawColor('#000000');
    doc.setLineWidth(0.4);
    doc.line(MARGIN, y, MARGIN + W, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`${liste.length} candidat${liste.length > 1 ? 's' : ''} à relancer dans cette classe.`, MARGIN, y + 6);
  }
};

// ─── Fiches aux parents, deux par feuille ────────────────────────────────────

/** Une fiche entre `haut` et `bas` (une demi-feuille). */
const fiche = (doc: jsPDF, d: DonneesRelances, c: CandidatRelance, haut: number, bas: number) => {
  let y = enTete(doc, d.ecole, `SESSION : ${d.session.nom.toUpperCase()}`, haut + MARGIN);
  y = bandeau(doc, y, 'PIÈCES À FOURNIR — RAPPEL AUX PARENTS');

  labelValue(doc, MARGIN, y + 1, 'Élève', ajuste(doc, `${c.nom} ${c.prenoms}`.trim(), 70, 9));
  labelValue(doc, MARGIN + 95, y + 1, 'Classe', ajuste(doc, ou(c.classe), 28, 9));
  labelValue(doc, MARGIN + 137, y + 1, 'Matricule', ou(c.matricule));
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor('#000000');
  const intro = doc.splitTextToSize(
    `Madame, Monsieur, pour constituer le dossier de votre enfant pour le ${d.session.nom}, il reste à remettre au secrétariat :`, W,
  ) as string[];
  doc.text(intro, MARGIN, y);
  y += intro.length * 4.2 + 2;

  // La signature occupe le bas de la fiche : la liste s'arrête avant.
  const limite = bas - 20;
  for (const [i, m] of c.manques.entries()) {
    if (y > limite) {
      doc.setFont('helvetica', 'italic');
      doc.text(`… et ${c.manques.length - i} autre${c.manques.length - i > 1 ? 's' : ''} : renseignez-vous au secrétariat.`, MARGIN + 7, y);
      break;
    }
    doc.setDrawColor('#000000');
    doc.setLineWidth(0.3);
    doc.rect(MARGIN + 1, y - 3, 3.4, 3.4, 'S');
    doc.setFont('helvetica', 'bold');
    doc.text(ajuste(doc, libelleManque(m), W - 45, 9), MARGIN + 7, y);
    if (m.piece.dateLimite) {
      doc.setFont('helvetica', 'normal');
      doc.text(`avant le ${dateFr(m.piece.dateLimite)}`, PAGE_W - MARGIN, y, { align: 'right' });
    }
    y += 5.5;
  }
  signatures(doc, bas - 3, ["L'administration"], true);
};

const pagesFiches = (doc: jsPDF, d: DonneesRelances) => {
  // Moitié haute : du haut de la feuille au trait ; moitié basse : du trait au pied de page.
  const coupe = (PIED - MARGIN) / 2 + 4;
  d.candidats.forEach((c, i) => {
    const enBas = i % 2 === 1;
    if (i > 0 && !enBas) doc.addPage('a4', 'portrait');
    if (enBas) fiche(doc, d, c, coupe - 6, PIED - 3);
    else {
      fiche(doc, d, c, 0, coupe - 4);
      doc.setDrawColor('#999999');
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([2, 1.5], 0);
      doc.line(MARGIN / 2, coupe, PAGE_W - MARGIN / 2, coupe);
      doc.setLineDashPattern([], 0);
    }
  });
};

export async function genererRelancesPiecesPdf(d: DonneesRelances): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  doc.setProperties({
    title: d.mode === 'liste' ? `Pièces manquantes — ${d.session.nom}` : `Rappel des pièces — ${d.session.nom}`,
    subject: d.session.nom, author: d.ecole.nom, creator: 'SenClass',
  });
  if (d.mode === 'liste') pagesListe(doc, d);
  else pagesFiches(doc, d);
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    piedDePage(doc, d.mode === 'liste' ? `Pièces manquantes — ${d.session.nom}` : `Rappel des pièces — ${d.session.nom}`, p, pages);
  }
  return doc;
}
