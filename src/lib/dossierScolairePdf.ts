import jsPDF from 'jspdf';
import type { InfosEcole } from '@/lib/documentsEcole';
import {
  GREY_HEADER, MARGIN, PAGE_H, PAGE_W, baseLigne, bracketCorners, drawFlag, drawSchoolEmblem, formatDate, labelValue,
} from '@/lib/bulletinPdf';
import {
  LIBELLE_SOURCE, cleMatiere, formatNote, libellePeriode, lignesDossier, moyenneMatiere, moyennesDeduites,
  type AnneeCursus, type TypeExamen,
} from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// DOSSIER SCOLAIRE D'EXAMEN — même présentation que le BULLETIN (drapeau,
// en-tête ministériel, encadrés à coins, bandeaux gris, tableau quadrillé,
// noir et blanc) : c'est un document de la même famille, que l'inspection lit
// à côté des bulletins.
//
// Pour chaque candidat :
//   • une page RÉCAPITULATIVE du cycle : chaque discipline × chaque année
//     (moyenne annuelle de la discipline), puis moyenne, rang et décision ;
//   • une page « LIVRET SCOLAIRE » par année notée : notes et rangs par
//     période, appréciations, moyennes, décision, avis du conseil ;
//   • une page d'avis pour une année fournie seulement en document.
// Plusieurs candidats = un seul PDF, chaque dossier commence sur sa page.
// ═══════════════════════════════════════════════════════════════════════════

const W = PAGE_W - 2 * MARGIN;
const LINE_GREY = '#999999';
/** Haut du pied de page (bandeau gris d'édition). */
const PIED = PAGE_H - MARGIN - 5;
/** Le bas du contenu : la signature doit rester au-dessus. */
const BAS = PIED - 8;

export interface EleveDossier {
  nom: string;
  prenoms: string;
  matricule: string;
  dateNaissance?: string;
  lieuNaissance?: string;
  sexe?: 'homme' | 'femme';
  classe?: string;
  serie?: string;
}

export interface DonneesDossiersScolaires {
  ecole: InfosEcole;
  /** Sans effet : le dossier est noir et blanc, comme le bulletin. Gardé pour l'appel commun. */
  economique?: boolean;
  session: { type: TypeExamen; nom: string; anneeScolaire: string };
  dossiers: { eleve: EleveDossier; annees: AnneeCursus[] }[];
}

const ou = (s: string | null | undefined, defaut = '—'): string => (s && s.trim() ? s : defaut);
const rang = (r: number | null | undefined, effectif?: number | null): string =>
  r ? `${r}${effectif ? `/${effectif}` : ''}` : '—';
const sexe = (s?: 'homme' | 'femme') => (s === 'femme' ? 'FÉMININ' : s === 'homme' ? 'MASCULIN' : '—');

// ─── Briques communes ────────────────────────────────────────────────────────

/** En-tête du bulletin : drapeau, République, ministère, école, année ; logo à droite. */
const enTete = (doc: jsPDF, ecole: InfosEcole, ligneAnnee: string): number => {
  doc.setTextColor('#000000');
  drawFlag(doc, MARGIN, MARGIN, 26, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('République du Sénégal', PAGE_W / 2, MARGIN + 4, { align: 'center' });
  doc.text("Ministère de l'Education nationale", PAGE_W / 2, MARGIN + 8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(ecole.nom.toUpperCase(), PAGE_W / 2, MARGIN + 12.5, { align: 'center' });
  doc.setFontSize(9);
  doc.text(ligneAnnee, PAGE_W / 2, MARGIN + 16.5, { align: 'center' });
  drawSchoolEmblem(doc, { name: ecole.nom, logoUrl: ecole.logo ?? null }, PAGE_W - MARGIN - 20, MARGIN, 20, 17);
  return MARGIN + 17 + 6;
};

/** Les deux encadrés à coins, comme sur le bulletin. Rend le y sous les encadrés. */
const encadres = (doc: jsPDF, y: number, gauche: [string, string][], droite: [string, string][]): number => {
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
const bandeau = (doc: jsPDF, y: number, titre: string): number => {
  doc.setFillColor(GREY_HEADER);
  doc.rect(MARGIN, y, W, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor('#000000');
  doc.text(titre, PAGE_W / 2, y + 5, { align: 'center' });
  return y + 10;
};

/** Raccourcit un texte (taille déjà réglée par l'appelant ou `taille`) pour tenir dans `largeur`. */
const ajuste = (doc: jsPDF, texte: string, largeur: number, taille?: number): string => {
  if (taille) doc.setFontSize(taille);
  if (doc.getTextWidth(texte) <= largeur) return texte;
  let t = texte;
  while (t.length > 1 && doc.getTextWidth(`${t}…`) > largeur) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
};

interface Colonne { titre: string; largeur: number; gauche?: boolean }

/**
 * Tableau quadrillé du bulletin : en-tête gris, lignes fines grises, cadre noir.
 * `grises` : indices des lignes sur fond gris (totaux). Rend le y sous le tableau.
 */
const tableau = (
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
const hauteurLigne = (n: number, dispo: number): number => Math.max(4, Math.min(6, dispo / Math.max(1, n)));

/** Signature(s) : trait au-dessus, libellé en gras, comme le bulletin. */
const signatures = (doc: jsPDF, y: number, libelles: string[]) => {
  const yy = Math.min(Math.max(y, BAS - 14), BAS);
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

const identiteEleve = (e: EleveDossier): [string, string][] => [
  ['Code élève', ou(e.matricule)],
  ['Prénom(s)', ou(e.prenoms)],
  ['Nom', ou(e.nom)],
  ['Né(e) le', e.dateNaissance ? `${formatDate(e.dateNaissance)}${e.lieuNaissance ? ` à ${e.lieuNaissance}` : ''}` : '—'],
  ['Sexe', sexe(e.sexe)],
];

// ─── Page récapitulative ─────────────────────────────────────────────────────

const pageRecap = (doc: jsPDF, d: DonneesDossiersScolaires, eleve: EleveDossier, annees: AnneeCursus[]) => {
  const { session } = d;
  let y = enTete(doc, d.ecole, `SESSION : ${session.nom.toUpperCase()}`);
  y = encadres(doc, y, [
    ['Tél.', ou(d.ecole.telephone)],
    ['Email', ou(d.ecole.email)],
    ['Examen', session.nom],
    ['Classe', ou(eleve.classe)],
    ['Série', ou(eleve.serie)],
  ], identiteEleve(eleve));
  y = bandeau(doc, y, 'DOSSIER SCOLAIRE — RÉCAPITULATIF DU CYCLE');

  const lignes = lignesDossier(session.type, annees);
  const notees = lignes.filter(l => l.etat === 'notes' && l.annee);

  // Disciplines regroupées sous un même nom d'une année à l'autre (« Maths » = « Mathématiques »).
  const disciplines: { cle: string; nom: string }[] = [];
  for (const l of notees) for (const m of l.annee!.matieres) {
    const cle = cleMatiere(m.matiere);
    if (!disciplines.some(x => x.cle === cle)) disciplines.push({ cle, nom: m.matiere });
  }

  const largeurAnnee = Math.min(36, (W - 60) / lignes.length);
  const cols: Colonne[] = [
    { titre: 'Disciplines', largeur: W - largeurAnnee * lignes.length, gauche: true },
    ...lignes.map(l => ({ titre: l.annee ? `${l.niveau} (${l.annee.anneeScolaire})` : l.niveau, largeur: largeurAnnee })),
  ];
  const parAnnee = (f: (a: AnneeCursus) => string, sinon: (etat: string) => string = () => '') =>
    lignes.map(l => (l.annee && l.etat === 'notes' ? f(l.annee) : sinon(l.etat)));
  const corps = disciplines.map(dsc => [dsc.nom, ...lignes.map(l => {
    if (l.etat !== 'notes') return '';
    const m = l.annee!.matieres.find(x => cleMatiere(x.matiere) === dsc.cle);
    return m ? formatNote(moyenneMatiere(m)) || '—' : '';
  })]);
  const synthese = [
    ['Moyenne annuelle', ...parAnnee(a => formatNote(moyennesDeduites(a).annuelle) || '—', et => (et === 'document' ? 'Document joint' : 'Non fourni'))],
    ['Rang', ...parAnnee(a => rang(a.rangAnnuel, a.effectif))],
    ['Décision', ...parAnnee(a => ou(a.decision))],
    ['Établissement', ...lignes.map(l => (l.annee ? ou(l.annee.etablissement, d.ecole.nom) : ''))],
    ['Origine des notes', ...lignes.map(l => (l.annee ? LIBELLE_SOURCE[l.annee.source] : ''))],
  ];
  const toutes = [...corps, ...synthese];
  const rowH = hauteurLigne(toutes.length + 1, BAS - 40 - y);
  y = tableau(doc, y, cols, toutes, rowH, [corps.length]);

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('N.B. :', MARGIN, y);
  const nb = doc.getTextWidth('N.B. : ');
  doc.setFont('helvetica', 'normal');
  const manquantes = lignes.filter(l => l.etat === 'manquante').map(l => l.niveau);
  doc.text(
    `${manquantes.length ? `Années non fournies : ${manquantes.join(', ')}. ` : ''}Moyennes annuelles par discipline, sur 20. Le détail de chaque année suit.`,
    MARGIN + nb, y,
  );
  signatures(doc, y + 16, ["Le Chef d'établissement"]);
};

// ─── Une page de livret par année ────────────────────────────────────────────

const pageAnnee = (doc: jsPDF, d: DonneesDossiersScolaires, eleve: EleveDossier, a: AnneeCursus) => {
  let y = enTete(doc, d.ecole, `ANNEE SCOLAIRE : ${a.anneeScolaire}`);
  y = encadres(doc, y, [
    ['Établissement', ou(a.etablissement, d.ecole.nom)],
    ['Niveau', a.niveau],
    ['Série', ou(a.serie)],
    ['Classe', ou(a.classe)],
    ['Effectif', a.effectif ? String(a.effectif) : '—'],
  ], identiteEleve(eleve));
  y = bandeau(doc, y, `LIVRET SCOLAIRE — CLASSE DE ${a.niveau.toUpperCase()}`);

  const deduites = moyennesDeduites(a);
  const avecRangs = a.matieres.some(m => m.notes.some(n => n.rang)) || a.periodes.some(p => p.rang);
  const court = (i: number) => libellePeriode(a, i).replace(/^Semestre /, 'Sem. ').replace(/^Trimestre /, 'Trim. ');
  const largeurNote = 15;
  const largeurRang = avecRangs ? 11 : 0;
  const fixe = 13 + a.nbPeriodes * (largeurNote + largeurRang) + 17;
  const reste = W - fixe;
  const largeurDiscipline = Math.max(42, reste * 0.5);
  const cols: Colonne[] = [
    { titre: 'Disciplines', largeur: largeurDiscipline, gauche: true },
    { titre: 'Coeff', largeur: 13 },
    ...Array.from({ length: a.nbPeriodes }, (_, i) => [
      { titre: court(i), largeur: largeurNote },
      ...(avecRangs ? [{ titre: 'Rang', largeur: largeurRang }] : []),
    ]).flat(),
    { titre: 'Moy. ann.', largeur: 17 },
    { titre: 'Appréciations', largeur: reste - largeurDiscipline, gauche: true },
  ];
  const parPeriode = (f: (i: number) => [string, string]) =>
    Array.from({ length: a.nbPeriodes }, (_, i) => { const [n, r] = f(i); return avecRangs ? [n, r] : [n]; }).flat();

  const corps = a.matieres.map(m => [
    m.matiere,
    m.coefficient === null ? '—' : String(m.coefficient),
    ...parPeriode(i => [formatNote(m.notes[i]?.note) || '—', m.notes[i]?.rang ? String(m.notes[i].rang) : '—']),
    formatNote(moyenneMatiere(m)) || '—',
    m.appreciation ?? '',
  ]);
  const total = [
    'Moyenne générale', '',
    ...parPeriode(i => [formatNote(deduites.periodes[i]) || '—', a.periodes[i]?.rang ? String(a.periodes[i].rang) : '—']),
    formatNote(deduites.annuelle) || '—', '',
  ];
  const rowH = hauteurLigne(corps.length + 2, BAS - 75 - y);
  y = tableau(doc, y, cols, [...corps, total], rowH, [corps.length]);

  // Synthèse, comme la ligne « Moyenne / Rang » du bulletin.
  y += 7;
  labelValue(doc, MARGIN, y, 'Moyenne annuelle', formatNote(deduites.annuelle) || '—');
  labelValue(doc, MARGIN + 62, y, 'Rang', rang(a.rangAnnuel, a.effectif));
  y += 6.5;
  labelValue(doc, MARGIN, y, 'Décision', ajuste(doc, ou(a.decision), W - 25, 9));
  y += 6;

  // Avis du conseil : cadre, comme les observations du bulletin.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Avis du conseil de classe', MARGIN, y + 2);
  doc.setDrawColor('#000000');
  doc.setLineWidth(0.3);
  doc.rect(MARGIN, y + 3, W, 18, 'S');
  if (a.avis?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.text((doc.splitTextToSize(a.avis, W - 4) as string[]).slice(0, 3), MARGIN + 2, y + 8);
  }
  y += 21;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.text(`Notes : ${LIBELLE_SOURCE[a.source].toLowerCase()}${a.reprisSenclass ? ", corrigées par l'école" : ''}.`, MARGIN, y + 4);
  signatures(doc, y + 22, ['Le Professeur principal', "Le Chef d'établissement"]);
};

/** Année fournie en document seulement : la page renvoie au document joint. */
const pageDocument = (doc: jsPDF, d: DonneesDossiersScolaires, eleve: EleveDossier, a: AnneeCursus) => {
  let y = enTete(doc, d.ecole, `ANNEE SCOLAIRE : ${a.anneeScolaire}`);
  y = encadres(doc, y, [
    ['Établissement', ou(a.etablissement, d.ecole.nom)],
    ['Niveau', a.niveau],
    ['Classe', ou(a.classe)],
  ], identiteEleve(eleve));
  y = bandeau(doc, y, `LIVRET SCOLAIRE — CLASSE DE ${a.niveau.toUpperCase()}`);
  doc.setDrawColor('#000000');
  doc.setLineWidth(0.4);
  doc.rect(MARGIN, y + 6, W, 24, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Livret fourni en document joint', PAGE_W / 2, y + 16, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text("Le livret de cette année est remis tel que délivré par l'établissement.", PAGE_W / 2, y + 23, { align: 'center' });
};

/** Pied de page du bulletin : bandeau gris « édité le », avec le numéro de page. */
const piedDePage = (doc: jsPDF, d: DonneesDossiersScolaires, page: number, total: number) => {
  const bandH = 5;
  doc.setFillColor(GREY_HEADER);
  doc.rect(MARGIN, PIED, W, bandH, 'F');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor('#000000');
  const le = new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  doc.text(`Dossier scolaire — ${d.session.nom} — édité le ${le}`, PAGE_W / 2, PIED + bandH - 1.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(`${page}/${total}`, PAGE_W - MARGIN - 2, PIED + bandH - 1.5, { align: 'right' });
};

export async function genererDossiersScolairesPdf(d: DonneesDossiersScolaires): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  doc.setProperties({
    title: d.dossiers.length === 1
      ? `Dossier scolaire — ${d.dossiers[0].eleve.nom} ${d.dossiers[0].eleve.prenoms}`
      : `Dossiers scolaires — ${d.session.nom}`,
    subject: d.session.nom,
    author: d.ecole.nom,
    creator: 'SenClass',
  });

  let premiere = true;
  const page = () => { if (!premiere) doc.addPage('a4', 'portrait'); premiere = false; };
  for (const { eleve, annees } of d.dossiers) {
    page();
    pageRecap(doc, d, eleve, annees);
    for (const l of lignesDossier(d.session.type, annees)) {
      if (l.etat === 'notes' && l.annee) { page(); pageAnnee(doc, d, eleve, l.annee); }
      else if (l.etat === 'document' && l.annee) { page(); pageDocument(doc, d, eleve, l.annee); }
    }
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    piedDePage(doc, d, p, pages);
  }
  return doc;
}
