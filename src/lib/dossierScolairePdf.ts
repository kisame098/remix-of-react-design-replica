import jsPDF from 'jspdf';
import type { InfosEcole } from '@/lib/documentsEcole';
import { MARGIN, PAGE_W, formatDate, labelValue } from '@/lib/bulletinPdf';
import {
  BAS, W, ajuste, bandeau, encadres, enTete, hauteurLigne, ou, piedDePage, signatures, tableau, type Colonne,
} from '@/lib/styleBulletinPdf';
import {
  LIBELLE_SOURCE, cleMatiere, formatNote, libellePeriode, lignesDossier, moyenneMatiere, moyennesDeduites,
  matiereRenseignee, type AnneeCursus, type TypeExamen,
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

const rang = (r: number | null | undefined, effectif?: number | null): string =>
  r ? `${r}${effectif ? `/${effectif}` : ''}` : '—';
const sexe = (s?: 'homme' | 'femme') => (s === 'femme' ? 'FÉMININ' : s === 'homme' ? 'MASCULIN' : '—');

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
  for (const l of notees) for (const m of l.annee!.matieres.filter(matiereRenseignee)) {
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

  const corps = a.matieres.filter(matiereRenseignee).map(m => [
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
    piedDePage(doc, `Dossier scolaire — ${d.session.nom}`, p, pages);
  }
  return doc;
}
