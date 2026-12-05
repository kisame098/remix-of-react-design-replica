import jsPDF from 'jspdf';
import type { InfosEcole } from '@/lib/documentsEcole';
import { couleurDominanteDuLogo, paletteDepuis, PALETTE_ECONOMIQUE, type Palette } from '@/lib/couleurLogo';
import {
  ENCRE, GRIS, dessinerBandeau, dessinerTitre, ecrireAjuste, etiquette, filigrane, guilloche, signatureSenClass,
} from '@/lib/documentsDesign';
import {
  LIBELLE_SOURCE, cleMatiere, formatNote, libellePeriode, lignesDossier, moyenneMatiere,
  moyennesDeduites, type AnneeCursus, type TypeExamen,
} from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// DOSSIER SCOLAIRE D'EXAMEN — PDF vectoriel, A4 portrait, identité des
// documents SenClass (bandeau aux couleurs du logo, filigrane, guilloché).
//
// Pour chaque candidat :
//   • une page RÉCAPITULATIVE du cycle : chaque discipline × chaque année
//     (moyenne annuelle de la discipline), puis moyenne, rang et décision ;
//   • une page « LIVRET SCOLAIRE » par année notée, comme le livret papier :
//     notes et rangs par période, appréciations, moyennes, décision, avis ;
//   • une page d'avis pour une année fournie seulement en document.
// Plusieurs candidats = un seul PDF, chaque dossier commence sur sa page.
// ═══════════════════════════════════════════════════════════════════════════

const L = 210;
const H = 297;
const M = 14;
const U = L - 2 * M;
const BAS = H - 24;
const HAUT_BANDEAU = 32;
const LIGNE = 6.2;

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
  economique?: boolean;
  session: { type: TypeExamen; nom: string; anneeScolaire: string };
  dossiers: { eleve: EleveDossier; annees: AnneeCursus[] }[];
}

type Etat = { doc: jsPDF; c: Palette; d: DonneesDossiersScolaires };

const dateFr = (iso?: string): string | undefined => {
  if (!iso) return undefined;
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? iso : t.toLocaleDateString('fr-FR');
};

const ou = (s: string | null | undefined, defaut = '—'): string => (s && s.trim() ? s : defaut);

// ─── Briques ──────────────────────────────────────────────────────────────────

/** Nouvelle page : filigrane, bandeau, titre. Rend le y de départ du contenu. */
const nouvellePage = ({ doc, c, d }: Etat, titre: string, sousTitre: string, premiere: boolean): number => {
  if (!premiere) doc.addPage('a4', 'portrait');
  filigrane(doc, d.ecole, L, H, 110, c.fonce);
  dessinerBandeau(doc, d.ecole, c, { largeurPage: L, marge: M, hauteur: HAUT_BANDEAU });
  dessinerTitre(doc, c, titre, M, HAUT_BANDEAU + 13, 15.5, 0.28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(GRIS);
  doc.text(sousTitre, L - M, HAUT_BANDEAU + 13, { align: 'right' });
  return HAUT_BANDEAU + 22;
};

/** Identité du candidat : deux lignes de champs. */
const identite = ({ doc, c }: Etat, e: EleveDossier, y: number): number => {
  const champs: [string, string][] = [
    ['Nom', e.nom], ['Prénoms', e.prenoms], ['Matricule', ou(e.matricule)],
    ['Né(e) le', ou(dateFr(e.dateNaissance))], ['À', ou(e.lieuNaissance)],
    ['Classe', [e.classe, e.serie && !e.classe?.includes(e.serie) ? `série ${e.serie}` : ''].filter(Boolean).join(' · ') || '—'],
  ];
  const largeur = U / 3;
  champs.forEach(([nom, valeur], i) => {
    const x = M + (i % 3) * largeur;
    const yy = y + Math.floor(i / 3) * 11.5;
    etiquette(doc, nom, x, yy + 2.6, GRIS);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(ENCRE);
    ecrireAjuste(doc, valeur, x, yy + 7.4, largeur - 4, { taille: 10, tailleMin: 7 });
    doc.setDrawColor(c.trait);
    doc.setLineWidth(0.2);
    doc.line(x, yy + 8.8, x + largeur - 4, yy + 8.8);
  });
  return y + 25;
};

/** Petit nom de l'élève en haut à droite des pages de livret : on sait à qui est la page. */
const rappelEleve = ({ doc }: Etat, e: EleveDossier, y: number) => {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(ENCRE);
  doc.text(`${e.nom} ${e.prenoms}`.trim(), M, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(GRIS);
  if (e.matricule) doc.text(`Matricule ${e.matricule}`, L - M, y, { align: 'right' });
};

interface Colonne { titre: string; largeur: number; align?: 'left' | 'center' }

/** En-tête de tableau : fond pâle (ou filet en économique), capitales. */
const enTete = ({ doc, c }: Etat, cols: Colonne[], y: number, hauteur = 7.5): number => {
  doc.setFillColor(c.pale);
  doc.rect(M, y, U, hauteur, 'F');
  doc.setDrawColor(c.accent);
  doc.setLineWidth(0.4);
  doc.line(M, y + hauteur, M + U, y + hauteur);
  let x = M;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(c.fonce);
  for (const col of cols) {
    const centre = col.align !== 'left';
    const lignes = doc.splitTextToSize(col.titre, col.largeur - 2) as string[];
    const y0 = y + hauteur / 2 + 1.2 - (lignes.length - 1) * 1.4;
    lignes.slice(0, 2).forEach((t, i) => doc.text(t, centre ? x + col.largeur / 2 : x + 1.5, y0 + i * 2.8, { align: centre ? 'center' : 'left' }));
    x += col.largeur;
  }
  return y + hauteur;
};

/** Texte d'une case centrée : rétréci pour tenir, puis tronqué avec « … » — jamais sur la case voisine. */
const centreAjuste = (doc: jsPDF, texte: string, largeur: number, taille: number): string => {
  let t = taille;
  doc.setFontSize(t);
  while (doc.getTextWidth(texte) > largeur && t > 5.6) doc.setFontSize(t -= 0.2);
  if (doc.getTextWidth(texte) <= largeur) return texte;
  let court = texte;
  while (court.length > 1 && doc.getTextWidth(`${court}…`) > largeur) court = court.slice(0, -1);
  return `${court.trimEnd()}…`;
};

/** Une ligne de tableau ; `fort` pour les lignes de moyennes. */
const ligne = ({ doc, c }: Etat, cols: Colonne[], valeurs: string[], y: number, o: { fort?: boolean; zebre?: boolean } = {}): number => {
  if (o.fort) {
    doc.setFillColor(c.pale);
    doc.rect(M, y, U, LIGNE, 'F');
  }
  let x = M;
  doc.setFont('helvetica', o.fort ? 'bold' : 'normal');
  doc.setTextColor(ENCRE);
  cols.forEach((col, i) => {
    const v = valeurs[i] ?? '';
    if (col.align === 'left') ecrireAjuste(doc, v, x + 1.5, y + 4.2, col.largeur - 3, { taille: 8.2, tailleMin: 6, lignesMax: 1 });
    else doc.text(centreAjuste(doc, v, col.largeur - 2, 8.2), x + col.largeur / 2, y + 4.2, { align: 'center' });
    x += col.largeur;
  });
  doc.setDrawColor(c.trait);
  doc.setLineWidth(0.15);
  doc.line(M, y + LIGNE, M + U, y + LIGNE);
  return y + LIGNE;
};

const rang = (r: number | null | undefined): string => (r ? `${r}${r === 1 ? 'er' : 'e'}` : '');

// ─── Page récapitulative ─────────────────────────────────────────────────────

const pageRecap = (e: Etat, eleve: EleveDossier, annees: AnneeCursus[], premiere: boolean) => {
  const { doc, c, d } = e;
  const { session } = d;
  let y = nouvellePage(e, 'DOSSIER SCOLAIRE', session.nom, premiere);
  y = identite(e, eleve, y);

  const lignes = lignesDossier(session.type, annees);
  const notees = lignes.filter(l => l.etat === 'notes' && l.annee);

  // Disciplines : regroupées sous un même nom d'une année à l'autre (« Maths » = « Mathématiques »).
  const disciplines: { cle: string; nom: string }[] = [];
  for (const l of notees) for (const m of l.annee!.matieres) {
    const cle = cleMatiere(m.matiere);
    if (!disciplines.some(x => x.cle === cle)) disciplines.push({ cle, nom: m.matiere });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(c.fonce);
  doc.text('Récapitulatif du cycle', M, y + 2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(GRIS);
  doc.text('Moyenne annuelle de chaque discipline, sur 20', L - M, y + 2, { align: 'right' });
  y += 5;

  const largeurNiveau = Math.min(30, (U - 56) / lignes.length);
  const cols: Colonne[] = [
    { titre: 'Discipline', largeur: U - largeurNiveau * lignes.length, align: 'left' },
    ...lignes.map(l => ({ titre: l.annee ? `${l.niveau} · ${l.annee.anneeScolaire}` : l.niveau, largeur: largeurNiveau })),
  ];
  y = enTete(e, cols, y, 9);

  for (const dsc of disciplines) {
    if (y > BAS - 40) break; // une page suffit au récapitulatif ; le détail est dans les livrets
    y = ligne(e, cols, [dsc.nom, ...lignes.map(l => {
      if (l.etat !== 'notes') return '';
      const m = l.annee!.matieres.find(x => cleMatiere(x.matiere) === dsc.cle);
      return m ? formatNote(moyenneMatiere(m)) : '';
    })], y);
  }
  const parAnnee = (f: (a: AnneeCursus) => string, sinon: (etat: string) => string) =>
    lignes.map(l => (l.annee && l.etat === 'notes' ? f(l.annee) : sinon(l.etat)));
  y = ligne(e, cols, ['Moyenne annuelle', ...parAnnee(a => formatNote(moyennesDeduites(a).annuelle), et => (et === 'document' ? 'Document' : 'Non fourni'))], y, { fort: true });
  y = ligne(e, cols, ['Rang', ...parAnnee(a => (a.rangAnnuel ? `${rang(a.rangAnnuel)}${a.effectif ? ` / ${a.effectif}` : ''}` : ''), () => '')], y);
  y = ligne(e, cols, ['Décision', ...parAnnee(a => ou(a.decision, ''), () => '')], y);
  y = ligne(e, cols, ['Établissement', ...lignes.map(l => (l.annee ? ou(l.annee.etablissement, d.ecole.nom) : ''))], y);
  y = ligne(e, cols, ['Origine des notes', ...lignes.map(l => (l.annee ? LIBELLE_SOURCE[l.annee.source] : ''))], y);

  y += 6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.6);
  doc.setTextColor(GRIS);
  const manquantes = lignes.filter(l => l.etat === 'manquante').map(l => l.niveau);
  const note = manquantes.length
    ? `Années non fournies : ${manquantes.join(', ')}. Le détail de chaque année fournie suit, une page par année.`
    : 'Le détail de chaque année suit, une page par année du cycle.';
  doc.text(note, M, y);
};

// ─── Une page de livret par année ────────────────────────────────────────────

const pageAnnee = (e: Etat, eleve: EleveDossier, a: AnneeCursus) => {
  const { doc, c, d } = e;
  let y = nouvellePage(e, `LIVRET SCOLAIRE — ${a.niveau}`, `Année scolaire ${a.anneeScolaire}`, false);
  rappelEleve(e, eleve, y);
  y += 4;

  // Contexte de l'année.
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(ENCRE);
  const contexte = [
    `Établissement : ${ou(a.etablissement, d.ecole.nom)}`,
    a.classe ? `Classe : ${a.classe}` : '',
    a.serie ? `Série : ${a.serie}` : '',
    a.effectif ? `Effectif : ${a.effectif}` : '',
  ].filter(Boolean).join('   ·   ');
  ecrireAjuste(doc, contexte, M, y + 2, U, { taille: 8.2, tailleMin: 6.5, lignesMax: 2 });
  y += 6;

  const deduites = moyennesDeduites(a);
  const avecRangs = a.matieres.some(m => m.notes.some(n => n.rang)) || a.periodes.some(p => p.rang);
  const avecAppreciations = a.matieres.some(m => m.appreciation?.trim());
  const largeurNote = 14;
  const largeurRang = avecRangs ? 10 : 0;
  const fixe = 10 + a.nbPeriodes * (largeurNote + largeurRang) + 16;
  const reste = U - fixe;
  const largeurDiscipline = avecAppreciations ? Math.max(40, reste * 0.45) : reste;
  const cols: Colonne[] = [
    { titre: 'Discipline', largeur: largeurDiscipline, align: 'left' },
    { titre: 'Coef.', largeur: 10 },
    ...Array.from({ length: a.nbPeriodes }, (_, i) => [
      { titre: libellePeriode(a, i), largeur: largeurNote },
      ...(avecRangs ? [{ titre: 'Rang', largeur: largeurRang }] : []),
    ]).flat(),
    { titre: 'Moy. annuelle', largeur: 16 },
    ...(avecAppreciations ? [{ titre: 'Appréciation', largeur: reste - largeurDiscipline, align: 'left' as const }] : []),
  ];
  y = enTete(e, cols, y, 9);

  const valeursPeriodes = (f: (i: number) => [string, string]) =>
    Array.from({ length: a.nbPeriodes }, (_, i) => { const [n, r] = f(i); return avecRangs ? [n, r] : [n]; }).flat();

  for (const m of a.matieres) {
    if (y > BAS - 50) {
      y = nouvellePage(e, `LIVRET SCOLAIRE — ${a.niveau} (suite)`, `Année scolaire ${a.anneeScolaire}`, false);
      rappelEleve(e, eleve, y);
      y = enTete(e, cols, y + 4, 9);
    }
    y = ligne(e, cols, [
      m.matiere,
      m.coefficient === null ? '' : String(m.coefficient),
      ...valeursPeriodes(i => [formatNote(m.notes[i]?.note), rang(m.notes[i]?.rang)]),
      formatNote(moyenneMatiere(m)),
      ...(avecAppreciations ? [m.appreciation ?? ''] : []),
    ], y);
  }
  y = ligne(e, cols, [
    'Moyenne générale', '',
    ...valeursPeriodes(i => [formatNote(deduites.periodes[i]), rang(a.periodes[i]?.rang)]),
    formatNote(deduites.annuelle),
    ...(avecAppreciations ? [''] : []),
  ], y, { fort: true });

  // Bilan de l'année.
  y += 7;
  const bilan: [string, string][] = [
    ['Moyenne annuelle', formatNote(deduites.annuelle) || '—'],
    ['Rang annuel', a.rangAnnuel ? `${rang(a.rangAnnuel)}${a.effectif ? ` sur ${a.effectif}` : ''}` : '—'],
    ['Décision', ou(a.decision)],
  ];
  const largeurBilan = U / 3;
  bilan.forEach(([nom, v], i) => {
    const x = M + i * largeurBilan;
    etiquette(doc, nom, x, y, GRIS);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(c.fonce);
    ecrireAjuste(doc, v, x, y + 5.4, largeurBilan - 4, { taille: 11, tailleMin: 7.5 });
  });
  y += 11;
  if (a.avis?.trim()) {
    etiquette(doc, 'Avis du conseil de classe', M, y, GRIS);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(ENCRE);
    ecrireAjuste(doc, a.avis, M, y + 5, U, { taille: 9, tailleMin: 7, lignesMax: 3, interligne: 4 });
    y += 16;
  }

  // Signatures.
  y = Math.max(y + 4, BAS - 30);
  const largeurSig = U / 2;
  ['Le professeur principal', "Le chef d'établissement"].forEach((t, i) => {
    const x = M + i * largeurSig;
    etiquette(doc, t, x + largeurSig / 2, y, GRIS, 'center');
    doc.setDrawColor(c.trait);
    doc.setLineWidth(0.25);
    doc.roundedRect(x + 6, y + 2.5, largeurSig - 12, 22, 1.2, 1.2, 'S');
  });

  // Origine des notes, en petit.
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  doc.setTextColor(GRIS);
  doc.text(`Notes : ${LIBELLE_SOURCE[a.source].toLowerCase()}${a.reprisSenclass ? ', corrigées par l\'école' : ''}.`, M, BAS + 0.5);
};

/** Année fournie en document seulement : la page renvoie au document joint. */
const pageDocument = (e: Etat, eleve: EleveDossier, a: AnneeCursus) => {
  const { doc, c, d } = e;
  let y = nouvellePage(e, `LIVRET SCOLAIRE — ${a.niveau}`, `Année scolaire ${a.anneeScolaire}`, false);
  rappelEleve(e, eleve, y);
  y += 16;
  doc.setDrawColor(c.accent);
  doc.setLineWidth(0.4);
  doc.roundedRect(M, y, U, 30, 2, 2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(c.fonce);
  doc.text('Livret fourni en document joint', L / 2, y + 12, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(ENCRE);
  doc.text(`Établissement : ${ou(a.etablissement, d.ecole.nom)}`, L / 2, y + 20, { align: 'center' });
};

const piedDePage = ({ doc, c, d }: Etat, page: number, total: number) => {
  guilloche(doc, c, L, H - 9.4, 9.4);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.2);
  doc.setTextColor(GRIS);
  doc.text(`Dossier scolaire — ${d.session.nom}`, M, H - 15.6);
  doc.setFont('helvetica', 'normal');
  doc.text(`Page ${page} / ${total}`, L - M, H - 15.6, { align: 'right' });
  signatureSenClass(doc, c, L - M, H - 12.2);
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
  const c = d.economique ? PALETTE_ECONOMIQUE : paletteDepuis(await couleurDominanteDuLogo(d.ecole.logo));
  const e: Etat = { doc, c, d };

  d.dossiers.forEach(({ eleve, annees }, i) => {
    pageRecap(e, eleve, annees, i === 0);
    for (const l of lignesDossier(d.session.type, annees)) {
      if (l.etat === 'notes' && l.annee) pageAnnee(e, eleve, l.annee);
      else if (l.etat === 'document' && l.annee) pageDocument(e, eleve, l.annee);
    }
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    piedDePage(e, p, pages);
  }
  return doc;
}
