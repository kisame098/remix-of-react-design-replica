import { describe, it, expect } from 'vitest';
import { genererDossiersScolairesPdf, type DonneesDossiersScolaires } from './dossierScolairePdf';
import { anneeVide, type AnneeCursus } from './examens';
import { logoDeTest } from '@/test/helpers/png';

// ════════════════════════════════════════════════════════════════════════════
// Le dossier scolaire : une page récapitulative, puis une page par année
// fournie. Une année manquante n'a pas de page mais est signalée ; une année
// fournie en document renvoie au document joint.
// ════════════════════════════════════════════════════════════════════════════

const annee = (niveau: string, anneeScolaire: string, notes: [number, number][], extra: Partial<AnneeCursus> = {}): AnneeCursus => {
  const a = anneeVide({
    anneeScolaire, niveau, nbPeriodes: 2,
    matieres: [{ matiere: 'Mathématiques', coefficient: 5 }, { matiere: 'Français', coefficient: 3 }],
  });
  a.matieres.forEach((m, i) => { m.notes = notes[i].map(n => ({ note: n, rang: null })); });
  return { ...a, ...extra };
};

const donnees = (annees: AnneeCursus[], extra: Partial<DonneesDossiersScolaires> = {}): DonneesDossiersScolaires => ({
  ecole: { nom: 'Lycée Sainte Anne', ville: 'Dakar', logo: logoDeTest() },
  session: { type: 'bac', nom: 'Bac 2027', anneeScolaire: '2026-2027' },
  dossiers: [{
    eleve: { nom: 'DIOP', prenoms: 'Awa', matricule: 'ETU-2024-00042', dateNaissance: '2009-03-05', classe: 'Tle S2', serie: 'S2' },
    annees,
  }],
  ...extra,
});

const brut = async (d: DonneesDossiersScolaires) => {
  const doc = await genererDossiersScolairesPdf(d);
  return { doc, texte: Buffer.from(doc.output('arraybuffer')).toString('latin1') };
};

describe('dossier scolaire PDF', () => {
  it('récapitulatif + une page par année notée', async () => {
    const { doc, texte } = await brut(donnees([
      annee('2nde', '2024-2025', [[12, 14], [10, 11]], { rangAnnuel: 3, effectif: 40, decision: 'Admis(e) en classe supérieure' }),
      annee('1ère', '2025-2026', [[13, 15], [9, 12]]),
    ]));
    expect(texte.startsWith('%PDF-')).toBe(true);
    expect(doc.getNumberOfPages()).toBe(3);
    for (const attendu of ['DOSSIER SCOLAIRE', 'DIOP', 'Awa', 'ETU-2024-00042', '05/03/2009', 'Bac 2027', 'LIVRET SCOLAIRE', '2024-2025', '2025-2026']) {
      expect(texte, attendu).toContain(attendu);
    }
  });

  it('le document ne dit pas d\'où viennent les notes (ni ligne « Origine des notes », ni mention en bas de page)', async () => {
    const { texte } = await brut(donnees([annee('2nde', '2024-2025', [[12, 14], [10, 11]])]));
    expect(texte).not.toContain('Origine des notes');
    expect(texte).not.toContain('Notes : ');
  });

  it('les moyennes sont calculées : 2nde, maths 13,00 et moyenne générale du semestre 1 = (12×5 + 10×3) / 8 = 11,25', async () => {
    const { texte } = await brut(donnees([annee('2nde', '2024-2025', [[12, 14], [10, 11]])]));
    expect(texte).toContain('13,00');
    expect(texte).toContain('11,25');
  });

  it('une année manquante est signalée sur le récapitulatif, sans page', async () => {
    const { doc, texte } = await brut(donnees([annee('1ère', '2025-2026', [[13, 15], [9, 12]])]));
    expect(doc.getNumberOfPages()).toBe(2);
    expect(texte).toContain('Non fourni');
    expect(texte).toContain('Années non fournies : 2nde.');
  });

  it('l\'année de l\'examen (Tle) n\'apparaît pas : le dossier se dépose avant son premier semestre', async () => {
    const { doc, texte } = await brut(donnees([
      annee('2nde', '2024-2025', [[12, 14], [10, 11]]), annee('1ère', '2025-2026', [[13, 15], [9, 12]]),
      annee('Tle', '2026-2027', [[17, 18], [17, 18]]),
    ]));
    expect(doc.getNumberOfPages()).toBe(3);
    expect(texte).not.toContain('2026-2027');
    expect(texte).not.toContain('17,50');
  });

  it('une année fournie en document a sa page qui renvoie au document joint', async () => {
    const doc2 = { ...anneeVide({ anneeScolaire: '2024-2025', niveau: '2nde', nbPeriodes: 2 }), source: 'depot' as const, document: 'x/y.pdf' };
    const { doc, texte } = await brut(donnees([doc2]));
    expect(doc.getNumberOfPages()).toBe(2);
    expect(texte).toContain('Livret fourni en document joint');
  });

  it('plusieurs candidats dans un seul PDF', async () => {
    const d = donnees([annee('1ère', '2025-2026', [[12, 14], [10, 11]])]);
    d.dossiers.push({ eleve: { nom: 'FALL', prenoms: 'Moussa', matricule: 'ETU-2024-00043' }, annees: [] });
    const { doc, texte } = await brut(d);
    expect(doc.getNumberOfPages()).toBe(3);
    expect(texte).toContain('FALL');
  });

  it('impression économique : se génère aussi', async () => {
    const { texte } = await brut(donnees([], { economique: true }));
    expect(texte.startsWith('%PDF-')).toBe(true);
  });
});
